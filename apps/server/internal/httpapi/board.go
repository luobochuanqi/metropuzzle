package httpapi

import (
	"net/http"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// 活动控制台（报名名单、看板、广播）与 POST /api/events 一样开放：演示期没有组织方账号体系。

func (a *api) loadEvent(w http.ResponseWriter, r *http.Request) (*model.CityEvent, bool) {
	e, err := a.Community.Event(r.Context(), r.PathValue("id"))
	if err != nil {
		fail(w, err, "活动不存在或已下架")
		return nil, false
	}
	return e, true
}

// board 由前端 5 秒短轮询：会话写入没有事件总线，轮询一个只读聚合比给每次答题接 SSE 推送更稳。
func (a *api) board(w http.ResponseWriter, r *http.Request) {
	e, ok := a.loadEvent(w, r)
	if !ok {
		return
	}
	if e.AdventureID == "" {
		writeErr(w, http.StatusConflict, "这场活动没有关联线上探险，暂无实时看板")
		return
	}
	adv, ok := a.loadAdventure(w, r, e.AdventureID)
	if !ok {
		return
	}
	b, err := a.Community.Board(r.Context(), e, adv, time.Now())
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, b)
}

func (a *api) broadcast(w http.ResponseWriter, r *http.Request) {
	e, ok := a.loadEvent(w, r)
	if !ok {
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	bc, err := a.Community.SetBroadcast(r.Context(), e.ID, in.Text, time.Now())
	if err != nil {
		fail(w, err, "活动不存在或已下架")
		return
	}
	writeJSON(w, bc)
}

func (a *api) enrollments(w http.ResponseWriter, r *http.Request) {
	e, ok := a.loadEvent(w, r)
	if !ok {
		return
	}
	ro, err := a.Community.Enrollments(r.Context(), e.ID)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, ro)
}

// playState 会话状态附带所属活动的组织方通知；完赛队伍与非活动入口开局的队伍不收。
type playState struct {
	*play.State
	Broadcast *model.Broadcast `json:"broadcast,omitempty"`
}

func (a *api) state(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	st := playState{State: play.StateOf(adv, s)}
	if s.FinishedAt == nil && s.EventID != "" {
		st.Broadcast = a.Community.Broadcast(r.Context(), s.EventID, time.Now())
	}
	return st, nil
}
