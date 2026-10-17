# Agent 系统架构 —— 生成流水线

> 归属：Agent 构建层 · 文档 2/4
> 前置阅读：`methodology.md`（本文反复引用其模板/模式/公理 ID）
> 用途：给出**可直接实现的模块划分、输入输出 schema、算法选择、失败对策**。工程师读完本节应能逐模块开工。

---

## 1. 全流程拓扑

```
                           ┌──────────────────────────────────────────────┐
  用户参数 ──► S0 参数理解 ─┤ AdventureSpec（规范化意图）                    │
                           └───────────────┬──────────────────────────────┘
                                           ▼
                           ┌──────────────────────────────────────────────┐
                           │ S1 赛制选择  FormatTemplate（查 methodology §1.7）│
                           └───────────────┬──────────────────────────────┘
                                           ▼
   MCP ────► S2 点位筛选 ◄─────────────────┘  AnchorCandidate[]
   (query_content / query_rank /          │
    query_ticket / query_restaurant)      ▼
                           ┌──────────────────────────────────────────────┐
                           │ S3 动线规划  RouteGraph（公理 A2 约束求解）    │
                           └───────────────┬──────────────────────────────┘
                                           ▼
                           ┌──────────────────────────────────────────────┐
                           │ S4 任务实例化 PointTask[]（谱系配曲 §5 矩阵）  │
                           └───────────────┬──────────────────────────────┘
                                           ▼
                           ┌──────────────────────────────────────────────┐
                           │ S5 叙事编织  AdventureDraft（骨架+槽位）       │
                           └───────────────┬──────────────────────────────┘
                                           ▼
                           ┌──────────────────────────────────────────────┐
                           │ S6 质量校验器  Verdict → 通过/重生/降级        │
                           └───────────────┬──────────────────────────────┘
                                    失败 ◄─┴─► 通过
                                     │           │
                                     ▼           ▼
                           回退到 S2/S3/S4/S5   人审台（§7）→ 发布
```

**关键设计决策：为什么是分阶段而非"一次生成"**

| 方案 | 优点 | 致命缺陷 | 结论 |
|---|---|---|---|
| A. 单次 LLM 调用产出完整探险 | 实现最快、叙事最连贯 | ①无从注入硬约束（公理无法在 token 流内求解）②失败后无法定位原因，只能整体重试（成本 O(全量)）③无法并发优化动线 | 仅用于 Demo 兜底 |
| B. 纯规则/模板引擎 | 100% 满足 A2/A4 | 无法产出世界观、谜面、桥接句（A3 必然不过） | 不可行 |
| **C. 分阶段：符号求解器管约束，LLM 管语义** | 约束可证明、失败可定位、重试成本局部化 | 需要定义清晰的阶段接口 | **采用** |

**C 的实证依据**：PolisSH 的策划成本分布本身就是分阶段的——"百分之七八十的工作都在**剧情逻辑部分**"（澎湃），说明叙事是瓶颈、其余是可模板化工作；而"正式落地前一周几乎每天开会""推出前在社团内部组织'内测'"说明**校验是独立于生成的阶段**。本架构把 PolisSH 的隐性流程显式化。

**并发时的共享契约**：`AdventureSpec`（S0 输出）是唯一不可变的输入契约；`AdventureDraft`（S5 输出）是唯一可变的产物契约。任何模块只读写这两个对象及其中间产物（`AnchorCandidate[]`、`RouteGraph`、`PointTask[]`），接口定义见各节。

---

## 2. S0 参数理解（Intent Normalization）

### 输入
- 结构化参数（前端表单，PRD §5.1.1）：`theme`、`duration`、`transport`
- 自由文本（自定义主题，如"近代建筑"）、或社区货架上选定的模板

### 输出

```ts
type AdventureSpec = {
  spec_id: string;
  city: { name: string; lat: number; lng: number };   // MVP 固定 "上海"
  theme: {
    raw: string;                       // 用户原话
    resolved: ThemeTag[];              // 归一到受控词表
    custom_keywords: string[];         // 未命中词表的自定义词（用于 S2 检索）
  };
  duration: { budget_min: number; slot: 'half_day'|'full_day' };
  transport: ('walk'|'bus'|'metro'|'bike')[];
  group: { size: number; has_children: boolean; accessibility: 'none'|'wheelchair' };
  start_point?: { lat: number; lng: number; name: string };
  constraints: {
    max_ticket_price: number;          // MVP: 0（PRD 不接入付费景点）
    must_include: string[];            // 用户指定必去
    must_exclude: string[];            // 用户排除（忌口/已去过）
    language: 'zh-CN';
  };
};

type ThemeTag =
  | 'history_humanity'   // 历史人文
  | 'finance_urban'      // 金融都市
  | 'red_trail'          // 红色足迹
  | 'city_life'          // 城市烟火
  | 'architecture'       // 近代建筑
  | 'nature'             // 园林/公园
  | 'food'               // 美食餐饮
  | 'nightlife';         // 夜间经济
```

### 所用模型 / 算法
- `resolved` 映射：**规则优先**（关键词精确匹配受控词表），未命中用**小型分类模型**（≤7B，本地部署，`temperature=0`，输出 JSON schema 约束）。
- **不用大模型做日期/时长推算**：`budget_min` 由表单直接给出（半日 = 180，全天 = 480）。

### 与 MCP 的交互
无（S0 不调 MCP，避免生成延迟被网络开销污染）。

### 失败模式与对策

| 失败 | 检测 | 对策 |
|---|---|---|
| 自定义主题无法归一（如"赛博朋克"） | `resolved=∅` 且 `custom_keywords` 长度 <1 | 反问用户 1 次（UI 给 3 个候选释义）；仍无 → 降级为 `theme=history_humanity` 并明示 |
| 参数自相矛盾（步行为唯一交通 + 全天 + 无障碍） | `budget_min > walkable_max(spec)` | 在 S1 前给出**可行性提示**并建议拆分（不做静默裁剪） |
| 起终点冲突（`start_point` 在 `must_exclude`） | 集合求交非空 | 报错要求用户修正 |

**`walkable_max` 计算**：`profile` 速度 × budget × 0.7（不含停留）→ 步行可覆盖直线距离上限。轮椅 profile 见 methodology §A2。

---

## 3. S1 赛制选择（Format Selection）

### 输入 / 输出
输入 `AdventureSpec` + 可选"货架模板"（社区已发布活动的 `FormatTemplate`）。输出：

```ts
type FormatDecision = {
  template: FormatTemplate;            // methodology §1 中的一条
  params: Record<string, unknown>;     // 该模板 params 的实参化
  rationale: string;                   // 供人审台阅读
  rejected: { template_id: string; reason: string }[];
};
```

### 算法
**纯查表 + 参数实参化，不调 LLM**。决策表即 `methodology.md` §1.7；参数实参化规则：

```
point_count        ← clamp(round(budget_min / (avg_walk_min + avg_dwell_min)), template.min, template.max)
per_point_dwell    ← group.has_children ? ×1.5 : group.accessibility=='wheelchair' ? ×1.3 : ×1
total_time_budget  ← budget_min
transport_allowed  ← spec.transport ∩ ['walk','bus','metro']
cutoff_offset_min  ← budget_min  (仅 T4)
```

`avg_walk_min`、`avg_dwell_min` 取该城市近 30 日已完成探险的**实测中位数**（冷启动期用默认值：12 / 8）。

### 与 MCP 的交互
`query_rank`（`chartType=景点`，`themelabel=必打卡|小众冷门`）：当 `theme=custom` 时用来判断该主题是否有足够的 POI 支撑，不足则回退到 `history_humanity` 并给用户提示。**这是唯一在 S1 调用 MCP 的场景，属于"可行性预检"**。

### 失败模式与对策

| 失败 | 对策 |
|---|---|
| 多个模板并列最优（如 T1 与 T4 在亲子场景同分） | 按 `template_id` 字典序取首个（确定性，避免同输入不同输出）；把另一条写入 `rejected` 供人工换用 |
| `point_count` 下界高于可筛出的点位数 | 提前在 S2 失败前回退：S1 输出 `feasibility_risk` 标记，S2 用宽松阈值重试一次 |

---

## 4. S2 点位筛选（MCP Data Anchoring）

### 输入 / 输出

```ts
type AnchorCandidate = {
  poi_id: number;                      // 携程 poiid
  name: string;
  lat: number; lng: number;            // 若 MCP 未给，用地理编码补齐（见下）
  district: string;                    // districtName
  poi_type: number;                    // 3=景点 2=餐厅 50=酒店
  citation: Citation[];                // 该点位为何入选的结构化证据
  material: MaterialBundle;            // 素材（见 content-grounding.md）
  has_ticket: boolean;
  ticket_price?: number;               // query_ticket
  open_hours?: string;                 // query_content 正文抽取
  is_public_area: boolean;             // A4.1
  roleplay_capable: boolean;           // M6 前置标记
  rank_hits: RankHit[];                // query_rank 命中
  score: number;                       // 综合分
};
type Citation = {
  source: 'query_content' | 'query_rank' | 'query_ticket' | 'query_restaurant' | 'manual';
  ref: string;                         // noteId / 榜单名 / poiid
  field: string;                       // 被引用的字段
  excerpt: string;                     // ≤120 字原文片段
};
```

### 检索策略（这是本模块的核心，不是"调个接口"）

**三路并行召回 → 融合排序**

```python
def recall(spec: AdventureSpec) -> list[AnchorCandidate]:
    routes = []

    # 路由 1：主题路 —— 用 query_content 的 region + scenarios/keyword 模式
    # 实证：MCP 实测报告确认 "单 query / city+scenarios / region+keyword" 均有效，
    #      且"场景词（自驾）命中精准，返回的是自驾攻略而非泛泛游记"
    for kw in spec.theme.custom_keywords or THEME_KEYWORDS[spec.theme.resolved]:
        routes.append(query_content(
            city=spec.city.name,
            region=REGION_HINT.get(spec.theme.resolved),   # 如 history→"外滩,衡复"
            keyword=kw,
            size=10,
        ))

    # 路由 2：榜单路 —— query_rank 给出"公认值得去"的 POI 白名单
    for label in RANK_LABELS[spec.theme.resolved]:          # 必打卡 / 小众冷门 / 园林 …
        routes.append(query_rank(city=spec.city.name,
                                 chartType="景点", themelabel=label, size=20))

    # 路由 3：门票路 —— query_ticket 用于补 has_ticket / price，并发现"免费景区"
    routes.append(query_ticket(cityName=spec.city.name, tag=TAG_HINT.get(spec.theme.resolved)))

    return fuse(routes)
```

**路由 1 的 query 构造规则**（由实测反推）
- 外滩实测：`query="外滩夜景美食"` 返回 10 条但"内容偏美食"；改用 `query="外滩 万国建筑 街景 citywalk 打卡点"` 后"**街景机位、建筑特写明显增多**"（`docs/bund-orienteering-design.md` §2.1）。
- **结论：query 必须是"地名 + 主题词 + 内容形态词"三元组**。内容形态词表：`街景 / 机位 / 打卡点 / citywalk / 特写 / 建筑细节 / 拍照`。
- `region` 参数用于收窄到**已确认有用的片区**（外滩、衡复、新天地、愚园路、苏州河沿岸），避免全域泛搜导致的噪音。

**融合排序（`fuse`）**

```python
def fuse(routes) -> list[AnchorCandidate]:
    cands = {}
    for notes in routes:
        for note in notes:
            for poi in note.poiList:                     # poiList 是 MCP 的结构化关联 POI
                c = cands.setdefault(poi.poiid, new_candidate(poi))
                c.citation.append(Citation(
                    source='query_content', ref=note.articleId,
                    field='poiList', excerpt=trim(note.content[:120])))
                c.material.absorb(note)                  # 图片/正文并入素材包
    for c in cands.values():
        c.score = w1*norm(len(c.citation))               # 证据密度
                + w2*c.rank_hits_max                        # 榜单强度
                + w3*material_quality(c.material)           # 素材质量（content-grounding §4）
                + w4*theme_fit(c, spec.theme)               # 主题契合（embedding 余弦）
                - w5*(c.has_ticket and c.ticket_price > spec.constraints.max_ticket_price)
    return sorted(cands.values(), key=lambda c: -c.score)
```

**权重默认值**：`w1=0.25, w2=0.20, w3=0.30, w4=0.20, w5=1.0`（`w5` 是惩罚项，量纲不同所以给大）。**素材质量权重最高**，直接对应本项目的真实瓶颈（`content-grounding.md` 已证明素材是主要约束）。

**地理编码补齐**：`query_content` 的 `poiList` 只给 `poiid/poiName/poiType/districtId/districtName`，**不含经纬度**（本次实测确认）。补齐策略：
1. 优先用携程 POI 深链中的 `poiId` 反查内部 POI 底表（若产品侧已有）；
2. 否则用城市地名库（自建，`data/` 下维护）做名称匹配；
3. 仍失败 → 该点位置入 `pending_geocode` 队列，**不进入动线求解**（宁可少一个点，不可用错坐标——A2 会在错误坐标上"通过"校验，产生假阳性）。

### 失败模式与对策

| 失败 | 检测 | 对策 |
|---|---|---|
| 召回点位 < `point_count.min` | `len(cands) < 5` | 依次：放宽 `max_ticket_price` → 扩 `region` 到全市 → 降低 `score` 阈值 → 换主题（回到 S1）。每次放宽都记录在 `rationale` |
| 素材全为低质（图文不相关） | `material_quality(mean) < 0.35` | 触发 `content-grounding.md` §6 的降级链；M2/M3 模式不可用，任务实例化限定为 {M1, M4, M5, M7} |
| `query_content` 返回"查询无结果"（纯文本，非结构化错误） | 响应非 JSON | 重试 1 次（换 keyword）；再失败则该路由作废，继续其他路由（**不整局失败**） |
| 点位跨度过大（>15 km） | 候选点间最大距离 | 按 `districtName` 做**聚类**，取最大的一个簇作为探险范围，其余存档备用户下次 |

---

## 5. S3 动线规划（Axiom-Constrained Solver）

### 输入 / 输出

```ts
type RouteGraph = {
  zones: Zone[];                     // 若赛制为 T2/T6；T1/T3 只有 1 个 zone
  ordered_points: OrderedPoint[];    // 全局顺序（含跨 zone 转移）
  metrics: {
    total_walk_min: number;
    total_dwell_min: number;
    total_transfer_min: number;
    max_leg_walk_min: number;        // 用于 A2.1
    per_zone_totals: Record<string, number>;
  };
  solver_trace: string[];            // 供人审与调试
};
type Zone = {
  zone_id: string;
  center: { lat: number; lng: number };   // 地铁站/枢纽
  entry_transfer_min: number;
  points: OrderedPoint[];
};
type OrderedPoint = { seq: number; poi_id: number; lat: number; lng: number; dwell_min: number; };
```

### 算法（分三层，各有明确职责）

**层 1：路网距离矩阵**
- 不使用直线距离。调用地图路径规划 API（高德/腾讯）批量算 `walking` 矩阵，缓存 24h。
- 维度：候选点 ≤ 30 × 30 = 900 条，单次批量请求可覆盖。
- **退化路径**：API 不可用时用 Haversine × 1.25（街道迂曲系数）替代，并在 `solver_trace` 标注 `[DEGRADED]`，同时把 A2 的判据阈值收紧 20% 以补偿误差。

**层 2：分区（仅 T2/T6）**
- T2：以地铁站为 `zone.center`，用 k-means（`k=zone_count`，种子 = 得分最高的 N 个站点）划分候选点；**约束每个 zone 至少 `points_per_zone` 个点**，否则合并最近 zone 并减少 `zone_count`。
- T6：`hub` 由 `query_rank` + 商业类点位密度选出（商户越多越适合作枢纽，对应 §T6 的"48 个商业类点标"）。

**层 3：区内排序（TSP-with-constraints）**

```python
def order_zone(points, zone, spec) -> list[OrderedPoint]:
    # 目标：最小化总步行时间；硬约束：A2.1 每条腿 ≤40min；A2.2 区域总耗时 ≤60min
    n = len(points)
    if n <= 10:
        # 精确求解（Held-Karp，O(2^n·n^2)，n=10 约 10^5 状态，毫秒级）
        best = held_karp(points, start=zone.center,
                         leg_constraint=lambda t: t <= 40,
                         total_constraint=lambda T: T <= 60)
    else:
        # 启发式：最近邻构造 + 2-opt 局部搜索
        best = two_opt(nearest_neighbor(points, start=zone.center), spec)
    return best
```

**为什么 n≤10 用精确解**：区内点数上限 8（methodology T1），`zone.points_per_zone=6`（T2）。规模小到精确解廉价，而启发式会引入"看起来对但差 30 秒越过 40 分钟边界"的随机失败——在硬约束场景里，确定性比速度重要。

**层 4：全局串接（T1/T3 的 zone_count=1 退化情形）**
- T1（线性）：直接对全局点集求解带约束 TSP。
- T2（DAG，区域自由）：先 zone 内排序，再对 zone 排序（zone 间 TSP，节点数 = zone_count ≤ 5，精确解）。
- T3（自由顺序）：**不排序**，但必须输出**连通性证明**——对任意两个点位，存在一条总时长 ≤ budget 的遍历路径（否则玩家可能无法拿到 `min_points_required` 个点）。
- T6（枢纽-辐条）：每个 spoke 独立成链，spoke 顺序自由。

### 与 MCP 的交互
- `query_train` / `query_bus` / `query_flight`：用于计算**到达起点**的时间预算（"抵达日动线"）。跨城用户 → 起点的 `start_point` 建议由交通到达站决定。
- `car_rental`：仅当隐藏终点 >15 km 且步行为唯一交通时触发建议（不强制）。

### 失败模式与对策

| 失败 | 检测 | 对策 |
|---|---|---|
| A2 无可行解（点数太多 / 点太散） | 求解器返回 `INFEASIBLE` | ① 丢弃得分最低的点（每次 1 个）重解；② 若丢到 `point_count.min` 仍不可行 → 缩小地理簇（S2 聚类，取更小的簇）；③ 仍失败 → 允许把 40min 放宽到 45min 并标记 `[RELAXED]` 交人审 |
| 单条腿 >40min 但无替代 | 约束违反计数 >0 | **不要**静默放行：拆分为两个 zone，中间插入一段公共交通（`transport_allowed` 含 metro 时天然合法） |
| 路网 API 限流 | HTTP 429 | 指数退避（1s/2s/4s，最多 3 次）→ 降级到 Haversine |
| 区域总数 < 需要的 zone_count | 聚类结果 | 与 S2 的 `districtName` 聚类结果求交；不足则回退 T1（把"区域解锁"降级为"顺序链式"），并在 `rationale` 说明降级原因 |

---

## 6. S4 任务实例化（Pattern Casting）

### 输入 / 输出

```ts
type PointTask = {
  poi_id: number;
  pattern_id: string;                  // methodology §2 的 M1–M8
  difficulty: 1|2|3|4|5;
  clue: {
    text: string;                      // 谜面（不含点位名 —— 见下"不点名"规则）
    copy_slots: Record<string, string>; // 按 copy_structure 填出的槽位
    media?: { ref: string; kind: 'photo'|'icon' };  // 引用素材包中的具体图片
  };
  question: { text: string; answer_format: string };
  answer: {
    canonical: string;
    accepted: string[];                // 同义/变体
    normalizer: string;                // methodology §2 M1 的 normalize()
  };
  hints: [string, string, string, string];  // 三级提示 + 最终提示（PRD §5.1.3）
  verifiability: Verifiability;
  feature_citations: Citation[];       // 该答案来自素材的哪些硬特征
  anti_search_probe: { web: bool; ugc: bool; street: bool };
};
```

### 生成流程（每点位）

```
1) 特征清单构建 —— 从 MaterialBundle 抽取硬特征（content-grounding.md §4 的 VLM 流水线产出）
   features = material.hard_features     # [{type:'text'|'color'|'count'|'shape'|'camera'|'number', value, bbox, confidence}]

2) 模式选择 —— 查 methodology §5 配伍矩阵 → 候选模式集
   再按 §2.9 素材矩阵过滤（features 满足吗？）
   再按难度曲线约束过滤（不得连续 3 个 L4+）

3) 模式内填槽 —— 用模式专属 prompt（见下）
4) 答案规范化 —— 生成 canonical + accepted 变体（LLM 生成变体，人工抽检）
5) 抗检索探针 —— A1.2 三通道（methodology §3 A1）
6) 难度自评 —— LLM 给 1–5，与期望梯度比对，偏离 >1 则重生成
```

### 为什么"模板槽位填充"而非"LLM 自由发挥"

| 维度 | 自由发挥 | 槽位填充 | 结论 |
|---|---|---|---|
| 可判定性 | 答案格式随机，无法设 `answer_format` | 格式由模式强制 | 槽位胜 |
| 提示分层 | 三级提示易同义反复 | 提示层级由模式定义（方向→特征→逼近→答案） | 槽位胜 |
| 抗检索 | LLM 倾向引用常识（=可检索） | 强制答案来自 `features`（现场特征） | 槽位胜 |
| 修辞质量 | 更高 | 受限但已足够 | 自由发挥胜 |

**折中**：`clue.text` 的**外层修辞**由 LLM 在槽位值确定后二次润色（"故事化包裹"），槽位值本身不得被润色改写。校验器对槽位值做 `normalized_match` 复查。

### 硬规则（写进 S4 的 prompt 与校验器，两条都是实证得来的）

1. **"不点名"规则**：线索只描述画面/实体特征，**不得出现点位名称或其同义词**。实证原文（外滩记录）："线索只描述画面特征，**不点名建筑**——玩家必须到了现场比对才能确认。" 校验：`leak_check(clue.text, poi.name) == False`（含别名词表 + 子串匹配）。
2. **"不打扰"规则**：M4 的 `interaction_target` 不得是工作人员（PolisSH 第五季温馨提示【2】）。校验：`target.role != 'staff'`。

### 与 MCP 的交互
- `query_content`：仅在需要**事实锚定**（M5 知识问答）时二次检索，取正文中可引用的句子。
- `query_restaurant`：当点位为非餐饮 POI 但动线上有餐饮 POI 时，用于生成"补给点"轻任务（打卡 + 人均消费提示）。
- `query_ticket`：M6 的前置——确认该场馆当前确实提供体验服务且票价在预算内。

### 失败模式与对策

| 失败 | 检测 | 对策 |
|---|---|---|
| 硬特征不足（某点位 features < 2） | `len(features) < pattern.min_feature_count` | 换模式（M1→M5→M7）；仍不足 → 该点位改为"叙事点"（无题，只推进剧情），点数从 TSP 中扣除并补一个新点 |
| 答案泄漏点位名 | `leak_check` 命中 | 局部重生成 `clue.text`（只重写含泄漏的句子，`temperature=0.4`） |
| 答案可被检索 | A1.2 探针 ≥2 通道命中 | 换特征（同点位通常 ≥3 个硬特征）→ 换模式 → 换点位（三级降级） |
| 难度自评偏离 | `abs(actual - expected) > 1` | 重生成 1 次；仍偏离 → 接受但标记，交人审台调整 |
| 三级提示语义重复 | 提示两两 embedding 相似度 >0.9 | 重生成提示（低温） |

---

## 7. S5 叙事编织（Narrative Weaving）

### 输入 / 输出

```ts
type AdventureDraft = {
  draft_id: string;
  spec: AdventureSpec;
  format: FormatDecision;
  route: RouteGraph;
  points: PointTask[];
  narrative: {
    skeleton: NarrativeSkeleton;         // methodology §4
    title: string;
    subtitle: string;
    prologue: { text: string; media?: string };
    per_point_story: Record<poi_id, string>;   // 150–250 字（A3.1）
    bridges: Record<'a→b', string>;            // 相邻点位过渡句（A3.3）
    finale: { text: string; mechanism: string; answer_spec: {...} };
  };
  worldview_lexicon: string[];           // ≥12 词（A3.2 校验用）
  material_index: Record<poi_id, string[]>;// 素材归属（不随题目下发，供人审）
  generation_meta: { model: string; tokens: number; latency_ms: number; revisions: number };
};
```

### 生成顺序（顺序有讲究）

```
1) 选骨架（N1–N6）—— 按 theme + format 查表
2) 生成世界观 premises + lexicon     ← 一次性，全局
3) 生成 title / prologue
4) 逐点位生成 story                  ← 并行，每个点位独立，上下文 = {premise, lexicon, poi 史料, 素材正文}
5) 生成相邻 bridges                  ← 串行/成对，需要两段 story 的上下文
6) 生成 finale.mechanism             ← **在 4 之后**，需要知道各点位答案的公共维度
7) 二次润色 clue.text（承接 S4）      ← 沉浸式包裹，不改槽位值
```

**为什么 finale 放在最后**：terminology 依据 PolisSH 的实际结构——终局是"**综合你得到的所有线索**，解出最终终点的位置"（任务书 #FINAL）。终局机制必须由**已生成的答案集合**倒推（数字/方位/首字），不能在答案未定时预设。

**为什么 story 并行而 bridge 串行**：并行 story 无共享上下文（A3.1 只查字数与词表，可后验校验）；bridge 需要两侧文本，天然串行。这是**用最少约束换最大并发**。

### Escalation 机制（升级重试，由 S6 触发）

```python
def escalate(draft, failures) -> AdventureDraft:
    # 按失败类型选择最小干预级别
    level1 = {  # 局部修补：只动失败点位
        "A3.1_story_length", "A3.2_lexicon", "difficulty_mismatch",
        "clue_leak", "hint_repetition",
    }
    level2 = {  # 模块重跑
        "A2_leg_too_long": lambda: rerun_S3(keep_points=True),
        "A1_2_searchable": lambda: rerun_S4(switch_pattern=True),
    }
    level3 = {  # 上游重跑
        "A2_infeasible": lambda: rerun_S2_before_S3(),
        "material_insufficient": lambda: rerun_S2(relax=True),
    }
    level4 = {  # 全局重来（代价最高，仅当 3 次级别 ≤3 仍失败）
        "worldview_coverage_low": lambda: rerun_S5(skeleton=next_skeleton()),
    }
    return apply_cheapest_failing_fix(failures, [level1, level2, level3, level4])
```

**预算**：单次探险生成的总尝试次数上限 **6**（含初始）。超限 → 输出"最佳草稿 + `UNRESOLVED` 列表"交人审台；**绝不静默发布**不满足公理的探险。

### 与 MCP 的交互
`query_content`（可选，叙事润色时补城市历史细节）；`query_rank`（生成"人气榜"文案时引用榜单名，为社区榜单提供衔接）。

### 失败模式与对策

| 失败 | 对策 |
|---|---|
| 世界观词表覆盖率 <60%（A3 DOWNGRADE） | 把词表注入 story/bridge 的 prompt 中作为**必须用词**（few-shot 强化），重生成一次 |
| 终局机制不可解（各答案无公共维度） | 换机制范式（methodology §4.4 的三类：数字拼合/方位拼合/身份拼合）；或插入 1 个"拼合点"点位专门提供维度 |
| 叙事与史实冲突 | 强制要求史实来自 `Citation`（`query_content` 正文或人工录入），prompt 中禁止模型自行补充历史事实；校验：story 中的年份/人名必须能在 citations 中找到 |
| 字数越界 | 局部截断/扩写（"扩写"用小模型补一句在地细节，须仍满足 citation 约束） |

---

## 8. S6 质量校验器

### 结构

```ts
type Verdict = {
  status: 'PASS' | 'DOWNGRADE' | 'REJECT';
  checks: CheckResult[];      // 逐公理 + 逐规则
  unresolved: string[];
  repair_plan?: RepairPlan;   // 交给 §7 的 escalate
};
type CheckResult = {
  rule_id: string;            // "A1.1" | "A2.1" | "R.leak" | "R.answer_format" …
  status: 'PASS'|'DOWNGRADE'|'REJECT';
  target: string;             // poi_id / zone_id / draft_id
  evidence: Record<string, unknown>;
  message: string;
  cost_to_fix: 'local'|'module'|'upstream'|'global';
};
```

### 校验清单（全部可执行）

| rule_id | 内容 | 实现 | 失败等级 |
|---|---|---|---|
| `A1.1` | 现场可观测 | `poi.landmark_feature` 存在且 `answer` 可追溯到 `features` | REJECT |
| `A1.2` | 抗检索 | 三通道探针（methodology §3 A1 代码） | ≥2 命中 REJECT；1 命中 DOWNGRADE |
| `A2.1` | 单腿 ≤40min | 路网矩阵（S3 产物） | REJECT |
| `A2.2` | 区域 ≤60min | 求和 | REJECT |
| `A2.3` | 区域间距离 | `max_zone_transfer_min` | DOWNGRADE |
| `A3.1` | 故事 150–250 字 | 中文字符计数 | REJECT |
| `A3.2` | 线索-故事耦合 | 词表交集 | REJECT |
| `A3.3` | 叙事桥接 | LLM-as-judge（见 `evaluation.md` §3.2）+ 长度下限 8 字 | REJECT |
| `A4.1` | 公共区域 | `poi.is_public_area` | REJECT |
| `A4.2` | 零打扰 | `interaction_target.role != 'staff'` | REJECT |
| `A4.3` | 开放时间/照明 | 时间窗区间比较 | REJECT |
| `R.leak` | 线索不含点名 | `leak_check` | REJECT |
| `R.format` | `answer_format` 与 `normalizer` 一致 | 正则校验（如"4位，汉字"→ `^[\u4e00-\u9fa5]{4}$`） | REJECT |
| `R.hint_depth` | 三级提示递进 | embedding 相似度 <0.9 且长度递增 | DOWNGRADE |
| `R.diversity` | 无重复模式/答案 | 同探险内 `pattern_id` 不得连续 3 次相同；`answer` 不得重复 | DOWNGRADE |
| `R.cost` | 生成成本 | `tokens` / `latency_ms` 预算 | 仅告警 |

### 自检（本模块必须带一个可运行的自检）

```python
def _self_check():
    # methodology 的 normalize() 与 answer_format 的一致性
    assert normalize("SHANGHAI") == "shanghai"
    assert normalize("上海 ") == "上海"
    assert re.fullmatch(FORMAT_RE["4位，汉字"], "金色山峦") is None   # 5 字，应不匹配
    assert re.fullmatch(FORMAT_RE["4位，汉字"], "金色山峦"[:4]) is not None
    # A2 边界：恰好 40min 应通过，40.1 应拒绝
    assert walk_minutes(3000) <= 40 + 1e-6
    assert walk_minutes(3100) > 40
    # 泄漏检测
    assert leak_check("红砖拱门墙上的大字", "红砖拱门网红墙") is True
    print("S6 self-check OK")
```

---

## 9. 人审闭环（AI 初稿 + 人工校准）

PRD §5.3 与 one-paper 均要求"谜题采用**AI初稿+人工调研优化**的模式保障可玩性"。本节给出可运行的运营工作流。

### 角色与队列

```ts
type ReviewTask = {
  review_id: string;
  draft: AdventureDraft;
  verdict: Verdict;                    // S6 结果
  priority: 'P0'|'P1'|'P2';            // P0=公理 UNRESOLVED；P1=DOWNGRADE；P2=常规抽检
  reviewer?: string;
  actions: ReviewAction[];
};
type ReviewAction =
  | { kind: 'accept' }
  | { kind: 'edit_clue'; poi_id: number; new_text: string; note: string }
  | { kind: 'edit_answer'; poi_id: number; canonical: string; note: string }
  | { kind: 'swap_pattern'; poi_id: number; pattern_id: string }
  | { kind: 'drop_point'; poi_id: number }
  | { kind: 'add_manual_material'; poi_id: number; material: MaterialBundle }  // 现场补拍
  | { kind: 'rerun'; from_stage: 'S2'|'S3'|'S4'|'S5' };
```

### 优先级规则（与 S6 的 `cost_to_fix` 对齐）

| 优先级 | 触发条件 | SLA | 处置 |
|---|---|---|---|
| P0 | `verdict.unresolved` 非空，或 A1.1/A4.x REJECT | 发布前必过 | 人工必须介入；不允许自动发布 |
| P1 | A2.3 / A1.2 DOWNGRADE / 难度偏离 | 24h | 抽检 50%，不合格则改 |
| P2 | PASS 且 `R.diversity` 等仅告警 | 上线后 7 日 | 抽检 10% |

### 人工工作台必须提供的三项能力（来自 PolisSH 的流程反推）

1. **素材并排视图**：左侧素材原图 + 硬特征标注框，右侧 AI 生成的谜面/答案。依据——外滩记录的做法正是"逐张打开 `bund-images/` 里的关键图，保留能提供**可验证细节**的画面"。
2. **现场核验入口**：一键跳转地图/街景，人工确认答案仍在（应对时限性变化——PolisSH 的"浦电路站更名"事件即素材失效的实例）。
3. **一键改题并回灌**：人工修正的 `{谜面, 答案}` 对被写入**经验库**（见 `evaluation.md` §5 迭代回路），供后续同类点位 few-shot 复用。

### 与其它文档的接口
- 工作台的 UI 规格 → `design/experience/screens.md`
- 审核队列的数据实体 → `design/architecture/data-model.md`（`ReviewTask` 应作为 Adventure 的同级实体）
- 人工修正物的回流 → `evaluation.md` §5

---

## 10. 端到端时序（一次生成的完整调用序列）

```
用户提交参数
  S0: LLM(小模型) 归一        ~0.3s
  S1: 查表 + query_rank 预检   ~1.0s   [MCP: query_rank]
  S2: 3 路并行召回             ~3–6s   [MCP: query_content ×k, query_rank, query_ticket]
      VLM 素材打分 (并行)       ~4s     [见 content-grounding §4]
      地理编码 + 融合排序       ~0.5s
  S3: 路网矩阵                 ~1–2s   [地图 API]
      k-means + Held-Karp      ~0.1s
  S4: 逐点位任务生成 (并行)     ~6–10s  [LLM]
      A1.2 探针 (并行)          ~2s     [MCP: query_content 反查]
  S5: 叙事编织                 ~8–15s  [LLM: prologue + N×story + N×bridge + finale]
  S6: 校验                     ~1s     + 可能触发 escalate（每次 +5–15s）
  ────────────────────────────────────
  合计（首轮通过）             ~25–45s
  合计（含 1 次升级重试）       ~40–60s
```

**与 PRD 的非功能冲突**：PRD §6.1 要求"路线生成响应 ≤15 秒"。本流水线的诚实评估是**首轮 25–45 秒**。三条对策（按优先级）：
1. **流式呈现**：S3 完成即先返回"路线概览 + 首个点位"（PRD §5.1.1 本来也只要展示首个点位名称与大致区域），叙事内容在用户步行到第一个点位前（≥3 分钟）后台补齐——**用充分的用户旅程时间换取感知延迟**。
2. **缓存复用**：同 `(city, theme, format, duration)` 组合的路线骨架缓存 6h，热点组合命中率预期 >60%（社区榜单天然复用同一路线——PRD"路线存档复用机制"）。
3. **并行化 S2/S4 的 MCP 调用**（已在时序中体现）。

**不做的取舍**：不为了达标而砍掉 VLM 素材筛选或 A1.2 探针——这两个环节直接决定质量，砍掉后"谜题合规率 100%"（PRD §6.2）不再可保证。

---

## 11. 模块清单（工程师开工对照表）

| 模块 | 文件建议 | 依赖 | 可独立测试 |
|---|---|---|---|
| S0 参数理解 | `agent/s0_intent.ts` | 小模型推理服务 | ✅ 输入参数→AdventureSpec 快照 |
| S1 赛制选择 | `agent/s1_format.ts` | `methodology` 常量表 | ✅ 纯函数 |
| S2 点位筛选 | `agent/s2_recall.ts` + `s2_fuse.ts` | MCP client、VLM 服务、地名库 | ✅ MCP 可 mock |
| S3 动线规划 | `agent/s3_route.ts` | 地图 API | ✅ 可注入假距离矩阵 |
| S4 任务实例化 | `agent/s4_task.ts` | LLM、素材库 | ✅ 快照测试 |
| S5 叙事编织 | `agent/s5_narrative.ts` | LLM | ✅ 快照测试 |
| S6 校验器 | `agent/s6_validate.ts` | 全部上游产物 | ✅ 自检函数（§8） |
| MCP 客户端 | `agent/mcp_client.ts` | `https://u.ctrip.com/faas/mcp` | ✅ 含 `查询无结果` 处理 |

**统一约定**
- 所有 LLM 调用使用 **JSON schema 约束输出**（structured output），拒绝自由文本解析。
- 所有 MCP 调用带 `查询无结果` 文本响应分支（实测：无结果时返回纯文本而非结构化错误）。
- `content` 字段内嵌 `<poi>` 标签（每个含几百字节 base64），**消费前必须剥离**（实测：10 条笔记因此膨胀到 36 KB）。剥离正则：`/<poi[^>]*>(.*?)<\/poi>/gs → '$1'`，同时从 `poiList` 取结构化点位（避免二次解析 HTML）。
