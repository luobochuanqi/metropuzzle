package community

import (
	"cmp"
	"context"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/geo"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// withStatus 状态按时间与名额实时推导，种子平移后也不会出现"已结束却可报名"。
func withStatus(e *model.CityEvent, now time.Time) *model.CityEvent {
	switch {
	case now.After(e.EndAt):
		e.Status = model.EventEnded
	case e.Enrolled >= e.Quota:
		e.Status = model.EventFull
	default:
		e.Status = model.EventOpen
	}
	for _, p := range []*[]string{&e.Images, &e.Tags, &e.Notices} {
		if *p == nil {
			*p = []string{}
		}
	}
	if e.Details == nil {
		e.Details = []model.EventSection{}
	}
	if e.Route == nil {
		e.Route = []model.EventStop{}
	}
	return e
}

func (c *Service) Events(ctx context.Context, city, kind string) ([]model.CityEvent, error) {
	es, err := store.ListDocs[model.CityEvent](ctx, c.st, seed.KindEvent)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	out := []model.CityEvent{}
	for i := range es {
		if (city == "" || es[i].City == city) && (kind == "" || es[i].Kind == kind) {
			out = append(out, *withStatus(&es[i], now))
		}
	}
	// 按开始时间升序，已结束的沉底
	slices.SortFunc(out, func(x, y model.CityEvent) int {
		if ex, ey := x.Status == model.EventEnded, y.Status == model.EventEnded; ex != ey {
			return cmp.Compare(boolInt(ex), boolInt(ey))
		}
		return x.StartAt.Compare(y.StartAt)
	})
	return out, nil
}

func (c *Service) Event(ctx context.Context, id string) (*model.CityEvent, error) {
	var e model.CityEvent
	if err := c.st.GetDoc(ctx, seed.KindEvent, id, &e); err != nil {
		return nil, err
	}
	return withStatus(&e, time.Now()), nil
}

type EventDraft struct {
	Title          string               `json:"title"`
	Kind           string               `json:"kind"`
	City           string               `json:"city"`
	Region         string               `json:"region"`
	Venue          string               `json:"venue"`
	Lng            float64              `json:"lng"`
	Lat            float64              `json:"lat"`
	StartAt        time.Time            `json:"start_at"`
	EndAt          time.Time            `json:"end_at"`
	SignupDeadline time.Time            `json:"signup_deadline"`
	Price          float64              `json:"price"`
	Quota          int                  `json:"quota"`
	Summary        string               `json:"summary"`
	Route          []model.EventStop    `json:"route"`
	Tags           []string             `json:"tags"`
	Attrs          model.EventAttrs     `json:"attrs"`
	Cover          string               `json:"cover"`
	AdventureID    string               `json:"adventure_id"`
	OrganizerName  string               `json:"organizer_name"`
	Details        []model.EventSection `json:"details"`
	Notices        []string             `json:"notices"`
}

var eventKinds = []string{"orienteering", "citywalk", "puzzle", "night"}

func runeLen(s string, lo, hi int) bool {
	n := utf8.RuneCountInString(s)
	return n >= lo && n <= hi
}

func (c *Service) CreateEvent(ctx context.Context, d EventDraft, now time.Time) (*model.CityEvent, error) {
	d.Title, d.City, d.Venue, d.Summary = strings.TrimSpace(d.Title), strings.TrimSpace(d.City), strings.TrimSpace(d.Venue), strings.TrimSpace(d.Summary)
	d.OrganizerName = strings.TrimSpace(d.OrganizerName)
	switch {
	case !runeLen(d.Title, 2, 30):
		return nil, bad("活动标题需要 2–30 个字")
	case !slices.Contains(eventKinds, d.Kind):
		return nil, bad("请选择活动类型")
	case d.City == "" || d.Venue == "":
		return nil, bad("请填写城市与集合地点")
	case !runeLen(d.OrganizerName, 1, 20):
		return nil, bad("请填写主办方名称（20 字以内）")
	case !runeLen(d.Summary, 1, 200):
		return nil, bad("请填写 200 字以内的活动简介")
	case !geo.InChina(d.Lng, d.Lat):
		return nil, bad("集合地点坐标不在中国境内")
	case d.StartAt.IsZero() || d.EndAt.IsZero() || !d.EndAt.After(d.StartAt):
		return nil, bad("结束时间必须晚于开始时间")
	case !d.StartAt.After(now):
		return nil, bad("开始时间必须在未来")
	case d.SignupDeadline.IsZero() || d.SignupDeadline.After(d.StartAt):
		return nil, bad("报名截止时间不能晚于开始时间")
	case d.Price < 0 || math.IsNaN(d.Price):
		return nil, bad("价格不能为负数")
	case d.Quota < 1 || d.Quota > 500:
		return nil, bad("名额需在 1–500 之间")
	case len(d.Route) > 12:
		return nil, bad("路线最多 12 站")
	}
	for _, s := range d.Route {
		if strings.TrimSpace(s.Name) == "" || !geo.InChina(s.Lng, s.Lat) {
			return nil, bad("路线站点需要名称且坐标在中国境内")
		}
	}
	if d.AdventureID != "" {
		if _, err := c.st.GetAdventure(ctx, d.AdventureID); err != nil {
			return nil, bad("关联的线上探险不存在")
		}
	}
	images := []string{}
	if d.Cover == "" {
		lng, lat := d.Lng, d.Lat
		if len(d.Route) > 0 {
			lng, lat = d.Route[0].Lng, d.Route[0].Lat
		}
		if p, err := c.nearestPOI(ctx, lng, lat); err != nil {
			return nil, err
		} else if p != nil {
			d.Cover = p.Images[0]
			images = append(images, p.Images...)
		}
	}
	if len(images) == 0 && d.Cover != "" {
		images = append(images, d.Cover)
	}
	e := &model.CityEvent{
		ID: "e" + randDigits(10), Title: d.Title, Cover: d.Cover, Images: images, Kind: d.Kind, Tags: d.Tags,
		City: d.City, Region: strings.TrimSpace(d.Region), Venue: d.Venue, Lng: d.Lng, Lat: d.Lat,
		StartAt: d.StartAt, EndAt: d.EndAt, SignupDeadline: d.SignupDeadline, Price: math.Round(d.Price*100) / 100,
		Quota: d.Quota, Organizer: model.Organizer{Name: d.OrganizerName, EventsCount: 1},
		Summary: d.Summary, Details: d.Details, Notices: d.Notices, Route: d.Route, AdventureID: d.AdventureID,
		Attrs: d.Attrs, CreatedAt: now,
	}
	withStatus(e, now)
	if err := c.st.PutDoc(ctx, seed.KindEvent, e.ID, now, e); err != nil {
		return nil, err
	}
	return e, nil
}

// nearestPOI 返回离坐标最近且有图的地点；没有任何地点有图时返回 nil。
func (c *Service) nearestPOI(ctx context.Context, lng, lat float64) (*model.POI, error) {
	ps, err := c.st.ListAllPOIs(ctx)
	if err != nil {
		return nil, err
	}
	var best *model.POI
	bd := math.Inf(1)
	for i := range ps {
		if len(ps[i].Images) == 0 {
			continue
		}
		if d := geo.Haversine(lng, lat, ps[i].Lng, ps[i].Lat); d < bd {
			best, bd = &ps[i], d
		}
	}
	return best, nil
}

var phoneRe = regexp.MustCompile(`^1\d{10}$`)

// Enroll 报名：校验与扣名额在同一把文档锁里完成，并发报名不会超卖。
func (c *Service) Enroll(ctx context.Context, id, name, phone string, count int, now time.Time) (*model.Enrollment, *model.CityEvent, error) {
	name = strings.TrimSpace(name)
	switch {
	case !runeLen(name, 1, 20):
		return nil, nil, bad("请填写 20 字以内的报名人姓名")
	case !phoneRe.MatchString(phone):
		return nil, nil, bad("手机号格式不正确，请填写 11 位大陆手机号")
	case count < 1 || count > 10:
		return nil, nil, bad("每次可报名 1–10 人")
	}
	var e model.CityEvent
	err := c.st.UpdateDoc(ctx, seed.KindEvent, id, &e, func() error {
		withStatus(&e, now)
		switch {
		case e.Status == model.EventEnded:
			return conflict("活动已结束")
		case e.Status == model.EventFull:
			return conflict("名额已满，下次早点来")
		case now.After(e.SignupDeadline):
			return conflict("报名已截止")
		case e.Enrolled+count > e.Quota:
			return conflict("剩余名额不足，仅剩 " + strconv.Itoa(e.Quota-e.Enrolled) + " 个")
		}
		e.Enrolled += count
		withStatus(&e, now)
		return nil
	})
	if err != nil {
		return nil, nil, err
	}
	en := &model.Enrollment{ID: "en" + randDigits(10), EventID: id, Code: randDigits(6), Name: name, Count: count, At: now}
	if err := c.st.PutDoc(ctx, seed.KindEnrollment, en.ID, now, en); err != nil {
		return nil, nil, err
	}
	return en, &e, nil
}

type Roster struct {
	Enrollments []model.Enrollment `json:"enrollments"`
	Orders      int                `json:"orders"`
	People      int                `json:"people"`
}

// Enrollments 活动报名名单，新报名在前；手机号从不落库，名单里只有姓名与核销码。
func (c *Service) Enrollments(ctx context.Context, eventID string) (*Roster, error) {
	// ponytail: 全量读出再按活动过滤，报名量上万时给 docs 加 event_id 列与索引
	all, err := store.ListDocs[model.Enrollment](ctx, c.st, seed.KindEnrollment)
	if err != nil {
		return nil, err
	}
	r := &Roster{Enrollments: []model.Enrollment{}}
	for _, en := range all {
		if en.EventID == eventID {
			r.Enrollments = append(r.Enrollments, en)
			r.People += en.Count
		}
	}
	r.Orders = len(r.Enrollments)
	return r, nil
}
