package community

import (
	"context"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

type RegionMeta struct {
	Name     string `json:"name"`
	POICount int    `json:"poi_count"`
	Image    string `json:"image,omitempty"`
}

type CityMeta struct {
	Name    string       `json:"name"`
	Image   string       `json:"image,omitempty"`
	Regions []RegionMeta `json:"regions"`
}

// covers 城市与片区的门面图：指向片区最有辨识度的地标（POI id + 图序号）。
// 按排序取「第一处地点」常落在小街小馆上，选择页一眼认不出是哪；未登记的片区仍按该规则兜底。
var covers = map[string]struct {
	poi string
	idx int
}{
	"上海":      {"sh-ljz-oriental-pearl", 4},
	"苏州":      {"su-pj-pingjiang-road", 0},
	"外滩源·外滩":  {"sh-bund-customs-house", 4},
	"北外滩·苏州河": {"sh-bwt-waibaidu-bridge", 0},
	"陆家嘴":     {"sh-ljz-oriental-pearl", 0},
	"新天地·思南":  {"sh-xtd-sinan-mansions", 1},
	"老城厢·豫园":  {"sh-lcx-yuyuan-garden", 3},
	"衡复·武康路":  {"sh-hengfu-wukang-mansion", 0},
	"平江路·姑苏":  {"su-pj-pingjiang-road", 1},
}

// Cities 按地点库统计城市与片区，并配上门面图。
func (c *Service) Cities(ctx context.Context) ([]CityMeta, error) {
	ps, err := c.st.ListAllPOIs(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]*model.POI, len(ps))
	for i := range ps {
		byID[ps[i].ID] = &ps[i]
	}
	cover := func(key string) string {
		cv, ok := covers[key]
		if p := byID[cv.poi]; ok && p != nil && cv.idx < len(p.Images) {
			return p.Images[cv.idx]
		}
		return ""
	}
	out := []CityMeta{}
	for _, p := range ps {
		if len(out) == 0 || out[len(out)-1].Name != p.City {
			out = append(out, CityMeta{Name: p.City, Image: cover(p.City), Regions: []RegionMeta{}})
		}
		city := &out[len(out)-1]
		if n := len(city.Regions); n == 0 || city.Regions[n-1].Name != p.Region {
			city.Regions = append(city.Regions, RegionMeta{Name: p.Region, Image: cover(p.Region)})
		}
		r := &city.Regions[len(city.Regions)-1]
		r.POICount++
		if r.Image == "" && len(p.Images) > 0 {
			r.Image = p.Images[0]
		}
	}
	return out, nil
}

type MapPOI struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	City   string   `json:"city"`
	Region string   `json:"region"`
	Lng    float64  `json:"lng"`
	Lat    float64  `json:"lat"`
	Tags   []string `json:"tags"`
	Image  string   `json:"image,omitempty"`
}

// POIs 地图图层用的精简地点；city 为空返回全部。
func (c *Service) POIs(ctx context.Context, city string) ([]MapPOI, error) {
	var ps []model.POI
	var err error
	if city == "" {
		ps, err = c.st.ListAllPOIs(ctx)
	} else {
		ps, err = c.st.ListPOIs(ctx, city)
	}
	if err != nil {
		return nil, err
	}
	out := make([]MapPOI, 0, len(ps))
	for _, p := range ps {
		m := MapPOI{ID: p.ID, Name: p.Name, City: p.City, Region: p.Region, Lng: p.Lng, Lat: p.Lat, Tags: p.Tags}
		if m.Tags == nil {
			m.Tags = []string{}
		}
		if len(p.Images) > 0 {
			m.Image = p.Images[0]
		}
		out = append(out, m)
	}
	return out, nil
}
