// Package judge 用视觉模型判定拍照任务：参考实景图 + 玩家照片 + 任务要求 + 会话手势。
// 判定结果交给 play.SubmitPhoto；play 本身不碰 LLM。
package judge

import (
	"context"
	"fmt"
	"regexp"
	"strings"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/llm"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// maxRefs 参考图张数上限：多了拖慢判定，两张足够确认是不是同一处
const maxRefs = 2

var ctripImg = regexp.MustCompile(`^(https?://dimg\d*\.c-ctrip\.com/images/.+?)(_(?:C|R|W)_\d+_\d+)?\.(jpe?g|png|webp)$`)

// refs 优先用节点 reference 图，没有就用 POI 主图；携程图床取 800×600 缩略，原图太大
func refs(n *model.Node) []string {
	var out []string
	for _, m := range n.Media {
		if m.Kind == "reference" {
			out = append(out, m.URL)
		}
	}
	if len(out) == 0 && n.POI != nil {
		out = n.POI.Images
	}
	out = out[:min(len(out), maxRefs)]
	res := make([]string, len(out))
	for i, u := range out {
		if m := ctripImg.FindStringSubmatch(u); m != nil {
			u = m[1] + "_C_800_600.jpg"
		}
		res[i] = u
	}
	return res
}

const system = `你是城市实景探险的拍照裁判。玩家必须亲自到现场按任务要求拍照，你判断这张照片能否过关。
判定规则：
1. 地点：玩家照片必须与参考图是同一处现场（建筑、街景、天际线等可对应）；光线、天气、昼夜、角度不同都可以接受。
2. 任务：照片要满足任务要求里点名必须入镜的元素；构图细节（横竖幅、比例）只要大体接近就算过。
3. 手势：若给出了团队手势，画面里必须能看到至少一位队员做出这个手势（只有一只手伸进画面前景也算）。
4. 作弊：明显是网图、截屏、翻拍屏幕、纯色或与任务无关的照片，一律不通过。
reason 用一句中文（不超过 30 字）：不通过时具体说缺什么、怎么补拍（例如「对岸灯光没入镜，镜头再抬高一点」）；通过时说你确认看到了什么。
reason 里绝对不要说出地点、建筑或景点的名字。
只输出 JSON：{"pass": true 或 false, "reason": "..."}`

// Photo 判定一张玩家照片。photo 为 data URI；challenge 为空表示不考手势（旧会话）。
func Photo(ctx context.Context, lm *llm.Client, n *model.Node, challenge, photo string) (*play.PhotoVerdict, error) {
	if n.Task == nil {
		return nil, fmt.Errorf("judge: 节点 %s 没有任务", n.ID)
	}
	rs := refs(n)
	var b strings.Builder
	fmt.Fprintf(&b, "任务要求：%s\n", n.Task.Prompt)
	if n.Task.Frame != "" {
		fmt.Fprintf(&b, "取景说明：%s\n", n.Task.Frame)
	}
	if challenge != "" {
		fmt.Fprintf(&b, "团队手势：%s\n", challenge)
	} else {
		b.WriteString("团队手势：无（不考手势）\n")
	}
	if len(rs) > 0 {
		fmt.Fprintf(&b, "前 %d 张是现场参考图，最后一张是玩家提交的照片。", len(rs))
	} else {
		b.WriteString("没有参考图，只有玩家提交的照片，按任务要求判断。")
	}
	var v play.PhotoVerdict
	err := lm.ChatJSON(ctx, []llm.Message{
		{Role: "system", Content: system},
		{Role: "user", Content: b.String(), Images: append(rs, photo)},
	}, llm.Options{Temperature: 0.1, MaxTokens: 200, NoThink: true}, &v)
	if err != nil {
		return nil, err
	}
	v.Reason = strings.TrimRight(strings.TrimSpace(v.Reason), "。")
	if v.Reason == "" {
		return nil, fmt.Errorf("judge: 模型没给理由")
	}
	return &v, nil
}
