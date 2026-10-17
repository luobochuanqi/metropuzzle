// Package httpapi 装配全部 HTTP 路由；业务逻辑在 play / community / services / agent 中。
package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/community"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/services"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// Generator 由 agent 包实现；接口放在使用方，httpapi 不依赖流水线内部。
type Generator interface {
	Start(req model.GenerateRequest) (string, error)
	Subscribe(ctx context.Context, jobID string) (<-chan model.GenEvent, error)
}

type Deps struct {
	Store      *store.Store
	Community  *community.Service
	Services   *services.Mounter
	Generator  Generator
	UploadDir  string
	LLMEnabled bool
	MCPEnabled bool
	Version    string
	Web        http.Handler
}

type api struct {
	Deps
	locks sync.Map // session id → *sync.Mutex：队友共用会话时串行化读改写
}

const maxPhotoBytes = 12 << 20

func New(d Deps) http.Handler {
	a := &api{Deps: d}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/meta", a.meta)
	mux.HandleFunc("GET /api/shelf", a.shelf)
	mux.HandleFunc("GET /api/adventures", a.adventures)
	mux.HandleFunc("GET /api/adventures/{id}", a.adventure)
	mux.HandleFunc("GET /api/adventures/{id}/services", a.services)
	mux.HandleFunc("POST /api/sessions", a.createSession)
	mux.HandleFunc("GET /api/sessions/{id}", a.withSession(a.state))
	mux.HandleFunc("POST /api/sessions/{id}/arrive", a.withSession(a.arrive))
	mux.HandleFunc("POST /api/sessions/{id}/answer", a.withSession(a.answer))
	mux.HandleFunc("POST /api/sessions/{id}/hint", a.withSession(a.hint))
	mux.HandleFunc("POST /api/sessions/{id}/photo", a.withSession(a.photo))
	mux.HandleFunc("POST /api/sessions/{id}/finale", a.withSession(a.finale))
	mux.HandleFunc("POST /api/sessions/{id}/rating", a.withSession(a.rating))
	mux.HandleFunc("GET /api/rankings", a.rankings)
	mux.HandleFunc("GET /api/lobby", a.lobby)
	mux.HandleFunc("GET /api/archive", a.archive)
	mux.HandleFunc("GET /api/share/{id}", a.share)
	mux.HandleFunc("POST /api/generations", a.generate)
	mux.HandleFunc("GET /api/generations/{id}/stream", a.stream)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { writeErr(w, http.StatusNotFound, "接口不存在") })
	mux.Handle("GET /uploads/", http.StripPrefix("/uploads/", http.FileServer(http.Dir(d.UploadDir))))
	if d.Web != nil {
		mux.Handle("/", d.Web)
	}
	return logRequests(mux)
}

func (a *api) meta(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"llm_enabled": a.LLMEnabled, "mcp_enabled": a.MCPEnabled, "version": a.Version})
}

func (a *api) shelf(w http.ResponseWriter, r *http.Request) {
	s, err := a.Community.Shelf(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, s)
}

func (a *api) adventures(w http.ResponseWriter, r *http.Request) {
	cs, err := a.Community.Cards(r.Context(), model.Origin(r.URL.Query().Get("origin")))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, cs)
}

func (a *api) loadAdventure(w http.ResponseWriter, r *http.Request, id string) (*model.Adventure, bool) {
	adv, err := a.Store.GetAdventure(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "没有这场探险")
		return nil, false
	}
	if err != nil {
		internal(w, err)
		return nil, false
	}
	adv.Stats = a.Community.Stats(r.Context(), adv)
	return adv, true
}

func (a *api) adventure(w http.ResponseWriter, r *http.Request) {
	if adv, ok := a.loadAdventure(w, r, r.PathValue("id")); ok {
		writeJSON(w, play.Public(adv, nil))
	}
}

func (a *api) services(w http.ResponseWriter, r *http.Request) {
	adv, ok := a.loadAdventure(w, r, r.PathValue("id"))
	if !ok {
		return
	}
	b, err := a.Services.Bundle(r.Context(), adv)
	if err != nil {
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	writeJSON(w, b)
}

func (a *api) createSession(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AdventureID string `json:"adventure_id"`
		TeamName    string `json:"team_name"`
		TeamSize    int    `json:"team_size"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	adv, ok := a.loadAdventure(w, r, in.AdventureID)
	if !ok {
		return
	}
	team := strings.TrimSpace(in.TeamName)
	if team == "" {
		team = "无名探险队"
	}
	if n := []rune(team); len(n) > 16 {
		team = string(n[:16])
	}
	size := min(max(in.TeamSize, 1), 8)
	s := play.NewSession(adv, "s"+randHex(6), randHex(16), team, size, time.Now())
	if err := a.Store.PutSession(r.Context(), s); err != nil {
		internal(w, err)
		return
	}
	slog.Info("session created", "session", s.ID, "adventure", adv.ID, "team", team)
	writeJSON(w, map[string]any{"session": s, "token": s.Token})
}

type sessionHandler func(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error)

// withSession 校验令牌、加会话锁、执行处理器、持久化会话。
func (a *api) withSession(h sessionHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		mu, _ := a.locks.LoadOrStore(id, &sync.Mutex{})
		mu.(*sync.Mutex).Lock()
		defer mu.(*sync.Mutex).Unlock()

		s, err := a.Store.GetSession(r.Context(), id)
		if errors.Is(err, store.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "会话不存在")
			return
		}
		if err != nil {
			internal(w, err)
			return
		}
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Session-Token")), []byte(s.Token)) != 1 {
			writeErr(w, http.StatusForbidden, "会话令牌无效，请从邀请链接重新加入")
			return
		}
		adv, ok := a.loadAdventure(w, r, s.AdventureID)
		if !ok {
			return
		}
		out, err := h(w, r, adv, s)
		if err != nil {
			if errors.Is(err, errHandled) {
				return
			}
			status := http.StatusConflict
			if errors.Is(err, play.ErrNodeUnknown) {
				status = http.StatusNotFound
			}
			writeErr(w, status, err.Error())
			return
		}
		if r.Method == http.MethodPost {
			if err := a.Store.PutSession(r.Context(), s); err != nil {
				internal(w, err)
				return
			}
		}
		writeJSON(w, out)
	}
}

// errHandled 表示处理器已自行写出响应。
var errHandled = errors.New("handled")

func (a *api) state(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	return play.StateOf(adv, s), nil
}

type nodeReq struct {
	NodeID string `json:"node_id"`
	Answer string `json:"answer"`
}

func (a *api) arrive(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	var in nodeReq
	if !readJSON(w, r, &in) {
		return nil, errHandled
	}
	return s, play.Arrive(adv, s, in.NodeID)
}

func (a *api) answer(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	var in nodeReq
	if !readJSON(w, r, &in) {
		return nil, errHandled
	}
	res, err := play.Answer(adv, s, in.NodeID, in.Answer, time.Now())
	if err == nil {
		slog.Info("answer", "session", s.ID, "node", in.NodeID, "correct", res.Correct)
	}
	return res, err
}

func (a *api) hint(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	var in nodeReq
	if !readJSON(w, r, &in) {
		return nil, errHandled
	}
	return play.Hint(adv, s, in.NodeID)
}

func (a *api) finale(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	var in nodeReq
	if !readJSON(w, r, &in) {
		return nil, errHandled
	}
	return play.Finale(adv, s, in.Answer, time.Now())
}

func (a *api) rating(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	var in struct {
		Stars int `json:"stars"`
	}
	if !readJSON(w, r, &in) {
		return nil, errHandled
	}
	if in.Stars < 1 || in.Stars > 5 {
		return nil, errors.New("评分应为 1–5 星")
	}
	if s.FinishedAt == nil {
		return nil, errors.New("完赛后才能评分")
	}
	s.Rating = in.Stars
	return s, nil
}

func (a *api) photo(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxPhotoBytes+1<<20)
	if err := r.ParseMultipartForm(maxPhotoBytes); err != nil {
		writeErr(w, http.StatusRequestEntityTooLarge, "照片超过 12MB 或格式不对")
		return nil, errHandled
	}
	nodeID := r.FormValue("node_id")
	f, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "没有收到照片")
		return nil, errHandled
	}
	defer f.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(f, head)
	ctype := http.DetectContentType(head[:n])
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}[ctype]
	if ext == "" {
		// iOS HEIC 等格式 DetectContentType 识别不了，按原扩展名兜底
		if e := strings.ToLower(filepath.Ext(hdr.Filename)); e == ".heic" || e == ".heif" {
			ext = e
		} else {
			writeErr(w, http.StatusUnsupportedMediaType, "只接受图片文件")
			return nil, errHandled
		}
	}
	dir := filepath.Join(a.UploadDir, s.ID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("保存照片失败: %w", err)
	}
	name := fmt.Sprintf("%s-%d%s", filepath.Base(nodeID), time.Now().UnixMilli(), ext)
	out, err := os.Create(filepath.Join(dir, name))
	if err != nil {
		return nil, fmt.Errorf("保存照片失败: %w", err)
	}
	_, err = io.Copy(out, io.MultiReader(strings.NewReader(string(head[:n])), f))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return nil, fmt.Errorf("保存照片失败: %w", err)
	}
	return play.SubmitPhoto(adv, s, nodeID, "/uploads/"+s.ID+"/"+name, time.Now())
}

func (a *api) rankings(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	rk, err := a.Community.Rankings(r.Context(), q.Get("board"), q.Get("adventure_id"))
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, rk)
}

func (a *api) lobby(w http.ResponseWriter, r *http.Request) {
	l, err := a.Community.Lobby(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, l)
}

func (a *api) archive(w http.ResponseWriter, r *http.Request) {
	var ids []string
	for _, id := range strings.Split(r.URL.Query().Get("sessions"), ",") {
		if id = strings.TrimSpace(id); id != "" && len(ids) < 100 {
			ids = append(ids, id)
		}
	}
	ar, err := a.Community.Archive(r.Context(), ids)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, ar)
}

func (a *api) share(w http.ResponseWriter, r *http.Request) {
	sc, err := a.Community.Share(r.Context(), r.PathValue("id"))
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "这份战报不存在")
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, sc)
}

func (a *api) generate(w http.ResponseWriter, r *http.Request) {
	var in model.GenerateRequest
	if !readJSON(w, r, &in) {
		return
	}
	id, err := a.Generator.Start(in)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, map[string]string{"id": id})
}

func (a *api) stream(w http.ResponseWriter, r *http.Request) {
	ch, err := a.Generator.Subscribe(r.Context(), r.PathValue("id"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	fl, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, http.StatusInternalServerError, "不支持流式响应")
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no")
	fmt.Fprint(w, "retry: 2000\n\n")
	fl.Flush()
	ping := time.NewTicker(15 * time.Second)
	defer ping.Stop()
	for {
		select {
		case e, ok := <-ch:
			if !ok {
				return
			}
			b, _ := json.Marshal(e)
			fmt.Fprintf(w, "id: %d\ndata: %s\n\n", e.Seq, b)
			fl.Flush()
		case <-ping.C:
			fmt.Fprint(w, ": ping\n\n")
			fl.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

func readJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := dec.Decode(dst); err != nil {
		writeErr(w, http.StatusBadRequest, "请求体不是合法 JSON")
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Warn("write json", "err", err)
	}
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func internal(w http.ResponseWriter, err error) {
	slog.Error("internal error", "err", err)
	writeErr(w, http.StatusInternalServerError, "服务开小差了，稍后重试")
}

func randHex(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (s *statusWriter) WriteHeader(c int) { s.status = c; s.ResponseWriter.WriteHeader(c) }

// Flush 透传给底层，SSE 依赖它。
func (s *statusWriter) Flush() {
	if f, ok := s.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(sw, r)
		slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", sw.status, "ms", time.Since(start).Milliseconds())
	})
}
