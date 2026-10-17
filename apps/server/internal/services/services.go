// Package services 把携程 MCP 结果挂到探险节点上："探险后勤"而不是广告位。
// 推荐由节点上下文（终点坐标、段间距离、是否有票）驱动；价格不可靠时不展示价格。
package services

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/mcp"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

// OriginCity 跨城探险的默认出发城市（MVP 无账号与定位授权）。
const OriginCity = "上海"

type Item struct {
	Title     string   `json:"title"`
	Subtitle  string   `json:"subtitle,omitempty"`
	Price     float64  `json:"price,omitempty"`
	PriceNote string   `json:"price_note,omitempty"`
	Rating    float64  `json:"rating,omitempty"`
	DistanceM int      `json:"distance_m,omitempty"`
	Tags      []string `json:"tags,omitempty"`
	Image     string   `json:"image,omitempty"`
	URL       string   `json:"url"`
}

type Section struct {
	Kind         string `json:"kind"`
	Title        string `json:"title"`
	Narrative    string `json:"narrative"`
	Trigger      string `json:"trigger"`
	AnchorNodeID string `json:"anchor_node_id,omitempty"`
	Status       string `json:"status"` // ok / empty / error
	Source       string `json:"source"`
	Items        []Item `json:"items"`
	order        int
}

type Bundle struct {
	AdventureID string      `json:"adventure_id"`
	Scope       model.Scope `json:"scope"`
	Sections    []Section   `json:"sections"`
}

type Mounter struct{ mc *mcp.Client }

func New(mc *mcp.Client) *Mounter { return &Mounter{mc: mc} }

// Bundle 并行调用各工具；单个工具失败只影响自己的分区（status=error），不拖垮整页。
func (m *Mounter) Bundle(ctx context.Context, a *model.Adventure) (*Bundle, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	cps := checkpoints(a)
	if len(cps) == 0 {
		return nil, errors.New("活动没有可挂载的点位")
	}
	first, last := cps[0], cps[len(cps)-1]
	date := nextSaturday(time.Now())

	var jobs []func() Section
	if a.Scope == model.ScopeCrossCity {
		jobs = append(jobs,
			func() Section { return m.train(ctx, a, first, date) },
			func() Section { return m.bus(ctx, a, first, date) },
		)
	}
	for _, n := range cps {
		if n.POI.HasTicket {
			jobs = append(jobs, func() Section { return m.ticket(ctx, a, n) })
		}
	}
	jobs = append(jobs,
		func() Section { return m.restaurant(ctx, a, cps[len(cps)/2]) },
		func() Section { return m.car(ctx, a, first, date) },
	)
	if a.Scope == model.ScopeCrossCity || a.DurationHours >= 3 || strings.ContainsAny(a.BestTime, "夜晚") {
		jobs = append(jobs, func() Section { return m.hotel(ctx, a, last, date) })
	}
	jobs = append(jobs, func() Section { return m.tour(ctx, a) })

	out := make([]Section, len(jobs))
	var wg sync.WaitGroup
	for i, job := range jobs {
		wg.Go(func() { out[i] = job() })
	}
	wg.Wait()

	// 门票未命中静默略过（点位绑定率不会 100%），其余分区保留空/错误态让前端如实呈现
	out = slices.DeleteFunc(out, func(s Section) bool {
		return (s.Kind == "ticket" || s.Kind == "tour" || s.Kind == "bus") && s.Status != "ok"
	})
	slices.SortStableFunc(out, func(x, y Section) int { return cmp.Compare(x.order, y.order) })
	return &Bundle{AdventureID: a.ID, Scope: a.Scope, Sections: out}, nil
}

func checkpoints(a *model.Adventure) []*model.Node {
	var out []*model.Node
	for i := range a.Nodes {
		if n := &a.Nodes[i]; n.POI != nil {
			out = append(out, n)
		}
	}
	return out
}

func nextSaturday(now time.Time) time.Time {
	d := (int(time.Saturday) - int(now.Weekday()) + 7) % 7
	if d == 0 {
		d = 7
	}
	y, mo, dd := now.AddDate(0, 0, d).Date()
	return time.Date(y, mo, dd, 0, 0, 0, 0, now.Location())
}

// attribute 给跳转链接加归因参数，交棒后可回溯到活动与节点。
func attribute(raw, advID, nodeID string) string {
	u, err := url.Parse(raw)
	if err != nil || raw == "" {
		return raw
	}
	q := u.Query()
	q.Set("utm_source", "metropuzzle")
	q.Set("adventure_id", advID)
	if nodeID != "" {
		q.Set("node_id", nodeID)
	}
	u.RawQuery = q.Encode()
	return u.String()
}

func base(kind, tool string, order int) Section {
	return Section{Kind: kind, Source: "携程 · " + tool, Status: "ok", Items: []Item{}, order: order}
}

func fail(s Section, err error) Section {
	if errors.Is(err, mcp.ErrNoResult) {
		s.Status = "empty"
	} else {
		s.Status = "error"
		slog.Warn("service section failed", "kind", s.Kind, "err", err)
	}
	return s
}

func withSource(s Section, src string) Section {
	if src == "stale" {
		s.Source += " · 缓存"
	} else if src == "cache" || src == "live" {
		s.Source += " · 实时"
	}
	return s
}

type ticketResp []struct {
	BasicInfo struct {
		Name     string  `json:"name"`
		ImageURL string  `json:"imageURL"`
		Score    float64 `json:"score"`
	} `json:"basicInfo"`
	AdditionalInfo struct {
		Coordinate struct{ Lat, Lng float64 } `json:"coordinate"`
		Tags       []string                   `json:"tags"`
	} `json:"additionalInfo"`
	TicketExtendInfo struct {
		OpenTimeInfo struct {
			UnFormatOpenTime string `json:"unFormatOpenTime"`
		} `json:"openTimeInfo"`
	} `json:"ticketExtendInfo"`
	URLInfo struct {
		H5URL string `json:"h5Url"`
	} `json:"urlInfo"`
	ResourceInfoList []ticketResource `json:"resourceInfoList"`
}

type ticketResource struct {
	Name      string  `json:"name"`
	Price     float64 `json:"price"`
	IsBooking bool    `json:"isBooking"`
	URLInfo   struct {
		H5URL string `json:"h5Url"`
	} `json:"urlInfoDto"`
}

func (m *Mounter) ticket(ctx context.Context, a *model.Adventure, n *model.Node) Section {
	s := base("ticket", "query_ticket", 30)
	s.AnchorNodeID = n.ID
	s.Title = "这一站需要一张门票"
	s.Narrative = fmt.Sprintf("「%s」是收费点位，提前订好可以直接刷码入内，不必在门口排队耽误下一站。", n.Title)
	s.Trigger = "点位标记为需购票（has_ticket）"
	var r ticketResp
	src, err := m.mc.CallJSON(ctx, "query_ticket", map[string]any{"scenicSpotName": n.POI.Name, "cityName": a.City, "resourceSize": 3}, 6*time.Hour, &r)
	if err != nil {
		return fail(s, err)
	}
	for _, t := range r {
		// 模糊检索可能命中同名异地景点：坐标偏离点位 800m 以上视为未命中
		if geo.Haversine(t.AdditionalInfo.Coordinate.Lng, t.AdditionalInfo.Coordinate.Lat, n.POI.Lng, n.POI.Lat) > 800 {
			continue
		}
		// 先按价格升序，再过滤境外专用票与儿童票：默认展示最普通的那张成人票
		res := slices.Clone(t.ResourceInfoList)
		slices.SortFunc(res, func(x, y ticketResource) int { return cmp.Compare(x.Price, y.Price) })
		for _, res := range res {
			if !res.IsBooking || len(s.Items) >= 2 || strings.Contains(res.Name, "非中国大陆") || strings.Contains(res.Name, "儿童") {
				continue
			}
			it := Item{Title: res.Name, Subtitle: t.BasicInfo.Name, Rating: t.BasicInfo.Score, Image: t.BasicInfo.ImageURL,
				URL: attribute(res.URLInfo.H5URL, a.ID, n.ID), Tags: t.AdditionalInfo.Tags}
			if res.Price > 0 {
				it.Price = res.Price
			}
			if ot := t.TicketExtendInfo.OpenTimeInfo.UnFormatOpenTime; ot != "" {
				it.PriceNote = ot
			}
			s.Items = append(s.Items, it)
		}
		if len(s.Items) > 0 {
			break
		}
	}
	if len(s.Items) == 0 {
		s.Status = "empty"
	}
	return withSource(s, src)
}

type restaurantResp []struct {
	Name         string   `json:"name"`
	CuisineNames []string `json:"cuisineNames"`
	Address      string   `json:"address"`
	AveragePrice float64  `json:"averagePrice"`
	OpenTime     string   `json:"openTime"`
	LinkUrls     struct {
		CripH5 string `json:"cripH5"`
	} `json:"linkUrls"`
}

func (m *Mounter) restaurant(ctx context.Context, a *model.Adventure, n *model.Node) Section {
	s := base("restaurant", "query_restaurant", 40)
	s.AnchorNodeID = n.ID
	s.Title = "能量补给站"
	s.Narrative = "走到一半该补充能量了。这几家就在路线中段附近，吃完接着解谜。"
	s.Trigger = "路线中点（第 " + strconv.Itoa(indexOf(a, n.ID)+1) + " 站）"
	kw := strings.Split(n.POI.Region, "·")[0]
	var r restaurantResp
	src, err := m.mc.CallJSON(ctx, "query_restaurant", map[string]any{"city": a.City, "keyword": kw, "size": 6}, 24*time.Hour, &r)
	if err != nil {
		return fail(s, err)
	}
	for _, x := range r[:min(len(r), 4)] {
		it := Item{Title: x.Name, Subtitle: x.Address, PriceNote: x.OpenTime, Tags: x.CuisineNames, URL: attribute(x.LinkUrls.CripH5, a.ID, n.ID)}
		if x.AveragePrice > 0 {
			it.Price, it.PriceNote = x.AveragePrice, "人均 · "+x.OpenTime
		}
		s.Items = append(s.Items, it)
	}
	return withSource(s, src)
}

type carResp []struct {
	VehicleGroupName string `json:"vehicleGroupName"`
	VechileInfos     []struct {
		ProductName string `json:"productName"`
		ProductImg  string `json:"productImg"`
		Seat        string `json:"seat"`
		Trans       string `json:"trans"`
		VendorInfos []struct {
			H5ListURL string `json:"h5ListUrl"`
		} `json:"vendorInfos"`
	} `json:"vechileInfos"`
}

func (m *Mounter) car(ctx context.Context, a *model.Adventure, n *model.Node, date time.Time) Section {
	s := base("car", "car_rental", 50)
	s.AnchorNodeID = n.ID
	s.Title = "到起点之前的那段路"
	longest := 0
	for _, seg := range a.Segments {
		longest = max(longest, seg.Meters)
	}
	if longest > 6000 {
		s.Narrative = "这条路线有一段超过 6 公里，可以开车接驳；赛段内仍建议步行，红线才算数。"
		s.Trigger = fmt.Sprintf("最长段间 %.1f km > 6 km", float64(longest)/1000)
	} else {
		s.Narrative = "赛段内全程步行。拖家带口去起点、或者完赛后想去近郊再走走，可以租一辆车。"
		s.Trigger = "赛制禁止自驾，默认公共交通；租车仅用于往返起终点"
	}
	var r carResp
	args := map[string]any{
		"pickUpCity": a.City, "vehiclegroupIds": "2,3,6",
		"pickUpTime": date.Add(9 * time.Hour).Format("2006-01-02 15:04:05"), "returnTime": date.Add(21 * time.Hour).Format("2006-01-02 15:04:05"),
	}
	src, err := m.mc.CallJSON(ctx, "car_rental", args, time.Hour, &r)
	if err != nil {
		return fail(s, err)
	}
	for _, g := range r {
		if len(g.VechileInfos) == 0 {
			continue
		}
		var names []string
		for _, v := range g.VechileInfos[:min(3, len(g.VechileInfos))] {
			names = append(names, v.ProductName)
		}
		v := g.VechileInfos[0]
		link := ""
		if len(v.VendorInfos) > 0 {
			link = v.VendorInfos[0].H5ListURL
		}
		// 实测 dailyPrice 混有 0 与异常低价，不展示单价，以携程页面为准
		s.Items = append(s.Items, Item{
			Title: g.VehicleGroupName, Subtitle: strings.Join(names, " / "), Image: v.ProductImg,
			PriceNote: fmt.Sprintf("%d 款可选 · 价格以携程页面为准", len(g.VechileInfos)),
			Tags:      []string{v.Seat + " 座", v.Trans}, URL: attribute(link, a.ID, n.ID),
		})
	}
	return withSource(s, src)
}

type hotelResp []struct {
	BasicInfo struct {
		Name     string  `json:"name"`
		Price    float64 `json:"price"`
		ImageURL string  `json:"imageURL"`
		Score    float64 `json:"score"`
		Address  string  `json:"address"`
	} `json:"basicInfo"`
	AdditionalInfo struct {
		Coordinate    struct{ Lat, Lng float64 } `json:"coordinate"`
		Star          int                        `json:"star"`
		RecommendText string                     `json:"recommendText"`
	} `json:"additionalInfo"`
	URLInfo struct {
		H5URL string `json:"h5Url"`
	} `json:"urlInfo"`
}

func (m *Mounter) hotel(ctx context.Context, a *model.Adventure, n *model.Node, date time.Time) Section {
	s := base("hotel", "query_hotel", 60)
	s.AnchorNodeID = n.ID
	s.Title = "终点旁边的一张床"
	s.Narrative = "终局揭晓往往在夜里。按离终点的距离排好了，走几步就能躺下。"
	s.Trigger = "跨城或夜间收官的探险"
	args := map[string]any{
		// 实测经纬度参数不按距离召回，地标名检索才能拿到终点附近的酒店
		"cityName": a.City, "landmarkName": model.CoreName(n.POI.Name),
		"checkInDate": date.Format("2006-01-02"), "checkOutDate": date.AddDate(0, 0, 1).Format("2006-01-02"),
	}
	var r hotelResp
	src, err := m.mc.CallJSON(ctx, "query_hotel", args, time.Hour, &r)
	if err != nil {
		return fail(s, err)
	}
	for _, h := range r {
		d := geo.Haversine(h.AdditionalInfo.Coordinate.Lng, h.AdditionalInfo.Coordinate.Lat, n.POI.Lng, n.POI.Lat)
		it := Item{Title: h.BasicInfo.Name, Subtitle: h.AdditionalInfo.RecommendText, Rating: h.BasicInfo.Score,
			Image: h.BasicInfo.ImageURL, DistanceM: int(d), URL: attribute(h.URLInfo.H5URL, a.ID, n.ID)}
		if h.BasicInfo.Price > 0 {
			it.Price, it.PriceNote = h.BasicInfo.Price, date.Format("1月2日")+"入住 · 每晚起"
		}
		if h.AdditionalInfo.Star > 0 {
			it.Tags = []string{strconv.Itoa(h.AdditionalInfo.Star) + " 星"}
		}
		s.Items = append(s.Items, it)
	}
	slices.SortFunc(s.Items, func(x, y Item) int { return cmp.Compare(x.DistanceM, y.DistanceM) })
	s.Items = s.Items[:min(len(s.Items), 5)]
	return withSource(s, src)
}

type train struct {
	StartTime       string `json:"StartTime"`
	ArriveTime      string `json:"ArriveTime"`
	FromStationName string `json:"FromStationName"`
	ToStationName   string `json:"ToStationName"`
	TrainNo         string `json:"TrainNo"`
	DurationMinutes int    `json:"DurationMinutes"`
	Seats           []struct {
		SeatName   string  `json:"SeatName"`
		Price      float64 `json:"Price"`
		TicketLeft int     `json:"TicketLeft"`
	} `json:"Seats"`
	H5URL string `json:"h5MiddlePageUrl"`
}

type trainResp struct {
	Trains []train `json:"trains"`
}

func (m *Mounter) train(ctx context.Context, a *model.Adventure, n *model.Node, date time.Time) Section {
	s := base("train", "query_train", 10)
	s.AnchorNodeID = n.ID
	s.Title = "你的探险需要一张去" + a.City + "的高铁票"
	s.Narrative = "按「最早到达起点」排好了：越早到，越能赶在人潮前走完第一段。"
	s.Trigger = "跨城探险（scope=cross_city），出发地 " + OriginCity
	args := map[string]any{
		"fromCity": OriginCity, "toCity": a.City, "departDate": date.Format("2006-01-02"),
		"trainTypeMode": "OnlyHighSpeed", "timeType": "DepartTime", "startTime": "07:00", "endTime": "11:00",
	}
	var r trainResp
	src, err := m.mc.CallJSON(ctx, "query_train", args, 30*time.Minute, &r)
	if err != nil {
		return fail(s, err)
	}
	trains := r.Trains
	slices.SortFunc(trains, func(x, y train) int { return cmp.Compare(x.ArriveTime, y.ArriveTime) })
	for _, t := range trains {
		if len(s.Items) >= 5 {
			break
		}
		var low float64
		left := 0
		for _, seat := range t.Seats {
			if seat.Price > 0 && (low == 0 || seat.Price < low) {
				low = seat.Price
			}
			left += seat.TicketLeft
		}
		it := Item{
			Title:    fmt.Sprintf("%s  %s → %s", t.TrainNo, t.StartTime, t.ArriveTime),
			Subtitle: fmt.Sprintf("%s → %s · %d 分钟", t.FromStationName, t.ToStationName, t.DurationMinutes),
			URL:      attribute(t.H5URL, a.ID, n.ID),
		}
		if low > 0 {
			it.Price, it.PriceNote = low, date.Format("1月2日")+" · 最低席别"
		}
		if left == 0 {
			it.Tags = []string{"余票紧张"}
		}
		s.Items = append(s.Items, it)
	}
	if len(s.Items) == 0 {
		s.Status = "empty"
	}
	return withSource(s, src)
}

func (m *Mounter) bus(ctx context.Context, a *model.Adventure, n *model.Node, date time.Time) Section {
	s := base("bus", "query_bus", 20)
	s.AnchorNodeID = n.ID
	s.Title = "也可以坐大巴"
	s.Narrative = "高铁售罄时的备选。汽车站离起点更远，留出换乘时间。"
	s.Trigger = "跨城探险的备选交通"
	r, err := m.mc.Call(ctx, "query_bus", map[string]any{"from": OriginCity, "to": a.City, "date": date.Format("2006-01-02")}, time.Hour)
	if err != nil {
		return fail(s, err)
	}
	var buses []map[string]any
	if err := json.Unmarshal([]byte(r.Text), &buses); err != nil {
		return fail(s, err)
	}
	for _, b := range buses[:min(len(buses), 4)] {
		it := Item{
			Title:    fmt.Sprintf("%v 发车", firstOf(b, "fromTime", "departTime", "time")),
			Subtitle: fmt.Sprintf("%v → %v", firstOf(b, "fromStation", "fromStationName"), firstOf(b, "toStation", "toStationName")),
			URL:      attribute(fmt.Sprint(firstOf(b, "h5Url", "h5URL", "url")), a.ID, n.ID),
		}
		if p, ok := firstOf(b, "price", "fullPrice").(float64); ok && p > 0 {
			it.Price = p
		}
		s.Items = append(s.Items, it)
	}
	return withSource(s, r.Source)
}

// firstOf 汽车票字段命名不稳定，按候选键取第一个非空值。
func firstOf(m map[string]any, keys ...string) any {
	for _, k := range keys {
		if v, ok := m[k]; ok && v != nil && v != "" {
			return v
		}
	}
	return ""
}

func (m *Mounter) tour(ctx context.Context, a *model.Adventure) Section {
	s := base("tour", "query_tour", 70)
	s.Title = "下一次探险"
	s.Narrative = "这座城还有更远的地方。想换一种走法，可以跟团去。"
	s.Trigger = "完赛后的复购推荐"
	r, err := m.mc.Call(ctx, "query_tour", map[string]any{"destination": a.City, "departureCity": OriginCity, "days": 2}, 24*time.Hour)
	if err != nil {
		return fail(s, err)
	}
	var tours []struct {
		BasicInfo struct {
			Name     string  `json:"name"`
			Price    float64 `json:"price"`
			SubTitle string  `json:"subTitle"`
			ImageURL string  `json:"imageURL"`
		} `json:"basicInfo"`
		URLInfo struct {
			H5URL string `json:"h5Url"`
		} `json:"urlInfo"`
	}
	if err := json.Unmarshal([]byte(r.Text), &tours); err != nil {
		return fail(s, err)
	}
	for _, t := range tours[:min(len(tours), 3)] {
		sub := []rune(t.BasicInfo.SubTitle)
		it := Item{Title: t.BasicInfo.Name, Subtitle: string(sub[:min(len(sub), 40)]), Image: t.BasicInfo.ImageURL, URL: attribute(t.URLInfo.H5URL, a.ID, "")}
		if t.BasicInfo.Price > 0 {
			it.Price, it.PriceNote = t.BasicInfo.Price, "起"
		}
		s.Items = append(s.Items, it)
	}
	return withSource(s, r.Source)
}

func indexOf(a *model.Adventure, id string) int {
	for i, n := range a.Nodes {
		if n.ID == id {
			return i
		}
	}
	return 0
}
