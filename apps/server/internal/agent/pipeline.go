package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"math/rand/v2"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/mcp"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// pipeline 是一次生成的上下文：符号求解器管约束，LLM 只管语义，每个阶段都可校验、可重生。
type pipeline struct {
	g       *Generator
	j       *job
	req     model.GenerateRequest
	started time.Time

	keywords []string
	skeleton skeleton
	mood     string
	format   model.Format
	nodes    int

	pois   []model.POI
	scored []scoredPOI
	drafts []*draft
	route  []*scoredPOI
	zones  []string            // 与 route 等长的分区标签（region_unlock）
	facts  map[string][]string // poi id → 笔记正文中抽取的事实句

	evidence map[string]evidence // 证据 key → 证据（含待踩点的，供 A1.3 追溯）
	pool     [][]evidence        // 与 route 等长：每站可出题的可信证据
	corpus   map[string][]string // poi id → 该点位笔记正文
	spoilers map[string]spoiler  // node id → 语义剧透判定（S6）
	rng      *rand.Rand          // 本次生成的采样种子：同一片区两次生成走出不同的题
	seed     uint64

	adv *model.Adventure
}

type scoredPOI struct {
	p       *model.POI
	score   float64
	theme   float64
	mention int
	ranked  bool
	verif   float64
}

func (p *pipeline) emit(stage, status, title, detail string, data any) {
	p.j.emit(model.GenEvent{Stage: stage, Status: status, Title: title, Detail: detail, Data: data})
}

func (p *pipeline) run(ctx context.Context) {
	steps := []struct {
		stage, title string
		fn           func(context.Context) error
	}{
		{"S0", "理解你的主题", p.s0Normalize},
		{"S1", "选择赛制", p.s1Format},
		{"S2", "召回地点", p.s2Recall},
		{"S3", "规划动线", p.s3Route},
		{"S3.5", "AI 看图挖细节", p.s35Mine},
		{"S4", "出题", p.s4Tasks},
		{"S5", "编织叙事", p.s5Narrative},
		{"S6", "质量校验", p.s6Validate},
	}
	for _, s := range steps {
		p.emit(s.stage, "start", s.title, "", nil)
		if err := s.fn(ctx); err != nil {
			slog.Warn("pipeline failed", "stage", s.stage, "err", err)
			p.emit(s.stage, "fail", s.title+"失败", err.Error(), nil)
			p.emit("error", "fail", "这次没能生成", err.Error(), nil)
			return
		}
		if ctx.Err() != nil {
			p.emit("error", "fail", "生成超时", "流水线超过时限，已中止", nil)
			return
		}
	}
	if err := p.g.st.PutAdventure(ctx, p.adv); err != nil {
		p.emit("error", "fail", "保存失败", err.Error(), nil)
		return
	}
	elapsed := time.Since(p.started)
	slog.Info("generation done", "adventure", p.adv.ID, "ms", elapsed.Milliseconds())
	p.emit("done", "done", "契约书已拟好", fmt.Sprintf("用时 %.1f 秒", elapsed.Seconds()),
		map[string]any{"adventure_id": p.adv.ID, "elapsed_ms": elapsed.Milliseconds()})
}

// S0：主题归一。LLM 负责把口语化主题拆成可检索关键词与情绪；规则词库兜底并校验 LLM 输出。
func (p *pipeline) s0Normalize(ctx context.Context) error {
	kws, sk := expandTheme(p.req.Theme)
	p.keywords, p.skeleton = kws, skeletons[sk]
	via := "规则词库"
	if p.g.lm.Enabled() {
		var out struct {
			Keywords []string `json:"keywords"`
			Mood     string   `json:"mood"`
			Skeleton string   `json:"skeleton"`
		}
		err := p.g.lm.ChatJSON(ctx, []llm.Message{
			{Role: "system", Content: "你是城市定向探险的策划助理。把用户的主题拆解为检索关键词。只输出 JSON：" +
				`{"keywords":["2-4字的中文名词，6-10个，覆盖地点类型/氛围/元素"],"mood":"一句话氛围，不超过20字","skeleton":"letter|archive|signal|ledger 四选一：letter=私人信件/文艺漫步，archive=历史建筑档案，signal=现代都市/夜景信号，ledger=市井烟火"}`},
			{Role: "user", Content: fmt.Sprintf("城市：%s；主题：%s；时长：%.1f小时；人数：%d", p.req.City, p.req.Theme, p.req.DurationHours, p.req.TeamSize)},
		}, llm.Options{Temperature: 0}, &out)
		if err != nil {
			p.emit("S0", "warn", "大模型暂不可用，改用规则词库", err.Error(), nil)
		} else {
			via = "大模型 " + p.g.lm.Model()
			for _, k := range out.Keywords {
				if k = strings.TrimSpace(k); k != "" && !slices.Contains(p.keywords, k) {
					p.keywords = append(p.keywords, k)
				}
			}
			p.mood = out.Mood
			if s, ok := skeletons[out.Skeleton]; ok {
				p.skeleton = s
			}
		}
	}
	p.emit("S0", "done", "主题已拆解", fmt.Sprintf("经%s拆出 %d 个检索词：%s；叙事骨架「%s」，你的身份是%s",
		via, len(p.keywords), strings.Join(p.keywords[:min(len(p.keywords), 8)], " · "), p.skeleton.Key, p.skeleton.Role),
		map[string]any{"keywords": p.keywords, "skeleton": p.skeleton.Key, "mood": p.mood})
	return nil
}

// minutesPerNode 每个点位平均占用（步行 + 读故事 + 解题）的分钟数，按节奏调整。
var minutesPerNode = map[string]float64{"relaxed": 32, "normal": 26, "brisk": 21}

// S1：赛制查表（methodology §1.7）。时长与人数决定链式还是区域解锁。
func (p *pipeline) s1Format(ctx context.Context) error {
	n := int(math.Round(p.req.DurationHours * 60 / minutesPerNode[p.req.Pace]))
	p.nodes = min(max(n, 4), 8)
	reason := ""
	if p.req.DurationHours >= 2.5 && p.req.TeamSize >= 2 && p.nodes >= 7 {
		p.format, p.nodes = model.FormatRegionUnlock, 8
		reason = fmt.Sprintf("时长 %.1f 小时、%d 人组队：采用 T2 区域解锁——A/B 两区并行，每区解出 2 题即可开启隐藏区 X，队伍可以分头行动", p.req.DurationHours, p.req.TeamSize)
	} else {
		p.format = model.FormatSequentialChain
		reason = fmt.Sprintf("时长 %.1f 小时：采用 T1 顺序链，%d 个点位单向推进不走回头路，单段步行 ≤ 40 分钟", p.req.DurationHours, p.nodes)
	}
	p.emit("S1", "done", "赛制已选定", reason, map[string]any{"format": p.format, "nodes": p.nodes})
	return nil
}

var poiTag = regexp.MustCompile(`<poi[^>]*>(.*?)</poi>`)

type contentNote struct {
	Title   string `json:"title"`
	Content string `json:"content"`
	PoiList []struct {
		PoiName string `json:"poiName"`
		Name    string `json:"name"`
	} `json:"poiList"`
	ImageList []string `json:"imageList"`
}

type rankItem struct {
	RankingBasicInfo struct {
		Title string `json:"title"`
	} `json:"rankingBasicInfo"`
	RankingItemInfo struct {
		ItemList []struct {
			ItemBasicInfo struct {
				BusinessName string `json:"businessName"`
			} `json:"itemBasicInfo"`
		} `json:"itemList"`
	} `json:"rankingItemInfo"`
}

// S2：三路召回融合——地点库主题匹配、query_content 笔记提及、query_rank 榜单加权，可验证性权重最高。
func (p *pipeline) s2Recall(ctx context.Context) error {
	pois, err := p.g.st.ListPOIs(ctx, p.req.City)
	if err != nil {
		return err
	}
	if len(pois) < 4 {
		return fmt.Errorf("%s 的地点库只有 %d 处，还不够生成一场探险；目前覆盖上海与苏州", p.req.City, len(pois))
	}
	p.pois = pois
	// 指定了片区时如实说明：召回仍面向全城（跨片区借点由 S3 的 2.5km 半径控制），但用户关心的是自己选的片区
	if r := p.req.Region; r != "" {
		inRegion := 0
		for i := range pois {
			if pois[i].Region == r {
				inRegion++
			}
		}
		p.emit("S2", "progress", "检索地点库", fmt.Sprintf("%s 有 %d 处精调点位，周边 2.5 公里内一并纳入候选", r, inRegion), nil)
	} else {
		p.emit("S2", "progress", "检索地点库", fmt.Sprintf("%s 共 %d 处精调点位，覆盖 %d 个片区", p.req.City, len(pois), countRegions(pois)), nil)
	}

	// 笔记召回：查询三元组 = 地名 + 主题 + 内容形态词（content-grounding §3）
	notes := p.recallNotes(ctx)
	ranked := p.recallRank(ctx)

	p.facts = map[string][]string{}
	for i := range pois {
		poi := &pois[i]
		sp := scoredPOI{p: poi}
		sp.theme = themeScore(poi, p.keywords)
		for _, n := range notes {
			if mentions(n, poi.Name) {
				sp.mention++
				if f := extractFact(n.Content, poi.Name); f != "" && len(p.facts[poi.ID]) < 2 {
					p.facts[poi.ID] = append(p.facts[poi.ID], f)
				}
			}
		}
		for _, r := range ranked {
			if strings.Contains(r, poi.Name) || strings.Contains(poi.Name, r) {
				sp.ranked = true
				break
			}
		}
		answerable := 0
		for _, f := range poi.VerifiableFeatures {
			if f.Value != "" {
				answerable++
			}
		}
		sp.verif = math.Min(float64(answerable)/3, 1)
		mention := math.Min(float64(sp.mention)/3, 1)
		rank := 0.0
		if sp.ranked {
			rank = 1
		}
		// w = .25 主题 + .20 笔记热度 + .30 可验证性 + .20 榜单；公共区域与可答特征是硬门槛
		sp.score = .25*sp.theme + .20*mention + .30*sp.verif + .20*rank
		if !poi.Public || answerable == 0 {
			sp.score = 0
		}
		if poi.HasTicket {
			sp.score *= 0.6 // 收费点位降权但不排除：门票正是转化触点
		}
		if sp.score > 0 {
			sp.score += 0.06 * p.rng.Float64() // 采样扰动：分数相近的点位轮流入选
		}
		p.scored = append(p.scored, sp)
	}
	slices.SortFunc(p.scored, func(a, b scoredPOI) int { return cmpFloat(b.score, a.score) })
	var top []string
	for _, s := range p.scored[:min(5, len(p.scored))] {
		top = append(top, fmt.Sprintf("%s %.2f", s.p.Name, s.score))
	}
	p.emit("S2", "done", "候选点位已排序", "融合打分前五："+strings.Join(top, "；"), map[string]any{"candidates": len(p.scored)})
	return nil
}

func (p *pipeline) recallNotes(ctx context.Context) []contentNote {
	// 长句 query 常常"查询无结果"：从具体到宽泛逐级放宽，取第一个有结果的
	queries := []string{fmt.Sprintf("%s %s citywalk", p.req.City, p.req.Theme)}
	for _, k := range p.keywords[:min(2, len(p.keywords))] {
		queries = append(queries, fmt.Sprintf("%s %s 打卡", p.req.City, k))
	}
	queries = append(queries, p.req.City+" citywalk 街景")
	var r mcp.Result
	var err error
	var q string
	for _, q = range queries {
		if r, err = p.g.mc.Call(ctx, "query_content", map[string]any{"query": q, "size": 10}, 6*time.Hour); err == nil {
			break
		}
	}
	if err != nil {
		p.emit("S2", "warn", "笔记召回失败，仅用地点库", err.Error(), nil)
		return nil
	}
	var notes []contentNote
	if err := json.Unmarshal([]byte(r.Text), &notes); err != nil {
		p.emit("S2", "warn", "笔记格式异常，仅用地点库", err.Error(), nil)
		return nil
	}
	raw := 0
	for i := range notes {
		raw += len(notes[i].Content)
		// <poi> 标签内含几百字节 base64 跳转链接，只保留标签内的地名
		notes[i].Content = poiTag.ReplaceAllString(notes[i].Content, "$1")
	}
	stripped := 0
	for _, n := range notes {
		stripped += len(n.Content)
	}
	p.emit("S2", "progress", "携程笔记召回",
		fmt.Sprintf("query_content「%s」返回 %d 篇笔记，剥离 <poi> 标签 %.1f KB → %.1f KB（%s）", q, len(notes), float64(raw)/1024, float64(stripped)/1024, sourceLabel(r.Source)),
		map[string]any{"notes": len(notes)})
	return notes
}

func (p *pipeline) recallRank(ctx context.Context) []string {
	var items []rankItem
	src, err := p.g.mc.CallJSON(ctx, "query_rank", map[string]any{"city": p.req.City, "chartType": "景点", "size": 20}, 24*time.Hour, &items)
	if err != nil {
		p.emit("S2", "warn", "榜单召回失败", err.Error(), nil)
		return nil
	}
	var names []string
	for _, it := range items {
		for _, x := range it.RankingItemInfo.ItemList {
			if n := x.ItemBasicInfo.BusinessName; n != "" {
				names = append(names, n)
			}
		}
	}
	p.emit("S2", "progress", "携程榜单加权", fmt.Sprintf("query_rank 景点榜 %d 个榜单、%d 个上榜点位（%s）", len(items), len(names), sourceLabel(src)), nil)
	return names
}

func sourceLabel(src string) string {
	switch src {
	case "live":
		return "实时"
	case "cache":
		return "缓存命中"
	case "stale":
		return "上游不可用，使用过期缓存"
	}
	return src
}

func themeScore(p *model.POI, kws []string) float64 {
	if len(kws) == 0 {
		return 0
	}
	text := strings.Join(p.Tags, " ") + " " + p.Introduction + " " + p.LandmarkFeature + " " + p.Region
	hit := 0
	for _, k := range kws {
		if strings.Contains(text, k) {
			hit++
		}
	}
	return math.Min(float64(hit)/3, 1)
}

func mentions(n contentNote, name string) bool {
	core := model.CoreName(name)
	if strings.Contains(n.Title, core) || strings.Contains(n.Content, core) {
		return true
	}
	for _, x := range n.PoiList {
		if strings.Contains(x.PoiName+x.Name, core) {
			return true
		}
	}
	return false
}

// extractFact 从笔记正文中取包含地名的一句话，作为叙事的真实素材（只作依据，不原文下发）。
func extractFact(content, name string) string {
	core := model.CoreName(name)
	for _, s := range strings.FieldsFunc(content, func(r rune) bool { return strings.ContainsRune("。！？\n!?", r) }) {
		if strings.Contains(s, core) {
			if r := []rune(strings.TrimSpace(s)); len(r) >= 10 && len(r) <= 80 {
				return string(r)
			}
		}
	}
	return ""
}

func countRegions(pois []model.POI) int {
	m := map[string]bool{}
	for _, p := range pois {
		m[p.Region] = true
	}
	return len(m)
}

func firstNonEmpty(xs ...string) string {
	for _, x := range xs {
		if x != "" {
			return x
		}
	}
	return ""
}

func cmpFloat(a, b float64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}
