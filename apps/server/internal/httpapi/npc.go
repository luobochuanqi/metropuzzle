package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/npc"
)

// 每会话 10 分钟 40 句，够现场聊，挡住脚本刷模型。
var npcLimit = &npc.Limiter{N: 40, Per: 10 * time.Minute}

// npcChat 不走 withSession：模型回复要好几秒，不能占着会话锁挡住队友答题，也不改会话。
func (a *api) npcChat(w http.ResponseWriter, r *http.Request) {
	s, ok := a.authSession(w, r, r.PathValue("id"))
	if !ok {
		return
	}
	adv, ok := a.loadAdventure(w, r, s.AdventureID)
	if !ok {
		return
	}
	var in struct {
		Message string     `json:"message"`
		History []npc.Turn `json:"history"`
		Image   string     `json:"image"`
		NodeID  string     `json:"node_id"`
	}
	// 照片以 data URI 内联，前端已压缩，放宽到 8MB
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&in); err != nil {
		writeErr(w, http.StatusBadRequest, "请求体不是合法 JSON，或照片太大")
		return
	}
	in.Message = strings.TrimSpace(in.Message)
	switch {
	case in.Message == "" && in.Image == "":
		writeErr(w, http.StatusBadRequest, "说点什么吧")
		return
	case len([]rune(in.Message)) > 300:
		writeErr(w, http.StatusBadRequest, "一次说得太多了，精简到 300 字以内")
		return
	case in.Image != "" && !strings.HasPrefix(in.Image, "data:image/"):
		writeErr(w, http.StatusBadRequest, "照片格式不对")
		return
	}
	if in.Message == "" {
		in.Message = "（发来一张照片）"
	}
	if !npcLimit.Allow(s.ID, time.Now()) {
		writeErr(w, http.StatusTooManyRequests, "说得太快了，让它缓一缓再问")
		return
	}
	if !a.LLM.Enabled() {
		writeJSON(w, map[string]string{"reply": npc.Offline(adv, s, in.NodeID)})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	reply, err := npc.Reply(ctx, a.LLM, adv, s, in.NodeID, in.History, in.Message, in.Image)
	if err != nil || reply == "" {
		slog.Warn("npc chat", "session", s.ID, "err", err)
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			writeErr(w, http.StatusGatewayTimeout, "它想得太久了，再问一次吧")
			return
		}
		writeErr(w, http.StatusBadGateway, "暂时联系不上委托方的 AI，稍后再试")
		return
	}
	slog.Info("npc chat", "session", s.ID, "node", in.NodeID, "image", in.Image != "")
	writeJSON(w, map[string]string{"reply": reply})
}
