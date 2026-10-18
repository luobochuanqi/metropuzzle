package httpapi

import (
	"net/http"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// 组织方看板与广播与 POST /api/events 一样开放：演示期没有组织方账号体系。

// board 由前端 5 秒短轮询：会话写入没有事件总线，轮询一个只读聚合比给每次答题接 SSE 推送更稳。
func (a *api) board(w http.ResponseWriter, r *http.Request) {
	adv, ok := a.loadAdventure(w, r, r.PathValue("id"))
	if !ok {
		return
	}
	b, err := a.Community.Board(r.Context(), adv, time.Now())
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, b)
}

func (a *api) broadcast(w http.ResponseWriter, r *http.Request) {
	adv, ok := a.loadAdventure(w, r, r.PathValue("id"))
	if !ok {
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	bc, err := a.Community.SetBroadcast(r.Context(), adv.ID, in.Text, time.Now())
	if err != nil {
		fail(w, err, "没有这场探险")
		return
	}
	writeJSON(w, bc)
}

// playState 会话状态附带组织方通知；完赛队伍不再收。
type playState struct {
	*play.State
	Broadcast *model.Broadcast `json:"broadcast,omitempty"`
}

func (a *api) state(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	st := playState{State: play.StateOf(adv, s)}
	if s.FinishedAt == nil {
		st.Broadcast = a.Community.Broadcast(r.Context(), adv.ID, time.Now())
	}
	return st, nil
}
