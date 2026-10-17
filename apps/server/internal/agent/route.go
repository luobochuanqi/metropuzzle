package agent

import (
	"context"
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
)

// MaxLegMinutes A2 公理：单段步行上限。
const MaxLegMinutes = 40

// MaxZoneMinutes A2 公理：单个分区内步行总耗时上限（仅区域解锁赛制）。
const MaxZoneMinutes = 60

// S3：动线规划。先按片区聚合选锚点，再贪心选点（分数 − 距离惩罚、腿长硬约束），
// 最后用 Held-Karp 精确求解最短开放路径（n ≤ 10 时状态数 n²·2ⁿ 可忽略）。
func (p *pipeline) s3Route(ctx context.Context) error {
	cands := p.candidates()
	if len(cands) < 4 {
		return fmt.Errorf("符合主题且可到场验证的点位只有 %d 处，换个主题或城市试试", len(cands))
	}
	picked := p.pick(cands, p.nodes)
	if len(picked) < 4 {
		return fmt.Errorf("在步行可达范围内只凑出 %d 处点位", len(picked))
	}
	order, total := heldKarp(picked)
	p.route = make([]*scoredPOI, len(order))
	for i, k := range order {
		p.route[i] = picked[k]
	}
	longest := 0
	for i := 1; i < len(p.route); i++ {
		longest = max(longest, legMinutes(p.route[i-1], p.route[i]))
	}
	p.assignZones()

	var pts [][2]float64
	var names []string
	for _, s := range p.route {
		pts = append(pts, [2]float64{s.p.Lng, s.p.Lat})
		names = append(names, s.p.Name)
	}
	walk := geo.WalkMinutes(total)
	detail := fmt.Sprintf("Held-Karp 在 %d 个点的 %d 种排列中求得最短路径：步行 %.1f km、约 %d 分钟，最长单段 %d 分钟",
		len(p.route), factorial(len(p.route)), total/1000, walk, longest)
	if p.zones != nil {
		detail += "；按片区切分为 A/B 并行区与隐藏区 X"
	}
	p.emit("S3", "done", "动线已规划", detail, map[string]any{"points": pts, "names": names, "km": math.Round(total/100) / 10, "minutes": walk, "zones": p.zones})
	return nil
}

// candidates 选定一个片区作锚点，纳入锚点 2.5km 内其他片区的点位，保证步行可达。
func (p *pipeline) candidates() []*scoredPOI {
	regionScore := map[string]float64{}
	for _, s := range p.scored {
		if s.score > 0 {
			regionScore[s.p.Region] += s.score
		}
	}
	anchor := p.req.Region
	if anchor == "" || regionScore[anchor] == 0 {
		best := -1.0
		for r, v := range regionScore {
			if v > best || (v == best && r < anchor) {
				anchor, best = r, v
			}
		}
	}
	var cx, cy float64
	var n int
	for _, s := range p.scored {
		if s.p.Region == anchor {
			cx += s.p.Lng
			cy += s.p.Lat
			n++
		}
	}
	if n == 0 {
		return nil
	}
	cx, cy = cx/float64(n), cy/float64(n)
	var out []*scoredPOI
	for i := range p.scored {
		s := &p.scored[i]
		if s.score <= 0 {
			continue
		}
		if s.p.Region == anchor || geo.Haversine(s.p.Lng, s.p.Lat, cx, cy) <= 2500 {
			out = append(out, s)
		}
	}
	p.emit("S3", "progress", "锚定片区", fmt.Sprintf("「%s」主题得分最高，纳入周边 2.5 km 内共 %d 处候选", anchor, len(out)), map[string]any{"region": anchor})
	return out
}

// pick 贪心选点：每步选 分数 − 0.25×(到已选集合最近距离/1km) 最大者，且必须能与已选某点构成 ≤40 分钟的腿。
func (p *pipeline) pick(cands []*scoredPOI, n int) []*scoredPOI {
	picked := []*scoredPOI{cands[0]}
	used := map[string]bool{cands[0].p.ID: true}
	for len(picked) < n {
		var best *scoredPOI
		bestV := math.Inf(-1)
		for _, c := range cands {
			if used[c.p.ID] {
				continue
			}
			near := math.Inf(1)
			for _, q := range picked {
				near = math.Min(near, geo.WalkMeters(c.p.Lng, c.p.Lat, q.p.Lng, q.p.Lat))
			}
			if geo.WalkMinutes(near) > MaxLegMinutes*3/4 {
				continue // 留出余量，排序后仍能满足 40 分钟上限
			}
			if v := c.score - 0.25*near/1000; v > bestV {
				best, bestV = c, v
			}
		}
		if best == nil {
			break
		}
		picked = append(picked, best)
		used[best.p.ID] = true
	}
	return picked
}

// heldKarp 返回最短开放哈密顿路径（任意起终点）的访问顺序与总步行米数。
func heldKarp(ps []*scoredPOI) ([]int, float64) {
	n := len(ps)
	d := make([][]float64, n)
	for i := range d {
		d[i] = make([]float64, n)
		for j := range d[i] {
			d[i][j] = geo.WalkMeters(ps[i].p.Lng, ps[i].p.Lat, ps[j].p.Lng, ps[j].p.Lat)
		}
	}
	full := 1 << n
	dp := make([][]float64, full)
	parent := make([][]int, full)
	for m := range dp {
		dp[m] = make([]float64, n)
		parent[m] = make([]int, n)
		for i := range dp[m] {
			dp[m][i] = math.Inf(1)
			parent[m][i] = -1
		}
	}
	for i := range n {
		dp[1<<i][i] = 0
	}
	for m := 1; m < full; m++ {
		for last := range n {
			if m&(1<<last) == 0 || math.IsInf(dp[m][last], 1) {
				continue
			}
			for next := range n {
				if m&(1<<next) != 0 {
					continue
				}
				nm := m | 1<<next
				if v := dp[m][last] + d[last][next]; v < dp[nm][next] {
					dp[nm][next] = v
					parent[nm][next] = last
				}
			}
		}
	}
	end, best := 0, math.Inf(1)
	for i := range n {
		if dp[full-1][i] < best {
			end, best = i, dp[full-1][i]
		}
	}
	order := make([]int, 0, n)
	for m, cur := full-1, end; cur != -1; {
		order = append(order, cur)
		prev := parent[m][cur]
		m &^= 1 << cur
		cur = prev
	}
	slices.Reverse(order)
	return order, best
}

// assignZones 区域解锁：路线前 3 点为 A 区、中间 3 点为 B 区、最后 2 点为隐藏区 X。
// 按路线顺序切分天然保证每个分区在空间上连续。
func (p *pipeline) assignZones() {
	if p.format != "region_unlock" || len(p.route) < 8 {
		p.zones = nil
		return
	}
	p.zones = []string{"A", "A", "A", "B", "B", "B", "X", "X"}
}

func legMinutes(a, b *scoredPOI) int {
	return geo.WalkMinutes(geo.WalkMeters(a.p.Lng, a.p.Lat, b.p.Lng, b.p.Lat))
}

func factorial(n int) int {
	f := 1
	for i := 2; i <= n; i++ {
		f *= i
	}
	return f
}

// bearing 返回从 a 到 b 的八方位中文描述，用于"方向"级提示。
func bearing(aLng, aLat, bLng, bLat float64) string {
	dy := bLat - aLat
	dx := (bLng - aLng) * math.Cos(aLat*math.Pi/180)
	deg := math.Atan2(dx, dy) * 180 / math.Pi
	if deg < 0 {
		deg += 360
	}
	dirs := []string{"北", "东北", "东", "东南", "南", "西南", "西", "西北"}
	return dirs[int(math.Round(deg/45))%8]
}

func joinNames(ps []*scoredPOI) string {
	var xs []string
	for _, s := range ps {
		xs = append(xs, s.p.Name)
	}
	return strings.Join(xs, " → ")
}
