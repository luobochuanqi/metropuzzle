// Package geo 提供步行距离/耗时估算与路段构建，生成流水线与种子加载共用同一口径。
package geo

import "math"

const (
	earthRadiusM = 6371000.0
	// DetourFactor 城市步行绕路系数：直线距离 × 1.35 ≈ 实际路网距离（evaluation 以 1.6 为绕路上限）
	DetourFactor = 1.35
	// WalkSpeedMPerMin 4.5km/h，methodology A2 公理口径
	WalkSpeedMPerMin = 4500.0 / 60
)

// Haversine 返回两点（lng, lat）大圆距离，单位米。
func Haversine(lng1, lat1, lng2, lat2 float64) float64 {
	rad := math.Pi / 180
	dLat := (lat2 - lat1) * rad
	dLng := (lng2 - lng1) * rad
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(lat1*rad)*math.Cos(lat2*rad)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earthRadiusM * math.Asin(math.Sqrt(a))
}

// WalkMeters 估算步行路网距离。
func WalkMeters(lng1, lat1, lng2, lat2 float64) float64 {
	return Haversine(lng1, lat1, lng2, lat2) * DetourFactor
}

// WalkMinutes 估算步行分钟数（向上取整，至少 1 分钟）。
func WalkMinutes(meters float64) int {
	return max(1, int(math.Ceil(meters/WalkSpeedMPerMin)))
}

// Polyline 在两点间插入轻微弧度的折线，供地图红线绘制；无真实路网时的兜底形态。
func Polyline(lng1, lat1, lng2, lat2 float64, n int) [][2]float64 {
	if n < 2 {
		n = 2
	}
	// 法向偏移量取线段长度的 6%，让红线有手绘感而不是尺子直线
	dx, dy := lng2-lng1, lat2-lat1
	nx, ny := -dy*0.06, dx*0.06
	out := make([][2]float64, 0, n+1)
	for i := 0; i <= n; i++ {
		t := float64(i) / float64(n)
		bulge := math.Sin(math.Pi * t)
		out = append(out, [2]float64{lng1 + dx*t + nx*bulge, lat1 + dy*t + ny*bulge})
	}
	return out
}
