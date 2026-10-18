// genbench 在精调点位库上测评出题流水线：视觉挖掘召回、云玩家攻破率、平均打回轮数。
// 跑完的看图结果写进与服务同一个 SQLite 缓存，部署前跑一次即可让现场生成直接命中。
package main

import (
	"bufio"
	"context"
	"flag"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"strings"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/agent"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/mcp"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

func main() {
	data := flag.String("data", envOr("DATA_DIR", "var"), "数据目录（与服务的 DATA_DIR 一致才能预热同一份缓存）")
	city := flag.String("city", "", "只测这个城市，空为全部")
	limit := flag.Int("n", 0, "最多测几个点位，0 为全部")
	par := flag.Int("p", 6, "点位并发数")
	flag.Parse()
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelWarn})))
	loadDotEnv()
	if err := run(*data, *city, *limit, *par); err != nil {
		slog.Error("genbench", "err", err)
		os.Exit(1)
	}
}

func run(data, city string, limit, par int) error {
	if err := os.MkdirAll(data, 0o755); err != nil {
		return err
	}
	st, err := store.Open(filepath.Join(data, "metropuzzle.db"))
	if err != nil {
		return err
	}
	defer st.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	routes, err := seed.Routes()
	if err != nil {
		return err
	}
	rt := geo.NewRouter(routes, st)
	if err := seed.Load(ctx, st, rt); err != nil {
		return err
	}
	lm := llm.New(os.Getenv("LLM_BASE_URL"), os.Getenv("LLM_API_KEY"), os.Getenv("LLM_MODEL"))
	if !lm.Enabled() {
		slog.Warn("LLM 未配置：只能测模板题，视觉挖掘与云玩家都不会运行")
	}
	var pois []model.POI
	if city != "" {
		pois, err = st.ListPOIs(ctx, city)
	} else {
		pois, err = st.ListAllPOIs(ctx)
	}
	if err != nil {
		return err
	}
	if limit > 0 {
		pois = pois[:min(limit, len(pois))]
	}
	g := agent.New(st, mcp.New(os.Getenv("MCP_TOKEN"), st), lm, rt)
	g.Bench(ctx, pois, par, os.Stdout)
	return nil
}

func envOr(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

// loadDotEnv 与服务同口径：从当前目录向上找 .env，不覆盖已有变量。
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
				if k, v, ok := strings.Cut(line, "="); ok {
					if k = strings.TrimSpace(k); os.Getenv(k) == "" {
						os.Setenv(k, strings.Trim(strings.TrimSpace(v), `"'`))
					}
				}
			}
			return
		}
		dir = filepath.Dir(dir)
	}
}
