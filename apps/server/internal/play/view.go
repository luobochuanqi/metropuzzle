package play

import (
	"slices"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// 公开视图：答案、提示正文、碎片、地点真名都留在服务端，前端只拿得到"能玩"所需的信息。

type PublicTask struct {
	Mode          model.TaskMode `json:"mode"`
	Prompt        string         `json:"prompt"`
	HintsCount    int            `json:"hints_count"`
	AnswerType    string         `json:"answer_type"`
	Difficulty    int            `json:"difficulty"`
	Choices       []string       `json:"choices,omitempty"`
	Frame         string         `json:"frame,omitempty"`
	Accessibility []string       `json:"accessibility,omitempty"`
	AntiCloud     bool           `json:"anti_cloud"`
}

type PublicPOI struct {
	ID     string  `json:"id"`
	Lng    float64 `json:"lng"`
	Lat    float64 `json:"lat"`
	Region string  `json:"region"`
	// 以下字段只在点位答对后填充
	Name         string   `json:"name,omitempty"`
	Introduction string   `json:"introduction,omitempty"`
	Tags         []string `json:"tags,omitempty"`
	HasTicket    bool     `json:"has_ticket,omitempty"`
	OpenHours    string   `json:"open_hours,omitempty"`
}

type PublicNode struct {
	ID         string         `json:"id"`
	Kind       model.NodeKind `json:"kind"`
	Title      string         `json:"title"`
	Zone       string         `json:"zone,omitempty"`
	POI        *PublicPOI     `json:"poi,omitempty"`
	Story      string         `json:"story"`
	Task       *PublicTask    `json:"task,omitempty"`
	AnswerSpec string         `json:"answer_spec,omitempty"`
	Media      []model.Media  `json:"media,omitempty"`
	// Backdrop 答题页背景图，只对已解锁节点下发
	Backdrop string `json:"backdrop,omitempty"`
	Points   int    `json:"points"`
}

type PublicFinale struct {
	Prompt     string `json:"prompt"`
	AnswerSpec string `json:"answer_spec"`
	// Answer 只在本会话终局解开后由 StateOf 填入：口令不一定是路线顺序，回看时要按它排碎片
	Answer string `json:"answer,omitempty"`
}

type PublicQuality struct {
	Review string             `json:"review"`
	Scores map[string]float64 `json:"scores,omitempty"`
	Checks []model.Check      `json:"checks,omitempty"`
}

type PublicAdventure struct {
	ID            string          `json:"id"`
	Title         string          `json:"title"`
	Subtitle      string          `json:"subtitle"`
	Theme         string          `json:"theme"`
	Worldview     string          `json:"worldview"`
	Format        model.Format    `json:"format"`
	Scope         model.Scope     `json:"scope"`
	City          string          `json:"city"`
	Region        string          `json:"region"`
	DurationHours float64         `json:"duration_hours"`
	DistanceKm    float64         `json:"distance_km"`
	TeamSize      string          `json:"team_size"`
	Difficulty    int             `json:"difficulty"`
	BestTime      string          `json:"best_time,omitempty"`
	Tags          []string        `json:"tags,omitempty"`
	Cover         string          `json:"cover,omitempty"`
	Origin        model.Origin    `json:"origin"`
	Quality       PublicQuality   `json:"quality"`
	Stats         model.Stats     `json:"stats"`
	Nodes         []PublicNode    `json:"nodes"`
	Unlocks       []model.Unlock  `json:"unlocks"`
	Segments      []model.Segment `json:"segments"`
	Finale        *PublicFinale   `json:"finale,omitempty"`
	CreatedAt     time.Time       `json:"created_at"`
	CreatedBy     string          `json:"created_by"`
	NPC           PublicNPC       `json:"npc"`
}

// PublicNPC 人设只给模型看，前端只拿名字和开场白。
type PublicNPC struct {
	Name     string `json:"name"`
	Greeting string `json:"greeting"`
}

// NPCOf 补齐 NPC：生成的活动多半没写，按委托方 AI 助理的默认人设兜底。
func NPCOf(a *model.Adventure) model.NPC {
	var n model.NPC
	if a.NPC != nil {
		n = *a.NPC
	}
	if n.Name == "" {
		n.Name = "委托方的 AI 助理"
	}
	if n.Persona == "" {
		n.Persona = "你是本场探险委托方派来的 AI 助理。你只读得到服务器上的数据，看不见真实的城市，所以需要玩家替你走到现场、替你看。说话克制、好奇，带一点对「亲眼所见」的羡慕。"
	}
	if n.Greeting == "" {
		n.Greeting = "我是委托方的 AI 助理。我能查到楼有多高，却看不见它此刻的样子——你们替我去看吧。到了现场，把看到的告诉我，或者拍给我看。"
	}
	return n
}

// Public 生成公开视图：unlocked 中的节点下发背景图，solved 中的节点额外披露地点真名与简介。
func Public(a *model.Adventure, unlocked, solved []string) *PublicAdventure {
	npc := NPCOf(a)
	p := &PublicAdventure{
		ID: a.ID, Title: a.Title, Subtitle: a.Subtitle, Theme: a.Theme, Worldview: a.Worldview,
		Format: a.Format, Scope: a.Scope, City: a.City, Region: a.Region,
		DurationHours: a.DurationHours, DistanceKm: a.DistanceKm, TeamSize: a.TeamSize,
		Difficulty: a.Difficulty, BestTime: a.BestTime, Tags: a.Tags, Origin: a.Origin, Cover: CoverOf(a),
		Quality: PublicQuality{Review: a.Quality.Review, Scores: a.Quality.Scores, Checks: a.Quality.Checks},
		Stats:   a.Stats, Unlocks: a.Unlocks, Segments: a.Segments,
		CreatedAt: a.CreatedAt, CreatedBy: a.CreatedBy, NPC: PublicNPC{Name: npc.Name, Greeting: npc.Greeting},
		Nodes: make([]PublicNode, 0, len(a.Nodes)),
	}
	if p.Unlocks == nil {
		p.Unlocks = []model.Unlock{}
	}
	if p.Segments == nil {
		p.Segments = []model.Segment{}
	}
	if a.Finale != nil {
		p.Finale = &PublicFinale{Prompt: a.Finale.Prompt, AnswerSpec: a.Finale.AnswerSpec}
	}
	for _, n := range a.Nodes {
		pn := PublicNode{
			ID: n.ID, Kind: n.Kind, Title: n.Title, Zone: n.Zone, Story: n.Story,
			AnswerSpec: n.AnswerSpec, Media: n.Media, Points: n.Points,
		}
		if n.POI != nil {
			pp := &PublicPOI{ID: n.POI.ID, Lng: n.POI.Lng, Lat: n.POI.Lat, Region: n.POI.Region}
			if slices.Contains(solved, n.ID) {
				pp.Name, pp.Introduction, pp.Tags = n.POI.Name, n.POI.Introduction, n.POI.Tags
				pp.HasTicket, pp.OpenHours = n.POI.HasTicket, n.POI.OpenHours
			}
			if len(n.POI.Images) > 0 && slices.Contains(unlocked, n.ID) {
				pn.Backdrop = n.POI.Images[0]
			}
			pn.POI = pp
		}
		if t := n.Task; t != nil {
			at := t.Answer.Type
			if at == "" {
				at = "text"
			}
			pn.Task = &PublicTask{
				Mode: t.Mode, Prompt: t.Prompt, HintsCount: len(t.Hints), AnswerType: at,
				Difficulty: t.Difficulty, Choices: t.Choices, Frame: t.Frame,
				Accessibility: t.Accessibility, AntiCloud: t.Verify.AntiCloud,
			}
		}
		p.Nodes = append(p.Nodes, pn)
	}
	return p
}

type Card struct {
	ID            string       `json:"id"`
	Title         string       `json:"title"`
	Subtitle      string       `json:"subtitle"`
	Theme         string       `json:"theme"`
	Format        model.Format `json:"format"`
	Scope         model.Scope  `json:"scope"`
	City          string       `json:"city"`
	Region        string       `json:"region"`
	DurationHours float64      `json:"duration_hours"`
	DistanceKm    float64      `json:"distance_km"`
	TeamSize      string       `json:"team_size"`
	Difficulty    int          `json:"difficulty"`
	BestTime      string       `json:"best_time,omitempty"`
	Tags          []string     `json:"tags,omitempty"`
	Origin        model.Origin `json:"origin"`
	Cover         string       `json:"cover,omitempty"`
	Stats         model.Stats  `json:"stats"`
	NodeCount     int          `json:"node_count"`
	Outline       [][2]float64 `json:"outline"`
	CreatedAt     time.Time    `json:"created_at"`
}

func CardOf(a *model.Adventure) Card {
	c := Card{
		ID: a.ID, Title: a.Title, Subtitle: a.Subtitle, Theme: a.Theme, Format: a.Format,
		Scope: a.Scope, City: a.City, Region: a.Region, DurationHours: a.DurationHours,
		DistanceKm: a.DistanceKm, TeamSize: a.TeamSize, Difficulty: a.Difficulty,
		BestTime: a.BestTime, Tags: a.Tags, Origin: a.Origin, Stats: a.Stats, Cover: CoverOf(a),
		CreatedAt: a.CreatedAt, Outline: [][2]float64{},
	}
	for _, n := range a.Nodes {
		if n.Kind == model.KindNarrative {
			continue
		}
		c.NodeCount++
		if n.POI != nil {
			c.Outline = append(c.Outline, [2]float64{n.POI.Lng, n.POI.Lat})
		}
	}
	return c
}

// CoverOf 封面：人工指定优先，否则取首个 checkpoint 点位的主图。
func CoverOf(a *model.Adventure) string {
	if a.Cover != "" {
		return a.Cover
	}
	for _, n := range a.Nodes {
		if n.Kind == model.KindCheckpoint && n.POI != nil && len(n.POI.Images) > 0 {
			return n.POI.Images[0]
		}
	}
	return ""
}

type State struct {
	Session   *model.Session      `json:"session"`
	Adventure *PublicAdventure    `json:"adventure"`
	Reveals   map[string]*Reveal  `json:"reveals"`
	Hints     map[string][]string `json:"hints"`
}

func StateOf(a *model.Adventure, s *model.Session) *State {
	st := &State{Session: s, Adventure: Public(a, s.Unlocked, s.Solved), Reveals: map[string]*Reveal{}, Hints: map[string][]string{}}
	if s.FinaleDone && st.Adventure.Finale != nil {
		st.Adventure.Finale.Answer = a.Finale.Answer
	}
	for _, n := range a.Nodes {
		if slices.Contains(s.Solved, n.ID) {
			st.Reveals[n.ID] = RevealOf(&n)
		}
		if k := s.HintsUsed[n.ID]; k > 0 && n.Task != nil {
			st.Hints[n.ID] = n.Task.Hints[:min(k, len(n.Task.Hints))]
		}
	}
	return st
}
