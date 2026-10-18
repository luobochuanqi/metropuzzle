package agent

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// draft 是 S4 产出的单个点位草稿，S5 为它补叙事，S6 校验。
type draft struct {
	sp      *scoredPOI
	feature model.Feature
	task    model.Task
	title   string
	spec    string
	story   string
	points  int

	pattern string // 大模型出题用的模式 key；模板出题为空
	cloud   string // 云玩家攻击结论：""=未攻击 held=没答出 broken=答出 error=攻击失败 offline=改为到场拍照
	rounds  int    // 被打回重出的轮数
	breaks  int    // 被云玩家攻破的次数
}

// option 一个特征可以实例化成的任务形态。
type option struct {
	f    model.Feature
	mode model.TaskMode
	diff int
}

// difficultyOf 按特征类型给出基础难度（methodology 任务模式谱系 L1–L5）。
var difficultyOf = map[string]int{"color": 1, "shape": 2, "count": 2, "camera": 2, "sound": 2, "text": 3, "date": 3}

func (p *pipeline) s4Tasks(ctx context.Context) error {
	p.drafts = make([]*draft, len(p.route))
	var modes []model.TaskMode
	var diffs []int
	usedSocial, usedGamified := false, false
	for i, sp := range p.route {
		opts := optionsFor(sp.p, p.req.TeamSize)
		if len(opts) == 0 {
			return fmt.Errorf("%s 没有可出题的现场特征", sp.p.Name)
		}
		best, bestV := opts[0], -1e9
		for _, o := range opts {
			v := 0.0
			if o.f.Stable {
				v += 2 // A1.2 反云：长期不变的特征才能稳定判定
			}
			if !slices.Contains(modes, o.mode) {
				v += 1.5 // 鼓励任务形态多样
			}
			if n := len(modes); n >= 2 && modes[n-1] == o.mode && modes[n-2] == o.mode {
				v -= 10 // 公理：不得连续 3 个同模式
			}
			if n := len(diffs); n >= 2 && o.diff >= 4 && diffs[n-1] >= 4 && diffs[n-2] >= 4 {
				v -= 10
			}
			if (o.mode == model.ModeSocial && usedSocial) || (o.mode == model.ModeGamified && usedGamified) {
				v -= 3
			}
			if o.mode == model.ModeSocial || o.mode == model.ModeGamified {
				v -= 0.5 // 这两类趣味性高但不防云玩家，只作点缀
			}
			if v > bestV {
				best, bestV = o, v
			}
		}
		usedSocial = usedSocial || best.mode == model.ModeSocial
		usedGamified = usedGamified || best.mode == model.ModeGamified
		modes = append(modes, best.mode)
		diffs = append(diffs, best.diff)
		var prev *model.POI
		if i > 0 {
			prev = p.route[i-1].p
		}
		p.drafts[i] = buildDraft(sp, best, prev, i)
	}
	title := "题目已实例化"
	data := map[string]any{}
	var via string
	if p.g.lm.Enabled() {
		p.authorAll(ctx)
		modes, diffs = modes[:0], diffs[:0]
		llmN, breaks, rounds, held := 0, 0, 0, 0
		var pats []string
		for _, d := range p.drafts {
			modes = append(modes, d.task.Mode)
			diffs = append(diffs, d.task.Difficulty)
			if d.pattern != "" {
				llmN++
				pats = append(pats, d.pattern)
			}
			breaks += d.breaks
			rounds += d.rounds
			if d.cloud == "held" {
				held++
			}
		}
		title = "题目已出好"
		via = fmt.Sprintf("%d 题由大模型按谜题模式出题（种子 %04d）；云玩家攻破 %d 次、打回重出 %d 轮，%d 题云玩家答不出", llmN, p.seed%10000, breaks, rounds, held)
		data = map[string]any{"patterns": pats, "seed": p.seed % 10000, "breaks": breaks, "rounds": rounds, "held": held}
	}
	counts := map[model.TaskMode]int{}
	for _, m := range modes {
		counts[m]++
	}
	var parts []string
	for _, m := range []model.TaskMode{model.ModeObserve, model.ModeTextComplete, model.ModeQuiz, model.ModePhotoReplicate, model.ModeExperience, model.ModeSocial, model.ModeGamified} {
		if counts[m] > 0 {
			parts = append(parts, fmt.Sprintf("%s×%d", modeName[m], counts[m]))
		}
	}
	if via == "" {
		via = fmt.Sprintf("%d 道题全部锚定到现场可验证特征：%s；每题四级提示阶梯", len(p.drafts), strings.Join(parts, "、"))
	} else {
		via += "：" + strings.Join(parts, "、")
	}
	data["modes"], data["difficulty"] = modes, diffs
	p.emit("S4", "done", title, via, data)
	return nil
}

var modeName = map[model.TaskMode]string{
	model.ModeObserve: "观察", model.ModeTextComplete: "补全", model.ModeQuiz: "知识", model.ModePhotoReplicate: "机位复刻",
	model.ModeExperience: "体验", model.ModeSocial: "社交", model.ModeGamified: "技能卡",
}

func optionsFor(p *model.POI, team int) []option {
	var out []option
	for _, f := range p.VerifiableFeatures {
		d := difficultyOf[f.Kind]
		if d == 0 {
			d = 2
		}
		switch f.Kind {
		case "camera":
			out = append(out, option{f, model.ModePhotoReplicate, d})
		case "sound":
			out = append(out, option{f, model.ModeExperience, d})
		case "text":
			if f.Value != "" {
				out = append(out, option{f, model.ModeTextComplete, d})
			}
		case "date":
			if isNumber(f.Value) {
				out = append(out, option{f, model.ModeQuiz, d}, option{f, model.ModeObserve, d + 1})
			}
		case "count":
			if f.Value != "" {
				out = append(out, option{f, model.ModeObserve, d}, option{f, model.ModeGamified, d})
			}
		default:
			if f.Value != "" {
				out = append(out, option{f, model.ModeObserve, d})
			}
		}
		if team >= 2 && f.Value != "" && (f.Kind == "color" || f.Kind == "shape") {
			out = append(out, option{f, model.ModeSocial, 1})
		}
	}
	return out
}

func buildDraft(sp *scoredPOI, o option, prev *model.POI, idx int) *draft {
	f := o.f
	d := &draft{sp: sp, feature: f, points: 10 + 2*o.diff}
	t := model.Task{
		Mode: o.mode, Difficulty: o.diff,
		Verify:    model.Verify{AntiCloud: f.Stable && o.mode != model.ModeSocial && o.mode != model.ModeExperience, FeatureRef: f.Key},
		Rationale: rationale(f, o.mode),
	}
	desc := strings.TrimSuffix(f.Desc, "。")
	switch o.mode {
	case model.ModePhotoReplicate:
		t.Prompt = "找到这个画面并复刻它：" + desc + "。人站进画面里，拍下来上传。"
		t.Frame = desc
		t.Answer = model.Answer{Type: "photo"}
		d.title = "找到那个机位"
	case model.ModeExperience:
		t.Prompt = "在这里停留三分钟，什么都别做：" + desc + "。体验完成后点「我完成了」。"
		t.Answer = model.Answer{Type: "action", Value: "done"}
		d.title = "停下来的三分钟"
	case model.ModeSocial:
		t.Prompt = fmt.Sprintf("队长先别说话。其他人观察：%s，用一个词告诉队长你看到了什么。队长汇总后输入大家一致的答案。", desc)
		t.Answer = textAnswer(f)
		d.title = "说给队长听"
	case model.ModeTextComplete:
		t.Prompt = "现场有一段文字，这里只给你残缺的样子：「" + maskText(f.Value) + "」。" + desc + "，补全它。"
		t.Answer = textAnswer(f)
		d.title = "缺了几个字"
	case model.ModeQuiz:
		t.Prompt = desc + "是哪一年？到现场找到它，再选。"
		t.Answer = textAnswer(f)
		t.Choices = yearChoices(f.Value, idx)
		d.title = "刻进石头的年份"
	case model.ModeGamified:
		t.Prompt = "使用技能卡「鹰眼」：全队只有一次机会，" + desc + "，数清楚再提交。"
		t.Answer = textAnswer(f)
		d.title = "鹰眼技能卡"
	default:
		t.Prompt = "到了以后仔细看：" + desc + "。"
		t.Answer = textAnswer(f)
		d.title = observeTitle[f.Kind]
		if d.title == "" {
			d.title = "看仔细的人才能过"
		}
	}
	if t.Answer.Type == "text" {
		d.spec = answerSpec(t.Answer.Value)
	}
	t.Hints = hints(sp.p, prev, f, o.mode, t.Answer.Value)
	d.task = t
	return d
}

var observeTitle = map[string]string{
	"count": "数清楚的人才能过", "color": "颜色会说话", "shape": "轮廓里的答案", "date": "刻在上面的年份", "text": "写在墙上的字",
}

func rationale(f model.Feature, mode model.TaskMode) string {
	switch mode {
	case model.ModePhotoReplicate:
		return "机位复刻把攻略笔记里的推荐视角变成任务：参考画面只描述构图，必须站到现场才能拍出来。"
	case model.ModeExperience, model.ModeSocial:
		return "这一题不考答案，考的是停下来——体验类任务给紧凑的路线留一个呼吸口。"
	}
	kind := map[string]string{"count": "数量", "color": "颜色", "shape": "形状", "date": "年份", "text": "文字"}[f.Kind]
	if f.Stable {
		return fmt.Sprintf("答案锚定在一个长期不变的现场%s特征上，只有到场的人能核对；题面不点名地标，防止直接搜索作答。", kind)
	}
	return fmt.Sprintf("答案来自现场%s特征，题面不点名地标，需要到场观察。", kind)
}

func textAnswer(f model.Feature) model.Answer {
	a := model.Answer{Type: "text", Value: f.Value}
	if isNumber(f.Value) {
		if n, err := strconv.Atoi(f.Value); err == nil && n < 100 {
			a.Accept = append(a.Accept, chineseNumber(n))
		}
	}
	if f.Kind == "color" {
		if r := []rune(f.Value); len(r) == 2 && r[1] == '色' {
			a.Accept = append(a.Accept, string(r[0]))
		} else if len(r) == 1 {
			a.Accept = append(a.Accept, f.Value+"色")
		}
	}
	return a
}

func hints(p, prev *model.POI, f model.Feature, mode model.TaskMode, value string) []string {
	var h1 string
	if prev == nil {
		h1 = fmt.Sprintf("起点在%s片区。打开地图上的第一个红点，到了再看题。", p.Region)
	} else {
		m := geo.WalkMeters(prev.Lng, prev.Lat, p.Lng, p.Lat)
		h1 = fmt.Sprintf("从上一站往%s走，大约 %d 米、%d 分钟。", bearing(prev.Lng, prev.Lat, p.Lng, p.Lat), int(m/50)*50, geo.WalkMinutes(m))
	}
	h2 := "要找的东西：" + strings.TrimSuffix(f.Desc, "。") + "。站在正面看，比贴近看更清楚。"
	var h3 string
	switch {
	case mode == model.ModePhotoReplicate:
		h3 = "先找参照物再找角度：退后几步，让主体占满画面的三分之二。"
	case mode == model.ModeExperience:
		h3 = "不用拍照，不用答题，这一站只要你停下来。"
	case isNumber(value):
		n, _ := strconv.Atoi(value)
		lo, hi := n-n%10, n-n%10+9
		if n < 10 {
			lo, hi = 1, 9
		}
		if len(value) == 4 {
			lo, hi = n-n%10, n-n%10+9
			h3 = fmt.Sprintf("答案在 %d 到 %d 之间。", lo, hi)
		} else {
			h3 = fmt.Sprintf("答案在 %d 到 %d 之间，别漏了边上的。", lo, hi)
		}
	case value != "":
		r := []rune(value)
		h3 = fmt.Sprintf("答案共 %d 个字符，第一个是「%s」。", len(r), string(r[0]))
	}
	var h4 string
	if value != "" && mode != model.ModeExperience && mode != model.ModePhotoReplicate {
		h4 = fmt.Sprintf("答案是「%s」。%s", value, rationale(f, mode))
	} else {
		h4 = "完成这一站本身就是答案。" + rationale(f, mode)
	}
	return []string{h1, h2, h3, h4}
}

// answerSpec 答案格式锚：提前告诉玩家位数与字符类型（PolisSH 实证的关键设计）。
func answerSpec(v string) string {
	r := []rune(v)
	switch {
	case isNumber(v):
		return fmt.Sprintf("%d 位数字", len(r))
	case allHan(r):
		return fmt.Sprintf("%d 个汉字", len(r))
	case allLatin(r):
		return fmt.Sprintf("%d 个英文字母", len(r))
	}
	return fmt.Sprintf("%d 个字符", len(r))
}

// maskText 遮住约 40% 的字符（保留首字），生成残缺题面。
func maskText(v string) string {
	r := []rune(v)
	if len(r) <= 1 {
		return "□"
	}
	out := make([]rune, len(r))
	for i, c := range r {
		if i > 0 && (i%5 == 1 || i%5 == 3) {
			out[i] = '□'
		} else {
			out[i] = c
		}
	}
	if !slices.Contains(out, '□') {
		out[len(out)-1] = '□'
	}
	return string(out)
}

// yearChoices 年份选择题：正确答案 + 三个干扰项，位置随 idx 轮换避免总在同一格。
func yearChoices(v string, idx int) []string {
	n, _ := strconv.Atoi(v)
	cs := []string{strconv.Itoa(n - 7), strconv.Itoa(n + 4), strconv.Itoa(n - 15)}
	pos := idx % 4
	return slices.Insert(cs, pos, v)
}

func isNumber(s string) bool {
	if s == "" {
		return false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

func allHan(r []rune) bool {
	for _, c := range r {
		if !unicode.Is(unicode.Han, c) {
			return false
		}
	}
	return len(r) > 0
}

func allLatin(r []rune) bool {
	for _, c := range r {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z') {
			return false
		}
	}
	return len(r) > 0
}

func chineseNumber(n int) string {
	digits := []string{"零", "一", "二", "三", "四", "五", "六", "七", "八", "九"}
	switch {
	case n < 10:
		return digits[n]
	case n < 20:
		if n == 10 {
			return "十"
		}
		return "十" + digits[n%10]
	default:
		s := digits[n/10] + "十"
		if n%10 != 0 {
			s += digits[n%10]
		}
		return s
	}
}
