package agent

import (
	"testing"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// 终局口令必须与点位数等长，否则碎片拼不出口令（T7 硬规则会拒绝发布）。
func TestPhraseLengthsMatchKeys(t *testing.T) {
	for key, sk := range skeletons {
		for n := 3; n <= 7; n++ {
			ps := sk.Phrases[n]
			if len(ps) == 0 {
				t.Errorf("%s: no phrase for %d nodes", key, n)
			}
			for _, p := range ps {
				if r := []rune(p); len(r) != n || !allHan(r) {
					t.Errorf("%s: phrase %q is not %d han chars", key, p, n)
				}
			}
		}
	}
}

func TestHeldKarpFindsShortestOpenPath(t *testing.T) {
	// 同一纬线上打乱顺序的 6 个点：最短开放路径必然按经度单调访问
	lngs := []float64{121.47, 121.50, 121.48, 121.52, 121.49, 121.51}
	var ps []*scoredPOI
	for _, x := range lngs {
		ps = append(ps, &scoredPOI{p: &model.POI{Lng: x, Lat: 31.23}})
	}
	order, _ := heldKarp(ps)
	inc, dec := true, true
	for i := 1; i < len(order); i++ {
		d := ps[order[i]].p.Lng - ps[order[i-1]].p.Lng
		inc = inc && d > 0
		dec = dec && d < 0
	}
	if len(order) != len(ps) || !(inc || dec) {
		t.Fatalf("order %v is not monotonic", order)
	}
}
