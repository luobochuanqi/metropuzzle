package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// detail 视觉挖掘从一张照片里读出的现场细节。
type detail struct {
	Desc    string `json:"desc"`
	Kind    string `json:"kind"`
	Value   string `json:"value"`
	Region  string `json:"region"`
	Meaning string `json:"meaning"`
}

// evidence 可出题的证据：精调特征，或经多张独立照片交叉印证的挖掘细节。
type evidence struct {
	Key string
	detail
	Images []string // 印证该细节的照片；精调特征为空
	Source string   // curated / vision
}

// trusted 精调特征人工核过；挖掘细节必须在 ≥2 张独立照片里出现，单张的可能是生成侧幻觉，只能待踩点。
func (e evidence) trusted() bool { return e.Source == "curated" || len(e.Images) >= 2 }

func (e evidence) label() string {
	if e.Source == "curated" {
		return "精调资料"
	}
	return fmt.Sprintf("实景图 %d 张交叉印证", len(e.Images))
}

var mineKinds = []string{"count", "color", "shape", "text", "date", "material", "position", "symbol"}

const (
	visionCacheVer = "vision:v1:"
	visionCacheTTL = 365 * 24 * time.Hour
	// mineBudget 生成时看图阶段最多等这么久；没看完的图在后台继续跑完并写缓存，下一次生成直接命中
	mineBudget  = 30 * time.Second
	visionLimit = 40 * time.Second
)

const visionPrompt = `这张照片据称拍的是%s的「%s」（%s）。列出照片里清晰可见、长期不变、到现场用眼睛就能核对的具体细节，最多 6 条。
只要固定物：建筑构件、门窗、雕塑、铭牌刻字、铺装、纹样、栏杆等；不要人、车、天气、灯光、临时摆放物（路锥、围挡、广告、展板、花摆）。
照片不是这个地点、或是室内餐食自拍等无关画面时，返回空数组。
只输出 JSON：{"details":[{"desc":"细节是什么、在哪，不含答案，如「正门上方拱窗的数量」","kind":"count|color|shape|text|date|material|position|symbol 之一","value":"答案，不超过 8 字；数量写阿拉伯数字；颜色写一个字","region":"在建筑或画面的哪个位置","meaning":"它为什么值得停下来看，一句话"}]}`

// mined 一个点位的挖掘结果。
type mined struct {
	Images, Seen, Cached, Raw int // Seen：预算内看完的张数，其余在后台继续
	Trusted, Pending          []evidence
	Notes                     []string // 该点位笔记正文：揭晓的素材，也是云玩家能搜到的语料
}

// minePOI 收集携程图床图与笔记配图，逐张看图抽细节（按图片 URL 缓存），再交叉印证。
// 调用方 ctx 到期时立刻返回已看完的部分；在途的看图请求脱离 ctx 继续跑完写缓存。
func (g *Generator) minePOI(ctx context.Context, poi *model.POI) mined {
	var m mined
	urls := slices.Clone(poi.Images)
	urls = urls[:min(len(urls), 5)]
	noteImgs, notes := g.poiNotes(ctx, poi)
	m.Notes = notes
	for _, u := range noteImgs {
		if !slices.Contains(urls, u) {
			urls = append(urls, u)
		}
	}
	m.Images = len(urls)
	type res struct {
		url    string
		ds     []detail
		cached bool
	}
	ch := make(chan res, len(urls))
	bg := context.WithoutCancel(ctx)
	for _, u := range urls {
		go func() {
			ds, cached, err := g.mineImage(bg, poi, u)
			if err != nil {
				slog.Warn("vision mine failed", "poi", poi.ID, "url", u, "err", err)
			}
			ch <- res{u, ds, cached}
		}()
	}
	per := map[string][]detail{}
	var order []string
wait:
	for range urls {
		select {
		case r := <-ch:
			per[r.url] = r.ds
			order = append(order, r.url)
			m.Raw += len(r.ds)
			m.Seen++
			if r.cached {
				m.Cached++
			}
		case <-ctx.Done():
			break wait
		}
	}
	// 按原始顺序印证，保证同一批缓存得到同样的 key
	slices.SortFunc(order, func(a, b string) int { return slices.Index(urls, a) - slices.Index(urls, b) })
	for _, e := range crossValidate(poi.ID, per, order) {
		if e.trusted() {
			m.Trusted = append(m.Trusted, e)
		} else {
			m.Pending = append(m.Pending, e)
		}
	}
	return m
}

// poiNotes 按地名查携程笔记：取提及该地点的笔记配图（≤4 张）与正文。
func (g *Generator) poiNotes(ctx context.Context, poi *model.POI) ([]string, []string) {
	var notes []contentNote
	if _, err := g.mc.CallJSON(ctx, "query_content", map[string]any{"query": model.CoreName(poi.Name), "size": 5}, 7*24*time.Hour, &notes); err != nil {
		return nil, nil
	}
	var imgs, texts []string
	for _, n := range notes {
		if !mentions(n, poi.Name) {
			continue
		}
		for _, u := range n.ImageList[:min(2, len(n.ImageList))] {
			if len(imgs) < 4 {
				imgs = append(imgs, u)
			}
		}
		if t := []rune(cleanText(poiTag.ReplaceAllString(n.Content, "$1"))); len(t) > 0 {
			texts = append(texts, n.Title+"："+string(t[:min(len(t), 600)]))
		}
	}
	return imgs, texts
}

func (g *Generator) mineImage(ctx context.Context, poi *model.POI, url string) ([]detail, bool, error) {
	key := visionCacheVer + url
	var out struct {
		Details []detail `json:"details"`
	}
	if b, ok := g.st.CacheGet(ctx, key); ok && json.Unmarshal(b, &out) == nil {
		return out.Details, true, nil
	}
	err := g.ask(ctx, visionLimit, []llm.Message{
		{Role: "system", Content: "你是城市定向赛的踩点员，只说照片里真正看得见的东西。"},
		{Role: "user", Content: fmt.Sprintf(visionPrompt, poi.City, poi.Name, poi.Region), Images: []string{url}},
	}, llm.Options{Temperature: 0, MaxTokens: 1200, NoThink: true}, &out)
	if err != nil {
		return nil, false, err
	}
	b, _ := json.Marshal(out)
	if err := g.st.CachePut(ctx, key, b, visionCacheTTL); err != nil {
		slog.Warn("vision cache put failed", "err", err)
	}
	return out.Details, false, nil
}

// canon 答案比较口径：与判题同一套归一化，颜色去掉「色」字。
func canon(v string) string {
	return strings.TrimSuffix(play.Normalize(v), "色")
}

// crossValidate 把各张照片的细节按「类型 + 答案 + 描述相近」聚类，记录每条细节被哪些照片看到。
func crossValidate(poiID string, per map[string][]detail, order []string) []evidence {
	var out []evidence
	for _, u := range order {
		for _, d := range per[u] {
			d.Value, d.Desc = strings.TrimSpace(d.Value), strings.TrimSpace(d.Desc)
			if d.Value == "" || d.Desc == "" || !slices.Contains(mineKinds, d.Kind) || len([]rune(d.Value)) > 12 || d.Kind == "count" && !isNumber(d.Value) {
				continue
			}
			i := slices.IndexFunc(out, func(e evidence) bool {
				return e.Kind == d.Kind && canon(e.Value) == canon(d.Value) && similar(e.Desc, d.Desc, d.Value)
			})
			if i < 0 {
				out = append(out, evidence{detail: d, Images: []string{u}, Source: "vision"})
			} else if !slices.Contains(out[i].Images, u) {
				out[i].Images = append(out[i].Images, u)
			}
		}
	}
	slices.SortStableFunc(out, func(a, b evidence) int { return len(b.Images) - len(a.Images) })
	for i := range out {
		out[i].Key = fmt.Sprintf("%s-v%d", poiID, i+1)
	}
	return out
}

// similar 描述去掉答案后至少共享一个汉字二元组，避免「拱窗 3 扇」与「台阶 3 级」被当成同一细节。
// ponytail: 字面二元组近似语义相同，措辞差异大的同一细节会漏聚；需要更高召回时改为一次大模型聚类。
func similar(a, b, value string) bool {
	ba := bigrams(strings.ReplaceAll(a, value, ""))
	for g := range bigrams(strings.ReplaceAll(b, value, "")) {
		if ba[g] {
			return true
		}
	}
	return false
}

func bigrams(s string) map[string]bool {
	var rs []rune
	for _, r := range s {
		if unicode.Is(unicode.Han, r) {
			rs = append(rs, r)
		}
	}
	out := map[string]bool{}
	for i := 1; i < len(rs); i++ {
		out[string(rs[i-1:i+1])] = true
	}
	return out
}

// S3.5：视觉挖掘。路线点位的实景图与笔记配图交给视觉模型，交叉印证后的细节与精调特征一起进入证据池。
func (p *pipeline) s35Mine(ctx context.Context) error {
	p.evidence = map[string]evidence{}
	p.pool = make([][]evidence, len(p.route))
	p.corpus = map[string][]string{}
	for i, sp := range p.route {
		for _, f := range sp.p.VerifiableFeatures {
			e := evidence{Key: f.Key, detail: detail{Desc: f.Desc, Kind: f.Kind, Value: f.Value}, Source: "curated"}
			p.evidence[f.Key] = e
			if f.Value != "" && f.Kind != "camera" && f.Kind != "sound" {
				p.pool[i] = append(p.pool[i], e)
			}
		}
	}
	if !p.g.lm.Enabled() {
		p.emit("S3.5", "done", "跳过看图", "未配置大模型：沿用地点库的精调特征出题", nil)
		return nil
	}
	bctx, cancel := context.WithTimeout(ctx, mineBudget)
	defer cancel()
	last := len(p.route) - 1 // 终点不出题，不用看
	res := make([]mined, last)
	var mu sync.Mutex
	var wg sync.WaitGroup
	for i, sp := range p.route[:last] {
		wg.Go(func() {
			m := p.g.minePOI(bctx, sp.p)
			res[i] = m
			mu.Lock()
			defer mu.Unlock()
			var descs []string
			for _, e := range m.Trusted[:min(2, len(m.Trusted))] {
				descs = append(descs, "「"+e.Desc+"」")
			}
			d := fmt.Sprintf("看了 %d/%d 张实景图与笔记配图（%d 张命中缓存），读出 %d 条细节", m.Seen, m.Images, m.Cached, m.Raw)
			if len(descs) > 0 {
				d += "；" + strings.Join(descs, "") + fmt.Sprintf("等 %d 处在 ≥2 张独立照片里互相印证", len(m.Trusted))
			} else {
				d += "；没有细节能在两张以上照片里互相印证"
			}
			if len(m.Pending) > 0 {
				d += fmt.Sprintf("；%d 处只在 1 张里出现，标为待踩点", len(m.Pending))
			}
			p.emit("S3.5", "progress", fmt.Sprintf("看图 · 第 %d 站", i+1), d,
				map[string]any{"kind": "mine", "node": fmt.Sprintf("n%d", i+1), "images": m.Images, "cached": m.Cached, "details": m.Raw, "trusted": len(m.Trusted), "pending": len(m.Pending)})
		})
	}
	wg.Wait()
	imgs, cached, raw, trusted, pending := 0, 0, 0, 0, 0
	for i, m := range res {
		imgs += m.Images
		cached += m.Cached
		raw += m.Raw
		trusted += len(m.Trusted)
		pending += len(m.Pending)
		p.corpus[p.route[i].p.ID] = m.Notes
		for _, e := range m.Trusted {
			p.evidence[e.Key] = e
		}
		// 挖掘细节排在精调特征前面：出题优先用照片里看得到、资料里没写的东西
		p.pool[i] = append(slices.Clone(m.Trusted), p.pool[i]...)
		for _, e := range m.Pending {
			p.evidence[e.Key] = e // 只登记不入池：A1.3 据此拒绝误用的待踩点细节
		}
	}
	status := "done"
	if ctx.Err() == nil && bctx.Err() != nil {
		status = "warn"
	}
	p.emit("S3.5", status, "细节已挖出", fmt.Sprintf("%d 张照片 → %d 条细节，%d 处经 ≥2 张独立照片印证进入证据池，%d 处待踩点不进发布路线",
		imgs, raw, trusted, pending), map[string]any{"images": imgs, "cached": cached, "details": raw, "trusted": trusted, "pending": pending})
	return nil
}
