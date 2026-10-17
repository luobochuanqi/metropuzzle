package community

import (
	"cmp"
	"context"
	"crypto/rand"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/seed"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/store"
)

// InputError 是可以原样展示给用户的业务校验错误（4xx）。
type InputError struct {
	Status int
	Msg    string
}

func (e *InputError) Error() string { return e.Msg }

func bad(msg string) error      { return &InputError{Status: 400, Msg: msg} }
func conflict(msg string) error { return &InputError{Status: 409, Msg: msg} }

type PostView struct {
	model.Post
	Adventure play.Card `json:"adventure"`
}

func (sn *snapshot) view(p model.Post) (PostView, bool) {
	a, ok := sn.byID[p.AdventureID]
	if !ok {
		return PostView{}, false
	}
	if p.Images == nil {
		p.Images = []string{}
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return PostView{Post: p, Adventure: play.CardOf(a)}, true
}

// hotness 推荐分：复刻比点赞更能说明路线值得走，按 3 倍计。
func hotness(p *model.Post) int { return p.Likes + 3*p.Remixes }

func (c *Service) Posts(ctx context.Context, tab, city string) ([]PostView, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, err
	}
	ps, err := store.ListDocs[model.Post](ctx, c.st, seed.KindPost)
	if err != nil {
		return nil, err
	}
	switch tab {
	case "latest":
		slices.SortFunc(ps, func(x, y model.Post) int { return y.CreatedAt.Compare(x.CreatedAt) })
	case "nearby":
		if city == "" {
			city = "上海"
		}
		ps = slices.DeleteFunc(ps, func(p model.Post) bool { return p.City != city })
		slices.SortFunc(ps, func(x, y model.Post) int { return y.CreatedAt.Compare(x.CreatedAt) })
	default:
		slices.SortFunc(ps, func(x, y model.Post) int {
			if x.Featured != y.Featured {
				return cmp.Compare(boolInt(y.Featured), boolInt(x.Featured))
			}
			return cmp.Compare(hotness(&y), hotness(&x))
		})
	}
	out := []PostView{}
	for _, p := range ps {
		if v, ok := sn.view(p); ok {
			out = append(out, v)
		}
	}
	return out, nil
}

// Post 返回帖子与相关推荐：同活动优先，再补同城，共 4 条。
func (c *Service) Post(ctx context.Context, id string) (*PostView, []PostView, error) {
	sn, err := c.load(ctx)
	if err != nil {
		return nil, nil, err
	}
	var p model.Post
	if err := c.st.GetDoc(ctx, seed.KindPost, id, &p); err != nil {
		return nil, nil, err
	}
	v, ok := sn.view(p)
	if !ok {
		return nil, nil, store.ErrNotFound
	}
	all, err := store.ListDocs[model.Post](ctx, c.st, seed.KindPost)
	if err != nil {
		return nil, nil, err
	}
	slices.SortStableFunc(all, func(x, y model.Post) int {
		return cmp.Compare(boolInt(y.AdventureID == p.AdventureID), boolInt(x.AdventureID == p.AdventureID))
	})
	related := []PostView{}
	for _, o := range all {
		if len(related) == 4 {
			break
		}
		if o.ID == p.ID || (o.AdventureID != p.AdventureID && o.City != p.City) {
			continue
		}
		if rv, ok := sn.view(o); ok {
			related = append(related, rv)
		}
	}
	return &v, related, nil
}

type PostDraft struct {
	SessionID string   `json:"session_id"`
	Title     string   `json:"title"`
	Content   string   `json:"content"`
	Images    []string `json:"images"`
	Tags      []string `json:"tags"`
}

// CreatePost 发布完赛档案。s 已由调用方校验令牌。
func (c *Service) CreatePost(ctx context.Context, s *model.Session, d PostDraft, now time.Time) (*PostView, error) {
	if s.FinishedAt == nil {
		return nil, conflict("完赛后才能发布行程档案")
	}
	title, content := strings.TrimSpace(d.Title), strings.TrimSpace(d.Content)
	if n := utf8.RuneCountInString(title); n < 2 || n > 30 {
		return nil, bad("标题需要 2–30 个字")
	}
	if utf8.RuneCountInString(content) > 1000 {
		return nil, bad("正文最多 1000 字")
	}
	if len(d.Images) > 9 {
		return nil, bad("最多选 9 张图")
	}
	own := map[string]bool{}
	for _, p := range append(slices.Clone(s.Photos), s.Memories...) {
		own[p.URL] = true
	}
	images := []string{}
	for _, u := range d.Images {
		if !own[u] {
			return nil, bad("只能使用本场探险里拍摄的照片")
		}
		if !slices.Contains(images, u) {
			images = append(images, u)
		}
	}
	a, err := c.st.GetAdventure(ctx, s.AdventureID)
	if err != nil {
		return nil, err
	}
	if len(images) == 0 {
		// 没拍照的队伍也能发：用路线封面撑起卡片
		if cover := play.CoverOf(a); cover != "" {
			images = append(images, cover)
		}
	}
	tags := []string{}
	for _, t := range d.Tags {
		if t = strings.TrimSpace(t); t != "" && utf8.RuneCountInString(t) <= 12 && len(tags) < 6 && !slices.Contains(tags, t) {
			tags = append(tags, t)
		}
	}
	if len(tags) == 0 {
		tags = append(tags, a.Tags...)
	}
	p := model.Post{
		ID:     "p" + randDigits(10),
		Author: model.Author{ID: "me", Name: s.TeamName, Level: 1},
		Title:  title, Content: content, Images: images, AdventureID: a.ID, SessionID: s.ID,
		ElapsedSec: s.ElapsedSec, Score: s.Score, Rating: s.Rating, City: a.City, Tags: tags, CreatedAt: now,
	}
	if err := c.st.PutDoc(ctx, seed.KindPost, p.ID, now, &p); err != nil {
		return nil, err
	}
	a.Stats = c.Stats(ctx, a)
	return &PostView{Post: p, Adventure: play.CardOf(a)}, nil
}

// LikePost 点赞/取消，计数不低于 0。
func (c *Service) LikePost(ctx context.Context, id string, on bool) (int, error) {
	var p model.Post
	err := c.st.UpdateDoc(ctx, seed.KindPost, id, &p, func() error {
		if on {
			p.Likes++
		} else {
			p.Likes = max(0, p.Likes-1)
		}
		return nil
	})
	return p.Likes, err
}

// Remix 「开启同款」累计复刻数；帖子不存在时静默忽略，不影响开局。
func (c *Service) Remix(ctx context.Context, id string) error {
	var p model.Post
	err := c.st.UpdateDoc(ctx, seed.KindPost, id, &p, func() error { p.Remixes++; return nil })
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	return err
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

// randDigits 生成数字串（核销码、帖子 id）；取模偏差对这个用途无影响。
func randDigits(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	for i := range b {
		b[i] = '0' + b[i]%10
	}
	return string(b)
}
