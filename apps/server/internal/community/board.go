package community

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

const (
	kindBroadcast = "broadcast"
	// boardWindow 与大厅同口径：24 小时内开局的队伍算"这一场"
	boardWindow = 24 * time.Hour
	// broadcastTTL 一场城市探险的时长量级；过期的通知不再打扰之后开局的队伍
	broadcastTTL = 3 * time.Hour
)

// BoardTeam 只放标题与坐标：看板接口与活动发布一样是开放的，地点真名与答案不能经它泄露。
type BoardTeam struct {
	Rank       int       `json:"rank"`
	SessionID  string    `json:"session_id"`
	TeamName   string    `json:"team_name"`
	TeamSize   int       `json:"team_size"`
	Solved     int       `json:"solved"`
	Total      int       `json:"total"`
	Score      int       `json:"score"`
	HintsUsed  int       `json:"hints_used"`
	StartedAt  time.Time `json:"started_at"`
	ElapsedSec int       `json:"elapsed_sec"`
	Finished   bool      `json:"finished"`
	// 最近解出（否则最近到达）的节点，即地图上的队伍位置；坐标由前端按节点取
	NodeID    string `json:"node_id,omitempty"`
	NodeTitle string `json:"node_title,omitempty"`
}

type Board struct {
	Adventure play.Card        `json:"adventure"`
	Teams     []BoardTeam      `json:"teams"`
	Broadcast *model.Broadcast `json:"broadcast,omitempty"`
}

// Board 一场活动的实时看板：进度多者在前，同进度比分数，再比用时。
func (c *Service) Board(ctx context.Context, a *model.Adventure, now time.Time) (*Board, error) {
	since := now.Add(-boardWindow)
	active, err := c.st.ListActiveSessions(ctx, since)
	if err != nil {
		return nil, err
	}
	done, err := c.st.ListFinishedSessions(ctx, a.ID)
	if err != nil {
		return nil, err
	}
	total := 0
	for _, n := range a.Nodes {
		if n.Kind != model.KindNarrative {
			total++
		}
	}
	b := &Board{Adventure: play.CardOf(a), Teams: []BoardTeam{}, Broadcast: c.Broadcast(ctx, a.ID, now)}
	for _, s := range slices.Concat(active, done) {
		if s.AdventureID != a.ID || !s.StartedAt.After(since) {
			continue
		}
		t := BoardTeam{
			SessionID: s.ID, TeamName: s.TeamName, TeamSize: s.TeamSize, Solved: len(s.Solved), Total: total,
			Score: s.Score, HintsUsed: totalHints(&s), StartedAt: s.StartedAt, Finished: s.FinishedAt != nil,
			ElapsedSec: int(now.Sub(s.StartedAt).Seconds()),
		}
		if t.Finished {
			t.ElapsedSec = s.ElapsedSec
		}
		at := s.Solved
		if len(at) == 0 {
			at = s.Arrived
		}
		if len(at) > 0 {
			id := at[len(at)-1]
			if i := slices.IndexFunc(a.Nodes, func(n model.Node) bool { return n.ID == id }); i >= 0 {
				t.NodeID, t.NodeTitle = id, a.Nodes[i].Title
			}
		}
		b.Teams = append(b.Teams, t)
	}
	slices.SortFunc(b.Teams, func(x, y BoardTeam) int {
		return cmp.Or(cmp.Compare(y.Solved, x.Solved), cmp.Compare(y.Score, x.Score), cmp.Compare(x.ElapsedSec, y.ElapsedSec))
	})
	for i := range b.Teams {
		b.Teams[i].Rank = i + 1
	}
	return b, nil
}

// Broadcast 返回活动当前有效的组织方通知；没有或已过期为 nil。
func (c *Service) Broadcast(ctx context.Context, adventureID string, now time.Time) *model.Broadcast {
	var bc model.Broadcast
	err := c.st.GetDoc(ctx, kindBroadcast, adventureID, &bc)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		slog.Warn("read broadcast failed", "adventure", adventureID, "err", err)
	}
	if err != nil || now.Sub(bc.At) > broadcastTTL {
		return nil
	}
	return &bc
}

// SetBroadcast 覆盖活动的通知：只保留最新一条，玩家端按 at 去重。
func (c *Service) SetBroadcast(ctx context.Context, adventureID, text string, now time.Time) (*model.Broadcast, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, bad("通知内容不能为空")
	}
	if len([]rune(text)) > 80 {
		return nil, bad("通知最多 80 个字")
	}
	bc := &model.Broadcast{Text: text, At: now}
	if err := c.st.PutDoc(ctx, kindBroadcast, adventureID, now, bc); err != nil {
		return nil, err
	}
	return bc, nil
}

