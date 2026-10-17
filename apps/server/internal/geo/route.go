package geo

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"time"
)

// 地点库与前端地图统一用 GCJ-02；OSRM 基于 OSM（WGS-84），进出各转一次。

const (
	gcjA  = 6378245.0
	gcjEE = 0.00669342162296594323
)

func outOfChina(lng, lat float64) bool {
	return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271
}

// InChina 粗略判断坐标是否在中国境内（GCJ-02 生效范围）。
func InChina(lng, lat float64) bool { return !outOfChina(lng, lat) }

func gcjDelta(lng, lat float64) (float64, float64) {
	x, y := lng-105, lat-35
	dLat := -100 + 2*x + 3*y + 0.2*y*y + 0.1*x*y + 0.2*math.Sqrt(math.Abs(x))
	dLat += (20*math.Sin(6*x*math.Pi) + 20*math.Sin(2*x*math.Pi)) * 2 / 3
	dLat += (20*math.Sin(y*math.Pi) + 40*math.Sin(y/3*math.Pi)) * 2 / 3
	dLat += (160*math.Sin(y/12*math.Pi) + 320*math.Sin(y*math.Pi/30)) * 2 / 3
	dLng := 300 + x + 2*y + 0.1*x*x + 0.1*x*y + 0.1*math.Sqrt(math.Abs(x))
	dLng += (20*math.Sin(6*x*math.Pi) + 20*math.Sin(2*x*math.Pi)) * 2 / 3
	dLng += (20*math.Sin(x*math.Pi) + 40*math.Sin(x/3*math.Pi)) * 2 / 3
	dLng += (150*math.Sin(x/12*math.Pi) + 300*math.Sin(x/30*math.Pi)) * 2 / 3
	rad := lat / 180 * math.Pi
	magic := 1 - gcjEE*math.Sin(rad)*math.Sin(rad)
	sq := math.Sqrt(magic)
	dLat = dLat * 180 / ((gcjA * (1 - gcjEE)) / (magic * sq) * math.Pi)
	dLng = dLng * 180 / (gcjA / sq * math.Cos(rad) * math.Pi)
	return dLng, dLat
}

func WGSToGCJ(lng, lat float64) (float64, float64) {
	if outOfChina(lng, lat) {
		return lng, lat
	}
	dx, dy := gcjDelta(lng, lat)
	return lng + dx, lat + dy
}

// GCJToWGS 一次迭代反解，城市尺度误差 < 1 米。
func GCJToWGS(lng, lat float64) (float64, float64) {
	if outOfChina(lng, lat) {
		return lng, lat
	}
	gx, gy := WGSToGCJ(lng, lat)
	wx, wy := lng-(gx-lng), lat-(gy-lat)
	gx, gy = WGSToGCJ(wx, wy)
	return wx - (gx - lng), wy - (gy - lat)
}

// Route 一段真实步行路径（GCJ-02 折线）。
type Route struct {
	Meters   int          `json:"meters"`
	Seconds  int          `json:"seconds"`
	Polyline [][2]float64 `json:"polyline"`
}

// RouteKey 路段缓存键：两端 GCJ 坐标保留 6 位小数。
func RouteKey(lng1, lat1, lng2, lat2 float64) string {
	return fmt.Sprintf("%.6f,%.6f;%.6f,%.6f", lng1, lat1, lng2, lat2)
}

type Cache interface {
	CacheGet(ctx context.Context, key string) ([]byte, bool)
	CachePut(ctx context.Context, key string, body []byte, ttl time.Duration) error
}

// OSRMEndpoint FOSSGIS 公共步行路由；只在生成与烘焙时调用，结果长期缓存。
const OSRMEndpoint = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/"

const routeTTL = 180 * 24 * time.Hour

// Router 取真实步行路线：烘焙数据 → SQLite 缓存 → OSRM。
type Router struct {
	baked map[string]Route
	cache Cache
	http  *http.Client
}

// NewRouter 的 cache 可为 nil（烘焙脚本只需要直连）。
func NewRouter(baked map[string]Route, cache Cache) *Router {
	return &Router{baked: baked, cache: cache, http: &http.Client{Timeout: 4 * time.Second}}
}

func (r *Router) Walk(ctx context.Context, lng1, lat1, lng2, lat2 float64) (Route, error) {
	key := RouteKey(lng1, lat1, lng2, lat2)
	if rt, ok := r.baked[key]; ok {
		return rt, nil
	}
	ck := "osrm:" + key
	if r.cache != nil {
		if b, ok := r.cache.CacheGet(ctx, ck); ok {
			var rt Route
			if json.Unmarshal(b, &rt) == nil {
				return rt, nil
			}
		}
	}
	rt, err := r.fetch(ctx, lng1, lat1, lng2, lat2)
	if err != nil {
		return Route{}, err
	}
	if r.cache != nil {
		b, _ := json.Marshal(rt)
		if err := r.cache.CachePut(ctx, ck, b, routeTTL); err != nil {
			slog.Warn("route cache put", "err", err)
		}
	}
	return rt, nil
}

func (r *Router) fetch(ctx context.Context, lng1, lat1, lng2, lat2 float64) (Route, error) {
	wx1, wy1 := GCJToWGS(lng1, lat1)
	wx2, wy2 := GCJToWGS(lng2, lat2)
	url := fmt.Sprintf("%s%.6f,%.6f;%.6f,%.6f?overview=full&geometries=geojson", OSRMEndpoint, wx1, wy1, wx2, wy2)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return Route{}, err
	}
	req.Header.Set("User-Agent", "MetroPuzzle/0.2 (city puzzle hackathon demo; walking routes, cached)")
	resp, err := r.http.Do(req)
	if err != nil {
		return Route{}, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return Route{}, err
	}
	if resp.StatusCode != http.StatusOK {
		return Route{}, fmt.Errorf("osrm http %d: %.200s", resp.StatusCode, body)
	}
	var out struct {
		Code   string `json:"code"`
		Routes []struct {
			Distance float64 `json:"distance"`
			Duration float64 `json:"duration"`
			Geometry struct {
				Coordinates [][2]float64 `json:"coordinates"`
			} `json:"geometry"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return Route{}, fmt.Errorf("osrm decode: %w", err)
	}
	if out.Code != "Ok" || len(out.Routes) == 0 || len(out.Routes[0].Geometry.Coordinates) < 2 {
		return Route{}, fmt.Errorf("osrm: no route (%s)", out.Code)
	}
	best := out.Routes[0]
	rt := Route{Meters: int(math.Round(best.Distance)), Seconds: int(math.Round(best.Duration)), Polyline: make([][2]float64, 0, len(best.Geometry.Coordinates)+2)}
	// 两端补上原始点位，折线与地图标记严丝合缝
	rt.Polyline = append(rt.Polyline, [2]float64{lng1, lat1})
	for _, c := range best.Geometry.Coordinates {
		x, y := WGSToGCJ(c[0], c[1])
		rt.Polyline = append(rt.Polyline, [2]float64{math.Round(x*1e6) / 1e6, math.Round(y*1e6) / 1e6})
	}
	rt.Polyline = append(rt.Polyline, [2]float64{lng2, lat2})
	return rt, nil
}
