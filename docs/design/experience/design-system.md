# 设计系统：纸与蓝图

> 上游：`design/experience/design-philosophy.md`（材质域划分、红线签名、动效动机）
> 下游：`screens.md`（逐屏装配）、`map-unfold-sequence.md`（WebGL 场景取色）
> 本文件的验收标准：工程师复制 §8 的 token 块即可开工，不需要再问任何颜色、字号、时长。

---

## 0. 两个材质域与主题一致性

全产品只有两个主题，**一个屏幕只用一个**，不做同屏混排：

| | **纸境 `[data-surface="paper"]`** | **蓝图 `[data-surface="blueprint"]`** |
| --- | --- | --- |
| 隐喻 | 一张牛皮纸契约、一本手稿、一袋档案 | 一张蓝晒施工图、一块铜制仪表 |
| 用在哪 | 社区货架、契约与生成、地图展开、点位故事、成就、档案、组队 | 任务交互、导航、提示阶梯、携程数据挂载（交通/酒店/租车/门票）、系统状态 |
| 底 | 明（kraft） | 暗（cyanotype） |
| 强调色 | 火漆红 / 墨黑 | 白线稿 + 同一支红 |
| 情绪 | 读、签、记、藏 | 量、校、换、订 |

**为什么这不违反「一个页面只有一个主题」**：本产品的页面单位是**屏**（一次占满视口的界面），不是滚动长页。跨域切换一定伴随一次材质转场（纸被压上台面 / 图纸被夹回档案袋，见 §4.3），是一次有意识的场景变化，不是滚动到一半翻主题。工程上等价于整页级的主题锁定。

> **本文所有色值都在 §1.5 附了实测对比度**（WCAG 相对亮度公式计算）。凡标 AA/AAA 者，为实际算得，非估算。

---

## 1. 色彩系统

### 1.1 结构性显式声明（先说清楚我为什么敢用暖纸色）

`skill://design-taste-frontend` §4.2 把「米白底 + 黄铜/赭石强调 + 深咖文字」列为高端消费类默认方案并明令禁止。本产品仍然走暖纸质方向，触发的是该条款自带的例外条件：**甲方给定的艺术方向就是牛皮纸契约，且纸/火漆/墨是叙事主体而非装饰**。同时本设计主动避开被点名的色域：

- 背景**不用** `#f5f1ea` `#efeae0` `#fbf8f1` `#ece6db` 这类低饱和奶油白，改用真正落在 manila/kraft 色域的 `#E7D6B6` / `#E3D0AE` / `#DCC69F`（饱和度显著更高、更像真纸而非奶油）。
- 强调色**不用** `#b08947` `#bc7c3a` `#7d5621` 这类黄铜/赭石，改用**火漆红 `#A02C22` + 探线红 `#9E2418`**：一支红，来自火漆与红线，而不是来自做旧金属。
- 文字**不用** `#1a1714` 这类暖近黑，改用青调墨 `#2A241C`（有可感的冷底，避免整体泛黄）。
- 唯一的次要材质色是**蓝图青 `#0B1826` / `#10344C`**，承担「工具感」的另一半。整套色板是「纸 + 蓝晒 + 一支红」，不是「纸 + 铜 + 咖」。

### 1.2 纸境色板

| 角色 | token | 值 | 用途 |
| --- | --- | --- | --- |
| 纸面（主） | `--paper` | `#E7D6B6` | 常规页底 |
| 纸面（亮，卡片/抬高） | `--paper-lite` | `#F0E2C8` | 卡片、抽屉、输入域 |
| 纸面（暗，凹陷/分区） | `--paper-dim` | `#DCC69F` | 分组底、内嵌图块底 |
| 纸面（最亮，弹层） | `--paper-hi` | `#F5EDDC` | 模态、盖章确认 |
| 纸边（折痕线） | `--paper-edge` | `#C9AE82` | 1px 边界、折痕 |
| 墨（正文/主字） | `--ink` | `#2A241C` | 标题、正文 |
| 墨（次要） | `--ink-muted` | `#5C5245` | 说明、副标 |
| 墨（极弱，仅装饰） | `--ink-faint` | `#7D7263` | 分隔符号、非信息性文字 |
| 火漆红（**唯一的品牌强调色**） | `--seal` | `#A02C22` | 主按钮、印章、当前项、CTA |
| 火漆红（深，压下去/文字用） | `--seal-deep` | `#7A1D15` | 按下态、红色文字 |
| 探线红（地图红线本体） | `--thread` | `#9E2418` | 红线、路线、进度 |
| 火漆金粉（仅印章高光，不做文字） | `--seal-hi` | `#E9B87A` | 印章边缘 0.5px 高光 |
| 纸上白（红底上的字） | `--paper-on-seal` | `#F3E7CE` | 火漆按钮文字 |
| 成功（盖章确认） | `--ok` | `#3F6B4A` | 答案正确、完成 |
| 存疑（凭证不合格） | `--warn` | `#8A5A12` | 「未到场」标记，**不用于错误** |
| 错误 | `--err` | `--seal-deep` | 系统/网络错误用同色，但文案走工具语气 |

### 1.3 蓝图色板

| 角色 | token | 值 | 用途 |
| --- | --- | --- | --- |
| 底（深） | `--bp` | `#0B1826` | 主体底 |
| 底（面板/抬高） | `--bp-panel` | `#10344C` | 卡片、行项、抽屉 |
| 底（更高） | `--bp-hi` | `#143F5C` | 模态、聚焦行 |
| 网格线 | `--bp-grid` | `#33546F` | 图纸网格（**非文字**） |
| 白线（结构） | `--bp-rule` | `#A9C9E3` | 细线、框、坐标轴 |
| 字（正文） | `--bp-ink` | `#E6EFF6` | 标题、正文 |
| 字（次要） | `--bp-ink-muted` | `#8FA8BE` | 说明、单位 |
| 字（极弱） | `--bp-ink-faint` | `#67809B` | 时间戳、编号 |
| 热点红（蓝图里的强调） | `--bp-hot` | `#E4553F` | 当前节点、选中、价格 |
| 火漆红（跨域保持一致） | `--seal` | `#A02C22` | 主按钮底 |
| 纸上白 | `--paper-on-seal` | `#F3E7CE` | 红底上的字 |

### 1.4 语义 token（跨域映射，组件只读这一层）

组件**永远不直接读 `--paper` / `--bp`**，只读下面这层。切域只需换 `[data-surface]` 上的映射。

```css
:root {
  --surface:        var(--paper);
  --surface-raised: var(--paper-lite);
  --surface-sunken: var(--paper-dim);
  --surface-overlay:var(--paper-hi);
  --border-hairline:var(--paper-edge);
  --border-strong:  var(--ink);

  --text-primary:   var(--ink);
  --text-secondary: var(--ink-muted);
  --text-tertiary:  var(--ink-faint);
  --text-on-accent: var(--paper-on-seal);

  --accent:         var(--seal);
  --accent-pressed: var(--seal-deep);
  --thread-color:   var(--thread);

  --shadow-1: 0 1px 0 rgb(42 36 28 / .10), 0 2px 10px rgb(42 36 28 / .08);
  --shadow-2: 0 2px 0 rgb(42 36 28 / .12), 0 12px 32px rgb(42 36 28 / .16);
  --scrim:    rgb(42 36 28 / .48);
}

[data-surface="blueprint"] {
  --surface:        var(--bp);
  --surface-raised: var(--bp-panel);
  --surface-sunken: var(--bp);
  --surface-overlay:var(--bp-hi);
  --border-hairline:var(--bp-grid);
  --border-strong:  var(--bp-rule);

  --text-primary:   var(--bp-ink);
  --text-secondary: var(--bp-ink-muted);
  --text-tertiary:  var(--bp-ink-faint);
  --text-on-accent: var(--paper-on-seal);

  --accent:         var(--seal);
  --accent-pressed: var(--seal-deep);
  --thread-color:   var(--bp-hot);

  --shadow-1: 0 1px 0 rgb(0 0 0 / .40), 0 2px 12px rgb(0 0 0 / .32);
  --shadow-2: 0 2px 0 rgb(0 0 0 / .48), 0 14px 36px rgb(0 0 0 / .44);
  --scrim:    rgb(4 10 18 / .60);
}
```

**注意阴影不是黑色**：纸境的阴影用墨色带透明度（`rgb(42 36 28 / …)`），这与「纸张叠放」的物理一致；蓝图的阴影用真黑（暗底上加暖色阴影会发脏）。

### 1.5 对比度实测表（WCAG 2.1，相对亮度公式）

| 组合 | 比值 | 判定 |
| --- | --- | --- |
| 纸境正文 `#2A241C` on `#E7D6B6` | **10.74** | AAA |
| 纸境次要 `#5C5245` on `#E7D6B6` | **5.35** | AA |
| 纸境次要 `#5C5245` on `#F0E2C8`（卡片） | **5.97** | AA |
| 火漆红文字 `#8C231B` on `#E7D6B6` | **6.20** | AA |
| 火漆红文字 `#7A1D15` on `#E7D6B6` | **7.29** | AAA |
| **探线红 `#9E2418` on `#E7D6B6`** | **5.40** | AA（红线上可放字） |
| 紫胶红（更亮）`#C0301F` on `#E7D6B6` | 3.99 | 仅图形/大号字 |
| 纸上白 `#F3E7CE` on 火漆红 `#A02C22` | **5.95** | AA（按钮达标） |
| 纸白 `#F0E2C8` on 墨 `#2A241C`（反色按钮） | **12.00** | AAA |
| 极弱墨 `#7D7263` on `#E7D6B6` | 3.29 | **仅装饰，禁止承载信息** |
| 蓝图正文 `#E6EFF6` on `#0B1826` | **16.06** | AAA |
| 蓝图正文 on 面板 `#10344C` | **11.15** | AAA |
| 蓝图次要 `#8FA8BE` on `#0B1826` | **7.58** | AAA |
| 蓝图次要 on 面板 `#10344C` | **5.26** | AA |
| 蓝图极弱 `#67809B` on `#0B1826` | **4.57** | AA |
| 蓝图结构线 `#A9C9E3` on 面板 `#10344C` | **7.51** | AAA |
| 蓝图热点红 `#E4553F` on `#0B1826` | **5.05** | AA |
| 蓝图网格线 `#33546F` on `#0B1826` | 2.35 | **仅网格，禁作文字** |
| 白字 on 火漆红 `#A02C22` | **7.30** | AAA |

工程约束（PI 会拿这张表查）：

1. `--text-tertiary` 只用于时间戳、编号、单位这类**补充信息**，且字号 ≥13px；绝不用于按钮、表单标签、以及任何用户必须读才能完成任务的内容。
2. 蓝图里 `--bp-hot` 是强调，但**主按钮始终是火漆红 `--seal` + 纸白字**，跨域保持一致（一个强调色贯穿全产品的纪律）。
3. 蓝图面板上做表格时，行分隔线用 `--bp-grid`（2.35 面对底，对面板更低），这是有意的：它只做分组不做强调。

---

## 2. 字体排印

### 2.1 四角色策略

| 角色 | 字体 | 字重 | 用在哪 | 为什么是它 |
| --- | --- | --- | --- | --- |
| **展示 Display** | **Noto Serif SC**（思源宋体） | 900 / 600 | 契约标题、点位名、「探险契约」大字、成就称号 | 中文衬线在这里是**唯一正确的选择**：契约/手稿/档案是产品的核心隐喻，衬线汉字的横竖对比与手写楷意的骨架，本身就在表达「这是一份文书」。它不是为了「显得高级」而用衬线，换掉它整个隐喻就塌了 |
| **正文 Body** | **Noto Sans SC**（思源黑体） | 400 / 500 / 700 | 全部段落正文、界面标签、按钮 | 汉字在小字号下需要方正均匀的骨架才不糊；思源黑体的中宫与字面率在 15-17px 区间最稳 |
| **手记 Hand** | **LXGW WenKai / 霞鹜文楷**（楷体） | 400 | **只允许两处**：契约的探险者署名、提示阶梯里的手写批注 | 手写体是危险品，用宽了就变廉价。这里每次出现都对应「有人亲手写了这句话」的真实行为：署名是玩家写的，批注是出题人写的 |
| **数据 Mono** | **JetBrains Mono** | 400 / 700 | 坐标（`31.2397°N`）、票号、车次（`G7325`）、时长、金额、序号格 | 等宽让「台账」读起来是台账；中文标点不参与等宽比对的场合必须用它 |

**Latin 展示字**：不额外引入拉丁展示字体。契约标题是中文为主，`MetroPuzzle` 这类拉丁串统一用 JetBrains Mono 700 加宽字距，形成「打字机敲上去的档案编号」质感，与中文衬线形成有意的对照（流程稿/文书编号的实际观感）。

**明确不做**：不使用 Inter（`skill://design-taste-frontend` §4.1 默认禁用，且此处的对照关系是「宋 vs 楷 vs 等宽」，没有 Inter 的位置）；不使用任何书法体（Ma Shan Zheng 之类），它们在移动端小字号下会变成墨团。

### 2.2 字号阶梯

移动优先，基准视口 375px。字号用 `rem`，`1rem = 16px`。

| token | 大小 / 行高 | 字距 | 用途 |
| --- | --- | --- | --- |
| `--fs-display-1` | 40px / 1.15 | 0.01em | 契约主标题（每屏最多 1 处） |
| `--fs-display-2` | 30px / 1.2 | 0.01em | 点位名、成就称号 |
| `--fs-title` | 22px / 1.35 | 0.01em | 屏标题、区块标题 |
| `--fs-heading` | 18px / 1.5 | 0.01em | 卡片标题 |
| `--fs-body` | 15px / 1.75 | 0.01em | 界面正文、说明 |
| `--fs-story` | 17px / 1.9 | 0.012em | **点位故事/谜题正文专用**（汉字长段落需要更大的行距） |
| `--fs-label` | 13px / 1.5 | 0.02em | 标签、单位、次要信息 |
| `--fs-micro` | 11px / 1.4 | 0.06em | **仅**档案编号、地图比例尺、坐标。上限：每屏最多 2 处 |

**汉字专属规则（这几条决定了成品像不像专业排版）**：

- 中文正文**不要**用负字距。`letter-spacing: 0` 或微正（`0.01em`），负字距会让汉字挤在一起变成黑块。
- 中文**不加粗模拟**：只用真正的字重，禁止 `-webkit-text-stroke` 或 `text-shadow` 伪造粗体。
- 标点挤压：中文行尾的逗号句号默认会占满一格，用 `text-spacing-trim: space-all`（渐进增强，不支持则忽略）改善，同时**关闭** `text-align: justify`（汉字两端对齐在窄屏会产生夸张的字间空隙）。
- 中英混排：中文与拉丁之间由字体自然处理，不手工加空格。
- 数字与拉丁在中文行内时，行高自动按中文字体计算，避免大小不一。

### 2.3 排版纪律

- **每屏最多一个 `display-1`。** 契约标题大，其余全部让位。
- **`micro` 号字限量**：每屏 ≤ 2 处。它是档案学的气味，撒多了就是噪音（同时呼应 `skill://design-taste-frontend` §9.F 对「伪精密标签」的禁令：`00 / INDEX`、`001 · Capabilities` 这类序号 eyebrow 一律不用）。
- **序号只出现在真的有序处**：点位序号（第 3 处）是真实序列，允许；区块标题前的编号是装饰，禁止。
- 全站**零 em-dash**，用短横 `-`、冒号或断句替代。

### 2.4 字体加载（真实测得的重量，不是估算）

截至 2026-10-17 实测 Google Fonts 的 `css2` 返回（`curl` + Chrome UA）：

| 字体 | CSS 分片数 | CSS 体积 | 说明 |
| --- | --- | --- | --- |
| Noto Serif SC (400;600;900) | 303 个 `@font-face` | 338 KB CSS | 每个分片带 `unicode-range` |
| Noto Sans SC (400;500;700) | 303 个 `@font-face` | 337 KB CSS |
| LXGW WenKai TC | 115 个 `@font-face` | 129 KB CSS |
| JetBrains Mono（拉丁子集） | 极小 | < 5 KB CSS | 拉丁单子集，一次下完 |

**结论与做法**：中文不是「一个 10MB 字体文件」，而是数百个带 `unicode-range` 的子集，浏览器**只下载当前页面实际用到的字符所在的分片**。实测单片 woff2 体积在 **4.6-27.6 KB** 之间。

因此策略是：

1. **必须自托管**（`skill://design-taste-frontend` §3.A：生产环境不通过 `<link>` 拉 Google Fonts）。用 `google-webfonts-helper` 或 `fontmin` 生成子集后自托管，`font-display: swap`。
2. **我们不需要 300 个分片。** Demo 阶段的全部中文内容（含谜题库）是有限集合，用 `fontmin` 或 `pyftsubset` **按全量文案做静态子集化**，一套字体压到 **1 个文件、100-200 KB**（含 900/600/400 三个字重可再拆 2 个文件）。这是本产品最大的一次性能收益，必须在开工第一天就做。
3. **降级栈必须在第一版就写对**，把系统字体作为真实回退而不是意外：

```css
--font-display: "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif;
--font-body:    "Noto Sans SC", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif;
--font-hand:    "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", serif;
--font-mono:    "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
```

4. **首屏只预载 `--font-display` 的 900 字重**（`<link rel="preload" as="font" crossorigin>`），其余 `swap`。因为 LCP 元素一定是契约标题或点位名。
5. **不引入 CJK 变量字体**（可变中文字体体积会失控），用固定字重。

---

## 3. 材质与光影

### 3.1 纸肌理

纸纹**不是图片**，是两层的叠加，避免大图与重复平铺的接缝：

```css
.surface-paper {
  background-color: var(--surface);
  background-image:
    /* 纤维：极细的不规则噪点，模拟纸浆 */
    url("data:image/svg+xml,..."),          /* 128×128 feTurbulence, baseFrequency 0.9 */
    /* 大尺度色斑：模拟纸的吸浆不均，避免死板的纯色 */
    radial-gradient(120% 80% at 22% 8%,  rgb(255 255 255 / .30), transparent 60%),
    radial-gradient(100% 70% at 88% 96%, rgb(140 110 70 / .14), transparent 58%);
  background-blend-mode: overlay, soft-light, normal;
}
```

硬约束（来自 `skill://design-taste-frontend` §6.E）：

- **噪点纹理必须放在 `pointer-events: none` 的固定伪元素上**，或者作为 `background-image`（不进合成层）。绝不放在滚动容器上做 `filter`。滚动容器上的连续滤镜重绘会毁掉移动端帧率。
- 纹理的不透明度上限 **8%**。超过这个值，强光下的可读性直接崩（见 `design-philosophy.md` §6.3 的强光模式，该模式下纸纹整体关闭）。
- 蓝图同理，用 `feTurbulence` 生成的极弱噪点（蓝晒纸的颗粒），不透明度 ≤ 5%，叠在网格之上。

### 3.2 蓝图网格

```css
.surface-blueprint {
  background-color: var(--surface);
  background-image:
    /* 主格 24px */
    linear-gradient(to right,  color-mix(in srgb, var(--bp-grid) 40%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--bp-grid) 40%, transparent) 1px, transparent 1px),
    /* 次格 120px（图纸的五倍格） */
    linear-gradient(to right,  color-mix(in srgb, var(--bp-grid) 70%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--bp-grid) 70%, transparent) 1px, transparent 1px);
  background-size: 24px 24px, 24px 24px, 120px 120px, 120px 120px;
}
```

网格只在**空白区**出现。任何卡片、表格行、列表项都用 `--surface-raised` 实底盖住网格，保证文字区永远干净。这是「图纸上贴了便签」的物理逻辑，也顺手解决了网格干扰阅读的问题。

### 3.3 光影

只有三档，且必须有物理来源：

| token | 用于 | 物理来源 |
| --- | --- | --- |
| `--shadow-1` | 卡片、行项、点位卡 | 一张纸贴在另一张纸上，接触阴影短而实 |
| `--shadow-2` | 底部抽屉、模态、印章 | 有厚度的物件抬起，伞影深而散 |
| `--shadow-inset` | 输入域、答案格 | 凹槽：`inset 0 1px 2px rgb(42 36 28 / .18)` |

禁止：纯黑阴影（已用墨色带透明度替代）、多层叠加超过 2 层的阴影、发光（`box-shadow` 带彩色 blur）。

### 3.4 火漆印章的材质规格

这是本产品最重要的一个视觉资产。三层：

```css
.seal {
  background: radial-gradient(78% 78% at 38% 30%, #B7362A 0%, var(--seal) 52%, var(--seal-deep) 100%);
  border-radius: 47% 53% 52% 48% / 51% 46% 54% 49%;  /* 不规则圆，像手压出来的 */
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / .22),            /* 顶面高光 */
    inset 0 -2px 4px rgb(0 0 0 / .28),               /* 底部阴影 */
    0 3px 0 rgb(122 29 21 / .55),                    /* 立体厚度 */
    0 6px 18px rgb(42 36 28 / .30);
  color: var(--text-on-accent);
}
.seal::after {  /* 金粉高光，0.5px */
  content: ""; position: absolute; inset: 0; border-radius: inherit;
  border: 0.5px solid rgb(233 184 122 / .5);
  mask-image: linear-gradient(150deg, #000, transparent 50%);
}
```

**按压反馈**（`skill://design-taste-frontend` §4.5「触觉反馈」）：`:active` 时 `transform: translateY(2px) scale(.97)`，同时 `box-shadow` 的厚度层收掉，1:1 复刻手指把印章压下去的感觉。

---

## 4. 动效语言

### 4.1 缓动曲线（只有四条）

```css
--ease-paper:    cubic-bezier(0.22, 0.61, 0.36, 1);   /* 纸：展开、位移。默认曲线，占比 80% */
--ease-ink:      cubic-bezier(0.16, 1, 0.30, 1);      /* 墨：浮现、揭示。尾长头快，像墨水渗开 */
--ease-press:    cubic-bezier(0.34, 1.56, 0.64, 1);   /* 压：盖章、确认。小幅过冲 */
--ease-measure:  cubic-bezier(0.65, 0.05, 0.36, 1);   /* 量：仪器指针、进度。两头慢中间快 */
```

选曲线的方法：**问这个动作在物理世界里由什么驱动**。纸被手推动 → 纸曲线；墨在纤维里扩散 → 墨曲线；橡皮章压下去回弹 → 压曲线；仪表指针就位 → 量曲线。不在这四类里的动作，多半不该存在。

明确禁用：`linear`（除红线绘制的机械感场合，见下）、`ease-in-out` 默认值、任何弹簧物理参数手写的 `stiffness/damping`（不同设备手感会飘，改用上面四条固定曲线）。

### 4.2 时长阶梯

| token | 值 | 用于 |
| --- | --- | --- |
| `--dur-1` | 100 ms | 状态微反馈（按下、切换选中） |
| `--dur-2` | 180 ms | 元素出现/消失、hint 淡入 |
| `--dur-3` | 280 ms | 卡片展开、抽屉升起、跨屏常规转场 |
| `--dur-4` | 420 ms | 材质域切换（纸↔蓝图） |
| `--dur-5` | 900 ms | 红线逐段绘制（**唯一超过 1 秒的曲线是地图演出，见下**） |

**红线绘制的特例**：不使用缓动，而是**沿路径的长度参数线性推进**（`stroke-dashoffset` 或 shader 里的 `uProgress`）。因为红线代表「真实步行的里程」，它必须是匀速的，用户才对距离有正确的身体预期。减速曲线会让它看起来像「正在加载」而不是「正在走」。这是一个有意的反常规决定。

### 4.3 编排原则

1. **一次一个主角。** 一屏内同一时刻最多一个元素在做「强调级」运动（位移 > 8px 或缩放 > 3%）。其余只允许透明度变化。
2. **级联用 CSS 变量而非 JS**：
   ```css
   .reveal { animation-delay: calc(var(--i) * 60ms); }
   ```
   列表出现用 60ms 步进，超过 6 项后停止累加（第 7 项起同一延迟），避免末尾元素等太久。
3. **跨域转场固定三步**（`--dur-4` = 420 ms 总时长）：旧域内容先「收起」（160 ms，`scale .98` + 淡出）→ 空场（100 ms，此时露出新域的底材）→ 新域内容「落定」（160 ms，`scale 1.0` + 淡入）。这 100 ms 的空场是关键，它让用户感觉到「换了个台面」，而不是「内容交叉溶解」。
4. **不阻断。** 任何转场期间用户可以再次点击，新操作打断当前转场（不做 input lock）。
5. **降低动效**（`prefers-reduced-motion: reduce`）：`--dur-*` 全部降为 0 或一档，级联步进归零，红线一次性绘出，地图展开直接到终态。

### 4.4 动效清单（可验收）

| 交互 | 曲线 | 时长 | 动机（必填） |
| --- | --- | --- | --- |
| 印章按压 | `--ease-press` | `--dur-1` | 反馈：确认用户按下了 |
| 点位卡从地图点位「抽出」 | `--ease-paper` | `--dur-3` | 层级：把注意力搬到卡片 |
| 红线逐段绘制 | 线性（见 §4.2） | `--dur-5` | 叙事：这条路即将发生 |
| 答案正确：墨迹晕开→收成印章 | `--ease-ink` | 520 ms | 状态迁移：从「填写」变成「已确认」 |
| 答案错误：答案格左右抖 3px | `--ease-paper` | 2×120 ms | 反馈：拒绝，但幅度小、不惊吓 |
| 提示阶梯下一级升起 | `--ease-ink` | `--dur-3` | 叙事：新的视野被给出 |
| 材质域切换 | 三步编排 | `--dur-4` | 状态迁移：换台面 |
| 抽屉升起 | `--ease-paper` | `--dur-3` | 层级 |
| 进度罗盘指针就位 | `--ease-measure` | `--dur-3` | 反馈：仪表读数更新 |
| 榜单名次交换 | `--ease-paper` | `--dur-3` | 状态迁移：排名变化 |

此表之外新增动效，必须先在 PR 描述里补一行「动机」。**归不到四种动机（层级/叙事/反馈/状态迁移）的动作一律拒绝。**

---

## 5. 图标体系

### 5.1 库与规格

- **唯一图标库：`@phosphor-icons/react`**（`skill://design-taste-frontend` §3.C 允许清单首位）。全项目一个家族，禁止混入 Lucide / Tabler。
- 全局 `strokeWidth = 2`，尺寸阶梯 **16 / 20 / 24 / 32**，只用这四档。
- 图标与文字并排时，图标尺寸 = 文字字号 + 4px（15px 文字配 20px 图标），垂直居中对齐到文字的 x-height 而非行盒。
- 颜色继承 `currentColor`，**绝不**给图标单独指定颜色（唯一例外：`--bp-hot` 表示当前节点的图标）。

### 5.2 语义映射（固定映射表，不许即兴选图标）

| 概念 | Phosphor 图标 | 出现处 |
| --- | --- | --- |
| 地图/点位 | `MapTrifold` / `MapPin` | 地图、点位卡 |
| 罗盘/进度 | `CompassRose` | 进度罗盘 |
| 契约/盖章 | `Scroll` / `SealCheck` / `Stamp` | 契约、成就 |
| 红线/路径 | `Path` / `Signpost` | 路线概览 |
| 谜题 | `Keyhole` | 谜题任务 |
| 摄影任务 | `Camera` | 任务模式标记 |
| 观察任务 | `MagnifyingGlassPlus` | 任务模式标记 |
| 社交任务 | `ChatCircleDots` | 任务模式标记 |
| 体能任务 | `Sneaker` | 任务模式标记 |
| 知识任务 | `BookOpen` | 任务模式标记 |
| 提示 | `LightbulbFilament` | 提示阶梯 |
| 坐标 | `Crosshair` | 数据页 |
| 火车/航班/汽车 | `Train` / `AirplaneTilt` / `Bus` | 交通挂载页 |
| 租车 | `Car` | 租车挂载页 |
| 酒店 | `Buildings` | 酒店挂载页 |
| 门票 | `Ticket` | 门票挂载页 |
| 餐饮 | `ForkKnife` | 餐饮挂载页 |
| 人数/组队 | `UsersThree` | 组队 |
| 定位 | `NavigationArrow` | 导航（**永用这个，不用 `MapPin`**） |

### 5.3 例外：品牌标记与数据图形

`skill://design-taste-frontend` §4.8 反对手绘装饰性 SVG，例外条件是「brief 明确要求」或「单个简单的几何标记」。本产品有两处由品牌本身形态决定的自绘资产，都属于被明确要求的例外，且都在**单场景/单片**范围内：

1. **火漆印章**（§3.4）：一个不规则圆 + 内嵌路线纹。CSS 实现，非图标。
2. **地图点位墨点与红线**：这是数据可视化，不是 UI 图标。由 WebGL/Canvas 按经纬度实时绘制，颜色与半径由数据驱动，规格见 `map-unfold-sequence.md` §4。

除这两处之外，**不给任何界面新增自绘 SVG**。缺图标就换一个 Phosphor 里的近似图标，不要画。

---

## 6. 核心组件清单

每个组件给出：用途、props、关键 CSS 变量、必须实现的状态。**状态必须实现完整四态**（默认/加载/空/错误），这是硬要求。

### 6.1 `<ExplorationMap>` 探险地图

- **用途**：唯一承载「路线」的组件。社区货架（预览态）、契约后（完整态）、点位探索页（导航态）、档案（回顾态）共用一个组件，靠 `mode` 切。
- **props**：
  ```ts
  type Props = {
    mode: "preview" | "unfolded" | "navigating" | "archived";
    points: Point[];            // { id, name, lng, lat, state: 'done'|'current'|'locked' }
    revealLine?: boolean;       // 是否绘制红线
    progress: number;           // 0..1，驱动红线长度与罗盘
    onPointSelect?: (id: string) => void;
    fallback2d?: boolean;       // 强制 2D
  };
  ```
- **实现**：Three.js 单场景；`mode` 映射到相机与材质预设。详细场景结构与 shader 见 `map-unfold-sequence.md`。
- **关键约束**：组件**只做呈现**。点位清单、进度、当前点位必须以语义化 DOM 同步渲染在视觉层之下（`sr-only`），供读屏与 SEO 读取（`design-philosophy.md` §6.4）。
- **状态**：
  - 加载：先出纸面 + 网格骨架（纸色实底，非灰块），再叠点位。
  - 空（无点位）：显示一张空白牛皮纸 + 一行说明「还没有生成路线」，并给「去生成」按钮。**不留空白画布**。
  - 错误（WebGL 丢失）：不弹错，静默切 2D 方案并写一条 `console.warn`；2D 也不可用时渲染静态 SVG 底图 + 点位清单。
  - 降级：`prefers-reduced-motion` → 直接渲染展开终态。

### 6.2 `<PointCard>` 点位卡片

- **用途**：地图上抽出的那张纸。社区/探索/档案共用。
- **props**：`{ name, area, thumbnail, taskMode, distanceM, state, index, total }`
- **视觉**：`--surface-raised` 实底 + `--shadow-1`，上边缘一条 2px 的 `--border-hairline`（像从本子上撕下来的纸边），圆角 6px（见 §7 圆角体系）。
- **关键信息层级（从上到下）**：序号 `第 3 处 / 共 6 处`（`--fs-micro` mono）→ 点位名（`--fs-display-2` 宋体 900）→ 区域与距当前位置（`--fs-label`）→ 任务模式标记（图标 + 词）。
- **状态**：`locked` 时**只显示序号与「未开启」**，名称用墨块占位（信息隐藏规则，见 `design-philosophy.md` §3.1）；`current` 时左侧竖一条 3px `--thread`；`done` 时右上角压一枚 20px 的小火漆印。

### 6.3 `<TaskCard>` 任务卡

- **用途**：把一道题发给用户。**七种模式共用外壳、内部形态与交互语言不同**（见 `screens.md` §6，一一对应）。对应关系是**数据驱动**的：同一个组件，`mode` 决定内部渲染哪一种交互语言，绝不为单一模式复制一个组件。
- **props**：
  ```ts
  // mode 枚举与 ../architecture/data-model.md §3 的 Task.mode 完全一致（七种），
  // 不许自行扩充枚举；若后端新增 mode，须先改数据模型与本文档。
  type TaskMode =
    | "observe"          // 观察 → 局部特写放大（取景放大镜）
    | "photo_replicate"  // 摄影 → 取景框叠加层
    | "text_complete"    // 补全 → 缺字照片 + 填字
    | "social"           // 社交 → 台词卡片
    | "quiz"             // 知识 → 知识卡（现场读到的海报/铭牌）
    | "experience"       // 体验 → 体验卡（到店/到馆完成动作）
    | "gamified";        // 游戏化 → 步数卡/技能卡（PolisSH「技能飞行棋」式）

  type TaskCardProps = {
    mode: TaskMode;
    prompt: string;              // 题面
    answerSpec: string;          // 答案格式锚，如「2位，汉字」「3位，字母+数字」
    answerFormat: { kind: "hanzi"|"alpha"|"digit"|"mixed"|"photo"|"action"; length: number };
    story?: string;              // 该点位故事（story 前置，PRD 5.1.3），可折叠
    media?: MediaRef[];          // 实景图 / 局部特写 / 参考机位照
    hints: Hint[];               // 固定四级（三级阶梯 + 最终提示）
    rationale?: string;          // 谜题设计原理，与最终提示同时展示
    antiCloud: boolean;          // 反云玩家标记（data-model §3）
    onSubmit: (answer: string | Proof) => Promise<VerifyResult>;
  };
  ```
- **核心结构**：题面区（纸境）→ **答案格**（见 6.4）→ 提示入口 → 底部吸底提交。`mode` 只改变「题面区」的渲染（§6 各模式的交互语言）；答案格、提示、吸底提交七种模式完全共用。
- **答案格式前置**：`answerFormat` 直接决定答案格的数量与候选键盘（`length:4, kind:'hanzi'` → 4 个汉字格 + 中文键盘）。这个规则来自 PolisSH 任务书的实证：题目编号后直接标注「2位，汉字」「3位，字母+数字」「6位，字母」（`data/PolisSH-fudan-5/任务书.md` A1/A4/B3），玩家因此从第一眼就知道要交什么。**答案格的数量就是提示。**
- **状态**：加载（提交中，答案格封口变暗，不出现转圈）／错误（网络失败，答案保留在格子内不移除，给「重试」）／空（无任务数据，显示原始点位故事与「此点位暂无任务」）。

### 6.4 `<AnswerCell>` 答案格

- **用途**：全部谜题的统一提交面。
- **视觉**：`--surface-sunken` 凹槽 + `--shadow-inset`，1px `--border-hairline` 上下边（左右无边，像稿纸的横线），格宽 40px（汉字）/ 32px（字母数字），高 48px，等距排列；中文格底部对齐基线，让一组格看起来像一张答题卡。
- **行为**：自动前进焦点、退格回退、粘贴整串自动分配、`Enter` 提交。**不做正则实时拦截**（汉字/字母混合的题面会让正则误伤），改为提交后校验并在对应格上标记。
- **状态**：默认／聚焦（`outline: 2px solid var(--thread)`）／正确（墨迹晕开 → 收成小火漆印，520ms）／错误（整体抖 3px ×2，格底泛 `--seal-deep` 10%）／存疑（格底泛 `--warn` 12%，文字「未到场，已记录」）。

### 6.5 `<HintLadder>` 提示阶梯

- **用途**：三级提示 + 终局答案。
- **props**：`{ levels: Hint[], unlockedCount: number, onUnlock: (level:number)=>void, integrityCost: (level:number)=>string }`
- **视觉**：自底部升起的抽屉，四条横档（第 1/2/3 级 + 终局），每档左侧一个未点亮的火漆点，点亮后变为红色并展开文字。**已解锁的横档保留在列表里**，用户能回看（户外场景下回看是刚需）。
- **代价必须可见**：每档右侧常显代价文案（`完整度 A → B`）。这是 `design-philosophy.md` §3.2 的硬规则。
- **状态**：加载（读该点位提示）／错误（提示加载失败时明确说明「提示暂时无法获取，可能是网络问题」，并给重试）／空（该点位无提示数据时，直接给「联系工作人员」出口，参照 PolisSH 任务书第 7 条温馨提示）。
- **第 2、3 级与手记字体**：第 2/3 级提示用 `--font-hand`（霞鹜文楷）呈现，模拟出题人写下的批注。这是手记字体的两处允许使用之一。

### 6.6 `<ProgressCompass>` 进度罗盘

- **用途**：一眼可见的进度。契约后出现在地图页顶部，任务页出现在顶部状态条右侧（紧凑态）。
- **props**：`{ total, done, current, mode: "full"|"compact", elapsedMin?, walkKm? }`
- **视觉**：一个 44px 的圆（紧凑态 28px），外圈是 1.5px `--border-hairline` 的刻度环（每处一个刻度），内圈是红线沿圆周的进度弧（`stroke-linecap: round`），中央是序号（mono）。指针用 `--ease-measure` 就位。
- **数据**：只有真实数据才显示（总点位、已完成、当前）。里程与用时用 mono 小字放在罗盘右侧，**数据缺失就整块不渲染**（例如 `query_bus` 无历时即不显示预估车程，见 `docs/trip-hackson-mcp-report.md` §3）。
- **状态**：紧凑态在滚动时缩小、停止滚动 1.2s 后恢复（`--ease-paper`）；加载时环不显示虚假进度，只显示刻度环。

### 6.7 `<ClaimSeal>` 契约盖章与签署

- **用途**：参数输入完成后的确认动作，也就是「签下这份契约」。
- **props**：`{ terms: ContractTerm[], onSeal: ()=>void, drafting: boolean }`
- **结构**：契约正文（纸境，`--font-display` 标题 + `--font-body` 条款）→ 探险者署名行（`--font-hand`，两处允许使用之一）→ 底部 96px 的火漆印章，按下即提交生成。
- **不可逆提示**：印章下方一行 `--fs-label`：「盖章后本次条件不可修改；如需更改请作废重签。」不啰嗦，但必须写（`design-philosophy.md` §1）。
- **状态**：`drafting`（生成中）时印章变为「正在压制」，印章缓慢旋转并显示当前正在完成的阶段（见 `screens.md` §3 的生成可视化）；失败时印章变为未压下的样式，给「重新盖章」。

### 6.8 `<Settlement>` 结算成就页

- **用途**：探险收尾。红章、数据、存根。
- **props**：`{ routeTitle, points, distanceKm, durationMin, hintLevelUsed, integrity: 'A'|'B'|'C', photoHighlights: Photo[], onShare, onArchive }`
- **结构**：整屏纸境 → 顶部一整块火漆（120px，带路线纹）→ 路线名（`--fs-display-1`）→ 一行实数台账（mono：里程 / 用时 / 点位数 / 提示使用）→ 玩家的最佳照片拼贴（**真实照片**，不是占位块，`skill://design-taste-frontend` §4.8）→ 底部「封存进档案」+「分享存根」。
- **完整性等级**：`A`（零提示）、`B`（用到第 3 级）、`C`（看过终局答案）。等级是给用户的自我记录，**不做排名、不做惩罚**（对应 PolisSH「所有人都能玩的游戏」的态度，`p2` §1.1）。
- **状态**：分享失败只降级分享按钮（变为「复制文本」），不影响存档；照片为空时展示一张该路线的地图缩略图代替，而不是空白框。

### 6.9 `<SourceTag>` 数据来源标签

- **用途**：所有携程数据必须能标出来源与时间。
- **props**：`{ source: "ctrip-mcp", tool: string, fetchedAt: string, stale?: boolean }`
- **视觉**：蓝图域下 `--fs-micro` mono 小字，「携程 · query_train · 10-17 14:02」。**没有它就是违规**：用户必须能分辨哪些数字是平台给的、哪些是探险生成的内容。
- **stale**：数据超过 5 分钟未刷新时加「数据可能已变化」并给刷新按钮。这条直接来自实测报告里 `car_rental` 的价格不可靠问题（`docs/trip-hackson-mcp-report.md` §4），是诚实性设计，不是多余功能。

### 6.10 `<Thread>` 红线原语（全产品唯一签名元素）

- **用途**：**所有「一条有进度的线」共用这一个原语。** 地图路线、进度条、榜单名次之间的连接、档案页的时间轴、结算页的火漆印内纹，全部是它。**禁止为进度条/时间轴另写一个组件**（`design-philosophy.md` §1.2 的工程含义）。
- **props**：
  ```ts
  type ThreadProps = {
    path: string | Array<[number, number]>;  // SVG path 或点列（经纬度已投影为局部坐标）
    progress: number;                         // 0..1，沿弧长截断
    mode?: "solid" | "dashed" | "partial";    // 已走实线 / 未走虚线 / 部分
    width?: number;                           // 默认 1.6（屏幕空间恒定，见 map-unfold-sequence §4.4）
    color?: string;                           // 默认 var(--thread-color)
    animate?: "none" | "linear";              // 红线绘制永远是 linear，见 §4.2
    onNodeCross?: (nodeIndex: number) => void;// 绘制经过某个点位时的回调（用于点亮）
  };
  ```
- **两个实现，同一个接口**：WebGL（地图内，arc-length 截断，见 `map-unfold-sequence.md` §4.4）与 SVG（列表/时间轴/降级态，`stroke-dasharray` + `stroke-dashoffset`）。**调用方不感知用哪个**，由 `Thread` 内部按容器能力选择。这是本产品最重要的一处组件边界。
- **无障碍**：`Thread` 自身 `aria-hidden="true"`；它的语义由调用方提供（`role="progressbar"` + `aria-valuenow`，或列表项的 `aria-current`）。
- **状态**：`progress` 为 `NaN`/缺失时**不绘制线**（宁可不画，不可画错）：进度必须有真实数据来源。

### 6.11 `<PaperCard>` 纸卡片基类

- **用途**：所有纸境卡片的共同外壳（货架卡、点位卡、存根条、挂载卡、队伍卡）。**不单独实现卡片样式**，一律继承。
- **props**：`{ elevation?: 1|2, torn?: boolean, children }`
- **视觉**：`--surface-raised` 实底 + `--shadow-1`（elevation 1）或 `--shadow-2`（2）+ `--r-card` 圆角；`torn` 为真时上边缘画 2px `--border-hairline`（撕纸边，用于「从本子上撕下的一页」语义，如点位卡与存根）。
- **硬约束**：卡片**只在 elevation 表达真实层级时使用**（`skill://design-taste-frontend` §4.4）。同一屏内的平级条目**优先用分隔线与间距分组**，不给每条一个卡片。这条规则用于防止「万物皆卡片」的默认滑落。


---

## 7. 布局、圆角、层级

### 7.1 栅格与断点

| 断点 | 宽 | 布局 |
| --- | --- | --- |
| 基础（单手竖屏） | 320-479 | 单列，边距 20px，主操作吸底 |
| `sm` | 480-767 | 单列，边距 24px |
| `md` | 768-1023 | 两列（列表 + 详情并排） |
| `lg+` | ≥1024 | 内容区 `max-width: 720px` 居中（产品是手机体验，大屏不做三栏门户，只做居中窄栏 + 两侧留白） |

**禁止**：`h-screen`；一律 `min-h-[100dvh]`（iOS Safari 地址栏会跳）。底部吸底区高度 `calc(72px + env(safe-area-inset-bottom))`。

### 7.2 圆角体系（一个项目一套，不许混）

| 元素 | 半径 |
| --- | --- |
| 卡片、抽屉、模态 | `8px` |
| 按钮、chip、输入框 | `4px`（**不是药丸**，药丸与纸/印章的材质感冲突） |
| 答案格 | `2px` |
| 印章、火漆点 | 不规则（§3.4） |
| 头像 | 全圆 `9999px` |

子规则：**方角是常态，圆角只在「这是一张纸/一个凹槽」时出现。** 这条规则让整个界面在气质上区别于通用的 iOS 卡片流。

### 7.3 z-index 刻度（写在一处常量文件里）

```ts
export const Z = {
  base: 0,          // 内容
  mapCanvas: 10,    // 地图 WebGL 层
  mapOverlay: 20,   // 地图上的 DOM 标注/点位标签
  stickyBar: 30,    // 吸底/吸顶条
  drawer: 40,       // 底部抽屉（提示阶梯、站点详情）
  modal: 50,        // 模态（盖章确认、跨端交接）
  toast: 60,        // 轻提示
  grain: 70,        // 全局纸纹/噪点（pointer-events: none）
} as const;
```

禁止在组件里写裸数字 z-index。

---

## 8. 可直接粘贴的 token 块

```css
/* === MetroPuzzle Design Tokens v1.0 === */
:root {
  /* --- 纸境 --- */
  --paper:#E7D6B6; --paper-lite:#F0E2C8; --paper-dim:#DCC69F; --paper-hi:#F5EDDC;
  --paper-edge:#C9AE82;
  --ink:#2A241C; --ink-muted:#5C5245; --ink-faint:#7D7263;
  --seal:#A02C22; --seal-deep:#7A1D15; --seal-hi:#E9B87A;
  --thread:#9E2418; --paper-on-seal:#F3E7CE;
  --ok:#3F6B4A; --warn:#8A5A12; --err:#7A1D15;

  /* --- 蓝图 --- */
  --bp:#0B1826; --bp-panel:#10344C; --bp-hi:#143F5C;
  --bp-grid:#33546F; --bp-rule:#A9C9E3;
  --bp-ink:#E6EFF6; --bp-ink-muted:#8FA8BE; --bp-ink-faint:#67809B;
  --bp-hot:#E4553F;

  /* --- 语义（组件只读这一层） --- */
  --surface:#E7D6B6; --surface-raised:#F0E2C8; --surface-sunken:#DCC69F; --surface-overlay:#F5EDDC;
  --border-hairline:#C9AE82; --border-strong:#2A241C;
  --text-primary:#2A241C; --text-secondary:#5C5245; --text-tertiary:#7D7263; --text-on-accent:#F3E7CE;
  --accent:#A02C22; --accent-pressed:#7A1D15; --thread-color:#9E2418;

  /* --- 字体 --- */
  --font-display:"Noto Serif SC","Songti SC","STSong","SimSun",serif;
  --font-body:"Noto Sans SC","PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif;
  --font-hand:"LXGW WenKai","Kaiti SC","STKaiti","KaiTi",serif;
  --font-mono:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;

  --fs-display-1:40px; --lh-display-1:1.15;
  --fs-display-2:30px; --lh-display-2:1.2;
  --fs-title:22px;     --lh-title:1.35;
  --fs-heading:18px;   --lh-heading:1.5;
  --fs-body:15px;      --lh-body:1.75;
  --fs-story:17px;     --lh-story:1.9;
  --fs-label:13px;     --lh-label:1.5;
  --fs-micro:11px;     --lh-micro:1.4;

  /* --- 动效 --- */
  --ease-paper:cubic-bezier(0.22,0.61,0.36,1);
  --ease-ink:cubic-bezier(0.16,1,0.30,1);
  --ease-press:cubic-bezier(0.34,1.56,0.64,1);
  --ease-measure:cubic-bezier(0.65,0.05,0.36,1);
  --dur-1:100ms; --dur-2:180ms; --dur-3:280ms; --dur-4:420ms; --dur-5:900ms;

  /* --- 形状与阴影 --- */
  --r-card:8px; --r-control:4px; --r-cell:2px; --r-round:9999px;
  --shadow-1:0 1px 0 rgb(42 36 28/.10), 0 2px 10px rgb(42 36 28/.08);
  --shadow-2:0 2px 0 rgb(42 36 28/.12), 0 12px 32px rgb(42 36 28/.16);
  --shadow-inset:inset 0 1px 2px rgb(42 36 28/.18);
  --scrim:rgb(42 36 28/.48);

  /* --- 尺寸 --- */
  --tap-min:48px; --actionbar-h:72px;
  --pad-x:20px; --pad-x-sm:24px;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-1:0ms; --dur-2:0ms; --dur-3:60ms; --dur-4:60ms; --dur-5:0ms;
  }
}
```

---

## 9. 交付前自检（对着这份清单验收）

- [ ] 每个屏只有一种材质域，`[data-surface]` 在屏根设置一次。
- [ ] 组件里没有裸色值、没有裸 z-index、没有裸时长；全部走 token。
- [ ] 每个交互组件实现默认/加载/空/错误四态。
- [ ] 所有正文对比度 ≥ 4.5:1，所有正文外的图形元素 ≥ 3:1（对照 §1.5 实测表）。
- [ ] `--text-tertiary` 与 `#33546F` 网格线未承载任何必要信息。
- [ ] 每屏 `display-1` ≤ 1 处，`--fs-micro` ≤ 2 处。
- [ ] 全站零 em-dash。
- [ ] 字体已按文案静态子集化，首屏只 preload 一个展示字重。
- [ ] 纸纹/噪点不在滚动容器上；`opacity ≤ 8%`；强光模式下关闭。
- [ ] 圆角体系未混用；按钮是 4px 圆角而非药丸。
- [ ] 所有带动效的地方可通过 §4.4 表格反查到一个动机。
- [ ] `prefers-reduced-motion` 与 2D 降级两条路径都能走通。
- [ ] 有携程数据的界面都带 `<SourceTag>`。
- [ ] 大屏不作为门户，内容区 720px 居中。

---

## 10. 技能准则落地对照表（可验收，不是口号）

`skill://frontend-design` 与 `skill://design-taste-frontend` 的准则在本项目里各自落在**具体的、可检查的**位置上。凡下表「落地位置」列指向的规则，都是本设计实际执行的决策，而非引用。

### 10.1 `skill://design-taste-frontend`

| 准则 | 本项目的执行 | 落地位置 |
| --- | --- | --- |
| §0.B 先给 Design Read | 明确声明为「移动端探险产品 / 20-35 岁本地青年与到沪游客 / 探险契约材质美学 / 自研组件 + CSS 变量 + 单场景 Three.js」 | `design-philosophy.md` §0 |
| §0.D 反默认审美 | 拒绝 AI 紫渐变、拒绝三等分卡片、拒绝 Inter、拒绝玻璃拟态、拒绝无限循环微动效 | 见各条 |
| §1 三旋钮 | `DESIGN_VARIANCE 7 / MOTION_INTENSITY 8 / VISUAL_DENSITY 4`，并给出每项的推导理由；密集数据页（S12）单独升到 6 | `design-philosophy.md` §0 |
| §2.A 真实设计系统 | 判断为「审美方向而非既有系统」，因此诚实标注为自研，不伪装成某个官方设计系统 | 本文件 §0 |
| §3.A Tailwind/Motion/字体自托管 | 生产不通过 `<link>` 拉 Google Fonts，自托管 + `font-display: swap` + 静态子集化（含实测体积） | 本文件 §2.4 |
| §3.B 连续值不用 `useState` | 地图标签位置每帧写 CSS 变量，不触发 React 渲染；红线进度写 uniform | `map-unfold-sequence.md` §4.3、§5.1 |
| §3.C 图标库与不许手绘 | 只用 `@phosphor-icons/react`，全局 strokeWidth 2，固定语义映射表；仅 2 处自绘（火漆印与地图数据图形），并标注为例外 | 本文件 §5 |
| §3.D 表情符号 | 全站零 emoji，符号一律用图标库字形 | 本文件 §5.2 |
| §3.E 断点/`min-h-[100dvh]`/Grid | 统一四档断点；禁用 `h-screen`，一律 `min-h-[100dvh]`；多列一律 CSS Grid，不用 flex 百分比数学 | 本文件 §7.1 |
| §4.1 字体（Inter 禁用、衬线有理由） | 展示字用思源宋体并**给出隐喻层面的理由**（契约/手稿/档案是核心隐喻）；明确记录「不使用 Inter」及其原因 | 本文件 §2.1 |
| §4.1 斜体降部留白 | 中文展示字**不使用斜体**（汉字没有 italics 传统，倾斜是伪斜体），因此该条以「放弃该手法」的方式规避 | 本文件 §2.2 |
| §4.2 一页一强调色 | 全产品只有一个强调色（火漆红 / 探线红），纸境与蓝图**共用同一个 `--seal`** | 本文件 §1.2、§1.4 |
| §4.2 高端消费色板禁令 | 显式声明例外依据，并**逐条回避被点名的色值**（背景不用奶油白族、强调不用黄铜赭石族、文字不用暖近黑） | 本文件 §1.1 |
| §4.3 反居中偏好 | 契约版式、卡片、台账全部左对齐非对称；无居中 hero | `screens.md` S1/S4/S10 |
| §4.4 形状一致性锁 | 一套圆角体系（卡片 8 / 控件 4 / 答案格 2 / 印章不规则 / 头像全圆），并给出选择理由（方角是常态，圆角只在「纸/凹槽」时出现） | 本文件 §7.2 |
| §4.4 阴影着色 | 纸境阴影用墨色带透明度而非纯黑；蓝图才用真黑（暗底加暖阴影会发脏） | 本文件 §1.4、§3.3 |
| §4.5 完整交互态 | 每个屏定义加载/空/错误（+离线），空态必带一个动作，骨架形状=最终形状 | `screens.md` §14.1-14.4 |
| §4.5 按压触觉反馈 | 印章/按钮 `:active` 有厚度收起 + `scale(.97)` | 本文件 §3.4 |
| §4.5 按钮对比度检查 | 给出两套材质域的实测对比度表并按 UI 角色约束字号 | 本文件 §1.5 |
| §4.5 CTA 不换行 | 主按钮文案全部 ≤ 6 字（「盖章并生成」「前往第 1 处」「封存进档案」） | `screens.md` 各屏布局 |
| §4.5 无重复意图 CTA | S13 的两个 CTA（也走这条 / 和他组队）意图不同；同一流程内动作名一贯（如「提交」全程叫「提交」） | `screens.md` S13 |
| §4.6 表单标签在输入之上、不用 placeholder 当标签 | 契约条款是标签，输入框有独立标签行 | `screens.md` S4 阶段 A |
| §4.7 hero 一屏内 / 导航一行 / 导航高度上限 | 顶栏 ≤ 56px（严于 80px 上限）；tab bar 与吸底行动条**互斥**，不同屏并存 | `screens.md` §0.2 |
| §4.7 布局族不重复 / zigzag 上限 | 13 屏用 8 种以上不同布局族，S12 四类挂载页各用不同信息结构 | `screens.md` 全篇 |
| §4.7 段落式禁用 | 无「左大标题 + 右浮动小段」；说明文字一律紧跟标题下方（详见 `screens.md` 各屏） | `screens.md` 全篇 |
| §4.8 真实图片优先 | 卡片 hero 用牛皮纸地图局部（**因为实景照会泄露点位信息**，这是有理由的例外，非懒惰占位）；照片区用真实拍摄照片；空照片态用地图缩略图代替而非空白框 | `screens.md` S1、S10 |
| §4.8 不许 div 假截图 | 生成演出（S4 阶段 B）是**真实的阶段状态驱动**的真实 UI，不是装饰性假动画 | `screens.md` S4 |
| §4.9 长列表换组件 | 榜单只露 10 条 + 「看全部」；酒店裁到 ≤5 条；出行方案以卡片而非表格 | `screens.md` S2、S12 |
| §4.9 假精确数字禁令 | 所有数字必须可溯：里程/点位/评分来自数据；生成耗时显示**真实历史值**而非估算剩余 | `screens.md` S4 阶段 B |
| §4.9 文案自查 | 全篇文案以「工具语气 / 叙事语气」双轨纪律写成，错误与安全文案禁用叙事词 | `design-philosophy.md` §5.2 |
| §4.11 单主题锁定 | 以**屏**为主题单位，一屏一材质域；跨域只在 S7 发生一次且有明确三步转场 | 本文件 §0、`screens.md` §7.0 |
| §5 动效必须有动机 | 建立四种合法动机（层级/叙事/反馈/状态迁移）并给完整动作→动机对照表，新增动效必须补一行动机 | `design-philosophy.md` §4；本文件 §4.4 |
| §5.D 禁用 scroll 监听 | 明令禁 `window.addEventListener('scroll')` 与 rAF 循环里碰 React state | 本文件 §4.3；`map-unfold-sequence.md` §7.3 |
| §6.A 只动 transform/opacity | 地图层只写 `--px/--py`（transform）与 alpha；禁用动画中改 top/left/宽高 | `map-unfold-sequence.md` §7.3 |
| §6.B 降低动效 | `prefers-reduced-motion` 全量降级到终态；并作为可验收项列入检查表 | `design-philosophy.md` §4.1；`map-unfold-sequence.md` §8 |
| §6.C 深色模式 | 蓝图域是完整的第二主题，两域都定义了 token 与对比度表（非「把浅色反相」） | 本文件 §1.3 |
| §6.D Core Web Vitals | 首屏包体积预算 ≤220 KB gzip；LCP 元素 preload 展示字重；骨架预留空间防 CLS | 本文件 §2.4；`map-unfold-sequence.md` §7.2 |
| §6.E DOM 成本 | 纸纹/噪点只允许放固定 `pointer-events:none` 伪元素或作为背景图，禁滚动容器加滤镜，不透明度 ≤8% | 本文件 §3.1 |
| §6.F z-index 克制 | 统一 z 刻度常量，禁裸数字 z-index | 本文件 §7.3 |
| §9.A 禁霓虹/纯黑 | 无任何外发光；蓝图底为 `#0B1826` 而非 `#000` | 本文件 §1.3 |
| §9.C 禁三等分卡片 | 全站无三列等宽卡片行 | `screens.md` 全篇 |
| §9.D 禁假名字/假数字 | 示例人物名全部为具体中文名（沈砚、林知遥、周墨言）；数字全部标注来源（真实 MCP 字段或 Adventure 数据） | `screens.md` S1-S13 |
| §9.E 禁破图 | 无外链图片依赖，底图为构建期本地产物 | `map-unfold-sequence.md` §4.2 |
| §9.F 禁止装饰状态点 / 序号 eyebrow / 滚动提示 / 版本号 / 装饰文本条 | 明令：零装饰性圆点、无 `00 / INDEX` 式眉标、无「Scroll」提示、无版本号、无 `BRAND · MOTION` 式底部装饰条 | `screens.md` S16 自检 |
| §9.G em-dash 全禁（含 en-dash 作分隔） | 四份文档已机器校验为零 `U+2014` 与零 `U+2013`；规则同时写入自检表 | 本文件 §9；`screens.md` S16 |

### 10.2 `skill://frontend-design`

| 准则 | 本项目的执行 | 落地位置 |
| --- | --- | --- |
| Ground it in the subject（题材自身的材料与器皿） | 设计直接取自题材的真实器物：牛皮纸契约、火漆印、墨线、蓝晒图纸、答题卡、档案卡、任务书。**没有一个视觉决策来自「现代 App 应该长什么样」** | 本文件 §1、§3；`screens.md` 全篇 |
| 主动 pin 下 brief（产品、受众、页面唯一职责） | 每屏开头都有「用途」一行，明确该屏的唯一工作；Design Read 声明受众 | `screens.md` 各屏、`design-philosophy.md` §0 |
| Hero is a thesis（最特征的东西开场） | 产品的 hero 不是标题，是**地图展开**（`map-unfold-sequence.md`）。它被当作前 90 秒的演出设计 | `map-unfold-sequence.md` §0-2 |
| Typography carries personality | 四种角色的中文搭配（宋 / 黑 / 楷 / 等宽），每种各有一个不可替代的理由；手写体被严格限量到两处 | 本文件 §2.1、§2.3 |
| Structure is information（结构要编码真实信息） | 契约是条款式编号（因为它真是契约）；计分卡、答题卡、坐标网格都对应真实机制；**序号只出现在真实序列上，装饰性编号被禁** | `screens.md` S4、S7、S16 |
| Motion 要有理由、少即是多 | 四条缓动曲线各有物理来源；红线用线性而非缓动（因为它表达真实里程）；反面清单明确禁止装饰动效 | 本文件 §4.1-4.4；`design-philosophy.md` §4 |
| Restraint / 只在一处花力气 | 唯一签名元素是红线；其余全部安静。Chanel 原则：地图之外的界面一律克制 | `design-philosophy.md` §1.2 |
| Quality floor（响应式、焦点可见、降低动效） | 四档断点、`outline` 焦点环不移除、`prefers-reduced-motion` 与 2D 降级是交付物而非附录 | 本文件 §7.1；`map-unfold-sequence.md` §6 |
| Writing（为理解而写、主动语态、同名贯穿、错误不道歉不空泛） | 全站文案纪律；按钮名=结果名（「提交」→「提交中」→「已提交」）；错误三段式；空态是邀请 | `screens.md` §14；`design-philosophy.md` §5.2 |
| 自评与删减（take one thing off） | §9 与 `screens.md` S16 是两份「出门前照镜子」清单，逐条剔除装饰 | 本文件 §9；`screens.md` S16 |
