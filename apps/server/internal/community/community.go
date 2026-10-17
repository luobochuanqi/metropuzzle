// Package community 聚合货架、榜单、大厅、档案与分享：社区让已生成的内容被反复消费。
package community

import (
	"cmp"
	"context"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

type Service struct{ st *store.Store }

func New(st *store.Store) *Service { return &Service{st: st} }

// IsSeed 区分种子会话与真实会话：种子已计入活动的基线 stats，不能重复累计。
func IsSeed(s *model.Session) bool { return strings.HasPrefix(s.ID, "seed-") }

// snapshot 一次性读出活动与完赛会话，并把真实完赛叠加到基线统计上。
type snapshot struct {
	advs     []model.Adventure
	byID     map[string]*model.Adventure
	finished map[string][]model.Session
}

func (c *Service) load(ctx context.Context) (*snapshot, error) {
	advs, err := c.st.ListAdventures(ctx, "")
	if err != nil {
		return nil, err
	}
	ss, err := c.st.ListFinishedSessions(ctx, "")
	if err != nil {
		return nil, err
	}
	sn := &snapshot{advs: advs, byID: map[string]*model.Adventure{}, finished: map[string][]model.Session{}}
	for _, s := range ss {
		sn.finished[s.AdventureID] = append(sn.finished[s.AdventureID], s)
	}
	for i := range sn.advs {
		a := &sn.advs[i]
		a.Stats = Enrich(a.Stats, sn.finished[a.ID], time.Now())
		sn.byID[a.ID] = a
	}
	return sn, nil
}

// Enrich 基线统计 + 真实完赛：热度 Σ(1+0.25×(人数−1))；评分以基线为先验（权重封顶 50），
// 真实评分按 30 天半衰加权，防止老活动靠历史分霸榜。
func Enrich(base model.Stats, sessions []model.Session, now time.Time) model.Stats {
	st := base
	var rw, rsum, minutes float64
	zeroHint := 0
	real := 0
	for _, s := range sessions {
		if IsSeed(&s) || s.FinishedAt == nil {
			continue
		}
		real++
		st.Heat += 1 + 0.25*float64(max(s.TeamSize, 1)-1)
		minutes += float64(s.ElapsedSec) / 60
		if totalHints(&s) == 0 {
			zeroHint++
		}
		if s.Rating > 0 {
			age := now.Sub(*s.FinishedAt).Hours() / 24
			w := math.Pow(0.5, age/30)
			rw += w
			rsum += w * float64(s.Rating)
			st.RatingCount++
		}
	}
	if real == 0 {
		return st
	}
	n0 := float64(base.Completions)
	st.Completions = base.Completions + real
	st.AvgMinutes = round1((base.AvgMinutes*n0 + minutes) / float64(st.Completions))
	st.ZeroHintPct = round1((base.ZeroHintPct*n0/100 + float64(zeroHint)) / float64(st.Completions) * 100)
	if rw > 0 {
		prior := math.Min(float64(base.RatingCount), 50)
		st.Rating = round1((base.Rating*prior + rsum) / (prior + rw))
	}
	return st
}

func totalHints(s *model.Session) int {
	n := 0
	for _, v := range s.HintsUsed {
		n += v
	}
	return n
}

func round1(x float64) float64 { return math.Round(x*10) / 10 }

type Section struct {
	Key      string      `json:"key"`
	Title    string      `json:"title"`
	Subtitle string      `json:"subtitle,omitempty"`
	Items    []play.Card `json:"items"`
}

type Shelf struct {
	Featured []play.Card `json:"featured"`
	Sections []Section   `json:"sections"`
}

func (c *Service) Shelf(ctx context.Context) (*Shelf, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	out := &Shelf{Featured: []play.Card{}, Sections: []Section{}}
	for _, id := range seed.Featured() {
		if a, ok := sn.byID[id]; ok {
			out.Featured = append(out.Featured, play.CardOf(a))
		}
	}
	hot := slices.Clone(sn.advs)
	slices.SortFunc(hot, func(x, y model.Adventure) int { return cmp.Compare(y.Stats.Heat, x.Stats.Heat) })
	var hotCards, genCards, arcCards, crossCards []play.Card
	for i := range hot {
		a := &hot[i]
		if a.Origin != model.OriginGenerated && len(hotCards) < 6 {
			hotCards = append(hotCards, play.CardOf(a))
		}
		if a.Scope == model.ScopeCrossCity {
			crossCards = append(crossCards, play.CardOf(a))
		}
		if a.Origin == model.OriginArchived {
			arcCards = append(arcCards, play.CardOf(a))
		}
	}
	// 新近生成按时间倒序（ListAdventures 已排好）
	for i := range sn.advs {
		if a := &sn.advs[i]; a.Origin == model.OriginGenerated && len(genCards) < 8 {
			genCards = append(genCards, play.CardOf(a))
		}
	}
	add := func(key, title, sub string, items []play.Card) {
		if len(items) > 0 {
			out.Sections = append(out.Sections, Section{Key: key, Title: title, Subtitle: sub, Items: items})
		}
	}
	add("hot", "本周热门", "按完赛热度排序，组队完赛权重更高", hotCards)
	add("generated", "新近生成", "由 Agent 现场生成，完赛评分达标后进入社区沉淀", genCards)
	add("archived", "社区沉淀", "生成后被反复游玩、评分达标的路线，复用零算力", arcCards)
	add("cross_city", "跨城探险", "一张高铁票之外的城市", crossCards)
	return out, nil
}

func (c *Service) Cards(ctx context.Context, origin model.Origin) ([]play.Card, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	out := []play.Card{}
	for i := range sn.advs {
		if origin == "" || sn.advs[i].Origin == origin {
			out = append(out, play.CardOf(&sn.advs[i]))
		}
	}
	return out, nil
}

// Stats 返回单个活动的实时统计。
func (c *Service) Stats(ctx context.Context, a *model.Adventure) model.Stats {
	ss, err := c.st.ListFinishedSessions(ctx, a.ID)
	if err != nil {
		return a.Stats
	}
	return Enrich(a.Stats, ss, time.Now())
}

type RankEntry struct {
	Rank      int       `json:"rank"`
	Adventure play.Card `json:"adventure"`
	Value     float64   `json:"value"`
	Label     string    `json:"label"`
}

type TeamEntry struct {
	Rank       int       `json:"rank"`
	TeamName   string    `json:"team_name"`
	ElapsedSec int       `json:"elapsed_sec"`
	HintsUsed  int       `json:"hints_used"`
	Score      int       `json:"score"`
	FinishedAt time.Time `json:"finished_at"`
}

type Rankings struct {
	Board   string      `json:"board"`
	Entries []RankEntry `json:"entries"`
	Teams   []TeamEntry `json:"teams,omitempty"`
}

// HintPenaltySec 疾风榜每用一级提示折算的罚时：榜单不奖励"刷提示抢时间"。
const HintPenaltySec = 300

func (c *Service) Rankings(ctx context.Context, board, adventureID string) (*Rankings, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	out := &Rankings{Board: board, Entries: []RankEntry{}}
	advs := slices.DeleteFunc(slices.Clone(sn.advs), func(a model.Adventure) bool {
		// 口碑榜上榜门槛：评分样本过少不参与排名
		return board == "rating" && a.Stats.RatingCount < 10
	})
	switch board {
	case "rating":
		slices.SortFunc(advs, func(x, y model.Adventure) int { return cmp.Compare(y.Stats.Rating, x.Stats.Rating) })
		for i := range advs {
			out.Entries = append(out.Entries, RankEntry{Adventure: play.CardOf(&advs[i]), Value: advs[i].Stats.Rating, Label: "评分"})
		}
	case "speed":
		type best struct {
			a   *model.Adventure
			sec int
		}
		var bs []best
		for i := range advs {
			if t := teams(sn.finished[advs[i].ID]); len(t) > 0 {
				bs = append(bs, best{&advs[i], t[0].ElapsedSec + t[0].HintsUsed*HintPenaltySec})
			}
		}
		slices.SortFunc(bs, func(x, y best) int { return cmp.Compare(x.sec/max(len(x.a.Nodes), 1), y.sec/max(len(y.a.Nodes), 1)) })
		for _, b := range bs {
			out.Entries = append(out.Entries, RankEntry{Adventure: play.CardOf(b.a), Value: float64(b.sec), Label: "最快完赛（含罚时）"})
		}
		if adventureID != "" {
			out.Teams = teams(sn.finished[adventureID])
		}
	default:
		out.Board = "popular"
		slices.SortFunc(advs, func(x, y model.Adventure) int { return cmp.Compare(y.Stats.Heat, x.Stats.Heat) })
		for i := range advs {
			out.Entries = append(out.Entries, RankEntry{Adventure: play.CardOf(&advs[i]), Value: math.Round(advs[i].Stats.Heat), Label: "热度"})
		}
	}
	for i := range out.Entries {
		out.Entries[i].Rank = i + 1
	}
	return out, nil
}

// MinPlausibleSec 疾风榜收录的最短完赛用时。
const MinPlausibleSec = 20 * 60

func teams(ss []model.Session) []TeamEntry {
	out := []TeamEntry{}
	for _, s := range ss {
		// 少于 MinPlausibleSec 的完赛不可能是实地走完的（测试或刷榜），不进疾风榜
		if s.FinishedAt == nil || s.ElapsedSec < MinPlausibleSec {
			continue
		}
		out = append(out, TeamEntry{TeamName: s.TeamName, ElapsedSec: s.ElapsedSec, HintsUsed: totalHints(&s), Score: s.Score, FinishedAt: *s.FinishedAt})
	}
	slices.SortFunc(out, func(x, y TeamEntry) int {
		return cmp.Compare(x.ElapsedSec+x.HintsUsed*HintPenaltySec, y.ElapsedSec+y.HintsUsed*HintPenaltySec)
	})
	for i := range out {
		out[i].Rank = i + 1
	}
	return out
}

// TeamRank 返回某会话在同活动疾风分榜中的名次（0 表示未上榜）。
func (c *Service) TeamRank(ctx context.Context, s *model.Session) int {
	if s.FinishedAt == nil {
		return 0
	}
	ss, err := c.st.ListFinishedSessions(ctx, s.AdventureID)
	if err != nil {
		return 0
	}
	key := s.ElapsedSec + totalHints(s)*HintPenaltySec
	rank := 1
	for _, o := range ss {
		if o.ID != s.ID && o.ElapsedSec+totalHints(&o)*HintPenaltySec < key {
			rank++
		}
	}
	return rank
}

type LobbyActivity struct {
	SessionID string    `json:"session_id"`
	TeamName  string    `json:"team_name"`
	TeamSize  int       `json:"team_size"`
	Adventure play.Card `json:"adventure"`
	Progress  float64   `json:"progress"`
	StartedAt time.Time `json:"started_at"`
}

func (c *Service) Lobby(ctx context.Context) ([]LobbyActivity, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	active, err := c.st.ListActiveSessions(ctx, time.Now().Add(-24*time.Hour))
	if err != nil {
		return nil, err
	}
	out := []LobbyActivity{}
	for _, s := range active {
		a, ok := sn.byID[s.AdventureID]
		if !ok {
			continue
		}
		total := 0
		for _, n := range a.Nodes {
			if n.Kind != model.KindNarrative {
				total++
			}
		}
		out = append(out, LobbyActivity{
			SessionID: s.ID, TeamName: s.TeamName, TeamSize: s.TeamSize, Adventure: play.CardOf(a),
			Progress: round1(float64(len(s.Solved)) / float64(max(total, 1))), StartedAt: s.StartedAt,
		})
	}
	slices.SortFunc(out, func(x, y LobbyActivity) int { return y.StartedAt.Compare(x.StartedAt) })
	return out, nil
}

type ArchiveSession struct {
	Session   *model.Session `json:"session"`
	Adventure play.Card      `json:"adventure"`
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

type Archive struct {
	Sessions   []ArchiveSession `json:"sessions"`
	Totals     Totals           `json:"totals"`
	Badges     []Badge          `json:"badges"`
	Footprints [][][2]float64   `json:"footprints"`
}

func (c *Service) Archive(ctx context.Context, ids []string) (*Archive, error) {
	out := &Archive{Sessions: []ArchiveSession{}, Footprints: [][][2]float64{}, Totals: Totals{Cities: []string{}}}
	var zeroHintFinish, night, region, generated, team bool
	formats := map[model.Format]bool{}
	for _, id := range ids {
		s, err := c.st.GetSession(ctx, id)
		if err != nil {
			continue
		}
		a, err := c.st.GetAdventure(ctx, s.AdventureID)
		if err != nil {
			continue
		}
		out.Sessions = append(out.Sessions, ArchiveSession{Session: s, Adventure: play.CardOf(a)})
		out.Totals.Adventures++
		out.Totals.Points += s.Score
		if !slices.Contains(out.Totals.Cities, a.City) {
			out.Totals.Cities = append(out.Totals.Cities, a.City)
		}
		var fp [][2]float64
		var prev *model.POI
		for _, n := range a.Nodes {
			if n.POI == nil || !slices.Contains(s.Solved, n.ID) {
				continue
			}
			fp = append(fp, [2]float64{n.POI.Lng, n.POI.Lat})
			if prev != nil {
				out.Totals.Km += geo.WalkMeters(prev.Lng, prev.Lat, n.POI.Lng, n.POI.Lat) / 1000
			}
			prev = n.POI
		}
		if len(fp) > 0 {
			out.Footprints = append(out.Footprints, fp)
		}
		if s.FinishedAt != nil {
			out.Totals.Finished++
			out.Totals.Hours += float64(s.ElapsedSec) / 3600
			formats[a.Format] = true
			zeroHintFinish = zeroHintFinish || totalHints(s) == 0
			night = night || s.FinishedAt.Hour() >= 19 || s.FinishedAt.Hour() < 5
			region = region || a.Format == model.FormatRegionUnlock
			generated = generated || a.Origin == model.OriginGenerated
			team = team || s.TeamSize >= 3
		}
	}
	out.Totals.Km = round1(out.Totals.Km)
	out.Totals.Hours = round1(out.Totals.Hours)
	out.Badges = []Badge{
		{"first_seal", "第一枚火漆", "完成第一场探险", out.Totals.Finished >= 1},
		{"no_hint", "不看地图的人", "零提示完赛一场", zeroHintFinish},
		{"night_owl", "亮灯以后", "在 19 点后完赛", night},
		{"nonlinear", "迷宫里的地图", "完成一场区域解锁赛制", region},
		{"genesis", "第一读者", "完赛一场 Agent 现场生成的探险", generated},
		{"party", "四人成局", "三人以上组队完赛", team},
		{"ten_km", "十公里的城", "累计探索步行 10 公里", out.Totals.Km >= 10},
		{"two_cities", "双城记", "在两座城市完成探险", len(out.Totals.Cities) >= 2},
	}
	return out, nil
}

type ShareCard struct {
	Session   *model.Session `json:"session"`
	Adventure play.Card      `json:"adventure"`
	Rank      int            `json:"rank,omitempty"`
	Footprint [][2]float64   `json:"footprint"`
}

func (c *Service) Share(ctx context.Context, sid string) (*ShareCard, error) {
	s, err := c.st.GetSession(ctx, sid)
	if err != nil {
		return nil, err
	}
	a, err := c.st.GetAdventure(ctx, s.AdventureID)
	if err != nil {
		return nil, err
	}
	a.Stats = c.Stats(ctx, a)
	out := &ShareCard{Session: s, Adventure: play.CardOf(a), Rank: c.TeamRank(ctx, s), Footprint: [][2]float64{}}
	for _, n := range a.Nodes {
		if n.POI != nil && slices.Contains(s.Solved, n.ID) {
			out.Footprint = append(out.Footprint, [2]float64{n.POI.Lng, n.POI.Lat})
		}
	}
	return out, nil
}
