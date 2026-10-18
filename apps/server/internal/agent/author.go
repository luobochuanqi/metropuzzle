package agent

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// maxAuthorRounds 每站最多出题轮数（首轮 + 被云玩家攻破后的重出）。
const maxAuthorRounds = 3

const authorLimit = 30 * time.Second

// authored S4 大模型出题的输出契约。
type authored struct {
	Pattern     string   `json:"pattern"`
	Prompt      string   `json:"prompt"`
	Answer      string   `json:"answer"`
	Accept      []string `json:"accept"`
	EvidenceKey string   `json:"evidence_key"`
	Hints       []string `json:"hints"`
	Reveal      string   `json:"reveal"`
}

const authorSystem = `你是城市定向赛的出题人。原则：每道题都因为一处值得看的现场细节而存在；答案只能到现场用眼睛核对，网上搜不到。
规则：
1. 从【证据】里选一条，answer 必须与它的 value 完全一致（同义写法放进 accept，如中文数字、带「色」字）；evidence_key 填它的 key。优先选「实景图交叉印证」的证据。
2. prompt 40-90 字，第二人称：站在哪、看什么、答什么，把玩家的目光引到这个细节上。不得出现地点真名，不得出现答案，也不要用暗示答案的比喻或形容。
3. 不要考百科里查得到的东西：楼高、建成年份、设计师、层数、官方介绍里写明的数字。
4. hints 恰好 4 条：①站位或朝向（不涉及答案）②看哪个部位 ③接近答案（范围、字数或首字）④直接给出答案。
5. reveal 50-100 字，答对后讲给玩家，以「你刚才看到的」开头，讲这个细节背后的来历或意义。只用【资料】里有的事实；资料里没有就讲观察本身的意义，禁止编造年份、人名、数字。
只输出 JSON：{"pattern":"模式 key","prompt":"","answer":"","accept":[],"evidence_key":"","hints":["","","",""],"reveal":""}`

// authorAll 给每个文本题位分配模式（采样 + 已用降权），再并行出题 → 云玩家攻击 → 打回重出。
func (p *pipeline) authorAll(ctx context.Context) {
	last := len(p.drafts) - 1
	modes := make([]model.TaskMode, len(p.drafts))
	for i, d := range p.drafts {
		modes[i] = d.task.Mode
	}
	used := map[string]int{}
	pats := make([]*pattern, len(p.drafts))
	for i := range last {
		if !textual(p.drafts[i].task) || len(p.pool[i]) == 0 {
			continue
		}
		pat := p.samplePattern(i, modes, used)
		if pat == nil {
			continue
		}
		pats[i], modes[i] = pat, pat.Mode
		used[pat.Key]++
	}
	var wg sync.WaitGroup
	for i := range last {
		if pats[i] != nil || textual(p.drafts[i].task) {
			wg.Go(func() { p.authorNode(ctx, i, pats[i]) })
		}
	}
	wg.Wait()
}

func textual(t model.Task) bool { return t.Answer.Type == "text" }

// samplePattern 在适用于该站证据类型的模式里按权重抽一个：已用过的降权，不让同一形态连续三次。
func (p *pipeline) samplePattern(i int, modes []model.TaskMode, used map[string]int) *pattern {
	kinds := map[string]bool{}
	visual := map[string]bool{}
	for _, e := range p.pool[i] {
		kinds[e.Kind] = true
		if e.Source == "vision" {
			visual[e.Kind] = true
		}
	}
	var cands []*pattern
	var ws []float64
	total := 0.0
	for k := range patterns {
		pt := &patterns[k]
		if pt.Mode == model.ModeSocial && p.req.TeamSize < 2 {
			continue
		}
		if i >= 2 && modes[i-1] == pt.Mode && modes[i-2] == pt.Mode {
			continue // T4：不得连续三次同一形态
		}
		if i+2 < len(modes) && modes[i+1] == pt.Mode && modes[i+2] == pt.Mode {
			continue
		}
		if i >= 1 && i+1 < len(modes) && modes[i-1] == pt.Mode && modes[i+1] == pt.Mode {
			continue
		}
		if len(pt.Cue) > 0 && !slices.ContainsFunc(p.pool[i], func(e evidence) bool { return containsAny(e.Desc, pt.Cue) }) {
			continue
		}
		w := 0.0
		for _, kd := range pt.Kinds {
			if visual[kd] {
				w = 1.5 // 照片里挖出的细节能用上，优先
			} else if kinds[kd] && w == 0 {
				w = 1
			}
		}
		if w == 0 {
			continue
		}
		w /= float64(1 + 3*used[pt.Key])
		cands, ws = append(cands, pt), append(ws, w)
		total += w
	}
	r := p.rng.Float64() * total
	for k, w := range ws {
		if r -= w; r < 0 {
			return cands[k]
		}
	}
	return nil
}

// authorNode 单站出题循环；任何一步不成就保留模板草稿，模板文本题同样要过云玩家攻击。
func (p *pipeline) authorNode(ctx context.Context, i int, pat *pattern) {
	d := p.drafts[i]
	node := fmt.Sprintf("n%d", i+1)
	banned := map[string]bool{}
	feedback := ""
	why := ""
	for round := 1; pat != nil && round <= maxAuthorRounds; round++ {
		if round > 1 {
			d.rounds++
			p.emit("S4", "progress", fmt.Sprintf("打回重出 · 第 %d 站", i+1), fmt.Sprintf("第 %d 轮：%s", round, why),
				map[string]any{"kind": "reauthor", "node": node, "round": round})
		}
		var pool []evidence
		for _, e := range p.pool[i] {
			if !banned[e.Key] {
				pool = append(pool, e)
			}
		}
		if len(pool) == 0 {
			break
		}
		out, err := p.author(ctx, i, pat, pool, feedback)
		if err != nil {
			feedback, why = "上一版不合格："+err.Error()+"。", "上一版没生成成功，重出"
			continue
		}
		nd, ev, err := p.toDraft(i, pat, out, pool)
		if err != nil {
			feedback, why = "上一版不合格："+err.Error()+"。", "上一版没过校验（"+err.Error()+"），重出"
			continue
		}
		verdict, basis := p.cloudAttack(ctx, i, nd.task)
		if verdict == "broken" {
			d.breaks++
			banned[ev.Key] = true
			feedback = fmt.Sprintf("上一版答案「%s」被只看网络资料的云玩家答出（依据：%s）。换一处照片里才看得到、资料里没写的细节重出。", ev.Value, basis)
			why = "换一处照片里才看得到、资料里没写的细节"
			p.emit("S4", "warn", fmt.Sprintf("云玩家攻破第 %d 站", i+1), fmt.Sprintf("「%s」模式的题被不到场的云玩家答对了（它的依据：%s），打回重出", pat.Name, basis),
				map[string]any{"kind": "attack", "node": node, "broken": true, "round": round, "basis": basis})
			continue
		}
		nd.cloud, nd.rounds, nd.breaks = verdict, d.rounds, d.breaks
		nd.task.Verify.AntiCloud = verdict == "held"
		p.drafts[i] = nd
		p.emit("S4", "progress", fmt.Sprintf("第 %d 站出题：%s", i+1, pat.Name), fmt.Sprintf("细节「%s」（%s）；云玩家只凭笔记与百科作答：%s", ev.Desc, ev.label(), verdictText(verdict)),
			map[string]any{"kind": "attack", "node": node, "broken": false, "round": round, "pattern": pat.Key})
		return
	}
	// 大模型出题没成：模板草稿也要过一遍攻击，被攻破就改成只能到场完成的机位复刻
	if !textual(d.task) {
		return
	}
	verdict, basis := p.cloudAttack(ctx, i, d.task)
	d.cloud = verdict
	d.task.Verify.AntiCloud = verdict == "held"
	if verdict != "broken" {
		return
	}
	d.breaks++
	p.drafts[i] = p.photoFallback(i, d)
	p.emit("S4", "warn", fmt.Sprintf("云玩家攻破第 %d 站", i+1), fmt.Sprintf("模板题被不到场的云玩家答对（它的依据：%s），改为必须到场的机位复刻", basis),
		map[string]any{"kind": "attack", "node": node, "broken": true, "basis": basis})
}

func verdictText(v string) string {
	switch v {
	case "held":
		return "答错，题目成立"
	case "error":
		return "攻击超时，未判定"
	}
	return v
}

func (p *pipeline) author(ctx context.Context, i int, pat *pattern, pool []evidence, feedback string) (authored, error) {
	sp := p.route[i]
	poi := sp.p
	var ev strings.Builder
	for _, e := range pool[:min(len(pool), 8)] {
		fmt.Fprintf(&ev, "- key=%s | 类型 %s | %s | value=%s | 位置：%s | 意义：%s | %s\n", e.Key, e.Kind, e.Desc, e.Value, e.Region, e.Meaning, e.label())
	}
	lead := p.skeleton.NodeLead[i%len(p.skeleton.NodeLead)]
	if strings.Contains(lead, "%[1]s") {
		lead = fmt.Sprintf(lead, ordinals[min(i, len(ordinals)-1)])
	}
	user := fmt.Sprintf(`【模式】key=%s「%s」：%s
题面范式（只学体例，不要照抄其中的场景和物件）：%s
提示梯度：%s
【剧情】主题「%s」，玩家身份是%s；这是第 %d/%d 站，本站开场：%s
【地点】%s（%s，禁止写进题面与前三条提示）；外观：%s
【资料】简介：%s；笔记摘录：%s
【证据】
%s%s`,
		pat.Key, pat.Name, pat.When, pat.Prompt, pat.Hints,
		p.req.Theme, p.skeleton.Role, i+1, len(p.route), lead,
		poi.Name, poi.Region, poi.LandmarkFeature,
		poi.Introduction, clip(strings.Join(append(slices.Clone(p.facts[poi.ID]), p.corpus[poi.ID]...), "；"), 600),
		ev.String(), feedback)
	var out authored
	err := p.g.ask(ctx, authorLimit, []llm.Message{{Role: "system", Content: authorSystem}, {Role: "user", Content: user}},
		llm.Options{Temperature: 0.9, MaxTokens: 1500, NoThink: true}, &out)
	return out, err
}

// askWords 题面必须真的在问这类答案（任一字命中即可）：防止拿数量当答案却问形状。
var askWords = map[string]string{"count": "几多少数", "color": "色", "date": "年"}

// asksCount 题面在要一个数；证据不是数量 / 年份时这道题答案对不上题。
var asksCount = regexp.MustCompile(`几[个条扇根块级层只道处座面]|多少|数一数|数清|数出`)

// toDraft 校验大模型出的题：答案必须追溯到证据、题面不点名不泄题、四级提示齐全，再落成草稿。
func (p *pipeline) toDraft(i int, pat *pattern, out authored, pool []evidence) (*draft, evidence, error) {
	sp := p.route[i]
	k := slices.IndexFunc(pool, func(e evidence) bool { return e.Key == strings.TrimSpace(out.EvidenceKey) })
	if k < 0 {
		return nil, evidence{}, errors.New("evidence_key 不在证据列表里")
	}
	ev := pool[k]
	if canon(out.Answer) != canon(ev.Value) {
		return nil, ev, fmt.Errorf("answer「%s」与证据 value「%s」不一致", out.Answer, ev.Value)
	}
	if q, ok := askWords[ev.Kind]; ok && !strings.ContainsAny(out.Prompt, q) {
		return nil, ev, fmt.Errorf("证据是%s类，题面却没有问%s", ev.Kind, q)
	}
	if ev.Kind != "count" && ev.Kind != "date" && asksCount.MatchString(out.Prompt) {
		return nil, ev, fmt.Errorf("答案「%s」不是数量，题面却在问几个", ev.Value)
	}
	names := []string{sp.p.Name, model.CoreName(sp.p.Name)}
	prompt := strings.TrimSpace(out.Prompt)
	if n := len([]rune(prompt)); n < 20 || n > 160 {
		return nil, ev, fmt.Errorf("prompt %d 字，应为 40-90 字", n)
	}
	if containsAny(prompt, names) {
		return nil, ev, errors.New("prompt 出现了地点真名")
	}
	if leaks(prompt, ev.Value) {
		return nil, ev, errors.New("prompt 里直接写出了答案")
	}
	if len(out.Hints) != 4 || slices.Contains(out.Hints, "") {
		return nil, ev, errors.New("hints 必须恰好 4 条")
	}
	for h := range 3 {
		if containsAny(out.Hints[h], names) {
			return nil, ev, errors.New("前三条提示出现了地点真名")
		}
	}
	if leaks(out.Hints[0], ev.Value) || leaks(out.Hints[1], ev.Value) {
		return nil, ev, errors.New("前两条提示泄露了答案")
	}
	var prev *model.POI
	if i > 0 {
		prev = p.route[i-1].p
	}
	f := model.Feature{Key: ev.Key, Kind: ev.Kind, Desc: ev.Desc, Value: ev.Value, Stable: true}
	ans := textAnswer(f)
	for _, a := range append(out.Accept, out.Answer) {
		if a = strings.TrimSpace(a); a != "" && a != ans.Value && !slices.Contains(ans.Accept, a) {
			ans.Accept = append(ans.Accept, a)
		}
	}
	h4 := strings.TrimSpace(out.Hints[3])
	if !strings.Contains(h4, ev.Value) {
		h4 = "答案是「" + ev.Value + "」。" + h4
	}
	reveal := strings.TrimSpace(out.Reveal)
	if len([]rune(reveal)) < 20 {
		reveal = strings.TrimSpace(ev.Meaning)
	}
	nd := &draft{sp: sp, feature: f, title: p.drafts[i].title, spec: answerSpec(ev.Value), points: 10 + 2*pat.Diff, pattern: pat.Key}
	nd.task = model.Task{
		Mode: pat.Mode, Difficulty: pat.Diff, Prompt: prompt, Answer: ans, Reveal: reveal,
		Hints: []string{
			hints(sp.p, prev, f, pat.Mode, ev.Value)[0] + ensurePeriod(strings.TrimSpace(out.Hints[0])),
			strings.TrimSpace(out.Hints[1]), strings.TrimSpace(out.Hints[2]), h4,
		},
		Verify:    model.Verify{FeatureRef: ev.Key},
		Rationale: fmt.Sprintf("模式「%s」× 细节「%s」（%s）：答案只在现场看得到，题面不点名地标。", pat.Name, ev.Desc, ev.label()),
	}
	return nd, ev, nil
}

// photoFallback 文本题无论怎么出都被云玩家攻破时，退回为机位复刻：照片只能到场才拍得出。
func (p *pipeline) photoFallback(i int, d *draft) *draft {
	// 没有精调机位时给通用取景：证据仍指向原特征，A1.3 可追溯
	f := model.Feature{Key: d.feature.Key, Kind: "camera", Desc: "退到能看清这一站全貌的位置，让队友和它最显眼的那一面同框", Stable: true}
	for _, x := range d.sp.p.VerifiableFeatures {
		if x.Kind == "camera" {
			f = x
			break
		}
	}
	var prev *model.POI
	if i > 0 {
		prev = p.route[i-1].p
	}
	nd := buildDraft(d.sp, option{f, model.ModePhotoReplicate, 2}, prev, i)
	nd.title, nd.rounds, nd.breaks, nd.cloud = d.title, d.rounds, d.breaks, "offline"
	return nd
}

// cloudAttack 云玩家：只给可搜索语料（笔记正文、地点简介、题面），不给图片，看它能否答出。
func (p *pipeline) cloudAttack(ctx context.Context, i int, t model.Task) (verdict, basis string) {
	guess, basis, err := p.g.attack(ctx, p.route[i].p, p.facts[p.route[i].p.ID], p.corpus[p.route[i].p.ID], t)
	if err != nil {
		return "error", ""
	}
	if play.MatchText(t.Answer, guess) {
		return "broken", basis
	}
	return "held", basis
}

const attackSystem = `你是「云玩家」：不去现场，只靠网上搜得到的资料和你自己的知识答城市定向题。下面是你搜到的全部资料（包括地点真名）。
尽力答对；没把握也必须给出最可能的一个答案。只输出 JSON：{"answer":"","basis":"笔记|简介|常识|瞎猜 四选一"}`

const attackLimit = 20 * time.Second

func (g *Generator) attack(ctx context.Context, poi *model.POI, facts, notes []string, t model.Task) (string, string, error) {
	user := fmt.Sprintf("题目：%s\n答案格式：%s\n", t.Prompt, answerSpec(t.Answer.Value))
	if len(t.Choices) > 0 {
		user += "选项：" + strings.Join(t.Choices, " / ") + "\n"
	}
	user += fmt.Sprintf("【搜到的资料】地点：%s（%s，%s）\n简介：%s\n外观：%s\n笔记：%s",
		poi.Name, poi.City, poi.Region, poi.Introduction, poi.LandmarkFeature, clip(strings.Join(append(slices.Clone(facts), notes...), "\n"), 2500))
	var out struct {
		Answer string `json:"answer"`
		Basis  string `json:"basis"`
	}
	err := g.ask(ctx, attackLimit, []llm.Message{{Role: "system", Content: attackSystem}, {Role: "user", Content: user}},
		llm.Options{Temperature: 0, MaxTokens: 300, NoThink: true}, &out)
	if out.Basis == "" {
		out.Basis = "公开资料"
	}
	return out.Answer, out.Basis, err
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
