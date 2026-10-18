// metropuzzle 单体服务：API + Agent 生成流水线 + 内嵌前端。
package main

import (
	"bufio"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/agent"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/community"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/httpapi"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/mcp"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/services"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/webui"
)

const version = "0.1.0"

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo})))
	loadDotEnv()
	if err := run(); err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run() error {
	addr := envOr("ADDR", ":8080")
	dataDir := envOr("DATA_DIR", "var")
	uploads := filepath.Join(dataDir, "uploads")
	if err := os.MkdirAll(uploads, 0o755); err != nil {
		return err
	}
	st, err := store.Open(filepath.Join(dataDir, "metropuzzle.db"))
	if err != nil {
		return err
	}
	defer st.Close()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	routes, err := seed.Routes()
	if err != nil {
		return err
	}
	router := geo.NewRouter(routes, st)
	if err := seed.Load(ctx, st, router); err != nil {
		return err
	}

	mc := mcp.New(os.Getenv("MCP_TOKEN"), st)
	lm := llm.New(os.Getenv("LLM_BASE_URL"), os.Getenv("LLM_API_KEY"), os.Getenv("LLM_MODEL"))
	if !mc.Enabled() {
		slog.Warn("MCP_TOKEN 未配置：服务挂载与素材召回只能使用本地缓存")
	}
	if !lm.Enabled() {
		slog.Warn("LLM 未配置：生成流水线的语义阶段使用规则词库与叙事骨架")
	}

	h := httpapi.New(httpapi.Deps{
		Store: st, Community: community.New(st), Services: services.New(mc), Generator: agent.New(st, mc, lm, router),
		Tags: agent.ThemeTags, UploadDir: uploads, LLMEnabled: lm.Enabled(), LLM: lm, MCPEnabled: mc.Enabled(), Version: version, Web: webui.Handler(),
	})
	srv := &http.Server{Addr: addr, Handler: h, ReadHeaderTimeout: 10 * time.Second}
	errc := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", addr, "data", dataDir, "llm", lm.Enabled(), "mcp", mc.Enabled())
		errc <- srv.ListenAndServe()
	}()
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		slog.Info("shutting down")
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(sctx)
	}
	return nil
}

func envOr(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

// loadDotEnv 从当前目录向上查找 .env（最多三层，覆盖 apps/server 下 go run 的场景），不覆盖已有变量。
func loadDotEnv() {
	dir, _ := os.Getwd()
	for range 4 {
		f, err := os.Open(filepath.Join(dir, ".env"))
		if err == nil {
			defer f.Close()
			sc := bufio.NewScanner(f)
			for sc.Scan() {
				line := strings.TrimSpace(sc.Text())
				if line == "" || strings.HasPrefix(line, "#") {
					continue
				}
				k, v, ok := strings.Cut(line, "=")
				if !ok {
					continue
				}
				k = strings.TrimSpace(k)
				if _, set := os.LookupEnv(k); !set {
					os.Setenv(k, strings.Trim(strings.TrimSpace(v), `"'`))
				}
			}
			slog.Info("loaded .env", "path", f.Name())
			return
		}
		dir = filepath.Dir(dir)
	}
}
