package community

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// session 先查真实会话，再查内存里的演示会话（演示会话也要能出海报）。
func (c *Service) session(ctx context.Context, id string) (*model.Session, error) {
	s, err := c.st.GetSession(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		if d, ok := seed.DemoSession(id); ok {
			return d, nil
		}
	}
	return s, err
}

// shown 是否可以披露该节点的真实地名：完赛后全部披露，未完赛只披露已解出的。
func shown(s *model.Session, nodeID string) bool {
	return s.FinishedAt != nil || slices.Contains(s.Solved, nodeID)
}

type Stop struct {
	Name  string  `json:"name"`
	Lng   float64 `json:"lng"`
	Lat   float64 `json:"lat"`
	Image string  `json:"image,omitempty"`
}

// stops 按路线顺序列出可披露的点位，同一 POI 只出现一次。
func stops(a *model.Adventure, s *model.Session) []Stop {
	out := []Stop{}
	seen := map[string]bool{}
	for _, n := range a.Nodes {
		if n.POI == nil || seen[n.POI.ID] || !shown(s, n.ID) {
			continue
		}
		seen[n.POI.ID] = true
		st := Stop{Name: n.POI.Name, Lng: n.POI.Lng, Lat: n.POI.Lat}
		if len(n.POI.Images) > 0 {
			st.Image = n.POI.Images[0]
		}
		out = append(out, st)
	}
	return out
}

// minPhotos 海报与时间线封面至少需要的图数。
const minPhotos = 3

// photos 会话照片 + 拍照记忆；不足 minPhotos 时用可披露点位的图补齐。
// 封面所在点位的图本就公开（卡片封面），未完赛时也可用来补齐。
func photos(a *model.Adventure, s *model.Session) []string {
	out := []string{}
	add := func(u string) {
		if u != "" && !slices.Contains(out, u) {
			out = append(out, u)
		}
	}
	for _, p := range s.Photos {
		add(p.URL)
	}
	for _, p := range s.Memories {
		add(p.URL)
	}
	cover := play.CoverOf(a)
	for round := 0; len(out) < minPhotos && round < 5; round++ {
		for _, n := range a.Nodes {
			if len(out) >= minPhotos {
				break
			}
			if n.POI != nil && len(n.POI.Images) > round && (shown(s, n.ID) || n.POI.Images[0] == cover) {
				add(n.POI.Images[round])
			}
		}
	}
	if len(out) < minPhotos {
		add(cover)
	}
	return out
}

// footprint 已走过的真实步行轨迹：两端都已解出的路段拼接其沿路折线；路段缺折线时退回站点直连。
func footprint(a *model.Adventure, s *model.Session) [][2]float64 {
	solved := func(id string) bool { return slices.Contains(s.Solved, id) }
	out := [][2]float64{}
	for _, seg := range a.Segments {
		if !solved(seg.From) || !solved(seg.To) || len(seg.Polyline) < 2 {
			continue
		}
		pts := seg.Polyline
		if len(out) > 0 && out[len(out)-1] == pts[0] {
			pts = pts[1:]
		}
		out = append(out, pts...)
	}
	if len(out) > 0 {
		return out
	}
	for _, n := range a.Nodes {
		if n.POI != nil && solved(n.ID) {
			out = append(out, [2]float64{n.POI.Lng, n.POI.Lat})
		}
	}
	return out
}

type ShareCard struct {
	Session   *model.Session `json:"session"`
	Adventure play.Card      `json:"adventure"`
	Rank      int            `json:"rank,omitempty"`
	Footprint [][2]float64   `json:"footprint"`
	Stops     []Stop         `json:"stops"`
	Photos    []string       `json:"photos"`
}

func (c *Service) Share(ctx context.Context, sid string) (*ShareCard, error) {
	s, err := c.session(ctx, sid)
	if err != nil {
		return nil, err
	}
	a, err := c.st.GetAdventure(ctx, s.AdventureID)
	if err != nil {
		return nil, err
	}
	a.Stats = c.Stats(ctx, a)
	return &ShareCard{
		Session: s, Adventure: play.CardOf(a), Rank: c.TeamRank(ctx, s),
		Footprint: footprint(a, s), Stops: stops(a, s), Photos: photos(a, s),
	}, nil
}

type Badge struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	Desc   string `json:"desc"`
	Earned bool   `json:"earned"`
}

type Totals struct {
	Adventures int      `json:"adventures"`
	Finished   int      `json:"finished"`
	Km         float64  `json:"km"`
	Hours      float64  `json:"hours"`
	Points     int      `json:"points"`
	Cities     []string `json:"cities"`
}

type TimelineItem struct {
	SessionID  string     `json:"session_id"`
	Adventure  play.Card  `json:"adventure"`
	TeamName   string     `json:"team_name"`
	StartedAt  time.Time  `json:"started_at"`
	FinishedAt *time.Time `json:"finished_at,omitempty"`
	ElapsedSec int        `json:"elapsed_sec"`
	Score      int        `json:"score"`
	Rank       int        `json:"rank,omitempty"`
	Photos     []string   `json:"photos"`
	Mine       bool       `json:"mine"`
}

type Profile struct {
	User       model.ProfileUser `json:"user"`
	Timeline   []TimelineItem    `json:"timeline"`
	Totals     Totals            `json:"totals"`
	Badges     []Badge           `json:"badges"`
	Footprints [][][2]float64    `json:"footprints"`
	Events     []string          `json:"events"`
}

// Profile 时间线 = 本机真实会话（按开局倒序）+ 演示用户历史；统计与徽章基于时间线全部条目。
func (c *Service) Profile(ctx context.Context, ids []string) (*Profile, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	var mine []*model.Session
	for _, id := range ids {
		s, err := c.st.GetSession(ctx, id)
		if errors.Is(err, store.ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		mine = append(mine, s)
	}
	byStart := func(x, y *model.Session) int { return y.StartedAt.Compare(x.StartedAt) }
	slices.SortFunc(mine, byStart)
	var demo []*model.Session
	d := seed.Demo()
	for i := range d.Sessions {
		demo = append(demo, &d.Sessions[i])
	}
	slices.SortFunc(demo, byStart)

	out := &Profile{User: d.User, Timeline: []TimelineItem{}, Badges: []Badge{}, Footprints: [][][2]float64{}, Totals: Totals{Cities: []string{}}}
	var zeroHint, night, region, generated, team bool
	for k, s := range append(mine, demo...) {
		a, ok := sn.byID[s.AdventureID]
		if !ok {
			continue
		}
		item := TimelineItem{
			SessionID: s.ID, Adventure: play.CardOf(a), TeamName: s.TeamName, StartedAt: s.StartedAt,
			FinishedAt: s.FinishedAt, ElapsedSec: s.ElapsedSec, Score: s.Score, Rank: c.TeamRank(ctx, s),
			Photos: photos(a, s), Mine: k < len(mine),
		}
		out.Timeline = append(out.Timeline, item)
		out.Totals.Adventures++
		out.Totals.Points += s.Score
		if !slices.Contains(out.Totals.Cities, a.City) {
			out.Totals.Cities = append(out.Totals.Cities, a.City)
		}
		if fp := footprint(a, s); len(fp) > 0 {
			out.Footprints = append(out.Footprints, fp)
		}
		for _, seg := range a.Segments {
			if slices.Contains(s.Solved, seg.From) && slices.Contains(s.Solved, seg.To) {
				out.Totals.Km += float64(seg.Meters) / 1000
			}
		}
		if s.FinishedAt != nil {
			out.Totals.Finished++
			out.Totals.Hours += float64(s.ElapsedSec) / 3600
			zeroHint = zeroHint || totalHints(s) == 0
			night = night || s.FinishedAt.Hour() >= 19 || s.FinishedAt.Hour() < 5
			region = region || a.Format == model.FormatRegionUnlock
			generated = generated || a.Origin == model.OriginGenerated
			team = team || s.TeamSize >= 3
		}
	}
	out.Totals.Km = round1(out.Totals.Km)
	out.Events = append([]string{}, d.Events...)
	out.Totals.Hours = round1(out.Totals.Hours)
	out.Badges = []Badge{
		{"first_seal", "第一枚火漆", "完成第一场探险", out.Totals.Finished >= 1},
		{"no_hint", "不看地图的人", "零提示完赛一场", zeroHint},
		{"night_owl", "亮灯以后", "在 19 点后完赛", night},
		{"nonlinear", "迷宫里的地图", "完成一场区域解锁赛制", region},
		{"genesis", "第一读者", "完赛一场 Agent 现场生成的探险", generated},
		{"party", "四人成局", "三人以上组队完赛", team},
		{"ten_km", "十公里的城", "累计探索步行 10 公里", out.Totals.Km >= 10},
		{"two_cities", "双城记", "在两座城市完成探险", len(out.Totals.Cities) >= 2},
	}
	return out, nil
}
