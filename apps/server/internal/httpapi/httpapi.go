// Package httpapi 装配全部 HTTP 路由；业务逻辑在 play / community / services / agent 中。
package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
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
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/judge"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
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
	Tags       []model.ThemeTag
	UploadDir  string
	LLMEnabled bool
	LLM        *llm.Client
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
	mux.HandleFunc("POST /api/sessions/{id}/memories", a.withSession(a.memory))
	mux.HandleFunc("POST /api/sessions/{id}/finale", a.withSession(a.finale))
	mux.HandleFunc("POST /api/sessions/{id}/rating", a.withSession(a.rating))
	mux.HandleFunc("GET /api/rankings", a.rankings)
	mux.HandleFunc("GET /api/lobby", a.lobby)
	mux.HandleFunc("GET /api/me", a.me)
	mux.HandleFunc("GET /api/share/{id}", a.share)
	mux.HandleFunc("GET /api/pois", a.pois)
	mux.HandleFunc("GET /api/posts", a.posts)
	mux.HandleFunc("GET /api/posts/{id}", a.post)
	mux.HandleFunc("POST /api/posts", a.createPost)
	mux.HandleFunc("POST /api/posts/{id}/like", a.likePost)
	mux.HandleFunc("GET /api/events", a.events)
	mux.HandleFunc("GET /api/events/{id}", a.event)
	mux.HandleFunc("POST /api/events", a.createEvent)
	mux.HandleFunc("POST /api/events/{id}/enroll", a.enroll)
	mux.HandleFunc("GET /api/events/{id}/enrollments", a.enrollments)
	mux.HandleFunc("GET /api/events/{id}/board", a.board)
	mux.HandleFunc("POST /api/events/{id}/broadcast", a.broadcast)
	mux.HandleFunc("POST /api/generations", a.generate)
	mux.HandleFunc("GET /api/generations/{id}/stream", a.stream)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { writeErr(w, http.StatusNotFound, "接口不存在") })
	mux.Handle("GET /uploads/", http.StripPrefix("/uploads/", http.FileServer(http.Dir(d.UploadDir))))
	if d.Web != nil {
		mux.Handle("/", d.Web)
	}
	return logRequests(gzipResponses(mux))
}

func (a *api) meta(w http.ResponseWriter, r *http.Request) {
	cities, err := a.Community.Cities(r.Context())
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, map[string]any{
		"llm_enabled": a.LLMEnabled, "mcp_enabled": a.MCPEnabled, "version": a.Version,
		"cities": cities, "tags": a.Tags,
	})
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
		writeJSON(w, play.Public(adv, nil, nil))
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
		FromPost    string `json:"from_post"`
		EventID     string `json:"event_id"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	adv, ok := a.loadAdventure(w, r, in.AdventureID)
	if !ok {
		return
	}
	if in.EventID != "" {
		e, err := a.Community.Event(r.Context(), in.EventID)
		if errors.Is(err, store.ErrNotFound) || err == nil && e.AdventureID != adv.ID {
			writeErr(w, http.StatusBadRequest, "这场活动不存在或没有关联该探险")
			return
		}
		if err != nil {
			internal(w, err)
			return
		}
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
	s.EventID = in.EventID
	if err := a.Store.PutSession(r.Context(), s); err != nil {
		internal(w, err)
		return
	}
	slog.Info("session created", "session", s.ID, "adventure", adv.ID, "team", team, "from_post", in.FromPost, "event", in.EventID)
	if in.FromPost != "" {
		if err := a.Community.Remix(r.Context(), in.FromPost); err != nil {
			slog.Warn("remix count failed", "post", in.FromPost, "err", err)
		}
	}
	writeJSON(w, map[string]any{"session": s, "token": s.Token})
}

type sessionHandler func(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error)

// authSession 读取会话并校验 X-Session-Token；失败时已写出响应。
func (a *api) authSession(w http.ResponseWriter, r *http.Request, id string) (*model.Session, bool) {
	s, err := a.Store.GetSession(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, "会话不存在")
		return nil, false
	}
	if err != nil {
		internal(w, err)
		return nil, false
	}
	if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Session-Token")), []byte(s.Token)) != 1 {
		writeErr(w, http.StatusForbidden, "会话令牌无效，请从邀请链接重新加入")
		return nil, false
	}
	return s, true
}

// withSession 校验令牌、加会话锁、执行处理器、持久化会话。
func (a *api) withSession(h sessionHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		mu, _ := a.locks.LoadOrStore(id, &sync.Mutex{})
		mu.(*sync.Mutex).Lock()
		defer mu.(*sync.Mutex).Unlock()

		s, ok := a.authSession(w, r, id)
		if !ok {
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
	var n *model.Node
	nodeID, url, err := a.saveUpload(w, r, s, "", func(id string) (err error) { n, err = play.PhotoNode(adv, s, id); return err })
	if err != nil {
		return nil, err
	}
	var v *play.PhotoVerdict
	if !adv.ManualPhotoReview {
		v = a.judgePhoto(r.Context(), n, s, url)
	}
	return play.SubmitPhoto(adv, s, nodeID, url, v, time.Now())
}

// maxJudgeBytes 送模型的照片上限：前端已压到 1600px 内，超过说明没压，直接人审。
const maxJudgeBytes = 4 << 20

// judgePhoto 调视觉模型判定；未配置、照片过大或格式模型读不了、超时出错都返回 nil，退回人审，不阻塞游玩。
func (a *api) judgePhoto(ctx context.Context, n *model.Node, s *model.Session, url string) *play.PhotoVerdict {
	if !a.LLM.Enabled() {
		return nil
	}
	b, err := os.ReadFile(filepath.Join(a.UploadDir, strings.TrimPrefix(url, "/uploads/")))
	if err != nil || len(b) > maxJudgeBytes {
		slog.Warn("photo judge skipped", "session", s.ID, "node", n.ID, "bytes", len(b), "err", err)
		return nil
	}
	ctype := http.DetectContentType(b)
	if ctype != "image/jpeg" && ctype != "image/png" && ctype != "image/webp" {
		slog.Warn("photo judge skipped", "session", s.ID, "node", n.ID, "type", ctype)
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	start := time.Now()
	v, err := judge.Photo(ctx, a.LLM, n, s.Challenge, "data:"+ctype+";base64,"+base64.StdEncoding.EncodeToString(b))
	if err != nil {
		slog.Warn("photo judge failed, fallback to manual review", "session", s.ID, "node", n.ID, "err", err)
		return nil
	}
	slog.Info("photo judged", "session", s.ID, "node", n.ID, "pass", v.Pass, "reason", v.Reason, "ms", time.Since(start).Milliseconds())
	return v
}

// memory 点位拍照记忆：不参与任务判定，但节点必须已解锁（防止提前看到不该去的地方）。
func (a *api) memory(w http.ResponseWriter, r *http.Request, adv *model.Adventure, s *model.Session) (any, error) {
	nodeID, url, err := a.saveUpload(w, r, s, "m-", func(id string) error { return play.CheckMemory(adv, s, id) })
	if err != nil {
		return nil, err
	}
	s.Memories = append(s.Memories, model.Photo{NodeID: nodeID, URL: url, At: time.Now()})
	return s, nil
}

// saveUpload 解析 multipart、校验图片类型并写入 UploadDir；check 在落盘前拦截非法节点。
// 返回 errHandled 表示已写出错误响应。
func (a *api) saveUpload(w http.ResponseWriter, r *http.Request, s *model.Session, prefix string, check func(nodeID string) error) (string, string, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxPhotoBytes+1<<20)
	if err := r.ParseMultipartForm(maxPhotoBytes); err != nil {
		writeErr(w, http.StatusRequestEntityTooLarge, "照片超过 12MB 或格式不对")
		return "", "", errHandled
	}
	nodeID := r.FormValue("node_id")
	if check != nil {
		if err := check(nodeID); err != nil {
			return "", "", err
		}
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "没有收到照片")
		return "", "", errHandled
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
			return "", "", errHandled
		}
	}
	dir := filepath.Join(a.UploadDir, s.ID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", "", fmt.Errorf("保存照片失败: %w", err)
	}
	name := fmt.Sprintf("%s%s-%d%s", prefix, filepath.Base(nodeID), time.Now().UnixMilli(), ext)
	out, err := os.Create(filepath.Join(dir, name))
	if err != nil {
		return "", "", fmt.Errorf("保存照片失败: %w", err)
	}
	_, err = io.Copy(out, io.MultiReader(strings.NewReader(string(head[:n])), f))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return "", "", fmt.Errorf("保存照片失败: %w", err)
	}
	return nodeID, "/uploads/" + s.ID + "/" + name, nil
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

func (a *api) me(w http.ResponseWriter, r *http.Request) {
	var ids []string
	for _, id := range strings.Split(r.URL.Query().Get("sessions"), ",") {
		if id = strings.TrimSpace(id); id != "" && len(ids) < 100 {
			ids = append(ids, id)
		}
	}
	p, err := a.Community.Profile(r.Context(), ids)
	if err != nil {
		internal(w, err)
		return
	}
	writeJSON(w, p)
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
