package agent

import "github.com/luobochuanqi/metropuzzle/apps/server/internal/model"

// pattern 谜题模式：S4 大模型出题的 few-shot，蒸馏自 PolisSH 第五季任务书与调研。
type pattern struct {
	Key    string         // 英文短键，如 "count-hidden"
	Name   string         // 中文名，≤6 字
	Mode   model.TaskMode // 只能是 model.ModeObserve / model.ModeTextComplete / model.ModeSocial / model.ModeGamified
	Kinds  []string       // 适用细节类型，取自：count color shape text date material position symbol
	When   string         // 适用条件，一句话
	Prompt string         // 题面范式：一条完整示例题面（不点名地标、不含答案、40-80 字，第二人称）
	Hints  string         // 提示梯度：一句话说明四级提示各给什么（站位 → 特征 → 接近 → 答案）
	Diff   int            // 基础难度 1-5
	Source string         // 出处：文件名 + 章节/题号，必须真实可查
	// Cue 非空时，证据描述里必须出现其中一个词才可用此模式：倒影这类前提照片里没拍到就不成立
	Cue []string
}

var patterns = []pattern{
	{
		Key:    "count-hidden",
		Name:   "数隐藏细节",
		Mode:   model.ModeObserve,
		Kinds:  []string{"count", "symbol"},
		When:   "某个平面上重复出现路人不会细看的小符号",
		Prompt: "店门口那根亮黄色柱子，有一面印满了乍看像乱码的字符。你逐个数清，那一面上一共印着几个字符？",
		Hints:  "站位指明柱子朝向；特征点出乱码那面；接近给出字符外形；答案直给",
		Diff:   3,
		Source: "任务书.md #基础区域A A5",
	},
	{
		Key:    "odd-one-out",
		Name:   "找格格不入",
		Mode:   model.ModeObserve,
		Kinds:  []string{"color", "material"},
		When:   "一片统一铺装中有一块颜色或质地不同",
		Prompt: "回到来时的路上，你会发现整齐的草坪里有一块颜色和周围格格不入。蹲下看看它边上的小牌，这块地之所以特殊，是因为这里是什么？",
		Hints:  "站位指明哪一侧草坪；特征说颜色异常；接近给用途类别；答案直给",
		Diff:   2,
		Source: "任务书.md #基础区域B B4",
	},
	{
		Key:    "trap-obvious",
		Name:   "反直觉陷阱",
		Mode:   model.ModeObserve,
		Kinds:  []string{"date", "text"},
		When:   "现场有个醒目数字极易被误读成年份",
		Prompt: "老楼门口的红色邮筒上标着一个醒目的数字，几乎人人都以为那是大楼落成的年份，其实不是。读懂邮筒上的说明，它真正表示的数字是多少？",
		Hints:  "站位指明邮筒；特征提醒别当年份；接近给数字位数；答案直给",
		Diff:   4,
		Source: "任务书.md #基础区域D D5；methodology.md §3 A1 实证基础",
	},
	{
		Key:    "material-read",
		Name:   "材质辨认",
		Mode:   model.ModeObserve,
		Kinds:  []string{"material", "shape"},
		When:   "装置或雕塑由特殊材料拼成且附介绍牌",
		Prompt: "马路对面那组装置远看像几片被凝固的秋叶，走近才发现是拼出来的。你在它下部的介绍牌里找找，组成它们的材料有什么共同特征？",
		Hints:  "站位指明介绍牌位置；特征说看材料一栏；接近给首字；答案直给",
		Diff:   2,
		Source: "任务书.md #基础区域A A1",
	},
	{
		Key:    "anchor-facing",
		Name:   "对面寻物",
		Mode:   model.ModeObserve,
		Kinds:  []string{"position", "symbol"},
		When:   "有固定参照物，答案在其对面或某个角上",
		Prompt: "找到小楼外墙上的文物保护标志，然后转身，面对它正对面的那面白墙。墙上画着一件乐器，你能认出它是什么乐器吗？",
		Hints:  "站位指明参照标志；特征说转身看对面；接近给乐器类别；答案直给",
		Diff:   1,
		Source: "任务书.md #基础区域D D1；#基础区域A A3",
	},
	{
		Key:    "mirror-compare",
		Name:   "倒影比对",
		Mode:   model.ModeObserve,
		Kinds:  []string{"position", "shape"},
		When:   "玻璃或水面倒影与实物图案不一致",
		Prompt: "两座螺旋楼梯里，你登上近而矮的那座，在最高处的提醒标语旁向西看玻璃幕墙。圈里的东西和倒影里的并不相同，倒影里你看到了什么？",
		Hints:  "站位指明楼梯与朝向；特征说看倒影；接近给形状轮廓；答案直给",
		Diff:   4,
		Source: "任务书.md #基础区域A A4；methodology.md §2 M1 难度梯度 L4",
		Cue:    []string{"倒影", "映", "镜"},
	},
	{
		Key:    "motif-origin",
		Name:   "纹样寻源",
		Mode:   model.ModeObserve,
		Kinds:  []string{"symbol", "shape"},
		When:   "墙面反复嵌着同一种图案且有出处说明",
		Prompt: "这面墙上嵌着许多同样形状的小图案，大多数路人只当是装饰。你凑近看每块旁边的说明，它们其实都有一个共同的故乡城市，是哪里？",
		Hints:  "站位指明哪面墙；特征说看图案旁小字；接近给省份；答案直给",
		Diff:   3,
		Source: "任务书.md #基础区域A A2",
	},
	{
		Key:    "cross-combo",
		Name:   "跨元素组合",
		Mode:   model.ModeObserve,
		Kinds:  []string{"count", "color"},
		When:   "一个显眼细节可以把视线引向另一个不起眼的细节",
		Prompt: "先找到池边那只唯一回头看的石兽，顺着它的视线望过去，那块门牌的底色是什么？少看第一样，就找不到第二样。",
		Hints:  "站位指明池边；特征说先找回头的那只；接近给颜色冷暖；答案直给",
		Diff:   4,
		Source: "任务书.md #PASSWORD；methodology.md §2 M1 难度梯度 L3",
	},
	{
		Key:    "text-gap",
		Name:   "残字补全",
		Mode:   model.ModeTextComplete,
		Kinds:  []string{"text"},
		When:   "墙面或招牌文字有缺损、遮挡或脱落",
		Prompt: "拱门里藏着半句英文，墙上的大字掉了好几个字母，只剩残缺的半截。你对照旁边的中文想一想，把这个英文单词完整地补出来。",
		Hints:  "站位指明拱门；特征说缺了几个字母；接近给首字母；答案直给",
		Diff:   2,
		Source: "methodology.md §2 M3 来源实证（外滩 CP2）；任务书.md #基础区域D D6",
	},
	{
		Key:    "inscription-read",
		Name:   "铭文抄读",
		Mode:   model.ModeTextComplete,
		Kinds:  []string{"text", "date"},
		When:   "建筑或石碑上有需走近才读得清的字",
		Prompt: "远远就能望见路右侧那幢白色建筑，外立面上有一行英文。你走近些，别被底下的中文招牌分了心，读出那行字的第一个单词。",
		Hints:  "站位指明路的哪侧；特征说看外立面英文；接近给字母数；答案直给",
		Diff:   1,
		Source: "任务书.md #基础区域B B3；#基础区域D D4",
	},
	{
		Key:    "team-split",
		Name:   "兵分两路",
		Mode:   model.ModeSocial,
		Kinds:  []string{"position", "count"},
		When:   "细节需要一人站远看全貌、一人走近核对",
		Prompt: "你们分成两路：一人退到桥这头看全貌，一人走上桥面贴近栏杆。远处的人指挥近处的人，数清栏杆上嵌着的铜牌一共几块。",
		Hints:  "站位指明两端；特征说数铜牌；接近给数量区间；答案直给",
		Diff:   3,
		Source: "urban-orienteering.p2.md 摘要第 3 条（分头打卡）；§3.2 组队规则",
	},
	{
		Key:    "skill-card",
		Name:   "单次技能卡",
		Mode:   model.ModeGamified,
		Kinds:  []string{"count", "position"},
		When:   "立面细节多，可加站位限制增加趣味",
		Prompt: "你抽到一次性技能卡「静如止水」：站在路口原地不许挪步，只凭这个位置看得到的部分，数出对面立面上一共有几扇拱形窗。",
		Hints:  "站位指明路口哪角；特征说只数拱形窗；接近给楼层数；答案直给",
		Diff:   3,
		Source: "methodology.md §1 T5 技能卡实例；urban-orienteering.p2.md §1.2(d)",
	},
}
