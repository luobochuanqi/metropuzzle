package agent

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	mrand "math/rand/v2"
	"strings"
	"sync"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/mcp"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// Generator 管理生成任务：每个任务一条事件日志，订阅者先重放再追新，断线重连不丢阶段。
type Generator struct {
	st *store.Store
	mc *mcp.Client
	lm *llm.Client
	rt *geo.Router
	// sem 本进程所有出题 / 看图 / 攻击调用的并发上限，保护上游配额
	sem chan struct{}

	mu   sync.Mutex
	jobs map[string]*job
}

type job struct {
	mu      sync.Mutex
	events  []model.GenEvent
	done    bool
	notify  chan struct{} // 每次追加事件时关闭并替换，唤醒全部订阅者
	created time.Time
}

// jobTTL 任务事件保留时长；生成结果已落库，事件日志只服务于演出页。
const jobTTL = time.Hour

// pipelineTimeout 整条流水线的硬上限，超时按失败收尾而不是悬挂。
const pipelineTimeout = 150 * time.Second

func New(st *store.Store, mc *mcp.Client, lm *llm.Client, rt *geo.Router) *Generator {
	return &Generator{st: st, mc: mc, lm: lm, rt: rt, sem: make(chan struct{}, llmParallel), jobs: map[string]*job{}}
}

// llmParallel 大模型调用并发上限：一条 8 站路线的出题 + 攻击能一轮并行跑完。
const llmParallel = 12

// ask 受并发上限与单次超时约束的 JSON 调用。
func (g *Generator) ask(ctx context.Context, timeout time.Duration, msgs []llm.Message, opt llm.Options, dst any) error {
	select {
	case g.sem <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	defer func() { <-g.sem }()
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	return g.lm.ChatJSON(ctx, msgs, opt, dst)
}

func (g *Generator) Start(req model.GenerateRequest) (string, error) {
	if err := validate(&req); err != nil {
		return "", err
	}
	b := make([]byte, 6)
	rand.Read(b)
	id := "j" + hex.EncodeToString(b)
	j := &job{notify: make(chan struct{}), created: time.Now()}
	g.mu.Lock()
	for k, old := range g.jobs {
		if time.Since(old.created) > jobTTL {
			delete(g.jobs, k)
		}
	}
	g.jobs[id] = j
	g.mu.Unlock()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), pipelineTimeout)
		defer cancel()
		defer func() {
			if r := recover(); r != nil {
				slog.Error("pipeline panic", "job", id, "panic", r)
				j.emit(model.GenEvent{Stage: "error", Status: "fail", Title: "生成中断", Detail: "流水线内部错误，已记录日志"})
				j.finish()
			}
		}()
		seed := mrand.Uint64()
		p := &pipeline{g: g, j: j, req: req, started: time.Now(), seed: seed, rng: mrand.New(mrand.NewPCG(seed, seed>>1))}
		p.run(ctx)
		j.finish()
	}()
	slog.Info("generation started", "job", id, "city", req.City, "theme", req.Theme)
	return id, nil
}

func validate(r *model.GenerateRequest) error {
	r.City = strings.TrimSuffix(strings.TrimSpace(r.City), "市")
	if r.City == "" {
		r.City = "上海"
	}
	r.Theme = strings.TrimSpace(r.Theme)
	if r.Theme == "" {
		return errors.New("请写下你想要的探险主题")
	}
	if len([]rune(r.Theme)) > 40 {
		return errors.New("主题请控制在 40 字以内")
	}
	if r.DurationHours <= 0 {
		r.DurationHours = 2
	}
	r.DurationHours = min(max(r.DurationHours, 1), 5)
	r.TeamSize = min(max(r.TeamSize, 1), 8)
	switch r.Pace {
	case "relaxed", "normal", "brisk":
	default:
		r.Pace = "normal"
	}
	return nil
}

func (g *Generator) Subscribe(ctx context.Context, id string) (<-chan model.GenEvent, error) {
	g.mu.Lock()
	j, ok := g.jobs[id]
	g.mu.Unlock()
	if !ok {
		return nil, errors.New("生成任务不存在或已过期")
	}
	ch := make(chan model.GenEvent, 16)
	go func() {
		defer close(ch)
		next := 0
		for {
			j.mu.Lock()
			batch := append([]model.GenEvent(nil), j.events[next:]...)
			done, wait := j.done, j.notify
			j.mu.Unlock()
			for _, e := range batch {
				select {
				case ch <- e:
				case <-ctx.Done():
					return
				}
			}
			next += len(batch)
			if done && len(batch) == 0 {
				return
			}
			if done {
				continue
			}
			select {
			case <-wait:
			case <-ctx.Done():
				return
			}
		}
	}()
	return ch, nil
}

func (j *job) emit(e model.GenEvent) {
	j.mu.Lock()
	defer j.mu.Unlock()
	e.Seq = len(j.events) + 1
	e.At = time.Now()
	j.events = append(j.events, e)
	close(j.notify)
	j.notify = make(chan struct{})
}

func (j *job) finish() {
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.done {
		return
	}
	j.done = true
	close(j.notify)
	j.notify = make(chan struct{})
}
