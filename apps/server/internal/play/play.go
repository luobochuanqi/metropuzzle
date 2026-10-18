// Package play 是游玩引擎：纯图遍历推进状态，不经过 LLM，保证现场响应实时。
package play

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

var (
	ErrNodeLocked   = errors.New("这个点位还没解锁")
	ErrNodeUnknown  = errors.New("没有这个点位")
	ErrAlreadySolve = errors.New("这个点位已经解开了")
	ErrNoMoreHints  = errors.New("提示已经全部领取")
	ErrFinished     = errors.New("探险已经完赛")
	ErrWrongType    = errors.New("这个任务不接受这种提交方式")
	ErrUseFinale    = errors.New("终点的谜题就是终局口令，请在终局页提交")
)

// HintPenaltyPct 每领取一级提示扣该点位分值的百分比；四级全领最多扣 60%，保住完成的意义。
const HintPenaltyPct = 15

// FinaleBonus 终局口令答对的额外分。
const FinaleBonus = 30

// DefaultGPSToleranceM gps 类答案默认判定半径。
const DefaultGPSToleranceM = 80

// Challenges 会话手势挑战：拍照题要求队员在画面里比出来，网图无法满足；公开下发，不是秘密。
var Challenges = []string{"比耶", "竖大拇指", "双手比心", "单手比 OK", "握拳举过头顶", "张开五指挡在镜头一角", "双手比框", "伸出三根手指"}

func NewSession(a *model.Adventure, id, token, team string, size int, now time.Time) *model.Session {
	s := &model.Session{
		ID: id, Token: token, AdventureID: a.ID, TeamName: team, TeamSize: size,
		Unlocked: []string{}, Solved: []string{}, Arrived: []string{},
		HintsUsed: map[string]int{}, Attempts: map[string]int{}, Photos: []model.Photo{}, Memories: []model.Photo{},
		StartedAt: now, Challenge: a.Challenge,
	}
	if s.Challenge == "" {
		s.Challenge = Challenges[rand.IntN(len(Challenges))]
	}
	for _, u := range a.Unlocks {
		if u.From == "" && u.Condition != model.OnAnyKOf {
			s.Unlocked = appendUnique(s.Unlocked, u.To)
		}
	}
	Propagate(a, s)
	return s
}

// Reveal 是答对后才下发的内容。
type Reveal struct {
	NodeID    string `json:"node_id"`
	POIName   string `json:"poi_name"`
	Fragment  string `json:"fragment,omitempty"`
	Rationale string `json:"rationale"`
	Answer    string `json:"answer"`
	Story     string `json:"story,omitempty"`
}

type AnswerResult struct {
	Correct bool   `json:"correct"`
	Message string `json:"message"`
	// Judged 拍照题由视觉模型给出了判定；false 表示退回人审
	Judged        bool           `json:"judged,omitempty"`
	Reveal        *Reveal        `json:"reveal,omitempty"`
	NewlyUnlocked []string       `json:"newly_unlocked"`
	Finished      bool           `json:"finished"`
	Session       *model.Session `json:"session"`
}

func findNode(a *model.Adventure, id string) (*model.Node, error) {
	for i := range a.Nodes {
		if a.Nodes[i].ID == id {
			return &a.Nodes[i], nil
		}
	}
	return nil, ErrNodeUnknown
}

func checkOpen(a *model.Adventure, s *model.Session, nodeID string) (*model.Node, error) {
	if s.FinishedAt != nil {
		return nil, ErrFinished
	}
	n, err := findNode(a, nodeID)
	if err != nil {
		return nil, err
	}
	if !slices.Contains(s.Unlocked, nodeID) {
		return nil, ErrNodeLocked
	}
	if slices.Contains(s.Solved, nodeID) {
		return nil, ErrAlreadySolve
	}
	return n, nil
}

// Answer 判定文本 / gps / action 类提交。photo 类走 SubmitPhoto。
func Answer(a *model.Adventure, s *model.Session, nodeID, input string, now time.Time) (*AnswerResult, error) {
	n, err := checkOpen(a, s, nodeID)
	if err != nil {
		return nil, err
	}
	if n.Kind == model.KindFinal && a.Finale != nil {
		return nil, ErrUseFinale
	}
	if n.Task == nil {
		// 无任务节点（叙事/终点打卡）：到达即视为完成
		return solve(a, s, n, now), nil
	}
	s.Attempts[nodeID]++
	var ok bool
	switch n.Task.Answer.Type {
	case "text", "":
		ok = MatchText(n.Task.Answer, input)
	case "action":
		ok = Normalize(input) == "done"
	case "gps":
		ok, err = matchGPS(n, input)
		if err != nil {
			return nil, err
		}
	default:
		return nil, ErrWrongType
	}
	if !ok {
		return &AnswerResult{Correct: false, Message: wrongMessage(n, s.Attempts[nodeID]), NewlyUnlocked: []string{}, Session: s}, nil
	}
	return solve(a, s, n, now), nil
}

// PhotoVerdict 是视觉模型对一张任务照片的判定；Reason 是给玩家的可操作反馈。
type PhotoVerdict struct {
	Pass   bool   `json:"pass"`
	Reason string `json:"reason"`
}

// PhotoNode 校验节点可接受拍照提交；落盘和调模型之前先拦住非法请求。
func PhotoNode(a *model.Adventure, s *model.Session, nodeID string) (*model.Node, error) {
	n, err := checkOpen(a, s, nodeID)
	if err != nil {
		return nil, err
	}
	if n.Task == nil || n.Task.Answer.Type != "photo" {
		return nil, ErrWrongType
	}
	return n, nil
}

// SubmitPhoto 按判定推进：v 为 nil 表示模型不可用，照片存档视为完成并标注"待人审"；
// 判不过则不解题，玩家按 Reason 补拍重交。
func SubmitPhoto(a *model.Adventure, s *model.Session, nodeID, url string, v *PhotoVerdict, now time.Time) (*AnswerResult, error) {
	n, err := PhotoNode(a, s, nodeID)
	if err != nil {
		return nil, err
	}
	s.Attempts[nodeID]++
	if v != nil && !v.Pass {
		return &AnswerResult{Correct: false, Judged: true, Message: v.Reason, NewlyUnlocked: []string{}, Session: s}, nil
	}
	s.Photos = append(s.Photos, model.Photo{NodeID: nodeID, URL: url, At: now})
	r := solve(a, s, n, now)
	if v == nil {
		r.Message = "照片已存档 · 待人审。" + r.Message
	} else {
		r.Judged = true
		r.Message = "AI 核验通过：" + v.Reason + "。" + strings.TrimPrefix(r.Message, "答对了。")
	}
	return r, nil
}

func solve(a *model.Adventure, s *model.Session, n *model.Node, now time.Time) *AnswerResult {
	before := slices.Clone(s.Unlocked)
	s.Solved = appendUnique(s.Solved, n.ID)
	s.Arrived = appendUnique(s.Arrived, n.ID)
	s.Score += NodeScore(n, s.HintsUsed[n.ID])
	Propagate(a, s)
	newly := []string{}
	for _, id := range s.Unlocked {
		if !slices.Contains(before, id) {
			newly = append(newly, id)
		}
	}
	if a.Finale == nil && n.Kind == model.KindFinal {
		finish(s, now)
	}
	msg := "答对了。"
	if len(newly) > 0 {
		msg += fmt.Sprintf("新开启 %d 处。", len(newly))
	} else if a.Finale != nil && AllSolved(a, s) {
		msg += "所有碎片已集齐，去拼出终局口令。"
	}
	return &AnswerResult{Correct: true, Message: msg, Reveal: RevealOf(n), NewlyUnlocked: newly, Finished: s.FinishedAt != nil, Session: s}
}

// NodeScore 点位得分 = 分值 × (1 − 提示级数 × 15%)。
func NodeScore(n *model.Node, hints int) int {
	return n.Points * (100 - HintPenaltyPct*min(hints, 4)) / 100
}

func finish(s *model.Session, now time.Time) {
	t := now
	s.FinishedAt = &t
	s.ElapsedSec = int(now.Sub(s.StartedAt).Seconds())
}

// propagate 反复应用解锁规则直到不动点：any_k_of 汇合节点可能被链式触发。
func Propagate(a *model.Adventure, s *model.Session) {
	for changed := true; changed; {
		changed = false
		for _, u := range a.Unlocks {
			if slices.Contains(s.Unlocked, u.To) {
				continue
			}
			var open bool
			switch u.Condition {
			case model.OnSolve:
				open = u.From == "" || slices.Contains(s.Solved, u.From)
			case model.OnArrive:
				open = u.From == "" || slices.Contains(s.Arrived, u.From)
			case model.OnAnyKOf:
				k := 0
				for _, id := range u.Of {
					if slices.Contains(s.Solved, id) {
						k++
					}
				}
				open = k >= max(u.K, 1)
			}
			if open {
				s.Unlocked = append(s.Unlocked, u.To)
				changed = true
			}
		}
	}
}

// AllSolved 判断终局前的点位是否全部解完（终局口令的前置条件）。
// 有 Finale 的活动里，final 节点就是终局地点，它的谜题即终局口令，由 Finale 解开。
func AllSolved(a *model.Adventure, s *model.Session) bool {
	for _, n := range a.Nodes {
		if n.Kind == model.KindNarrative || (n.Kind == model.KindFinal && a.Finale != nil) {
			continue
		}
		if !slices.Contains(s.Solved, n.ID) {
			return false
		}
	}
	return true
}

func Arrive(a *model.Adventure, s *model.Session, nodeID string) error {
	if _, err := findNode(a, nodeID); err != nil {
		return err
	}
	if !slices.Contains(s.Unlocked, nodeID) {
		return ErrNodeLocked
	}
	s.Arrived = appendUnique(s.Arrived, nodeID)
	Propagate(a, s)
	return nil
}

// CheckMemory 拍照记忆只允许在已解锁的点位留下；完赛后仍可补拍。
func CheckMemory(a *model.Adventure, s *model.Session, nodeID string) error {
	if _, err := findNode(a, nodeID); err != nil {
		return err
	}
	if !slices.Contains(s.Unlocked, nodeID) {
		return ErrNodeLocked
	}
	return nil
}

type HintResult struct {
	Level int    `json:"level"`
	Text  string `json:"text"`
	// Hints 该点位已领取的全部正文：队友可能在别的设备上领过前几级，一并带回，客户端不必再拼
	Hints   []string       `json:"hints"`
	Session *model.Session `json:"session"`
}

func Hint(a *model.Adventure, s *model.Session, nodeID string) (*HintResult, error) {
	n, err := checkOpen(a, s, nodeID)
	if err != nil {
		return nil, err
	}
	if n.Task == nil || s.HintsUsed[nodeID] >= len(n.Task.Hints) {
		return nil, ErrNoMoreHints
	}
	s.HintsUsed[nodeID]++
	lv := s.HintsUsed[nodeID]
	return &HintResult{Level: lv, Text: n.Task.Hints[lv-1], Hints: n.Task.Hints[:lv], Session: s}, nil
}

type FinaleResult struct {
	Correct bool           `json:"correct"`
	Message string         `json:"message"`
	Reveal  string         `json:"reveal,omitempty"`
	Session *model.Session `json:"session"`
}

func Finale(a *model.Adventure, s *model.Session, input string, now time.Time) (*FinaleResult, error) {
	if a.Finale == nil {
		return nil, errors.New("这场探险没有终局口令")
	}
	if s.FinishedAt != nil {
		return &FinaleResult{Correct: true, Message: "已经完赛", Reveal: a.Finale.Reveal, Session: s}, nil
	}
	if !AllSolved(a, s) {
		return nil, errors.New("还有点位没解开，碎片不全")
	}
	s.Attempts["__finale"]++
	if !MatchText(model.Answer{Value: a.Finale.Answer}, input) {
		return &FinaleResult{Correct: false, Message: fmt.Sprintf("口令不对。对照终局规则再排一次（第 %d 次尝试）", s.Attempts["__finale"]), Session: s}, nil
	}
	s.FinaleDone = true
	s.Score += FinaleBonus
	for _, n := range a.Nodes {
		if n.Kind == model.KindFinal && !slices.Contains(s.Solved, n.ID) {
			s.Solved = append(s.Solved, n.ID)
			s.Arrived = appendUnique(s.Arrived, n.ID)
			s.Score += n.Points
		}
	}
	finish(s, now)
	return &FinaleResult{Correct: true, Message: "口令正确，探险完成。", Reveal: a.Finale.Reveal, Session: s}, nil
}

func RevealOf(n *model.Node) *Reveal {
	r := &Reveal{NodeID: n.ID, Fragment: n.Fragment}
	if n.POI != nil {
		r.POIName = n.POI.Name
	}
	if n.Task != nil {
		r.Rationale, r.Story = n.Task.Rationale, n.Task.Reveal
		if n.Task.Answer.Type == "text" || n.Task.Answer.Type == "" {
			r.Answer = n.Task.Answer.Value
		}
	}
	return r
}

func wrongMessage(n *model.Node, attempts int) string {
	spec := ""
	if n.AnswerSpec != "" {
		spec = "，答案格式：" + n.AnswerSpec
	}
	if attempts >= 3 && n.Task != nil && len(n.Task.Hints) > 0 {
		return fmt.Sprintf("还不对（第 %d 次）%s。卡住了可以领一级提示。", attempts, spec)
	}
	return fmt.Sprintf("还不对（第 %d 次）%s。", attempts, spec)
}

// MatchText 规范化后与标准答案及同义写法比对。
func MatchText(ans model.Answer, input string) bool {
	in := Normalize(input)
	if in == "" {
		return false
	}
	if in == Normalize(ans.Value) {
		return true
	}
	for _, alt := range ans.Accept {
		if in == Normalize(alt) {
			return true
		}
	}
	return false
}

// Normalize 全角转半角、转小写、去掉空白/标点/符号，让"Ｓｈａｎｇｈａｉ！"与"shanghai"等价。
func Normalize(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == 0x3000:
			continue
		case r >= 0xFF01 && r <= 0xFF5E:
			r -= 0xFEE0
		}
		if unicode.IsSpace(r) || unicode.IsPunct(r) || unicode.IsSymbol(r) {
			continue
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return b.String()
}

func matchGPS(n *model.Node, input string) (bool, error) {
	if n.POI == nil {
		return false, errors.New("点位缺少坐标")
	}
	var lng, lat float64
	if _, err := fmt.Sscanf(strings.ReplaceAll(input, " ", ""), "%f,%f", &lng, &lat); err != nil {
		return false, errors.New("定位格式应为 经度,纬度")
	}
	tol := float64(DefaultGPSToleranceM)
	if n.Task.Answer.Tolerance != "" {
		fmt.Sscanf(n.Task.Answer.Tolerance, "%f", &tol)
	}
	return geo.Haversine(lng, lat, n.POI.Lng, n.POI.Lat) <= tol, nil
}

func appendUnique(xs []string, x string) []string {
	if slices.Contains(xs, x) {
		return xs
	}
	return append(xs, x)
}
