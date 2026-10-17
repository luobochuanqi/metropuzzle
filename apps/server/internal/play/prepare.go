package play

import (
	"fmt"
	"math"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// Prepare 把 POI 挂到节点上，并按节点数组顺序（建议步行顺序）补齐路段与总里程。
// 种子加载与生成流水线共用，保证两类活动的地图口径一致。
func Prepare(a *model.Adventure, pois map[string]*model.POI) error {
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
		a.Segments = BuildSegments(a.Nodes)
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

func BuildSegments(nodes []model.Node) []model.Segment {
	var segs []model.Segment
	var prev *model.Node
	for i := range nodes {
		n := &nodes[i]
		if n.POI == nil {
			continue
		}
		if prev != nil && prev.POI.ID != n.POI.ID {
			m := geo.WalkMeters(prev.POI.Lng, prev.POI.Lat, n.POI.Lng, n.POI.Lat)
			segs = append(segs, model.Segment{
				From: prev.ID, To: n.ID, Meters: int(m), Minutes: geo.WalkMinutes(m),
				Polyline: geo.Polyline(prev.POI.Lng, prev.POI.Lat, n.POI.Lng, n.POI.Lat, 12),
			})
		}
		prev = n
	}
	if segs == nil {
		segs = []model.Segment{}
	}
	return segs
}
