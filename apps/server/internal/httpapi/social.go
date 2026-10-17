package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/community"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// fail 把业务错误映射为状态码：校验错误原样给用户看，其余记日志后统一 500。
func fail(w http.ResponseWriter, err error, notFound string) {
	var ie *community.InputError
	switch {
	case errors.As(err, &ie):
		writeErr(w, ie.Status, ie.Msg)
	case errors.Is(err, store.ErrNotFound):
		writeErr(w, http.StatusNotFound, notFound)
	default:
		internal(w, err)
	}
}

func (a *api) pois(w http.ResponseWriter, r *http.Request) {
	ps, err := a.Community.POIs(r.Context(), r.URL.Query().Get("city"))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, ps)
}

func (a *api) posts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	ps, err := a.Community.Posts(r.Context(), q.Get("tab"), q.Get("city"))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, ps)
}

func (a *api) post(w http.ResponseWriter, r *http.Request) {
	p, related, err := a.Community.Post(r.Context(), r.PathValue("id"))
	if err != nil {
		fail(w, err, "这条档案不存在或已删除")
		return
	}
	writeJSON(w, map[string]any{"post": p, "related": related})
}

func (a *api) createPost(w http.ResponseWriter, r *http.Request) {
	var in community.PostDraft
	if !readJSON(w, r, &in) {
		return
	}
	if in.SessionID == "" {
		writeErr(w, http.StatusBadRequest, "请选择要分享的探险记录")
		return
	}
	s, ok := a.authSession(w, r, in.SessionID)
	if !ok {
		return
	}
	p, err := a.Community.CreatePost(r.Context(), s, in, time.Now())
	if err != nil {
		fail(w, err, "关联的探险不存在")
		return
	}
	writeJSON(w, p)
}

func (a *api) likePost(w http.ResponseWriter, r *http.Request) {
	var in struct {
		On bool `json:"on"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	n, err := a.Community.LikePost(r.Context(), r.PathValue("id"), in.On)
	if err != nil {
		fail(w, err, "这条档案不存在或已删除")
		return
	}
	writeJSON(w, map[string]int{"likes": n})
}

func (a *api) events(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	es, err := a.Community.Events(r.Context(), q.Get("city"), q.Get("kind"))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, es)
}

func (a *api) event(w http.ResponseWriter, r *http.Request) {
	e, err := a.Community.Event(r.Context(), r.PathValue("id"))
	if err != nil {
		fail(w, err, "活动不存在或已下架")
		return
	}
	writeJSON(w, e)
}

func (a *api) createEvent(w http.ResponseWriter, r *http.Request) {
	var in community.EventDraft
	if !readJSON(w, r, &in) {
		return
	}
	e, err := a.Community.CreateEvent(r.Context(), in, time.Now())
	if err != nil {
		fail(w, err, "活动不存在")
		return
	}
	writeJSON(w, e)
}

func (a *api) enroll(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Count int    `json:"count"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	en, e, err := a.Community.Enroll(r.Context(), r.PathValue("id"), in.Name, in.Phone, in.Count, time.Now())
	if err != nil {
		fail(w, err, "活动不存在或已下架")
		return
	}
	writeJSON(w, map[string]any{"enrollment": en, "event": e})
}
