// Package seed 把 embed 的种子内容（地点库、官方活动、种子会话、社区帖子、线下活动）灌入 SQLite。
package seed

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"path"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

//go:embed all:data
var data embed.FS

// anchor 种子时间的书写基准；加载时整体平移到"现在"，榜单、大厅、社区与活动永远新鲜。
var anchor = time.Date(2026, 10, 17, 0, 0, 0, 0, time.FixedZone("CST", 8*3600))

// 文档表 kind。
const (
	KindPost       = "post"
	KindEvent      = "event"
	KindEnrollment = "enrollment"
)

type shelf struct {
	Featured []string `json:"featured"`
}

type seedSession struct {
	model.Session
	Token string `json:"token"`
}

// DemoProfile 个人主页的演示用户与其历史会话。只在内存中，不进 sessions 表，
// 因此天然不参与榜单、大厅与热度统计。
type DemoProfile struct {
	User     model.ProfileUser `json:"user"`
	Sessions []model.Session   `json:"sessions"`
	// Events 演示用户以组织方身份发布的活动，「我发布的活动」与本机发布记录合并展示
	Events []string `json:"events"`
}

var (
	featured []string
	demo     DemoProfile
)

// Featured 返回货架主推位的活动 id（按展示顺序）。
func Featured() []string { return featured }

// Demo 返回演示用户（Load 之后可用）。
func Demo() *DemoProfile { return &demo }

// DemoSession 按 id 查找演示会话。
func DemoSession(id string) (*model.Session, bool) {
	for i := range demo.Sessions {
		if demo.Sessions[i].ID == id {
			return &demo.Sessions[i], true
		}
	}
	return nil, false
}

// Routes 返回构建期烘焙的官方路段步行路线（key = geo.RouteKey）。
func Routes() (map[string]geo.Route, error) {
	out := map[string]geo.Route{}
	if _, err := fs.Stat(data, "data/routes.json"); errors.Is(err, fs.ErrNotExist) {
		return out, nil
	}
	return out, readJSON("data/routes.json", &out)
}

func Load(ctx context.Context, st *store.Store, router *geo.Router) error {
	var pois []model.POI
	if err := readJSON("data/pois.json", &pois); err != nil {
		return err
	}
	byID := make(map[string]*model.POI, len(pois))
	for i := range pois {
		byID[pois[i].ID] = &pois[i]
		if err := st.PutPOI(ctx, &pois[i]); err != nil {
			return fmt.Errorf("put poi %s: %w", pois[i].ID, err)
		}
	}

	files, err := fs.Glob(data, "data/adventures/*.json")
	if err != nil {
		return err
	}
	for i, f := range files {
		var a model.Adventure
		if err := readJSON(f, &a); err != nil {
			return err
		}
		if err := play.Prepare(ctx, &a, byID, router); err != nil {
			return err
		}
		a.Origin = model.OriginOfficial
		if a.Finale != nil {
			// 终点的谜题就是终局口令（play.Finale），节点上残留的 task 只会误导前端
			for i := range a.Nodes {
				if a.Nodes[i].Kind == model.KindFinal {
					a.Nodes[i].Task, a.Nodes[i].AnswerSpec = nil, ""
				}
			}
		}
		if a.CreatedAt.IsZero() {
			// 官方活动按文件序错开创建时间，保证列表顺序稳定
			a.CreatedAt = anchor.AddDate(0, -1, 0).Add(time.Duration(i) * time.Hour)
		}
		if err := st.PutAdventure(ctx, &a); err != nil {
			return fmt.Errorf("put adventure %s: %w", a.ID, err)
		}
	}

	var sh shelf
	if err := readJSON("data/shelf.json", &sh); err != nil {
		return err
	}
	featured = sh.Featured

	shift := time.Since(anchor)
	// 演示主页、帖子与活动按整天平移：保留书写时的钟点（18:00 开赛、19 点后完赛的徽章）
	days := shift.Truncate(24 * time.Hour)
	var sessions []seedSession
	if err := readJSON("data/sessions.json", &sessions); err != nil {
		return err
	}
	inserted := 0
	for _, ss := range sessions {
		// 「正在比赛」的演示队伍每次启动都按此刻重放，否则重启前的开局时间会让用时越拉越长
		live := strings.HasPrefix(ss.ID, "seed-live-")
		_, err := st.GetSession(ctx, ss.ID)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		if err == nil && !live {
			continue
		}
		s := ss.Session
		s.Token = ss.Token
		shiftSession(&s, shift)
		if err := st.PutSession(ctx, &s); err != nil {
			return fmt.Errorf("put session %s: %w", s.ID, err)
		}
		inserted++
	}

	if err := readJSON("data/profile.json", &demo); err != nil {
		return err
	}
	for i := range demo.Sessions {
		shiftSession(&demo.Sessions[i], days)
	}

	var posts []model.Post
	if err := readJSON("data/posts.json", &posts); err != nil {
		return err
	}
	newPosts := 0
	for i := range posts {
		p := &posts[i]
		p.CreatedAt = p.CreatedAt.Add(days)
		ok, err := st.InsertDoc(ctx, KindPost, p.ID, p.CreatedAt, p)
		if err != nil {
			return fmt.Errorf("put post %s: %w", p.ID, err)
		}
		if ok {
			newPosts++
		}
	}

	var events []model.CityEvent
	if err := readJSON("data/events.json", &events); err != nil {
		return err
	}
	newEvents := 0
	for i := range events {
		e := &events[i]
		e.StartAt, e.EndAt, e.SignupDeadline = e.StartAt.Add(days), e.EndAt.Add(days), e.SignupDeadline.Add(days)
		e.CreatedAt = e.CreatedAt.Add(days)
		ok, err := st.InsertDoc(ctx, KindEvent, e.ID, e.CreatedAt, e)
		if err != nil {
			return fmt.Errorf("put event %s: %w", e.ID, err)
		}
		if ok {
			newEvents++
		}
	}

	// 名单总人数与 events.json 的 enrolled 对齐，控制台上两处数字一致
	var ens []model.Enrollment
	if err := readJSON("data/enrollments.json", &ens); err != nil {
		return err
	}
	newEns := 0
	for i := range ens {
		en := &ens[i]
		en.At = en.At.Add(days)
		ok, err := st.InsertDoc(ctx, KindEnrollment, en.ID, en.At, en)
		if err != nil {
			return fmt.Errorf("put enrollment %s: %w", en.ID, err)
		}
		if ok {
			newEns++
		}
	}
	slog.Info("seed loaded", "pois", len(pois), "adventures", len(files), "sessions_inserted", inserted,
		"demo_sessions", len(demo.Sessions), "posts_inserted", newPosts, "events_inserted", newEvents, "enrollments_inserted", newEns)
	return nil
}

func shiftSession(s *model.Session, shift time.Duration) {
	s.StartedAt = s.StartedAt.Add(shift)
	if s.FinishedAt != nil {
		t := s.FinishedAt.Add(shift)
		s.FinishedAt = &t
		if s.ElapsedSec == 0 {
			s.ElapsedSec = int(t.Sub(s.StartedAt).Seconds())
		}
	}
	for i := range s.Photos {
		s.Photos[i].At = s.Photos[i].At.Add(shift)
	}
	for i := range s.Memories {
		s.Memories[i].At = s.Memories[i].At.Add(shift)
	}
	if s.HintsUsed == nil {
		s.HintsUsed = map[string]int{}
	}
	if s.Attempts == nil {
		s.Attempts = map[string]int{}
	}
	if s.Photos == nil {
		s.Photos = []model.Photo{}
	}
	if s.Memories == nil {
		s.Memories = []model.Photo{}
	}
}

func readJSON(p string, dst any) error {
	b, err := data.ReadFile(path.Clean(p))
	if err != nil {
		return fmt.Errorf("seed %s: %w", p, err)
	}
	if err := json.Unmarshal(b, dst); err != nil {
		return fmt.Errorf("seed %s: %w", p, err)
	}
	return nil
}
