package agent

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// 故事长度区间（methodology A3.1）。
const (
	storyMin = 150
	storyMax = 250
)

var ordinals = []string{"一", "二", "三", "四", "五", "六", "七", "八", "九", "十"}

// atmosphere 模板叙事补足长度用的环境句，按片区语境中性书写，不点名任何地标。
var atmosphere = []string{
	"路边的人来来往往，没人注意到你在找什么。",
	"风从街口灌进来，带着一点潮气，这座城在下午总是这个味道。",
	"别急着低头看手机，先把四周看一圈，答案往往在视线的高处。",
	"这一带的门牌、栏杆和窗框，都比它们看上去要老。",
	"有人在这里等人，有人在这里拍照，只有你在找一个记号。",
	"把脚步放慢一点，城市会把细节留给愿意停下来的人。",
}

type narrative struct {
	Title     string
	Subtitle  string
	Worldview string
	Phrase    string
	Stories   []string
	Titles    []string
}

// S5：叙事编织。骨架 + 槽位保证结构完整；LLM 可用时改写标题、故事与终局口令，再逐条过约束。
func (p *pipeline) s5Narrative(ctx context.Context) error {
	n := len(p.drafts)
	nv := p.templateNarrative()
	via := "叙事骨架填槽"
	if p.g.lm.Enabled() {
		if lv, err := p.llmNarrative(ctx, nv); err != nil {
			p.emit("S5", "warn", "大模型叙事失败，使用骨架填槽", err.Error(), nil)
		} else {
			nv, via = lv, "大模型 "+p.g.lm.Model()
		}
	}
	for i, d := range p.drafts {
		d.story = nv.Stories[i]
		d.title = nv.Titles[i]
	}
	p.assemble(nv)
	p.emit("S5", "done", "世界观已写好", fmt.Sprintf("经%s：《%s》——你是%s；%d 段点位故事、终局口令 %d 字", via, nv.Title, p.skeleton.Role, n, len([]rune(nv.Phrase))),
		map[string]any{"title": nv.Title, "worldview": nv.Worldview})
	return nil
}

func (p *pipeline) anchorRegion() string {
	return strings.Split(p.route[0].p.Region, "·")[0]
}

func (p *pipeline) templateNarrative() narrative {
	n := len(p.drafts)
	region := p.anchorRegion()
	sk := p.skeleton
	nv := narrative{
		Worldview: fmt.Sprintf(sk.Opening, p.req.City, region, p.req.Theme, n) + p.rulesText(),
		Phrase:    pickPhrase(sk, n-1, p.req.Theme),
	}
	switch sk.Key {
	case "archive":
		nv.Title = region + "档案残页"
	case "signal":
		nv.Title = region + "上空的信号"
	case "ledger":
		nv.Title = region + "人情账"
	default:
		nv.Title = "寄往" + region + "的信"
	}
	nv.Subtitle = fmt.Sprintf("%s · %d 处记号", p.req.Theme, n)
	for i, d := range p.drafts {
		nv.Stories = append(nv.Stories, p.templateStory(i, d))
		title := d.title
		if i == len(p.drafts)-1 {
			title = "最后一处"
		}
		nv.Titles = append(nv.Titles, title)
	}
	return nv
}

// rulesText 序章结尾的玩法说明，必须与赛制一致，不能让区域解锁的玩家以为要按顺序走。
func (p *pipeline) rulesText() string {
	if p.zones != nil {
		return "规则：A、B 两区开局就开放，可以分头去；两区合计解出 4 处，隐藏区 X 才会出现。每处给你一个字，最后在终点拼出口令。"
	}
	return "规则：按顺序走，解开一处才会出现下一处。每处给你一个字，最后在终点拼出口令。"
}

func pickPhrase(sk skeleton, n int, seed string) string {
	cands := sk.Phrases[n]
	if len(cands) == 0 {
		return ""
	}
	h := 0
	for _, r := range seed {
		h += int(r)
	}
	return cands[h%len(cands)]
}

func (p *pipeline) templateStory(i int, d *draft) string {
	sk := p.skeleton
	poi := d.sp.p
	answer := d.task.Answer.Value
	var b strings.Builder
	if i > 0 {
		prev := p.route[i-1].p
		m := geo.WalkMeters(prev.Lng, prev.Lat, poi.Lng, poi.Lat)
		b.WriteString(fmt.Sprintf("从上一处过来，大概走了 %d 分钟。", geo.WalkMinutes(m)))
	}
	lead := sk.NodeLead[i%len(sk.NodeLead)]
	if strings.Contains(lead, "%[1]s") {
		lead = fmt.Sprintf(lead, ordinals[min(i, len(ordinals)-1)])
	}
	b.WriteString(lead)
	if s := safeSentences(poi.LandmarkFeature, poi.Name, answer); s != "" {
		b.WriteString("记号旁画着：" + s)
	}
	// 地点简介是真实素材，但常含地名和答案：逐句过滤后才进故事
	b.WriteString(safeSentences(poi.Introduction, poi.Name, answer))
	story := b.String()
	for k := 0; len([]rune(story)) < storyMin && k < len(atmosphere); k++ {
		story += atmosphere[(i+k)%len(atmosphere)]
	}
	tail := "这是最后一处。"
	if i < len(p.drafts)-1 {
		tail = sk.Bridge[i%len(sk.Bridge)]
	}
	return fitLength(story, storyMax-len([]rune(tail))) + tail
}

// safeSentences 只保留既不点名、也不泄露答案的句子。
func safeSentences(text, name, answer string) string {
	core := model.CoreName(name)
	var b strings.Builder
	for _, s := range splitSentences(text) {
		if strings.Contains(s, core) || strings.Contains(s, name) || leaks(s, answer) {
			continue
		}
		b.WriteString(s)
	}
	return b.String()
}

func leaks(s, answer string) bool {
	return len([]rune(answer)) >= 1 && answer != "done" && strings.Contains(s, answer)
}

// splitSentences 按中文句末标点切句，保留标点。
func splitSentences(text string) []string {
	var out []string
	start := 0
	for i, r := range text {
		if strings.ContainsRune("。！？；", r) {
			end := i + len(string(r))
			if s := strings.TrimSpace(text[start:end]); s != "" {
				out = append(out, s)
			}
			start = end
		}
	}
	if s := strings.TrimSpace(text[start:]); s != "" {
		out = append(out, ensurePeriod(s))
	}
	return out
}

const narrativeSystem = "你是城市定向探险的编剧。写作要求：中文；具体、有画面、有悬念；第二人称；" +
	"禁止空泛形容词与 AI 腔（不要用：仿佛、不禁、璀璨、宛如、见证、承载、交织）；" +
	"任何标题和正文里都不得出现地点的真实名称，也不得写出题目答案（玩家要到现场才知道）。只输出 JSON。"

// llmNarrative 序章一次调用、各点位故事并行调用：总耗时≈最慢的一次，单条失败只回退该条模板。
func (p *pipeline) llmNarrative(ctx context.Context, tpl narrative) (narrative, error) {
	cctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	n := len(p.drafts)
	allNames := p.routeNames()
	var route strings.Builder
	for i, d := range p.drafts {
		fmt.Fprintf(&route, "%d. %s（%s）\n", i+1, d.sp.p.LandmarkFeature, d.sp.p.Region)
	}

	type metaOut struct {
		Title, Subtitle, Worldview, Phrase string
	}
	type nodeOut struct {
		Title string `json:"title"`
		Story string `json:"story"`
	}
	var meta metaOut
	var metaErr error
	nodes := make([]nodeOut, n)
	nodeErr := make([]error, n)
	var wg sync.WaitGroup
	wg.Go(func() {
		user := fmt.Sprintf(`城市：%s；主题：%s；玩家身份：%s。路线（按顺序，括号内为片区）：
%s参考序章（可重写，保留身份设定与"%d 处记号"）：%s
输出 JSON：{"title":"活动名 4-10 字","subtitle":"副标题不超过 20 字","worldview":"序章 200-300 字，只写悬念与身份，不要写玩法规则","phrase":"终局口令：恰好 %d 个汉字、不含标点、与主题呼应的短句"}`,
			p.req.City, p.req.Theme, p.skeleton.Role, route.String(), n, strings.TrimSuffix(tpl.Worldview, p.rulesText()), n-1)
		metaErr = p.g.lm.ChatJSON(cctx, []llm.Message{{Role: "system", Content: narrativeSystem}, {Role: "user", Content: user}},
			llm.Options{Temperature: 0.8, MaxTokens: 2500}, &meta)
	})
	for i, d := range p.drafts {
		wg.Go(func() {
			task := "本站任务：" + d.task.Prompt
			if i == n-1 {
				task = "这是终点：不出新题，故事要把玩家引向用一路收集的字拼出终局口令。"
			}
			facts := strings.Join(p.facts[d.sp.p.ID], "；")
			user := fmt.Sprintf(`主题：%s；玩家身份：%s；这是第 %d/%d 站。
地点（仅供你理解，禁止写出名称）：%s；片区：%s；外观：%s；简介：%s；旅行笔记摘录：%s
%s
参考写法（可完全重写）：%s
输出 JSON：{"title":"线索标题 4-10 字，不点名","story":"150-220 字，第二人称，写到场后看到的具体画面，结尾自然引出本站任务"}`,
				p.req.Theme, p.skeleton.Role, i+1, n, d.sp.p.Name, d.sp.p.Region, d.sp.p.LandmarkFeature, d.sp.p.Introduction, facts, task, tpl.Stories[i])
			nodeErr[i] = p.g.lm.ChatJSON(cctx, []llm.Message{{Role: "system", Content: narrativeSystem}, {Role: "user", Content: user}},
				llm.Options{Temperature: 0.85, MaxTokens: 1600}, &nodes[i])
		})
	}
	wg.Wait()

	nv := tpl
	if metaErr == nil {
		if t := strings.TrimSpace(meta.Title); t != "" && !containsAny(t, allNames) && len([]rune(t)) <= 12 {
			nv.Title = t
		}
		if s := strings.TrimSpace(meta.Subtitle); s != "" && len([]rune(s)) <= 24 {
			nv.Subtitle = s
		}
		if w := strings.TrimSpace(meta.Worldview); len([]rune(w)) >= 150 && !containsAny(w, allNames) {
			nv.Worldview = w + p.rulesText()
		}
		if ph := []rune(strings.TrimSpace(meta.Phrase)); len(ph) == n-1 && allHan(ph) {
			nv.Phrase = string(ph)
		}
	}
	rejected, failed := 0, 0
	for i, d := range p.drafts {
		if nodeErr[i] != nil {
			slog.Warn("llm node story failed", "node", i+1, "err", nodeErr[i])
			failed++
			continue
		}
		answer := d.task.Answer.Value
		if t := strings.TrimSpace(nodes[i].Title); t != "" && !containsAny(t, allNames) && !leaks(t, answer) && len([]rune(t)) <= 12 {
			nv.Titles[i] = t
		}
		s := strings.TrimSpace(nodes[i].Story)
		if len([]rune(s)) >= storyMin-20 && !containsAny(s, allNames) && (i == n-1 || !leaks(s, answer)) {
			nv.Stories[i] = fitLength(s, storyMax)
		} else {
			rejected++
		}
	}
	if metaErr != nil && failed == n {
		return tpl, metaErr
	}
	if rejected+failed > 0 || metaErr != nil {
		p.emit("S5", "warn", "部分文本回退骨架", fmt.Sprintf("%d 段故事未过约束（点名/泄露答案/长度）、%d 段调用失败，已用骨架文本替代", rejected, failed), nil)
	}
	return nv, nil
}

func (p *pipeline) routeNames() []string {
	var xs []string
	for _, s := range p.route {
		xs = append(xs, model.CoreName(s.p.Name))
	}
	return xs
}

// assemble 把草稿与叙事组装成 Adventure 节点图。
func (p *pipeline) assemble(nv narrative) {
	b := make([]byte, 4)
	rand.Read(b)
	a := &model.Adventure{
		ID: "g-" + hex.EncodeToString(b), Title: nv.Title, Subtitle: nv.Subtitle, Theme: p.req.Theme,
		Worldview: nv.Worldview, Format: p.format, Scope: model.ScopeIntraCity, City: p.req.City,
		Region: p.route[0].p.Region, TeamSize: fmt.Sprintf("1-%d", max(p.req.TeamSize, 4)),
		Origin: model.OriginGenerated, Quality: model.Quality{Review: "pending"},
		CreatedAt: time.Now(), CreatedBy: "agent:template",
		Tags: p.keywords[:min(3, len(p.keywords))],
	}
	if p.g.lm.Enabled() {
		a.CreatedBy = "agent:" + p.g.lm.Model()
	}
	if p.skeleton.Key == "signal" {
		a.BestTime = "傍晚出发，夜景收官"
	} else {
		a.BestTime = "白天 10:00–17:00"
	}
	phrase := []rune(nv.Phrase)
	diff := 0
	for i, d := range p.drafts {
		node := model.Node{
			ID: fmt.Sprintf("n%d", i+1), Kind: model.KindCheckpoint, Title: d.title, POIID: d.sp.p.ID, POI: d.sp.p,
			Story: d.story, Task: &d.task, AnswerSpec: d.spec, Points: d.points,
		}
		if p.zones != nil {
			node.Zone = p.zones[i]
		}
		if i < len(phrase) {
			node.Fragment = string(phrase[i])
		}
		if i == len(p.drafts)-1 {
			// 终点不再单独出题：它的谜题就是用前面碎片拼出的终局口令
			node.Kind, node.Task, node.AnswerSpec = model.KindFinal, nil, ""
			a.Nodes = append(a.Nodes, node)
			break
		}
		diff += d.task.Difficulty
		a.Nodes = append(a.Nodes, node)
	}
	a.Difficulty = min(max(int(math.Round(float64(diff)/float64(len(p.drafts)-1))), 1), 5)
	a.Unlocks = p.unlocks(a.Nodes)
	a.Finale = &model.Finale{
		Prompt:     p.skeleton.FinaleLead,
		AnswerSpec: fmt.Sprintf("%d 个汉字，按点位顺序排列碎片", len(phrase)),
		Answer:     nv.Phrase,
		Reveal:     fmt.Sprintf(p.skeleton.Reveal, nv.Phrase, p.req.Theme),
	}
	p.adv = a
}

func (p *pipeline) unlocks(nodes []model.Node) []model.Unlock {
	var us []model.Unlock
	if p.zones == nil {
		us = append(us, model.Unlock{From: "", To: nodes[0].ID, Condition: model.OnSolve})
		for i := 1; i < len(nodes); i++ {
			us = append(us, model.Unlock{From: nodes[i-1].ID, To: nodes[i].ID, Condition: model.OnSolve})
		}
		return us
	}
	var ab []string
	var xs []string
	for i, n := range nodes {
		if p.zones[i] == "X" {
			xs = append(xs, n.ID)
			continue
		}
		ab = append(ab, n.ID)
		us = append(us, model.Unlock{From: "", To: n.ID, Condition: model.OnSolve})
	}
	// 隐藏区 X：A/B 两区共解出 4 题后开启（每区 3 题，至少要跨区作答）
	us = append(us, model.Unlock{To: xs[0], Condition: model.OnAnyKOf, K: 4, Of: ab})
	for i := 1; i < len(xs); i++ {
		us = append(us, model.Unlock{From: xs[i-1], To: xs[i], Condition: model.OnSolve})
	}
	return us
}

// maskName 去掉句中的地标真名（含括号前的主名），保证"不点名"。
func maskName(s, name string) string {
	for _, n := range []string{name, model.CoreName(name)} {
		if n != "" {
			s = strings.ReplaceAll(s, n, "它")
		}
	}
	return strings.TrimSpace(s)
}

// cleanText 去掉笔记里的表情与装饰符号，只保留文字、数字和常用标点。
func cleanText(s string) string {
	var b strings.Builder
	for _, r := range s {
		if unicode.Is(unicode.Han, r) || unicode.IsLetter(r) || unicode.IsDigit(r) || strings.ContainsRune("，、：；“”‘’（）· ", r) {
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}

func ensurePeriod(s string) string {
	if strings.HasSuffix(s, "。") || strings.HasSuffix(s, "！") || strings.HasSuffix(s, "？") {
		return s
	}
	return s + "。"
}

// fitLength 超过 limit 字时在句号处截断（截断后仍不少于下限），保证故事不超长。
func fitLength(s string, limit int) string {
	r := []rune(s)
	if len(r) <= limit {
		return s
	}
	cut := string(r[:limit])
	if i := strings.LastIndex(cut, "。"); i > 0 && len([]rune(cut[:i])) >= storyMin-30 {
		return cut[:i+len("。")]
	}
	return cut
}

func containsAny(s string, names []string) bool {
	for _, n := range names {
		if n != "" && strings.Contains(s, n) {
			return true
		}
	}
	return false
}
