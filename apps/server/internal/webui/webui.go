// Package webui 内嵌前端构建产物，单二进制即可提供完整站点。
package webui

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed all:dist
var dist embed.FS

// Handler 提供静态资源；未知路径回退 index.html 交给前端路由。
func Handler() http.Handler {
	sub, _ := fs.Sub(dist, "dist")
	files := http.FileServerFS(sub)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if p != "" {
			if st, err := fs.Stat(sub, p); err == nil && !st.IsDir() {
				if cc := cacheControl(p); cc != "" {
					w.Header().Set("Cache-Control", cc)
				}
				// FileServerFS 原生支持 Range（pmtiles 按字节区间取瓦片，返回 206）
				files.ServeHTTP(w, r)
				return
			}
		}
		index, err := fs.ReadFile(sub, "index.html")
		if err != nil {
			http.Error(w, "前端尚未构建：先运行 pnpm build:web", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(index)
	})
}

// cacheControl 带哈希或按版本发布的资源长缓存；Service Worker 与 manifest 必须每次校验，否则发版后用户卡在旧版。
func cacheControl(p string) string {
	switch {
	case p == "sw.js" || p == "manifest.webmanifest":
		return "no-cache"
	case strings.HasPrefix(p, "assets/"):
		// Vite 产物文件名带内容哈希，可永久缓存
		return "public, max-age=31536000, immutable"
	case strings.HasPrefix(p, "map/") && strings.HasSuffix(p, ".pmtiles"),
		strings.HasPrefix(p, "map/fonts/"), strings.HasPrefix(p, "map/sprites/"), strings.HasPrefix(p, "icons/"):
		return "public, max-age=2592000"
	}
	return ""
}
