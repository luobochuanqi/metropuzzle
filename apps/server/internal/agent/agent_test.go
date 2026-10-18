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

// 交叉印证：同类型、同答案、描述相近且来自不同照片才算可信；同一张图重复列出不算两次。
func TestCrossValidate(t *testing.T) {
	per := map[string][]detail{
		"a": {{Kind: "count", Value: "3", Desc: "正门上方拱窗的数量"}, {Kind: "count", Value: "3", Desc: "正门拱窗数"}},
		"b": {{Kind: "count", Value: "3", Desc: "入口上方拱窗"}, {Kind: "count", Value: "3", Desc: "台阶的级数"}},
		"c": {{Kind: "color", Value: "红色", Desc: "门框颜色"}},
		"d": {{Kind: "color", Value: "红", Desc: "大门门框的颜色"}},
	}
	es := crossValidate("p", per, []string{"a", "b", "c", "d"})
	trusted := 0
	for _, e := range es {
		if e.trusted() {
			trusted++
		}
	}
	if trusted != 2 || len(es) != 3 || len(es[0].Images) != 2 {
		t.Fatalf("got %d trusted of %d: %+v", trusted, len(es), es)
	}
}
