package geo

import "testing"

// 进出 OSRM 各转一次坐标：往返误差必须远小于点位判定半径，偏移量级必须符合 GCJ-02（数百米）。
func TestGCJRoundTrip(t *testing.T) {
	for _, p := range [][2]float64{{121.490127, 31.236667}, {120.63388, 31.312768}} {
		wx, wy := GCJToWGS(p[0], p[1])
		gx, gy := WGSToGCJ(wx, wy)
		if d := Haversine(gx, gy, p[0], p[1]); d > 0.5 {
			t.Errorf("%v round trip off by %.2fm", p, d)
		}
		if d := Haversine(wx, wy, p[0], p[1]); d < 300 || d > 800 {
			t.Errorf("%v gcj offset %.0fm, want 300–800m", p, d)
		}
	}
}
