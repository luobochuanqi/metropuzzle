package play

import (
	"context"
	"fmt"
	"log/slog"
	"math"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// Prepare 把 POI 挂到节点上，并按节点数组顺序（建议步行顺序）补齐路段与总里程。
// 种子加载与生成流水线共用，保证两类活动的地图口径一致；router 为 nil 时只用估算弧线。
func Prepare(ctx context.Context, a *model.Adventure, pois map[string]*model.POI, router *geo.Router) error {
	for i := range a.Nodes {
		n := &a.Nodes[i]
		if n.POIID == "" {
			continue
		}
		p, ok := pois[n.POIID]
		if !ok {
			return fmt.Errorf("adventure %s node %s: poi %s not found", a.ID, n.ID, n.POIID)
		}
		n.POI = p
	}
	if len(a.Segments) == 0 {
		a.Segments = BuildSegments(ctx, a.Nodes, router)
	}
	total := 0
	for _, s := range a.Segments {
		total += s.Meters
	}
	if a.DistanceKm == 0 {
		a.DistanceKm = math.Round(float64(total)/100) / 10
	}
	return nil
}

func BuildSegments(ctx context.Context, nodes []model.Node, router *geo.Router) []model.Segment {
	segs := []model.Segment{}
	var prev *model.Node
	for i := range nodes {
		n := &nodes[i]
		if n.POI == nil {
			continue
		}
		if prev != nil && prev.POI.ID != n.POI.ID {
			segs = append(segs, segment(ctx, prev, n, router))
		}
		prev = n
	}
	return segs
}

func segment(ctx context.Context, from, to *model.Node, router *geo.Router) model.Segment {
	a, b := from.POI, to.POI
	if router != nil {
		rt, err := router.Walk(ctx, a.Lng, a.Lat, b.Lng, b.Lat)
		if err == nil {
			return model.Segment{From: from.ID, To: to.ID, Meters: rt.Meters, Minutes: max(1, int(math.Ceil(float64(rt.Seconds)/60))), Polyline: rt.Polyline}
		}
		slog.Warn("walk route unavailable, using estimate", "from", a.ID, "to", b.ID, "err", err)
	}
	m := geo.WalkMeters(a.Lng, a.Lat, b.Lng, b.Lat)
	return model.Segment{
		From: from.ID, To: to.ID, Meters: int(m), Minutes: geo.WalkMinutes(m),
		Polyline: geo.Polyline(a.Lng, a.Lat, b.Lng, b.Lat, 12),
	}
}
