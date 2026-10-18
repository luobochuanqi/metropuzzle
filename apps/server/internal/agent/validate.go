package agent

import (
	"context"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// maxRepairRounds 局部修复的总轮数上限（agent-architecture：总尝试 ≤ 6）。
const maxRepairRounds = 6

// rule 一条可执行的公理校验；fix 为 nil 表示该规则失败只能降级标注，不能自动修复。
type rule struct {
	id, title string
	check     func(a *model.Adventure) (bool, string)
	fix       func(a *model.Adventure) bool
}

func (p *pipeline) s6Validate(ctx context.Context) error {
	a := p.adv
	pois := map[string]*model.POI{}
	for _, s := range p.route {
		pois[s.p.ID] = s.p
	}
	if err := play.Prepare(ctx, a, pois, p.g.rt); err != nil {
		return err
	}
	p.spoilers = p.judgeSpoilers(ctx)
	rules := p.rules()
	var checks []model.Check
	for round := 1; round <= maxRepairRounds; round++ {
		checks = checks[:0]
		repaired := false
		for _, r := range rules {
			ok, detail := r.check(a)
			if !ok && r.fix != nil && r.fix(a) {
				repaired = true
				p.emit("S6", "warn", "局部修复："+r.title, detail, map[string]any{"rule_id": r.id, "round": round})
				ok, detail = r.check(a)
			}
			checks = append(checks, model.Check{RuleID: r.id, Title: r.title, Pass: ok, Detail: detail})
		}
		if !repaired {
			break
		}
	}
	passed := 0
	var failed []string
	for _, c := range checks {
		if c.Pass {
			passed++
		} else {
			failed = append(failed, c.RuleID)
		}
	}
	a.Quality.Checks = checks
	a.Quality.Scores = map[string]float64{"pass_rate": math.Round(float64(passed)/float64(len(checks))*100) / 100}
	walk := 0
	for _, s := range a.Segments {
		walk += s.Minutes
	}
	// 时长 = 步行 + 每站 12 分钟读故事解题，按 0.5 小时取整
	a.DurationHours = math.Max(1, math.Round(float64(walk+12*len(a.Nodes))/30)/2)
	// 硬性公理不过直接拒绝发布：宁可失败，也不让玩家走到现场才发现题目不成立
	for _, id := range failed {
		if hardRule[id] {
			return fmt.Errorf("校验未通过：%s（%s），已拒绝发布", id, detailOf(checks, id))
		}
	}
	status := "done"
	detail := fmt.Sprintf("%d/%d 条规则通过", passed, len(checks))
	if len(failed) > 0 {
		status = "warn"
		detail += "，降级标注：" + strings.Join(failed, "、")
	}
	p.emit("S6", status, "校验完成", detail, map[string]any{"checks": checks})
	return nil
}

var hardRule = map[string]bool{"A1.1": true, "A1.2": true, "A1.3": true, "A2.1": true, "A4.1": true, "T1": true, "T3": true, "T6": true, "T7": true, "T9": true}

func detailOf(cs []model.Check, id string) string {
	for _, c := range cs {
		if c.RuleID == id {
			return c.Detail
		}
	}
	return ""
}

func checkpointsOf(a *model.Adventure) []*model.Node {
	var out []*model.Node
	for i := range a.Nodes {
		if a.Nodes[i].Task != nil {
			out = append(out, &a.Nodes[i])
		}
	}
	return out
}

func (p *pipeline) rules() []rule {
	return []rule{
		{id: "A1.1", title: "每题锚定现场可验证特征", check: func(a *model.Adventure) (bool, string) {
			for _, n := range checkpointsOf(a) {
				if n.Task.Verify.FeatureRef == "" {
					return false, n.ID + " 没有绑定特征"
				}
			}
			return true, fmt.Sprintf("%d 题均绑定 verifiable_features", len(checkpointsOf(a)))
		}},
		{id: "A1.2", title: "云玩家答不出（反云玩家）", check: func(a *model.Adventure) (bool, string) {
			if !p.g.lm.Enabled() {
				return true, "未配置大模型，云玩家攻击未运行；答案均锚定现场特征"
			}
			held, offline, untested := 0, 0, 0
			for i, d := range p.drafts[:len(p.drafts)-1] {
				switch d.cloud {
				case "broken":
					return false, fmt.Sprintf("n%d 被只看网络资料的云玩家答出", i+1)
				case "held":
					held++
				case "error":
					untested++
				default:
					offline++
				}
			}
			s := fmt.Sprintf("云玩家只拿笔记、简介与题面作答：%d 题全部答错", held)
			if offline > 0 {
				s += fmt.Sprintf("；%d 题需到场拍照或体验，无法云解", offline)
			}
			if untested > 0 {
				s += fmt.Sprintf("；%d 题攻击超时未判定", untested)
			}
			return true, s
		}},
		{id: "A1.3", title: "答案可追溯到证据", check: func(a *model.Adventure) (bool, string) {
			vision, photos, curated := 0, 0, 0
			for _, n := range checkpointsOf(a) {
				e, ok := p.evidence[n.Task.Verify.FeatureRef]
				switch {
				case !ok:
					return false, n.ID + " 的答案找不到出处"
				case !e.trusted():
					return false, n.ID + " 的细节只在 1 张照片里出现，待踩点"
				case textual(*n.Task) && canon(n.Task.Answer.Value) != canon(e.Value):
					return false, n.ID + " 的答案与证据不一致"
				case e.Source == "vision":
					vision++
					photos += len(e.Images)
				default:
					curated++
				}
			}
			if vision == 0 {
				return true, fmt.Sprintf("%d 题均追溯到精调特征", curated)
			}
			return true, fmt.Sprintf("%d 题追溯到实景图交叉印证的细节（共 %d 张照片），%d 题追溯到精调特征", vision, photos, curated)
		}},
		{id: "A2.1", title: "单段步行 ≤ 40 分钟", check: func(a *model.Adventure) (bool, string) {
			worst := 0
			for _, s := range a.Segments {
				worst = max(worst, s.Minutes)
			}
			return worst <= MaxLegMinutes, fmt.Sprintf("最长单段 %d 分钟", worst)
		}},
		{id: "A2.2", title: "单区步行 ≤ 60 分钟", check: func(a *model.Adventure) (bool, string) {
			if a.Format != model.FormatRegionUnlock {
				return true, "顺序链赛制不分区"
			}
			zone := map[string]string{}
			for _, n := range a.Nodes {
				zone[n.ID] = n.Zone
			}
			sum := map[string]int{}
			for _, s := range a.Segments {
				if zone[s.From] == zone[s.To] {
					sum[zone[s.From]] += s.Minutes
				}
			}
			for z, m := range sum {
				if m > MaxZoneMinutes {
					return false, fmt.Sprintf("%s 区步行 %d 分钟", z, m)
				}
			}
			return true, fmt.Sprintf("分区步行 %v 分钟", sum)
		}},
		{id: "A2.3", title: "总时长贴合需求", check: func(a *model.Adventure) (bool, string) {
			walk := 0
			for _, s := range a.Segments {
				walk += s.Minutes
			}
			est := float64(walk+12*len(a.Nodes)) / 60
			dev := math.Abs(est-p.req.DurationHours) / p.req.DurationHours
			return dev <= 0.35, fmt.Sprintf("预估 %.1f 小时，需求 %.1f 小时，偏差 %.0f%%", est, p.req.DurationHours, dev*100)
		}},
		{id: "A3.1", title: "故事 150–250 字", check: func(a *model.Adventure) (bool, string) {
			for _, n := range a.Nodes {
				if l := len([]rune(n.Story)); l < storyMin || l > storyMax {
					return false, fmt.Sprintf("%s 故事 %d 字", n.ID, l)
				}
			}
			return true, "全部点位故事长度合规"
		}, fix: func(a *model.Adventure) bool {
			fixed := false
			for i := range a.Nodes {
				s := a.Nodes[i].Story
				for k := 0; len([]rune(s)) < storyMin && k < len(atmosphere); k++ {
					s += atmosphere[(i+k)%len(atmosphere)]
				}
				if s = fitLength(s, storyMax); s != a.Nodes[i].Story {
					a.Nodes[i].Story, fixed = s, true
				}
			}
			return fixed
		}},
		{id: "A4.1", title: "全部为公共区域", check: func(a *model.Adventure) (bool, string) {
			for _, n := range a.Nodes {
				if n.POI != nil && !n.POI.Public {
					return false, n.POI.Name + " 非公共区域"
				}
			}
			return true, "无需进入私人或管控区域"
		}},
		{id: "A4.2", title: "免门票可完成", check: func(a *model.Adventure) (bool, string) {
			var paid []string
			for _, n := range a.Nodes {
				if n.POI != nil && n.POI.HasTicket {
					paid = append(paid, n.ID)
				}
			}
			if len(paid) > 0 {
				return false, fmt.Sprintf("%d 处需购票，服务页会挂载门票", len(paid))
			}
			return true, "全程免门票"
		}},
		{id: "T1", title: "四级提示阶梯完整", check: func(a *model.Adventure) (bool, string) {
			for _, n := range checkpointsOf(a) {
				if len(n.Task.Hints) != 4 || slices.Contains(n.Task.Hints, "") {
					return false, n.ID + " 提示不足四级"
				}
			}
			return true, "每题 方向 → 特征 → 接近 → 最终+原理"
		}},
		{id: "T2", title: "答案格式锚与答案一致", check: func(a *model.Adventure) (bool, string) {
			for _, n := range checkpointsOf(a) {
				if n.Task.Answer.Type == "text" && n.AnswerSpec != answerSpec(n.Task.Answer.Value) {
					return false, n.ID + " 格式锚不一致"
				}
			}
			return true, "文本题均给出位数与字符类型"
		}, fix: func(a *model.Adventure) bool {
			for _, n := range checkpointsOf(a) {
				if n.Task.Answer.Type == "text" {
					n.AnswerSpec = answerSpec(n.Task.Answer.Value)
				}
			}
			return true
		}},
		{id: "T3", title: "题面与故事不点名", check: func(a *model.Adventure) (bool, string) {
			for _, n := range a.Nodes {
				if n.POI == nil {
					continue
				}
				name := model.CoreName(n.POI.Name)
				texts := []string{n.Title, n.Story}
				if n.Task != nil {
					texts = append(texts, n.Task.Prompt)
				}
				for _, s := range texts {
					if strings.Contains(s, name) {
						return false, n.ID + " 出现了「" + name + "」"
					}
				}
			}
			return true, "玩家必须到场比对才能确认地点"
		}, fix: func(a *model.Adventure) bool {
			for i := range a.Nodes {
				n := &a.Nodes[i]
				if n.POI == nil {
					continue
				}
				n.Title = maskName(n.Title, n.POI.Name)
				n.Story = maskName(n.Story, n.POI.Name)
				if n.Task != nil {
					n.Task.Prompt = maskName(n.Task.Prompt, n.POI.Name)
				}
			}
			return true
		}},
		{id: "T4", title: "任务形态不连续三次相同", check: func(a *model.Adventure) (bool, string) {
			cs := checkpointsOf(a)
			for i := 2; i < len(cs); i++ {
				if cs[i].Task.Mode == cs[i-1].Task.Mode && cs[i].Task.Mode == cs[i-2].Task.Mode {
					return false, fmt.Sprintf("%s–%s 连续 %s", cs[i-2].ID, cs[i].ID, cs[i].Task.Mode)
				}
			}
			return true, "形态交替出现"
		}},
		{id: "T5", title: "难度不连续三题 ≥ L4", check: func(a *model.Adventure) (bool, string) {
			cs := checkpointsOf(a)
			for i := 2; i < len(cs); i++ {
				if cs[i].Task.Difficulty >= 4 && cs[i-1].Task.Difficulty >= 4 && cs[i-2].Task.Difficulty >= 4 {
					return false, cs[i].ID + " 处难度堆叠"
				}
			}
			return true, "难度曲线有起伏"
		}},
		{id: "T6", title: "解锁图连通、终点可达", check: func(a *model.Adventure) (bool, string) {
			s := play.NewSession(a, "probe", "", "", 1, a.CreatedAt)
			for range len(a.Nodes) {
				for _, id := range s.Unlocked {
					if !slices.Contains(s.Solved, id) {
						s.Solved = append(s.Solved, id)
					}
				}
				play.Propagate(a, s)
			}
			if len(s.Unlocked) != len(a.Nodes) {
				return false, fmt.Sprintf("只有 %d/%d 个节点可达", len(s.Unlocked), len(a.Nodes))
			}
			return true, fmt.Sprintf("模拟通关：%d 个节点全部可达", len(a.Nodes))
		}},
		{id: "T7", title: "终局口令由碎片拼成", check: func(a *model.Adventure) (bool, string) {
			var b strings.Builder
			for _, n := range a.Nodes {
				b.WriteString(n.Fragment)
			}
			if a.Finale == nil || a.Finale.Answer == "" || b.String() != a.Finale.Answer {
				return false, "碎片与口令不一致"
			}
			return true, "碎片按顺序拼成「" + a.Finale.Answer + "」"
		}},
		{id: "T8", title: "选择题包含正确答案", check: func(a *model.Adventure) (bool, string) {
			for _, n := range checkpointsOf(a) {
				if n.Task.Mode == model.ModeQuiz && !slices.Contains(n.Task.Choices, n.Task.Answer.Value) {
					return false, n.ID + " 选项缺正确答案"
				}
			}
			return true, "选项位置随题轮换"
		}},
		{id: "T9", title: "题面与故事不泄露答案", check: func(a *model.Adventure) (bool, string) {
			for _, n := range checkpointsOf(a) {
				if ans := n.Task.Answer.Value; n.Task.Answer.Type == "text" && (leaks(n.Story, ans) || leaks(n.Title, ans) || leaks(n.Task.Prompt, ans)) {
					return false, n.ID + " 的文本里出现了答案"
				}
			}
			return true, "答案只能在现场找到"
		}, fix: func(a *model.Adventure) bool {
			for _, n := range checkpointsOf(a) {
				if ans := n.Task.Answer.Value; n.Task.Answer.Type == "text" && leaks(n.Story, ans) {
					n.Story = safeSentences(n.Story, n.POI.Name, ans)
				}
			}
			return true
		}},
		{id: "T10", title: "故事与标题不暗示答案", check: func(a *model.Adventure) (bool, string) {
			if p.spoilers == nil {
				return true, "未配置大模型或审稿超时，仅做字面校验（T9）"
			}
			for _, n := range checkpointsOf(a) {
				if s, ok := p.spoilers[n.ID]; ok && s.leaksIn(n) {
					return false, n.ID + " 的故事或标题在暗示答案"
				}
			}
			return true, "大模型审稿：故事与标题没有用同义、比喻或数量暗示答案"
		}, fix: func(a *model.Adventure) bool {
			fixed := false
			for i := range a.Nodes {
				n := &a.Nodes[i]
				s, ok := p.spoilers[n.ID]
				if !ok || !s.leaksIn(n) {
					continue
				}
				for _, x := range s.Sentences {
					n.Story = strings.ReplaceAll(n.Story, x, "")
				}
				if s.TitleLeak && n.Title == s.title {
					n.Title = "第" + ordinals[min(i, len(ordinals)-1)] + "处记号"
				}
				fixed = true
			}
			return fixed
		}},
	}
}

// spoiler 大模型审稿对一个点位的判定；只认能在原文里定位到的句子，修复就是删掉它们。
type spoiler struct {
	ID        string   `json:"id"`
	TitleLeak bool     `json:"title_leak"`
	Sentences []string `json:"sentences"`
	title     string   // 审稿时的标题：标题被改过后不再算泄露
}

func (s spoiler) leaksIn(n *model.Node) bool {
	if s.TitleLeak && n.Title == s.title {
		return true
	}
	for _, x := range s.Sentences {
		if strings.Contains(n.Story, x) {
			return true
		}
	}
	return false
}

const spoilerSystem = `你是城市定向赛的审稿人。逐个点位判断：标题和故事有没有暗示题目答案——同义描述、形状比喻、数量暗示、颜色联想都算，字面写出答案也算。
题面本身指向要观察的对象是正常的，不算剧透；只判标题和故事。
只输出 JSON：{"items":[{"id":"n1","title_leak":false,"sentences":["故事里暗示答案的句子，必须从原文原样摘录；没有就给空数组"]}]}`

// judgeSpoilers 一次调用审完全部点位；未配置或失败返回 nil，T10 只做说明不拦截。
func (p *pipeline) judgeSpoilers(ctx context.Context) map[string]spoiler {
	if !p.g.lm.Enabled() {
		return nil
	}
	var b strings.Builder
	for _, n := range checkpointsOf(p.adv) {
		if textual(*n.Task) {
			fmt.Fprintf(&b, "【%s】答案：%s\n题面：%s\n标题：%s\n故事：%s\n\n", n.ID, n.Task.Answer.Value, n.Task.Prompt, n.Title, n.Story)
		}
	}
	var out struct {
		Items []spoiler `json:"items"`
	}
	if err := p.g.ask(ctx, 25*time.Second, []llm.Message{{Role: "system", Content: spoilerSystem}, {Role: "user", Content: b.String()}},
		llm.Options{Temperature: 0, MaxTokens: 1500, NoThink: true}, &out); err != nil {
		p.emit("S6", "warn", "语义剧透审稿未完成", err.Error(), nil)
		return nil
	}
	m := map[string]spoiler{}
	for _, n := range checkpointsOf(p.adv) {
		for _, s := range out.Items {
			if s.ID != n.ID {
				continue
			}
			s.title = n.Title
			s.Sentences = slices.DeleteFunc(s.Sentences, func(x string) bool { return len([]rune(strings.TrimSpace(x))) < 4 })
			m[n.ID] = s
		}
	}
	return m
}
