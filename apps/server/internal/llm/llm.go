// Package llm 是 OpenAI 兼容协议的最小 Chat 客户端；未配置 key 时 Enabled()=false，由调用方走模板兜底。
package llm

import (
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

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
	// Images 图片 URL 或 data URI；非空时按 OpenAI 多模态格式把 content 序列化为分段数组
	Images []string `json:"-"`
}

func (m Message) MarshalJSON() ([]byte, error) {
	if len(m.Images) == 0 {
		type plain Message
		return json.Marshal(plain(m))
	}
	parts := []map[string]any{{"type": "text", "text": m.Content}}
	for _, u := range m.Images {
		parts = append(parts, map[string]any{"type": "image_url", "image_url": map[string]string{"url": u}})
	}
	return json.Marshal(map[string]any{"role": m.Role, "content": parts})
}

type Options struct {
	JSON        bool
	Temperature float64
	MaxTokens   int
	// NoThink 关闭推理模式（DeepSeek 扩展字段）：抽取 / 判定类短输出不需要长思考，延迟从 ~25s 降到 ~2s
	NoThink bool
}

type Client struct {
	baseURL, apiKey, model string
	http                   *http.Client
}

func New(baseURL, apiKey, model string) *Client {
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		apiKey:  strings.TrimSpace(apiKey),
		model:   strings.TrimSpace(model),
		http:    &http.Client{Timeout: 60 * time.Second},
	}
}

func (c *Client) Enabled() bool {
	return c != nil && c.apiKey != "" && c.baseURL != "" && c.model != ""
}

func (c *Client) Model() string { return c.model }

func (c *Client) Chat(ctx context.Context, msgs []Message, opt Options) (string, error) {
	if !c.Enabled() {
		return "", errors.New("llm: not configured")
	}
	body := map[string]any{"model": c.model, "messages": msgs, "temperature": opt.Temperature}
	if opt.MaxTokens > 0 {
		body["max_tokens"] = opt.MaxTokens
	}
	if opt.JSON {
		body["response_format"] = map[string]string{"type": "json_object"}
	}
	if opt.NoThink {
		body["thinking"] = map[string]string{"type": "disabled"}
	}
	b, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/chat/completions", bytes.NewReader(b))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	start := time.Now()
	resp, err := c.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("llm: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("llm: http %d: %.300s", resp.StatusCode, raw)
	}
	var r struct {
		Choices []struct {
			Message Message `json:"message"`
		} `json:"choices"`
		Usage struct {
			Prompt     int `json:"prompt_tokens"`
			Completion int `json:"completion_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return "", fmt.Errorf("llm: decode: %w", err)
	}
	if len(r.Choices) == 0 {
		return "", errors.New("llm: empty choices")
	}
	slog.Info("llm chat", "model", c.model, "ms", time.Since(start).Milliseconds(), "in", r.Usage.Prompt, "out", r.Usage.Completion)
	return r.Choices[0].Message.Content, nil
}

// ChatJSON 请求 JSON 输出并解码；容忍模型把 JSON 包在 ``` 代码块里。
func (c *Client) ChatJSON(ctx context.Context, msgs []Message, opt Options, dst any) error {
	opt.JSON = true
	text, err := c.Chat(ctx, msgs, opt)
	if err != nil {
		return err
	}
	text = strings.TrimSpace(text)
	text = strings.TrimPrefix(text, "```json")
	text = strings.TrimPrefix(text, "```")
	text = strings.TrimSuffix(text, "```")
	if err := json.Unmarshal([]byte(strings.TrimSpace(text)), dst); err != nil {
		return fmt.Errorf("llm: json: %w: %.200s", err, text)
	}
	return nil
}
