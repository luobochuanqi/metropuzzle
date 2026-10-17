// Package mcp 以直接 HTTP POST tools/call 调用携程 trip-hackson MCP，并在 SQLite 中分级缓存。
package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

const Endpoint = "https://u.ctrip.com/faas/mcp"

// ErrNoResult 对应上游纯文本 "查询无结果"（非结构化错误）。
var ErrNoResult = errors.New("mcp: 查询无结果")

// ErrDisabled 表示未配置 Token。
var ErrDisabled = errors.New("mcp: token not configured")

type Cache interface {
	CacheGet(ctx context.Context, key string) ([]byte, bool)
	CacheGetStale(ctx context.Context, key string) ([]byte, bool)
	CachePut(ctx context.Context, key string, body []byte, ttl time.Duration) error
}

type Client struct {
	token string
	http  *http.Client
	cache Cache
	sem   chan struct{} // 上游有频次限制，全局并发上限
}

func New(token string, cache Cache) *Client {
	return &Client{
		token: strings.TrimSpace(token),
		http:  &http.Client{Timeout: 25 * time.Second},
		cache: cache,
		sem:   make(chan struct{}, 4),
	}
}

func (c *Client) Enabled() bool { return c.token != "" }

// Result 是一次调用的文本结果及其来源（live / cache / stale）。
type Result struct {
	Text   string
	Source string
}

// Call 调用工具并返回 result.content 拼接后的文本。命中新鲜缓存直接返回；
// 上游失败时退回过期缓存，保证现场演示在限流时仍可用。
func (c *Client) Call(ctx context.Context, tool string, args map[string]any, ttl time.Duration) (Result, error) {
	argb, _ := json.Marshal(args) // map 序列化按 key 排序，可作缓存键
	key := tool + ":" + string(argb)
	// 旧版本曾把限流文本当结果缓存，命中这类条目视为未命中
	if b, ok := c.cache.CacheGet(ctx, key); ok && string(b) != rateLimitText {
		return decodeCached(b, "cache")
	}
	if !c.Enabled() {
		if b, ok := c.cache.CacheGetStale(ctx, key); ok {
			return decodeCached(b, "stale")
		}
		return Result{}, ErrDisabled
	}
	text, err := c.do(ctx, tool, args)
	if err != nil && !errors.Is(err, ErrNoResult) {
		slog.Warn("mcp call failed", "tool", tool, "args", string(argb), "err", err)
		if b, ok := c.cache.CacheGetStale(ctx, key); ok {
			return decodeCached(b, "stale")
		}
		return Result{}, err
	}
	// 无结果也缓存，避免重复打上游
	if err := c.cache.CachePut(ctx, key, []byte(text), ttl); err != nil {
		slog.Warn("mcp cache put failed", "tool", tool, "err", err)
	}
	if text == noResultText {
		return Result{}, ErrNoResult
	}
	return Result{Text: text, Source: "live"}, nil
}

// CallJSON 调用并把文本解码为 JSON。
func (c *Client) CallJSON(ctx context.Context, tool string, args map[string]any, ttl time.Duration, dst any) (string, error) {
	r, err := c.Call(ctx, tool, args, ttl)
	if err != nil {
		return "", err
	}
	if err := json.Unmarshal([]byte(r.Text), dst); err != nil {
		return r.Source, fmt.Errorf("mcp %s: decode: %w", tool, err)
	}
	return r.Source, nil
}

const noResultText = "查询无结果"

const rateLimitText = "超出频次限制"

// ErrRateLimited 对应上游纯文本 "超出频次限制"。
var ErrRateLimited = errors.New("mcp: 超出频次限制")

func decodeCached(b []byte, source string) (Result, error) {
	if string(b) == noResultText {
		return Result{}, ErrNoResult
	}
	return Result{Text: string(b), Source: source}, nil
}

type rpcResponse struct {
	Result *struct {
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
		IsError bool `json:"isError"`
	} `json:"result"`
	Error *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func (c *Client) do(ctx context.Context, tool string, args map[string]any) (string, error) {
	select {
	case c.sem <- struct{}{}:
		defer func() { <-c.sem }()
	case <-ctx.Done():
		return "", ctx.Err()
	}
	body, _ := json.Marshal(map[string]any{
		"jsonrpc": "2.0", "id": time.Now().UnixNano(), "method": "tools/call",
		"params": map[string]any{"name": tool, "arguments": args},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, Endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Authorization", "Bearer "+c.token)
	start := time.Now()
	resp, err := c.http.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("mcp %s: http %d: %.200s", tool, resp.StatusCode, raw)
	}
	payload := raw
	if strings.HasPrefix(resp.Header.Get("Content-Type"), "text/event-stream") || bytes.HasPrefix(raw, []byte("event:")) {
		payload = lastSSEData(raw)
	}
	var r rpcResponse
	if err := json.Unmarshal(payload, &r); err != nil {
		return "", fmt.Errorf("mcp %s: decode rpc: %w", tool, err)
	}
	if r.Error != nil {
		return "", fmt.Errorf("mcp %s: rpc %d %s", tool, r.Error.Code, r.Error.Message)
	}
	if r.Result == nil {
		return "", fmt.Errorf("mcp %s: empty result", tool)
	}
	var sb strings.Builder
	for _, ct := range r.Result.Content {
		if ct.Type == "text" {
			sb.WriteString(ct.Text)
		}
	}
	text := strings.TrimSpace(sb.String())
	slog.Info("mcp call", "tool", tool, "bytes", len(text), "ms", time.Since(start).Milliseconds())
	if r.Result.IsError {
		return "", fmt.Errorf("mcp %s: tool error: %.200s", tool, text)
	}
	if text == rateLimitText {
		// 上游限流时以纯文本 200 返回；当作失败处理，绝不能写进缓存
		return "", ErrRateLimited
	}
	if text == noResultText {
		return noResultText, ErrNoResult
	}
	return text, nil
}

func lastSSEData(raw []byte) []byte {
	var last []byte
	sc := bufio.NewScanner(bytes.NewReader(raw))
	sc.Buffer(make([]byte, 0, 1<<20), 8<<20)
	for sc.Scan() {
		if d, ok := bytes.CutPrefix(sc.Bytes(), []byte("data:")); ok {
			last = append([]byte(nil), bytes.TrimSpace(d)...)
		}
	}
	return last
}
