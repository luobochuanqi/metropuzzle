package agent

import (
	"context"
	"fmt"
	"io"
	"math/rand/v2"
	"slices"
	"strings"
	"sync"
	"text/tabwriter"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// BenchRow 基准集上单个精调点位的测评结果。
type BenchRow struct {
	POI                       string
	Images, Details           int
	Trusted, Pending          int
	Features, Hit, HitTrusted int // 精调特征数；被任一张图挖到 / 被交叉印证细节挖到的个数
	TplPuzzles, TplBroken     int // 模板题被云玩家攻破数
	Pattern, Evidence         string
	Rounds, Breaks            int
	Final                     string // held / broken / offline / error / skip
	Sample                    string // 最终题面 / 答案 / 揭晓，供人工抽查
}

// Bench 在精调点位库上跑一遍：视觉挖掘（顺带把结果写进缓存，供生成时直接命中）、
// 对精调特征的召回、模板题与大模型题的云玩家攻破率、平均打回轮数。
func (g *Generator) Bench(ctx context.Context, pois []model.POI, parallel int, w io.Writer) []BenchRow {
	rows := make([]BenchRow, len(pois))
	sem := make(chan struct{}, max(parallel, 1))
	var wg sync.WaitGroup
	var mu sync.Mutex
	done := 0
	for i := range pois {
		wg.Go(func() {
			sem <- struct{}{}
			defer func() { <-sem }()
			rows[i] = g.benchPOI(ctx, &pois[i], uint64(i))
			mu.Lock()
			done++
			fmt.Fprintf(w, "[%d/%d] %s：%d 图 %d 细节，印证 %d，召回 %d/%d，模板题攻破 %d/%d，大模型题 %s %s（%d 轮）\n",
				done, len(pois), rows[i].POI, rows[i].Images, rows[i].Details, rows[i].Trusted, rows[i].Hit, rows[i].Features,
				rows[i].TplBroken, rows[i].TplPuzzles, rows[i].Pattern, rows[i].Final, rows[i].Rounds)
			mu.Unlock()
		})
	}
	wg.Wait()
	printBench(w, rows)
	fmt.Fprintln(w, "\n样题（人工抽查）")
	for _, r := range rows {
		if r.Sample != "" {
			fmt.Fprintf(w, "- %s｜%s\n", r.POI, r.Sample)
		}
	}
	return rows
}

func (g *Generator) benchPOI(ctx context.Context, poi *model.POI, seed uint64) BenchRow {
	r := BenchRow{POI: poi.Name}
	m := g.minePOI(ctx, poi)
	r.Images, r.Details, r.Trusted, r.Pending = m.Images, m.Raw, len(m.Trusted), len(m.Pending)
	all := append(slices.Clone(m.Trusted), m.Pending...)
	p := &pipeline{
		g: g, j: &job{notify: make(chan struct{})}, started: time.Now(), seed: seed, rng: rand.New(rand.NewPCG(seed, 7)),
		req:      model.GenerateRequest{City: poi.City, Theme: "城市细节", TeamSize: 2, DurationHours: 2},
		skeleton: skeletons["archive"], route: []*scoredPOI{{p: poi}, {p: poi}},
		facts: map[string][]string{}, corpus: map[string][]string{poi.ID: m.Notes},
		pool: [][]evidence{slices.Clone(m.Trusted), nil},
	}
	for _, f := range poi.VerifiableFeatures {
		if f.Value == "" || f.Kind == "camera" || f.Kind == "sound" {
			continue
		}
		r.Features++
		// 召回口径：答案一致，或精调答案（非数字、≥2 字）出现在挖出的细节描述里——找到了同一处细节即算
		match := func(e evidence) bool {
			if canon(e.Value) == canon(f.Value) {
				return true
			}
			return !isNumber(f.Value) && len([]rune(f.Value)) >= 2 && strings.Contains(e.Desc+e.Value, f.Value)
		}
		if slices.ContainsFunc(all, match) {
			r.Hit++
		}
		if slices.ContainsFunc(m.Trusted, match) {
			r.HitTrusted++
		}
		p.pool[0] = append(p.pool[0], evidence{Key: f.Key, detail: detail{Desc: f.Desc, Kind: f.Kind, Value: f.Value}, Source: "curated"})
	}
	// 基线：现有模板题（每条精调特征取第一种题型）交给云玩家
	var tpl *draft
	for _, f := range poi.VerifiableFeatures {
		opts := optionsFor(&model.POI{VerifiableFeatures: []model.Feature{f}}, 1)
		if len(opts) == 0 || opts[0].mode == model.ModePhotoReplicate || opts[0].mode == model.ModeExperience {
			continue
		}
		d := buildDraft(p.route[0], opts[0], nil, 0)
		if tpl == nil {
			tpl = d
		}
		r.TplPuzzles++
		if v, _ := p.cloudAttack(ctx, 0, d.task); v == "broken" {
			r.TplBroken++
		}
	}
	r.Final = "skip"
	if tpl == nil || !g.lm.Enabled() {
		return r
	}
	p.drafts = []*draft{tpl, tpl}
	pat := p.samplePattern(0, []model.TaskMode{tpl.task.Mode, ""}, map[string]int{})
	if pat == nil {
		return r
	}
	p.authorNode(ctx, 0, pat)
	d := p.drafts[0]
	r.Pattern, r.Rounds, r.Breaks, r.Final = pat.Key, d.rounds, d.breaks, d.cloud
	if d.pattern == "" {
		r.Pattern += "→模板"
	}
	if e, ok := p.evidenceOf(d); ok {
		r.Evidence = e.Source
	}
	r.Sample = fmt.Sprintf("题：%s｜答：%s｜揭晓：%s", d.task.Prompt, d.task.Answer.Value, d.task.Reveal)
	return r
}

// evidenceOf 草稿的答案出自哪条证据（基准里没有 p.evidence，直接在池里找）。
func (p *pipeline) evidenceOf(d *draft) (evidence, bool) {
	i := slices.IndexFunc(p.pool[0], func(e evidence) bool { return e.Key == d.task.Verify.FeatureRef })
	if i < 0 {
		return evidence{}, false
	}
	return p.pool[0][i], true
}

func printBench(w io.Writer, rows []BenchRow) {
	tw := tabwriter.NewWriter(w, 0, 0, 2, ' ', 0)
	fmt.Fprintln(tw, "点位\t图\t细节\t印证\t待踩点\t召回(任一/印证)\t模板题攻破\t大模型题模式\t证据\t攻破\t重出轮\t结论")
	var s BenchRow
	llm, llmFirstBroken, llmFinalBroken, offline := 0, 0, 0, 0
	for _, r := range rows {
		fmt.Fprintf(tw, "%s\t%d\t%d\t%d\t%d\t%d/%d/%d\t%d/%d\t%s\t%s\t%d\t%d\t%s\n", r.POI, r.Images, r.Details, r.Trusted, r.Pending,
			r.Hit, r.HitTrusted, r.Features, r.TplBroken, r.TplPuzzles, r.Pattern, r.Evidence, r.Breaks, r.Rounds, r.Final)
		s.Images += r.Images
		s.Details += r.Details
		s.Trusted += r.Trusted
		s.Pending += r.Pending
		s.Features += r.Features
		s.Hit += r.Hit
		s.HitTrusted += r.HitTrusted
		s.TplPuzzles += r.TplPuzzles
		s.TplBroken += r.TplBroken
		if r.Final != "skip" {
			llm++
			s.Rounds += r.Rounds
			if r.Breaks > 0 {
				llmFirstBroken++
			}
			switch r.Final {
			case "broken":
				llmFinalBroken++
			case "offline":
				offline++
			}
		}
	}
	tw.Flush()
	pct := func(a, b int) string {
		if b == 0 {
			return "-"
		}
		return fmt.Sprintf("%.0f%%", float64(a)/float64(b)*100)
	}
	var b strings.Builder
	fmt.Fprintf(&b, "\n汇总（%d 个精调点位）\n", len(rows))
	fmt.Fprintf(&b, "  视觉挖掘：%d 张图 → %d 条细节；%d 条经 ≥2 张独立照片印证，%d 条待踩点（印证率 %s）\n",
		s.Images, s.Details, s.Trusted, s.Pending, pct(s.Trusted, s.Trusted+s.Pending))
	fmt.Fprintf(&b, "  对精调特征的召回：任一照片 %d/%d = %s；交叉印证后 %d/%d = %s\n",
		s.Hit, s.Features, pct(s.Hit, s.Features), s.HitTrusted, s.Features, pct(s.HitTrusted, s.Features))
	fmt.Fprintf(&b, "  云玩家攻破率（旧模板题）：%d/%d = %s\n", s.TplBroken, s.TplPuzzles, pct(s.TplBroken, s.TplPuzzles))
	if llm > 0 {
		fmt.Fprintf(&b, "  云玩家攻破率（大模型题首轮）：%d/%d = %s；打回重出后仍被攻破 %d，退回机位复刻 %d\n",
			llmFirstBroken, llm, pct(llmFirstBroken, llm), llmFinalBroken, offline)
		fmt.Fprintf(&b, "  平均打回重出轮数：%.2f\n", float64(s.Rounds)/float64(llm))
	}
	io.WriteString(w, b.String())
}
