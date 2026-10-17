# 方法论库 —— 城市定向活动的经验蒸馏

> 归属：Agent 构建层 · 文档 1/4
> 用途：把调研材料中的**真实案例**转成 Agent 可直接调用的结构化设计模式库。本文不是综述，是**知识基座（knowledge base）**：每个条目都给出可执行 schema、来源实证、以及校验判据。
> 素材来源：`docs/research/urban-orienteering.p1/p2/p3.md`、`docs/bund-orienteering-design.md`、`data/PolisSH-fudan-5/任务书.md`、`docs/prd.md`

---

## 0. 总览：三层知识结构

Agent 生成一条探险（Adventure）时，在三个正交维度上做选择，本文分别给出其候选集：

```
赛制模板族（FormatTemplate）  ← 决定"这一局怎么开始、怎么结束、怎么判胜负"
      ×
任务模式谱系（TaskPattern）    ← 决定"每个点位让玩家干什么"
      ×
质量公理（Axiom）              ← 硬约束，所有组合必须满足，不满足即打回
      ↘
      活动叙事结构（NarrativeSkeleton）  ← 把上面三者缝合成一个"故事"
```

**为什么这样切分**：PolisSH 的策划成本结构给出了直接证据——"百分之七八十的工作都在剧情逻辑部分"（澎湃《城市定向社：前进的信心，来自这座城》）。也就是说，赛制与任务是**可复用模板**（PolisSH 五季共用"四基础区域+一隐藏区域"骨架），而叙事是**一次性创作**。方法论库因此把可复用的部分穷举成表，把不可复用的部分（叙事）降级为"骨架 + 槽位"，交由 LLM 填充（见 `agent-architecture.md` §5）。

**参数记号约定**：所有 schema 用 TypeScript 记法。字段名 snake_case。`?` 表示可选。所有距离单位米，时间单位分钟，除非显式标注。

---

## 1. 赛制模板族（FormatTemplate）

### 1.0 公共 schema

```ts
type FormatTemplate = {
  template_id: string;              // 稳定标识，形如 "fmt.sequential_chain"
  display_name: string;             // 中文名
  source_cases: SourceCase[];       // 实证锚点（必须有）
  topology: Topology;               // 点位的解锁依赖拓扑
  params: FormatParams;             // 形式化参数（见各模板）
  scoring: ScoringRule;             // 计分/完赛判定
  eligibility: Eligibility;         // 适用人群、场景
  ctm_hooks: CtripHook[];           // 与携程生态的挂载点
  failure_modes: string[];          // 该赛制特有的失败模式（供校验器用）
};
type Topology = 'linear' | 'dag' | 'free_order' | 'hub_spoke' | 'board_cycle';
type CtripHook = {
  mcp_tool: string;                 // query_ticket / query_hotel / ...
  hook_point: string;               // 挂载在生命周期的哪一步
  transform: string;                // 玩什么生意
};
```

---

### T1 `fmt.sequential_chain` —— 顺序链式

**来源实证**
- IOF 竞赛规则把"按特定顺序到访检查点"列为一类赛制（IOF Competition Rules 2024 §1.5，顺序固定 vs 顺序自由）。
- 2013 上海规程原文：队伍须"按地图及任务书提示**依次**穿越所有点标"，且"同一参赛队的队员需五人集体到达每个点标并打指卡、签章、领取任务书"。
- 2024 中国坐标上海站四要素之一"速度决胜——完成所有点标任务，以全程耗时排定最终名次"。

**形式化参数**

```yaml
topology: linear
params:
  point_count: { min: 5, max: 8 }        # 中国坐标每条线路 6–8+ 个点标；呼和浩特每线 5 个
  total_time_budget_min: 120             # 半日游
  per_point_dwell_min: { min: 5, max: 15 }
  transport_allowed: [walk, bus, metro]  # 南昌/呼和浩特：仅限市内公共交通，禁用出租/网约/自驾
  unlock_dependency: strict               # 前一点未验证通过，后一点坐标不外发
  hint_levels: 3                          # 见 PRD §5.1.3 三级提示
scoring:
  mode: time_then_quality                 # 2013 上海规程"用时少、任务完成好者为胜"
  tie_breaker: [elapsed_time, correct_task_count, bonus_score]
eligibility:
  group_size: [2, 5]
  age: [12, 65]
  scenario: [半日, 一日, 首次体验]
```

**适用人群/场景**：首次接触城市定向的用户、来沪游客（"跟着赛事来旅游"）、需要强节奏感的社交局。顺序锁定带来的**信息缺口**是产品卖点（PRD"全程路线隐藏，仅展示首个解锁点位"）。

**携程生态挂载点**

| mcp_tool | hook_point | transform |
|---|---|---|
| `query_ticket` | 点位筛选阶段 | 过滤 `has_ticket=true` 或票价 > 0 的点位（MVP 不接入付费景点） |
| `query_bus` / `query_train` / `query_flight` | 探险前/后 | "抵达日"动线：赛前夜宿 + 赛后返程 |
| `query_restaurant` | 每 2–3 个点位之间 | 插入补给点，人均消费锚定 |
| `query_hotel` | 全天线路的中段 | 中段休息 + 属地酒店推荐 |

**特有失败模式**
- 单点卡死导致全链阻塞 → 必须有"跳关券/兜底提示"，见 §3 A1 的降级规则。
- 顺序锁定与地理动线冲突（严格顺序 ≠ 最短路）→ 在 §3 A2 求解时把顺序作为硬约束进 TSP。

---

### T2 `fmt.zone_unlock` —— 区域解锁 + 隐藏终点

**来源实证**
- PolisSH 全系列主创团队"通常设置**四个基础区域 + 一个隐藏区域**"（澎湃）；第五季任务书实物确认该结构：`启程（地铁站解谜定 ABCD）→ A1-6/B1-6/C1-6/D1-6 → LOCA-D → 隐藏区域 X → X1-6 → PASSWORD → KEY → TUNNEL → FINAL`（`data/PolisSH-fudan-5/任务书.md`）。
- "**不设置 NPC**，玩家自由度很高，各个区域的解锁**没有时间和顺序限制**，快慢自定"（澎湃）。
- 双终点：公开终点（人人可领纪念品）+ 隐藏终点（PolisSH2 需乘泰公线轮渡至北外滩找到"初代"）——"这是一场所有人都能玩的游戏"。
- 特殊机制：PZA–PZD 四道区域间 Puzzle，"至少解出 2 道解锁后续的必要线索"（任务书 #任务说明）；"部分题目如 X、FINAL 等需解出前置题目才会解锁"。

**形式化参数**

```yaml
topology: dag
params:
  zone_count: 4                            # 4 基础区域
  points_per_zone: 6                       # 每区域 6 题
  hidden_zone_count: 1                     # X 区域
  inter_zone_puzzles: 4                    # PZA-D
  inter_zone_min_solved: 2                 # 至少解出 2 道
  zone_unlock_order: free                  # 区域间无顺序约束
  intra_zone_order: strict                 # 区域内题目顺序 = 从地铁站出发的解题顺序
  entry_gate: puzzle                       # "启程"：先解出区域对应的地铁站
  linkage: { loc: 4, password: 7, key: …, tunnel: … }   # 跨区域线索拼合
  public_finish: true
  hidden_finish: true
scoring:
  mode: clear_not_ranked                   # 只要活动结束前到达公开终点即可领纪念品
  hidden_finish_reward: 完赛纪念 + 剧情解锁
eligibility:
  group_size: [1, 4]                       # "单人出击或组成小队"
  age: [14, 40]
  scenario: [半日, 一日, 剧情向, 硬核解谜]
```

**为什么这个模板是本项目的核心**：它是**唯一同时满足**①人人可玩（弱排名、公开终点兜底）②高沉浸（隐藏终点 + FINAL 仪式感）③可规模化（2200 人报名截停，单场 5000 万步）三重目标的赛制。PRD 中"多区域线索合并、最终隐藏终点玩法"属 Could-have，但本模板给出了其**已验证的完整实现**，应上调优先级。

**携程生态挂载点**

| mcp_tool | hook_point | transform |
|---|---|---|
| `query_train`/`query_bus` | "启程"地铁/交通站解谜 | 把真实末班车时刻、站名变更做成谜面（PolisSH2 Puzzle B 即用"同名两站最晚末班时间"） |
| `car_rental` | 隐藏终点（远程） | 若隐藏终点在 15 km 外，提供租车单程 |
| `query_ticket` | 隐藏终点常为付费场馆 | 隐藏终点门票即转化点 |
| `query_rank` | 区域选择 | 用榜单（必打卡/小众冷门）决定哪个区域是"隐藏"的 |

**特有失败模式**
- 破解链断裂：LOC 拼合条件过严 → 玩家 4 区域全做完仍解不出 X。校验器须做**可达性证明**：任意 ≥⌈zone_count/2⌉ 个区域完成即存在解。
- 单区域失败拖垮全局 → 强制"每区域独立可完成"（区域内不依赖其他区域的答案）。

---

### T3 `fmt.score_rogaine` —— 积分制 / Rogaine

**来源实证**
- British Orienteering 官方入门页："score 类同样对新手友好——你自己选择在限定时间内到访哪些检查点。"
- 伦敦 South London Orienteers 的 Street-O 完整参数："检查点通常最多约 30 个、每个点标带分值（距离越远分值越高）、在 **60 分钟限时**内争取最高总分、**超时每秒扣分**；不要求跑满 60 分钟。"
- 2026 Salomon Gravel 成都站（中国变体）："解锁首个固定积分点后，其余 15 个积分点可自由选择串联，至少打卡 6 个积分点并在 2 小时内返回终点方为完赛；各点分值不同，另有'慢打卡点'完成指定任务获得额外积分。"

**形式化参数**

```yaml
topology: free_order
params:
  point_pool: { min: 12, max: 30 }
  mandatory_first: true            # 首个固定点（Gravel 模式）
  min_points_required: 6
  time_limit_min: 60               # Street-O 60 min；Gravel 120 min
  point_values: monotone_distance  # 距离越远分值越高
  slow_points: { enabled: true, bonus: +N }   # "慢打卡点"：完成指定任务换额外积分
scoring:
  mode: max_score
  formula: "score = Σ(point_value) − penalty(overrun)"
  penalty: "per_second_after_limit"
eligibility:
  group_size: [1, 5]
  age: [16, 60]
  scenario: [半日, 竞技向, 复玩]
```

**适用人群/场景**：复玩率最高的赛制（路线自选→每次不一样）；适合作为社区"日榜/周榜"的默认赛制（`design/community/` 的榜单需要可比分数）。

**携程生态挂载点**：积分点分值可与**商户权益**挂钩——`query_restaurant` 命中的高分点 = 高转化点；`query_hotel` 的"过夜加分"把半日赛制拉长成一日。

**特有失败模式**
- 分值-距离曲线失衡 → 玩家全部涌向同一个点。校验器须检验**边际收益**：任何两点的 `value/walk_time` 比值 ≤ 1.5。
- 超时惩罚过重导致放弃 → 惩罚须软化为"最后 10 分钟内每分钟扣 1/20 总分"。

---

### T4 `fmt.cutoff_finish` —— 关门完赛制

**来源实证**
- 2024 南昌规程原文："在比赛规定的时间内（比赛当日 14:00 之前）完成全部打卡任务的队伍为**完成比赛**"，所有完赛者获完赛奖牌与证书。
- 虹口"虚拟+"亲子赛（`design` 引用自上海市人民政府网）最完整的规则文本：先签到（上午 10:00–10:30）→ 设关门时间（上午 13:00）→ "所有点标任务完成后到达终点方可获得完赛奖牌"。
- 2023 南昌规程口径："本赛事无强烈竞赛性质，重在参与，放松心态，享受乐趣。"

**形式化参数**

```yaml
topology: linear                # 通常与顺序链式叠加
params:
  checkin_window_min: 30        # 签到窗口
  cutoff_offset_min: 180        # 关门 = 签到后 N 分钟
  must_complete_all: true
  ranking: none
scoring:
  mode: binary_completion
  reward: [奖牌, 证书, 纪念品]
eligibility:
  group_size: [2, 5]
  age: [6, 60]                  # 虹口亲子允许 6 岁
  scenario: [亲子, 企业团建, 低压力, 首次体验]
```

**适用人群/场景**：亲子（虹口赛 6–60 岁跨度）、企业团建、写字楼场景。**这是携程商品化最友好的赛制**——完赛即发券（`query_hotel`/`query_ticket` 权益），无需排行榜基础设施。

**特有失败模式**：无排名→缺少复玩动机。对策：在关门制外层叠加社区成就系统（见 `design/community/`），而非改动赛制。

---

### T5 `fmt.board_game` —— 步数游戏化 / 技能卡

**来源实证**
- 复旦家园"技能飞行棋"（2025-10-19，邯郸校区）完整机制：签到 → 抽起始点位 → 按手册完成挑战 → 完成点**抽取步数卡与技能卡** → 按步数在手册盖章前进 → 环行一圈回集合点 → 统计成绩发奖。
- 技能卡实例（8 张，官方公布）：静如止水（步数减 1）、飞沙走石（步数加 1）、传统美德（把步数分给下一组）、安然无恙、东山再起（再抽一次效果卡）、欧气冲天（与 NPC 掷骰子赢了多抽一次步数卡）、力拔山兮（任务增益）、举鼎绝膑（任务减益）。
- 规模：10 个任务点位；第一名 1 小时多完成，最慢 3 小时多（该队抽到"运气加持"体验了全部点位）。
- 历史上同社还有"大富翁"变体："城市地图开 20 个点位，可造房子、收租金、抽任务卡"。

**形式化参数**

```yaml
topology: board_cycle
params:
  point_count: 10
  start_assignment: random       # 抽取起始点位
  advancement: steps_cards       # 步数卡决定前进格子数
  skill_cards:
    enabled: true
    deck_size: 8
    effects: [step_minus, step_plus, transfer_steps, immunity, redraw, dice_gamble, task_buff, task_debuff]
  loop: true                     # 环行一圈回到起点
scoring:
  mode: completion_time
  side_effects: random
eligibility:
  group_size: [3, 6]
  age: [10, 30]
  scenario: [校园, 团建, 轻量, 高娱乐性]
```

**适用人群/场景**：校园、年轻团队、低门槛娱乐局。**与携程挂载最弱**，宜作为社区 UGC 玩法的可选皮肤。

**特有失败模式**：随机性伤害公平感（"最慢的队伍因为抽到增益卡多玩了一倍时间"）。对策：随机效果只作用于**体验广度**，不作用于**胜负**（把 ranked 与 board_game 互斥）。

---

### T6 `fmt.dag_hub` —— 枢纽-辐条（Hub & Spoke）

**来源实证**（本项目新增，但由实证推得，非凭空）
- 广州户外运动节"城际穿梭"：两条线路，越秀线打卡 5 个越秀海丝史迹点、天河线沿"广州新中轴线"——**区域中心 + 辐射式取点**。
- 上海职工城市定向赛徐汇场：6 条线路把"13 个红色文化点"串联，39 支队伍 / 195 名职工。
- 环外滩·苏河湾夜间定向赛：两条线路**从天后宫出发、终至外滩中央广场**，串联多个地标——起终点分离但各自枢纽化。

**形式化参数**

```yaml
topology: hub_spoke
params:
  hub_count: 1                   # 主枢纽（起点）
  spokes_per_hub: { min: 3, max: 6 }
  return_to_hub: false           # 起终点分离（外滩夜赛模式）
  spoke_order: free
scoring:
  mode: variant              # 可叠加 T1（耗时）或 T3（积分）
eligibility:
  group_size: [2, 5]
  scenario: [商圈引流, 夜间经济, 亲子]
```

**为什么需要这个模板**：它是**商业转化率最高**的结构——所有玩家从同一个枢纽出发，枢纽即为携程可售卖的场景（酒店大堂、商场中庭、景区入口），辐射点即商户。上海 2025 赛事"48 个商业类点标参与、联合近 70 家商家推出《坐标优惠秘籍》"即此结构的产物。

---

### 1.7 赛制模板 × 场景选择表（Agent 的 `S1 赛制选择` 直接查此表）

| 场景输入 | 首选 | 备选 | 禁用理由 |
|---|---|---|---|
| 首次体验 / 游客 | T1 顺序链式 | T4 关门完赛 | T3 积分制需规划能力，新手挫败 |
| 剧情向 / 硬核 | T2 区域解锁 | — | 其他赛制缺"终极谜题"骨架 |
| 亲子 | T4 关门完赛 | T6 枢纽-辐条 | T3 竞技性、T5 随机性对儿童不友好 |
| 复玩 / 榜单 | T3 积分制 | T1 | T4 无排名不可比 |
| 商圈引流 / B 端 | T6 枢纽-辐条 | T1 | T2 区域分散不利集中消费 |
| 校园 / 轻娱乐 | T5 步数游戏化 | T6 | T3 需城市规模 |
| 无障碍 / 轮椅 | T4 关门完赛（加长预算） | — | 见 §2 M8 |

---

## 2. 任务模式谱系（TaskPattern）

> **存储枚举映射**：本文的 `pattern_id`（`task.observation` 等）是谱系学名；系统唯一存储规范名是 `Task.mode` 七枚举（`../architecture/data-model.md` §3）：M1→`observe`、M2→`photo_replicate`、M3→`text_complete`、M4→`social`、M5→`quiz`、M6→`experience`、M7→`gamified`。M8 为正交无障碍修饰，不占枚举位。

### 2.0 公共 schema

```ts
type TaskPattern = {
  pattern_id: string;               // "task.observation"
  definition: string;               // 一句话定义
  source_cases: SourceCase[];       // 实证
  media_deps: MaterialRequirement;  // 输入依赖：需要什么素材/点位数
  verifiability: Verifiability;     // 可验证性判定方式
  difficulty_ladder: DifficultyLevel[];  // 难度梯度 L1–L5
  copy_structure: CopyStructure;    // 引导文案结构（Agent 填槽模板）
};
type MaterialRequirement = {
  needs_photo: boolean;
  needs_ocr: boolean;               // 画面中须有可 OCR 的文字
  needs_geo: boolean;
  min_photo_mp: number;             // 最低像素（百万）
  min_feature_count: number;        // 至少可提取几个硬特征
};
type Verifiability = {
  method: 'exact_match' | 'normalized_match' | 'numeric_tolerance'
        | 'set_match' | 'photo_human' | 'photo_vlm' | 'attestation';
  normalizer?: string;              // 归一化规则（去空格/全角/大小写）
  answer_format: string;            // 如 "4位，汉字"（PolisSH 风格）
  anti_search: 'hard' | 'soft';     // 抗网络检索强度
};
```

---

### M1 `task.observation` —— 实景观察解谜

**定义**：答案是一个**只有站在现场才能读取的物理细节**（铭牌文字、雕塑造型、颜色组合、数量）。

**来源实证**
- PolisSH 第五季 A1：从寺庙西南角出发走向"以数字为名称的广场"，问"介绍牌中组成它们的金属废料有什么特征"。
- PolisSH 第五季 A6："那个来自星星的孩子在行人的休憩点画了一幅画，他会如何命名它呢。"——谜面指向路旁展示自闭症儿童画作的长椅，答案为"金色山峦"（复旦新闻文化网）。
- PolisSH 第五季 B4："有一块草皮的颜色和其他的格格不入，因为这里是？"
- PolisSH 第五季 D1："红色德式小楼，其文物保护标志的对面白墙上的乐器即为答案。"
- 外滩《建筑密码》CP2：红砖拱门墙面大字"上海 / ANG HAI"——`SHANGHAI` 少字母（`docs/bund-orienteering-design.md` 图 1 右下）。

**输入依赖**：`needs_photo=true, needs_ocr=true, min_photo_mp≥4, min_feature_count≥2`。**这是对素材质量要求最高的模式**——一张低分辨率或构图模糊的图无法支撑出题。

**可验证性判定**：`normalized_match` + `answer_format`。归一化规则（沿用 PolisSH 明示口径："所有答案均不区分大小写，且须略去空格或标点符号"）：
```
normalize(s) = s.trim().toLowerCase()
  .replace(/[\s\u3000]/g,'')
  .replace(/[，。、,.!！?？'"''""（）()【】\[\]]/g,'')
  .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0)-0xFEE0)); // 全角→半角
```

**难度梯度**

| 级 | 特征 | 例 |
|---|---|---|
| L1 | 单一显式文字，直接抄 | D1 墙上的乐器名 |
| L2 | 需在多个候选间辨别 | B4 颜色不同的草皮 |
| L3 | 需计数 / 组合（"出现最多的符号是什么？出现了几次？"——A5） | A5 |
| L4 | 需跨介质比对（倒影、镜像、尺寸与内容不一致——"有些字的尺寸和它的内容并不一致" B5） | B5 / A4 |
| L5 | 需先完成另一道题才能定位 | X1-6 |

**引导文案结构**（Agent 填槽模板）
```
[定位锚点] 从 {landmark_A} 出发，{direction} 走向 {landmark_B}
[注意力聚焦] {有/没有}人注意到 {abnormal_cue}
[问题] {what_to_read} 即为答案
[格式] 答案格式：{answer_format}
```
> 实证：PolisSH 每题标题后的方括号即答案格式声明（"2位，汉字" / "3位，字母+数字" / "8位，汉字"），**这是本模式的必填槽位**——它把开放式观察收束成可判定的输入。

---

### M2 `task.photo_replica` —— 机位复刻摄影

**定义**：给出参考画面（或画面描述），要求玩家到现场找到同一机位并复刻。

**来源实证**
- 复旦"技能飞行棋"点位任务："东区黑匣子门口（**复刻指定照片**）"、"日晷（复刻梗图姿势拍照）"。
- 外滩《建筑密码》CP3："四根巨柱托着一段刻进石头的往事，街对面的斑马线是最好的取景器"→ 复刻"人站斑马线、巨柱楼为背景"机位照（`docs/bund-orienteering-design.md`）。
- 外滩《建筑密码》加分题 1："找到能让东方明珠'倒过来'的镜面/反射面，拍同款倒影照"——灵感来自 `note03_3.jpg` 的镜面倒影图。
- 粤港澳大湾区青年城市定向赛：到打卡点用**水印相机**完成拍摄任务。
- 攻略笔记正文天然提供机位：`query_content` 实测返回的正文含"📍1. 万国建筑群十字路口…✔📸 站在马路对面拍全貌更赞哦"、"📍3. 和平饭店门口…复古旋转门"（本次实测返回）。

**输入依赖**：`needs_photo=true, needs_geo=true`；参考图需**可辨认拍摄方位**（透视/参照物）。`method='photo_vlm'` 时另需一张原图作为参考答案。

**可验证性判定**：三档
1. `photo_human`（MVP 默认）：提交照片 → 人工/众包审核。判据 = 画面中同时出现 {特征物 A} 与 {特征物 B}。
2. `photo_vlm`（自动化目标）：VLM 以"参考答案图 + 判据文本"为 rubric 打分，阈值 ≥0.7 判通过。
3. `attestation`（降级）：仅验证 GPS + 时间戳在水印照片内（粤港澳模式），不判画面。

**难度梯度**：L1 = 现场有明显指示牌提示机位；L3 = 需自行推断方位（如"镜面倒影"）；L5 = 需特定时刻（"19:00 前后同一机位各拍一张"——外滩加分题 2）。

**引导文案结构**
```
[画面特征] 线索只描述画面特征，**不点名建筑**
[机位提示] {取景器/参照物暗示}
[判据] 照片需同时可见：{feature_A} + {feature_B}
[加分] {time_condition} 条件下额外 +N 分
```
> 实证原则（外滩记录明确写出）："线索只描述画面特征，**不点名建筑**——玩家必须到了现场比对才能确认。"

---

### M3 `task.text_completion` —— 文字补全

**定义**：现场存在一处**残缺/错位/被遮挡的文字**，玩家补全它。

**来源实证**
- 外滩《建筑密码》CP2：拱门里藏着半句英文，"墙上两个大字少了一笔"→ 补全 `SHANGHAI`（`note03_1.jpg` 右下实拍：墙面大字"上海 / ANG HAI"，即 SHANGHAI 缺 S、H、I 三字母）。
- PolisSH B3："远远望见道路右侧有一幢白色建筑，其上**第一个单词**即为所求。"（答案格式"6位，字母"）
- PolisSH B6：给出一个艺术化英文字母图案（近似 `HORSE`），"其所在的地标建筑即为所求"（7位，字母）。
- PolisSH D6：黑底红框标牌"????"补全。

**输入依赖**：`needs_photo=true, needs_ocr=true, min_photo_mp≥2`；要求画面中的文字**可被 OCR 稳定识别**或在人工审核中可读。**OCR 置信度 <0.85 的素材不得用于本模式**（见 `content-grounding.md` §5 矩阵）。

**可验证性判定**：`exact_match`（字母级）或 `normalized_match`；`anti_search='hard'`（残缺文字在搜索引擎中不可查）。

**难度梯度**：L1 缺 1 字母；L3 缺 3 字母 / 需推断语种；L5 需先纠正透视（照片中文字被倾斜）。

**引导文案结构**
```
[位置] {拱门/标牌} 里藏着半句 {language}，
[异常提示] 墙上 {N} 个字少了一笔 / 有几个字被遮住了
[任务] 补全 ___
[格式] 答案格式：{N}位，{字母|汉字}
```

---

### M4 `task.social_interaction` —— 社交 / 人文互动

**定义**：必须与现场的**真人**发生一次真实互动才能取得答案或线索。

**来源实证**
- PolisSH："在人民公园相亲角找到指定告示并**拨打上面电话**，才能从 NPC 处获得下一条线索。"
- PolisSH："在徐汇区延庆路菜店听一段上海话录音（如茄子读作'落苏'），**模仿上海话与摊主聊天**，买到录音中的蔬菜即完成任务。"
- 全面注意：PolisSH 第五季任务书明确"**不要询问场所工作人员，不要打扰正常工作秩序**"——社交任务的对象是**普通市民/自然发生的互动**，不是工作人员。这条约束必须写进 Agent 硬规则。

**输入依赖**：`needs_geo=true`；需 `poiType ∈ {市场、公园、社区商圈}`；**禁止**在 `poiType=3`（景区）大规模使用（会打扰工作人员）。

**可验证性判定**：`attestation` — 玩家自证（录音/照片/交易凭证）+ 人工抽检。**不得**设计成只有"听说"就能蒙对的题。

**难度梯度**：L1 拍照打卡式合影；L3 需完成一次交易（买菜）；L5 需完成一次对话并复述细节。

**引导文案结构**
```
[场景] 在 {地点} 你听到了/看到了 {cue}
[互动要求] 找到 {interaction_target}，完成 {action}
[凭证] 提交 {evidence}
[合规] 请勿打扰场所工作人员；保持公共秩序
```

**特有失败模式**：隐私与合规。规则：不得要求拍摄陌生人正面；不得索取个人信息；互动须为**已存在的公共行为**（相亲角告示、菜店摊主）。校验器把这三条作为**硬拒规则**。

---

### M5 `task.knowledge_qa` —— 在地锚定知识问答

**定义**：知识问答，但**答案必须能由现场实物佐证**（否则退化为"考记忆"，违反 PRD §5.1.3"禁止使用冷门历史知识、无法现场验证的内容作为答案"）。

**来源实证**
- 中国科大："每到一个地点先看到一张抗战重大历史事件海报，**阅读后方可继续该点活动**"——知识**在场**给出。
- 复旦"技能飞行棋"：北区食堂二楼"复旦学科知识连线题"。
- 南大：奥运知识问答。
- 中国坐标：在上海造币博物馆"欣赏赛事纪念币"、在东方明珠 0 米大厅的上海城市历史发展陈列馆"看城市变迁"。

**输入依赖**：`needs_photo=false`；需要点位**本身的说明牌/展陈**作为知识来源。依赖 `query_content` 的正文（"营业时间、人均消费、地铁口、逐店点评、行程 Tips 全在正文里"——MCP 实测报告）做**事实锚定**。

**可验证性判定**：`normalized_match`；**硬约束**：题面必须包含"现场哪里能看到这个事实"的指引（否则校验器拒绝）。

**难度梯度**：L1 读牌即答；L3 需综合两块牌子；L5 需跨点位知识关联（中国科大的"间谍"干扰元素）。

**引导文案结构**
```
[知识载体] {展陈/海报/说明牌} 上写着 {fact}
[问题] {question}
[验证] 答案可在 {on_site_source} 核对
```

---

### M6 `task.professional_roleplay` —— 职业 / 行业体验

**定义**：扮演一个在地职业角色完成一次微任务。

**来源实证**（2025 中国坐标上海站官方公布的 9 个实例，全部可溯源）
在上海造币博物馆欣赏赛事纪念币 / 在上海京剧院穿戏服感受京剧文化 / 在东方明珠陈列馆亲历城市变迁 / 在上海交响音乐厅尝试乐器弹奏 / 在昆虫博物馆制作标本 / 在长风公园体验水上桨板 / 在西餐厅制作汉堡 / 在徐汇区消防救援站穿消防服模拟灭火 / 在中国邮政营业部模拟运送快递。

其余：2025 畅游上海杨浦赛区——互联宝地"沉浸式'网购'"、复旦经世书局"化身'物流规划师'推演路径"、抖音基地"直播带货"。

**输入依赖**：`poiType` 决定可行性；**必须**该点位提供实体服务/场馆。这类点位常为付费场馆 → 与 `has_ticket=false` 冲突 → **需要在筛选阶段单独标记 `roleplay_capable=true`**（数据模型需扩展字段）。

**可验证性判定**：`attestation`（成果物照片，如制作的标本、寄出的快递单号）。快递单号可走 `exact_match`。

**难度梯度**：L1 换装合影；L3 完成一次微生产；L5 完成一次带判断的推演（物流路径规划）。

**携程挂载**：这是**转化率最高的任务模式**——场馆门票（`query_ticket`）、餐厅（`query_restaurant`）天然是 M6 的载体。

**引导文案结构**
```
[角色] 你将成为 {role}
[地点] 在 {venue}
[任务] {micro_task}
[凭证] 提交 {artifact}
```

---

### M7 `task.gamified_mechanic` —— 游戏化机制

**定义**：任务本身是纯机制（抽卡、掷骰、交易），不依赖现场实体。

**来源实证**：复旦"技能飞行棋"8 张技能卡（§T5）；大富翁变体"可造房子、收租金、抽任务卡"。

**输入依赖**：无（`needs_photo=false`）。**这是素材最匮乏时的兜底模式**（见 `content-grounding.md` §6）。

**可验证性判定**：`attestation`（系统内状态）+ `exact_match`（组合题）。

**引导文案结构**：由赛制模板给出，不由点位给出。

---

### M8 `task.accessibility_variant` —— 公益 / 无障碍变体

**来源实证**
- 复旦城定 × TECC"**轮椅定向**"：规划适配轮椅通行的路线。
- "健康主理人"定向活动：普及医学知识。
- 筹备途经多个革命文化场馆的"**红色定向**"。
- 中国坐标 2025：首次设**全女性队伍**，取消"每队至少包含一名异性"的要求。
- 1960 年代起源之一的**夜间**形态：Street-O 依托酒吧、在路灯下进行；上海"环外滩·苏河湾城市**夜间**定向赛"（2025-09）。

**输入依赖**：`needs_geo=true` + 无障碍属性（`wheelchair_accessible`，需数据模型扩展）。

**可验证性判定**：同主模式，但**动线公理参数放宽**（见 §3 A2 的 accessibility profile）。

**引导文案结构**：在标准结构前加一句"本路线全程 {wheelchair_accessible|夜间照明} …"。

---

### 2.9 任务模式 × 素材质量要求矩阵（速查，详见 `content-grounding.md` §5）

| 模式 | 照片必需 | OCR 必需 | 最低像素 | 最低硬特征数 | 抗检索强度 | 可自动判定 |
|---|---|---|---|---|---|---|
| M1 实景观察 | ✅ | ✅ | 4 MP | 2 | hard | ✅ normalized_match |
| M2 机位复刻 | ✅ | ❌ | 8 MP（参考图） | 3 | soft | ⚠️ VLM/人工 |
| M3 文字补全 | ✅ | ✅ | 2 MP | 1 | hard | ✅ exact_match |
| M4 社交互动 | ❌ | ❌ | — | — | hard | ❌ attestation |
| M5 知识问答 | ❌ | ⚠️ | — | — | hard | ✅ normalized_match |
| M6 职业体验 | ⚠️ | ❌ | — | — | soft | ❌ attestation |
| M7 游戏化 | ❌ | ❌ | — | — | — | ✅ 系统状态 |
| M8 无障碍 | ⚠️ | ⚠️ | — | — | — | 同主模式 |

---

## 3. 质量公理（硬约束）

> **性质声明**：公理是**校验器的输入**，不是给 LLM 的软提示。每条公理附带可执行判据；不满足即触发重生或降级（见 `agent-architecture.md` §6）。

### A1 可验证性公理（含"反云玩家"）

> **A1.1 现场可观测**：谜题的正确答案必须是在点位的**公共可达区域**内，以裸眼（可借助普通手机变焦）可观测的**物理实体属性**（文字、颜色、数量、形状、排列、声音）。
> **A1.2 抗网络检索（反云玩家）**：答案不得能通过搜索引擎 / 社交平台 / 街景地图**在不到场的情况下**获得。

**实证基础**：PolisSH 主创"在设计每题后会在**小红书、大众点评或街景地图**上摸排，尽量避开可被网络检索到的信息，确保答案只能实地获取"（澎湃《定向的游戏，不定型的城》）。第五季 D5 更直接利用了"**并不是大楼落成的年份**"这一反检索设计（红邮筒上的数字表示另外的含义）。

**可执行校验算法**

```python
def axiom_A1_verifiable(puzzle, poi, material) -> Verdict:
    # 1) 答案实体必须在场（结构化证据）
    if not poi.landmark_feature:                 return REJECT("A1.1 无地标特征")
    if material.feature_origin not in {"photo", "text_body", "manual"}:
                                                 return REJECT("A1.1 特征无来源")
    # 2) 答案不得是"冷门历史知识"（PRD §5.1.3 硬规则）
    if puzzle.answer_type == "historical_fact" and not puzzle.on_site_source:
                                                 return REJECT("A1.1 无现场佐证")

    # 3) 抗检索：三通道检索探针（可离线缓存 12h）
    probes = {
        "web":   search_engine(f'"{puzzle.answer}" {poi.name}'),
        "ugc":   query_content(query=f"{poi.name} {puzzle.answer_hint}", size=10),
        "street": streetview_lookup(poi.lat, poi.lng),   # 若可用
    }
    hit = sum(probe_contains(p, puzzle.answer) for p in probes.values())
    if hit >= 2:  return REJECT("A1.2 三通道中 ≥2 通道可查得答案")   # 反云玩家失败
    if hit == 1:  return DOWNGRADE("A1.2 弱抗检索：需人工复核")      # 降级而非拒绝
    return PASS
```

**注**：`query_content` 的 `poiList` 可用于**反向**定位检索热点——若某点位在 UGC 正文中被反复点名同一细节，则该细节**不适合**作谜底（太多人知道 = 可检索）。

**A1 的降级策略**（不允许整局失败）
1. 换答案特征（同一张图通常有 ≥3 个硬特征可选，外滩 `note03_2.jpg` 的诸圣堂即可给"砌法/尖拱长窗/双坡顶+钟塔"三选）。
2. 换任务模式（M1 → M3 文字补全，后者天然抗检索）。
3. 换点位。

---

### A2 动线公理

> **A2.1 区域内步行**：同一区域内，**相邻两个点位之间的步行距离 ≤ 40 分钟**。
> **A2.2 区域总耗时**：单区域（含进出该区域的交通）**≤ 60 分钟**。
> **A2.3 区域间距离**：区域之间不宜过远（落为参数 `max_zone_transfer_min`）。

**实证基础**：PolisSH2 明确的设计指标——"玩家在**每个区域耗时预期不超过 1 小时**，区域点与点之间距离**不超过 40 分钟步行**，区域之间距离也不宜过远"（澎湃）。PRD §6.2 另给出更严的验收口径："点位间距误差 ≤200 米，无明显绕路"。

**单位换算**（用于求解器）：以城市步行速度 4.5 km/h 计，40 min ≈ **3.0 km**；含过街等待取 **0.75 系数** → 有效直线距离上限约 **2.2 km**（Haversine）。求解器使用真实路网（见 `agent-architecture.md` §4）。

**可执行校验算法**

```python
WALK_SPEED_KMH = 4.5
CROSSING_FACTOR = 0.75          # 过街/等灯损耗

def walk_minutes(d_metres, profile="default") -> float:
    v = {"default": WALK_SPEED_KMH, "family": 3.6, "wheelchair": 3.2}[profile]
    return (d_metres / 1000 / v) * 60 / CROSSING_FACTOR

def axiom_A2_route(adventure, profile="default") -> Verdict:
    for zone in adventure.zones:
        # A2.1 相邻点位
        for a, b in pairwise(zone.ordered_points):
            t = walk_minutes(road_distance(a, b), profile)
            if t > 40: return REJECT(f"A2.1 {a.name}→{b.name} 步行 {t:.0f}min > 40")
        # A2.2 区域总耗时
        total = sum(walk_minutes(road_distance(a,b), profile)
                    for a,b in pairwise(zone.ordered_points)) \
                + sum(p.dwell_min for p in zone.points) \
                + zone.entry_transfer_min
        if total > 60: return REJECT(f"A2.2 区域 {zone.id} 总耗时 {total:.0f}min > 60")
    return PASS
```

**注**：`profile="family"` / `"wheelchair"` 时同步放宽 `dwell_min` 上限（亲子 ×1.5，轮椅 ×1.3），并在文案中如实告知预期时长（虹口亲子赛即明示上午场 10:00 签到、13:00 关门）。

---

### A3 叙事密度公理

> **A3.1 点位有故事**：每个点位绑定 150–250 字的在地背景叙述（PRD §7.2 规定 `introduction` 100–200 字，此处上浮至 150–250 以承载沉浸感）。
> **A3.2 线索-故事耦合**：谜题线索中的**认知框架**必须来自故事世界观（若故事是"时空穿越"，线索就应使用年代/信号语言），不得出现与世界观无关的通用提示。
> **A3.3 连续点位间的叙事桥接**：相邻两点的故事之间必须有显式过渡句（≥1 句），避免"景点串烧"。

**实证基础**：PolisSH 特别篇"百廿寻踪"以"**时空穿越**为世界观、以不同年代知名校友经历为主线"；第五季以"来自地下的通讯"（地下幸存者莱特的求救）为主线，全部题面通过"识别牌/权限等级/工作日志/铅盒密码"等世界观元素包装，最终收束于"找到光指引的方向"。外滩《建筑密码》则以"建筑密码"为题、以 19:00 亮灯作为叙事高潮（"时间设计上免费送一道'昼→夜'加分题"）。

**可执行校验算法**

```python
def axiom_A3_narrative(adventure) -> Verdict:
    for p in adventure.points:
        if not (150 <= len_cjk(p.story) <= 250):
            return REJECT(f"A3.1 {p.name} 故事 {len_cjk(p.story)} 字，越界")
        # A3.2 耦合：故事世界观词表 ∩ 线索词表 ≠ ∅
        if not (p.story.keywords & p.puzzle.clue.keywords):
            return REJECT(f"A3.2 {p.name} 线索与故事世界观无关")
    # A3.3 桥接
    for a, b in pairwise(adventure.ordered_points):
        if not bridge_sentence_exists(a.story, b.story):
            return REJECT(f"A3.3 {a.name}→{b.name} 缺叙事桥接")
    # 全局：同一词表覆盖率
    cover = corpus_keyword_coverage(adventure.stories, adventure.worldview.lexicon)
    if cover < 0.60: return DOWNGRADE(f"A3 世界观覆盖率 {cover:.0%} < 60%")
    return PASS
```

`corpus_keyword_coverage` = 世界观词表（如"识别牌、铅盒、通讯终端、权限等级、隧道、地表"）在全部故事文本中的词频覆盖比例。

---

### A4 公共可达性与安全公理（本项目新增，有实证支撑）

> **A4.1 公共区域**：所有点位的解题动作均发生在**公共开放区域**，不得要求进入非开放区域或危险行为。
> **A4.2 零打扰**：不得设计需要询问场所工作人员的任务。
> **A4.3 时间窗**：点位须在其开放时间内可达（含夜间照明要求）。

**实证基础**：PolisSH 第五季任务书"温馨提示"逐条原文——"【1】安全第一！…【2】…请保持秩序和安静，不要高声喧哗。**也不要询问场所工作人员，不要打扰正常工作秩序**。…【5】**所有的线索点都在公共区域，切勿尝试进入非开放区域以及其他危险行为**。"

**可执行校验算法**

```python
def axiom_A4_safety(adventure) -> Verdict:
    for p in adventure.points:
        if not p.is_public_area:            return REJECT(f"A4.1 {p.name} 非公共区域")
        if p.task_pattern == "task.social_interaction" and p.venue_has_staff_target:
                                            return REJECT(f"A4.2 {p.name} 要求打扰工作人员")
        if not (p.open_from <= adventure.visit_time_window.start
            and adventure.visit_time_window.end <= p.open_to):
                                            return REJECT(f"A4.3 {p.name} 超开放时间")
        if adventure.is_night and not p.lit: return REJECT(f"A4.3 {p.name} 夜间无照明")
    return PASS
```

---

## 4. 活动叙事结构（NarrativeSkeleton）

叙事骨架是本方法论库中**唯一不可穷举**的部分，因此采用"骨架 + 槽位"结构：骨架类型固定，槽位内容由 LLM 填充、由 A3 校验。

### 4.1 骨架类型

| 骨架 | 世界观装置 | 线索载体 | 终局形态 | 实证 |
|---|---|---|---|---|
| **N1 时空穿越** | 来自未来的通讯 / 时间线 | 分年代的人物、器物 | 找到"光的来源"/穿越出口 | PolisSH 特别篇"百廿寻踪"（不同年代校友）；第五季（地下幸存者莱特） |
| **N2 侦探/悬疑** | 案件卷宗 | 现场物证 | 指认真凶/还原真相 | 复旦传统城市定向"她杀"系列（民国疑案） |
| **N3 密码破译** | 密文 / 权限系统 | 数字、坐标、拼合码 | 打开铅盒 / 解出 FINAL | PolisSH 第五季 `PASSWORD (7位汉字) → KEY → TUNNEL → FINAL` |
| **N4 建筑考古** | 学术调查 | 建筑特征、门牌、年份 | 提交调查报告 | 外滩《建筑密码》 |
| **N5 文化寻根** | 城市记忆 | 方言、老物件、市井 | 找到"家的方向" | PolisSH 第五季"重踏故土，循迹明光"；延庆路菜店学上海话 |
| **N6 职场模拟** | 行业沉浸 | 行业动作、设备 | 完成一次交付 | 中国坐标 9 个职业体验点；杨浦"在线新经济"赛区 |

### 4.2 骨架的形式化

```ts
type NarrativeSkeleton = {
  skeleton_id: 'N1'|'N2'|'N3'|'N4'|'N5'|'N6';
  worldview: {
    premise: string;            // 一句话前提（"你收到一条来自地下的求救信息"）
    lexicon: string[];          // 世界观词表 ≥12 词（A3 校验用）
    stakes: string;             // 玩家为什么要在意
  };
  act_structure: Act[];         // 幕结构，与赛制拓扑对齐
  slot_bindings: SlotBinding[]; // 槽位 ← 点位/任务/素材的绑定规则
  finale: {
    form: 'reveal'|'artifact'|'location'|'choice';
    mechanism: string;          // 线索合并规则
  };
};
type Act = { id: string; purpose: string; points_slot: string; };
```

### 4.3 五幕结构与赛制的对应（以 T2 区域解锁为例）

| 幕 | 名称 | 对应赛制元素 | 实证（PolisSH V 任务书） |
|---|---|---|---|
| 序章 | 世界失序 | 玩家收到"异常信号" | "来自地下的通讯"——三条求救弹窗，状态栏时间 9:09 |
| 启程 | 入口谜题 | 定出区域坐标 | "用方形的 ID 识别牌作为母版线索，在墙上的浮雕上定位文明的印痕"→ 推出 ABCD 四个地铁站 |
| 展开 | 平行探索 | 4 区域 × 6 题 | 各区域题目，无顺序约束，"不必按 A-B-C-D 的顺序探索" |
| 转折 | 线索拼合 | LOC 拼合 + 区域间 Puzzle | LOCA-D 答题卡 + PZA-D（"至少解出 2 道解锁后续必要线索"） |
| 高潮 | 隐藏终点 | 隐藏区域 X + PASSWORD | "按来时的方式行走，才能够走向未来的方向" |
| 终局 | 抉择与出口 | FINAL + KEY + TUNNEL | "找到光指引的方向，做出你的选择" |

### 4.4 槽位绑定规则（Agent 的 `S5` 直接执行）

```yaml
slot_bindings:
  - slot: prologue.signal_source
    fill_from: [选定世界观, 城市史实]
    constraint: 不得虚构可被证伪的历史事实
  - slot: entry_gate.puzzle
    fill_from: task_pattern ∈ {M1, M3, M5}
    constraint: 答案必须是"地点名"，用于确定首个可去区域
  - slot: per_zone.story
    fill_from: 点位史料 + query_content 正文（事实锚定）
    constraint: A3.1 字数 150–250；A1.2 抗检索
  - slot: finale.mechanism
    fill_from: 各区域答案的公共维度（数字/颜色/方位/首字）
    constraint: "任意 ≥⌈zone_count/2⌉ 个区域完成即存在解"（可达性证明）
```

**FINAL 机制的三类实证范式**（可直接作模板）：
1. **数字拼合**：第五季 `D.six B.one a.Four d.threE = 一月二号`（字母-数字映射 → 日期）。
2. **方位拼合**："连接起散落于四周的点，能够找到线索散失的地方"。
3. **身份拼合**：PolisSH2 第二季的终局是"找到一个虚拟人物"。

---

## 5. 模板 × 模式 配伍矩阵

`Y` = 强推荐；`~` = 可用；`·` = 不建议（会稀释该赛制的核心体验）。

|  | M1 观察 | M2 复刻 | M3 补全 | M4 社交 | M5 知识 | M6 职业 | M7 游戏化 |
|---|---|---|---|---|---|---|---|
| **T1 顺序链式** | Y | Y | Y | ~ | Y | ~ | · |
| **T2 区域解锁** | Y | ~ | Y | Y | Y | · | ~ |
| **T3 积分制** | Y | Y | ~ | · | ~ | · | ~ |
| **T4 关门完赛** | ~ | Y | ~ | ~ | Y | Y | ~ |
| **T5 步数游戏化** | ~ | Y | · | ~ | ~ | · | Y |
| **T6 枢纽-辐条** | ~ | Y | ~ | ~ | ~ | Y | ~ |
| **M8 无障碍变体** | Y | ~ | Y | · | Y | · | · |

**配伍的使用方式**：`S4 任务实例化` 时先由 `S1` 定赛制，再查本矩阵得到候选模式集，再按 §2.9 的素材要求过滤，最后按 A1–A4 校验。矩阵中每个 `Y` 的边都对应一条**难度曲线约束**：同一条探险内，难度梯度须单调递增或呈"锯齿"（L1→L3→L2→L4），不得连续 3 个 L4+（避免卡关）。

---

## 6. 本文件与其它三篇的接口

| 本文提供 | 被谁消费 | 消费方式 |
|---|---|---|
| FormatTemplate 参数 schema | `agent-architecture.md` §2 `S1` | 作为 LLM 结构化输出的 enum + 参数默认值 |
| TaskPattern 素材依赖 | `content-grounding.md` §5 | 反向生成"素材最低要求矩阵" |
| A1–A4 校验算法 | `agent-architecture.md` §6、`evaluation.md` §2 | 直接实现为校验器函数 |
| NarrativeSkeleton | `agent-architecture.md` §5 | 骨架枚举 + 槽位填充 prompt |
| 配伍矩阵 | `agent-architecture.md` §4 | 过滤候选集 |

**未决问题（留给评估体系）**：A3 的 `bridge_sentence_exists` 目前只能用 LLM-as-judge 近似；`corpus_keyword_coverage` 阈值 0.60 为经验值，需在 golden set 上回归标定（见 `evaluation.md` §4）。
