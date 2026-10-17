// Package seed 把 embed 的种子内容（地点库、官方活动、种子会话）灌入 SQLite。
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
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

//go:embed all:data
var data embed.FS

// anchor 种子会话时间的书写基准；加载时整体平移到"现在"，榜单与大厅永远新鲜。
var anchor = time.Date(2026, 10, 17, 0, 0, 0, 0, time.FixedZone("CST", 8*3600))

type shelf struct {
	Featured []string `json:"featured"`
}

type seedSession struct {
	model.Session
	Token string `json:"token"`
}

var featured []string

// Featured 返回货架主推位的活动 id（按展示顺序）。
func Featured() []string { return featured }

func Load(ctx context.Context, st *store.Store) error {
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
		if err := play.Prepare(&a, byID); err != nil {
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

	var sessions []seedSession
	if err := readJSON("data/sessions.json", &sessions); err != nil {
		return err
	}
	shift := time.Since(anchor)
	inserted := 0
	for _, ss := range sessions {
		if _, err := st.GetSession(ctx, ss.ID); err == nil {
			continue
		} else if !errors.Is(err, store.ErrNotFound) {
			return err
		}
		s := ss.Session
		s.Token = ss.Token
		s.StartedAt = s.StartedAt.Add(shift)
		if s.FinishedAt != nil {
			t := s.FinishedAt.Add(shift)
			s.FinishedAt = &t
			if s.ElapsedSec == 0 {
				s.ElapsedSec = int(t.Sub(s.StartedAt).Seconds())
			}
		}
		if s.HintsUsed == nil {
			s.HintsUsed = map[string]int{}
		}
		if s.Attempts == nil {
			s.Attempts = map[string]int{}
		}
		if err := st.PutSession(ctx, &s); err != nil {
			return fmt.Errorf("put session %s: %w", s.ID, err)
		}
		inserted++
	}
	slog.Info("seed loaded", "pois", len(pois), "adventures", len(files), "sessions_inserted", inserted)
	return nil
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
