# 生成质量评估体系

> 归属：Agent 构建层 · 文档 4/4
> 用途：定义**可量化指标 + 分层评估方法 + golden set 构建 + 迭代回路**。本文是 `methodology.md` 的公理、`agent-architecture.md` 的校验器、`content-grounding.md` 的素材治理三者的收敛点：它们的正确性都由本文的指标测量。
> 设计立场：**任何不能算出数值的质量主张都不写进产品文档**。PRD §6.2 的"谜题合规率 100%""点位间距误差 ≤200 米"必须落成可回归的测试。

---

## 1. 指标体系总览

三层指标，与生成流水线的阶段一一对应（括号内是产出该指标数据的阶段）：

```
L1 合规指标（Constraint Compliance）—— 硬门槛，二值化，来自 S6 校验器
   ├─ CCR  谜题合规率            （S4/S6）
   ├─ RVR  动线合理性违反率      （S3/S6）
   ├─ SJR  安全/可达性违反率     （S2/S6）
   └─ FRC  可验证特征覆盖率      （S2/S4）

L2 体验指标（Experience Quality）—— 连续值，来自 LLM-as-judge + 人工
   ├─ TFS  主题契合度            （S5）
   ├─ NDC  叙事密度充分度        （S5）
   ├─ DIF  难度曲线合理性        （S4）
   └─ DIV  多样性 / 防重复       （跨探险，全局）

L3 效率指标（Operational Efficiency）—— 系统可用性，来自埋点
   ├─ LAT  生成延迟分布          （全流程）
   ├─ COST 单探险 token 成本     （全流程）
   ├─ HIT  缓存命中率            （S1/S2）
   └─ DSC  素材降级链分布        （S2，见 content-grounding §7）
```

---

## 2. L1 合规指标（硬门槛）

### 2.1 CCR 谜题合规率（Constraint Compliance Rate）

**定义**
```
CCR = Σ_puzzle [ 该谜题通过全部硬规则 ] / Σ_puzzle
硬规则集 = {A1.1, A1.2, A4.1, A4.2, A4.3, R.leak, R.format}
```

**目标**：**CCR = 1.0**（发布门槛）。这是 PRD §6.2"谜题合规率 100% 符合「现场可观测」规则"的直接实现。

**测量方法**：S6 校验器的 `CheckResult[]` 直接聚合，无需额外评估环节。每次生成即产生一个 CCR 样本。

**为什么必须 100%**：单条不符规的谜题会让一个点位不可解，而点位在 T1/T2 中位于解锁链上——**一个坏点 = 整局卡死**。这是"硬门槛"而非"评分项"的原因。

**例外申报机制**：若因素材限制必须接受一个 DOWNGRADE 谜题，该谜题进入 `verdict.unresolved`，由人审台签署豁免（记录 `waiver_reason`）。`CCR` 的分母包含被豁免项，但**豁免率独立统计**，目标 < 3%。

### 2.2 RVR 动线合理性违反率（Route Validity Rate）

**定义**
```
RVR_leg   = Σ_legs [ walk_minutes(leg) > 40 ] / Σ_legs
RVR_zone  = Σ_zones [ zone_total_min > 60 ] / Σ_zones
RVR_detour= Σ_legs [ road_distance / haversine > 1.6 ] / Σ_legs      # 绕路检测
```
**目标**：`RVR_leg ≤ 0.02`、`RVR_zone = 0`、`RVR_detour ≤ 0.05`。

**与 PRD 口径的关系**：PRD §6.2 写"点位间距误差 ≤200 米，无明显绕路"。本文把它**拆解为可测的三个量**，因为"误差 200 米"的参照系不明（相对什么？）。`RVR_detour` 的 1.6 系数含义是"实际步行路程不超过直线距离的 1.6 倍"，对城市路网（含过河、绕行）而言是合理阈值——作为对照，本次 S3 设计中的 Haversine 退化系数取 1.25（`agent-architecture.md` §5）。

**测量方法**：S3 输出 `RouteGraph.metrics` 直接聚合。路网 API 不可用（`[DEGRADED]`）时该样本标记为**不可比**，从统计中剔除并单独统计降级率。

**边界值处理**：40 分钟整数的判定必须用**确定性比较**（`> 40 + 1e-6`），否则浮点误差会让同一路线在不同机器上产生不同 CCR 结果——这会毁掉回归测试的可复现性。

### 2.3 SJR 安全 / 可达性违反率

**定义**
```
SJR = Σ_points [ 违反 A4.1/A4.2/A4.3 任一 ] / Σ_points
```
**目标**：**SJR = 0**。与 CCR 同理，安全是硬门槛。

**特殊说明**：A4.3（开放时间）依赖 `open_hours` 数据，而该数据来自 `query_content` 正文抽取（`content-grounding.md` §4.3）——**抽取失败率必须被统计**。若 `open_hours` 缺失，校验器无法判定，此时状态为 `UNKNOWN`，计入独立的 `data_gap_rate`，并触发人工复核（不得默认放行）。目标 `data_gap_rate ≤ 0.15`。

### 2.4 FRC 可验证特征覆盖率（Feature Coverage Rate）

**定义**
```
FRC = Σ_puzzle [ puzzle.answer 可追溯到 ≥1 个 HardFeature 或 ≥1 条明文事实 ]
      / Σ_puzzle

FRC_depth = mean( len(puzzle.feature_citations) )      # 平均引用特征数
```
**目标**：`FRC = 1.0`（A1.1 的必要条件）；`FRC_depth ≥ 1.5`。

**为什么单列这一项**：A1.1 的判定是"答案可观测"，但机器只能判定"答案能否追溯到某条素材证据"。**两者之间存在 gap**——素材证据存在 ≠ 现场仍存在。这个 gap 由 §3.3 的人工抽检填补，FRC 只负责可测的那一半。

**来源构成分析**（必须同时报告的分布，因为不同来源的可靠性差异巨大）：

| `feature.source` | 可靠性 | 说明 |
|---|---|---|
| `manual` | 🟢 最高 | 人工现场核验 |
| `text_body` | 🟢 高 | 正文明文，可溯源到笔记 URL |
| `ocr` | 🟡 中 | 依赖图像质量与覆字检测 |
| `vlm` | 🟡 中 | 依赖 VLM 一致性与基线校准 |

**目标分布**：`text_body + manual` 占比 ≥ 0.5。若 `vlm` 独占多数，说明素材图像路径过度依赖模型判断 → 触发 §5 的提示词/模型迭代。

---

## 3. L2 体验指标（连续值）

### 3.1 评估方法总则：三层分工

```
自动校验器（S6）  →  覆盖"可判定"的全部硬规则     成本 O(0)，每次生成都跑
LLM-as-judge     →  覆盖"语义可判但不可形式化"的项  成本 O(tokens)，抽样跑
人工抽检          →  校准 judge、覆盖"必须到现场"的项  成本 O(human)，按优先级跑
```

**决定性原则**：**任何需要一个真人在现场才能回答的问题（答案还在吗？好找吗？），不得由 LLM 代替判定**。LLM-as-judge 只能判"文本之间的语义关系"（桥接是否通顺、难度是否合理），不能判"现实是否如此"。

### 3.2 LLM-as-judge 的协议

```ts
type JudgeRequest = {
  judge_id: string;                 // 如 "judge.bridge_coherence.v1"
  rubric: string;                   // 判据原文（版本化，与 run 记录绑定）
  inputs: Record<string, string>;   // 被评对象
  scale: { min: 1; max: 5; anchors: Record<number, string> };  // 每级有行为描述
  require_evidence: true;           // 必须引用输入原文片段作为理由
};
type JudgeResponse = {
  score: number;
  evidence: { quote: string; reason: string }[];
  confidence: 'high'|'medium'|'low';
};
```

**四条防幻觉约束**（缺一不可）：
1. **必须引用原文**（`require_evidence`）——理由中出现的引文若不在输入中，该评分作废（字符串校验即可）。
2. **量表锚点为行为描述**，不是形容词。反例（不可用）：`5=非常好`；正例见下表。
3. **位置随机化**：做 A/B 对比时（如"骨架 N1 vs N3 哪个更适合该主题"），随机交换顺序，消除位置偏好。
4. **每项 judge 独立**：不做"一次性给全套打分"（会让后项被前项锚定）。

#### judge.bridge_coherence.v1（A3.3 的实现）

| 分 | 锚点描述 |
|---|---|
| 5 | 后一段的**首个语义要素**回指前一段的具体意象/事件，读者无跳跃感 |
| 4 | 有明确过渡句，指向后一点位，但未回指前段具体意象 |
| 3 | 有过渡句，但为通用句式（"接下来，我们前往……"），可替换到任何两点之间 |
| 2 | 无过渡句，但两段主题相关 |
| 1 | 无过渡句且主题无关（景点串烧） |

**通过阈值**：≥3。**注意**：分 3 的定义是"可替换到任何两点之间"——这类桥接**不算通过**吗？会通过，但会被 `R.diversity` 的模板化检测单独告警（若同一探险内 ≥50% 桥接为分 3，判定为模板化，触发重生成）。

#### judge.difficulty_fit.v1（DIF 的实现）

输入：`clue.text`、`answer`、`features`、目标难度 `expected`。
输出：`actual: 1–5` + `evidence`（指出哪句提供了额外难度或泄露了答案）。

**通过条件**：`|actual − expected| ≤ 1`。偏离 >1 触发 S4 重生成（`agent-architecture.md` §6 失败模式表）。

#### judge.theme_fit.v1（TFS 的实现）

输入：`theme.resolved` + 该探险的全部谜面与故事文本（去重后拼接）。
任务：对 6 个 `ThemeTag` 各给一个 0–1 的契合度，并指定**主导主题**。
**通过条件**：`主导主题 == spec.theme.resolved` 且 `score ≥ 0.6`。

### 3.3 人工抽检协议

**抽检配额**
| 批次 | 抽检率 | 判据 |
|---|---|---|
| Golden set 回归 | 100% | 每次指标口径变更后全量重跑 |
| 新生成探险（上线前） | P0/P1 队列 100%；P2 抽 10% | 见 `agent-architecture.md` §9 |
| 线上月度 | 每城市随机 20 条 + 全部 `unresolved` | 计算 §4 的校准指标 |

**现场核验清单**（人工必须回答的，LLM 无权代替）
1. 答案物是否**仍存在**且处于公共可达区域？
2. 从谜面描述能否**在 5 分钟内**定位到答案物？（无需提示）
3. 答案是否**唯一**？（同一现场是否存在多个符合谜面的候选）
4. 是否**被网络检索**可解？（人工用小红书/大众点评/街景各试一次）
5. 三级提示是否**逐级逼近**而非同义反复？

**标注格式**（回灌到 golden set）
```json
{
  "puzzle_id": "...", "reviewer": "...", "date": "2026-10-18",
  "on_site_verify": {"exists": true, "public": true, "findable_5min": true,
                     "unique_answer": true, "searchable": false, "hint_graduated": true},
  "issues": [{"kind": "ambiguity", "note": "现场有两处相似的铭牌"}],
  "corrected": {"clue_text": "...", "answer_canonical": "..."}
}
```

### 3.4 各指标汇总表

| 指标 | 定义 | 评估方法 | 目标 | 失败处置 |
|---|---|---|---|---|
| **TFS** 主题契合度 | judge.theme_fit 的 0–1 分 | LLM-judge | ≥ 0.6 且主导主题正确 | 重生成 S5 |
| **NDC** 叙事密度充分度 | `0.4·mean(A3.1 达标率) + 0.3·A3.2 耦合率 + 0.3·(桥接 ≥3 占比)` | 校验器 + judge | ≥ 0.85 | 局部重生成 |
| **DIF** 难度曲线合理性 | `1 − mean(|actual−expected|)/4` | LLM-judge | ≥ 0.75；且无 3 连 L4+ | S4 重生成该点 |
| **DIV** 多样性 | 见 §3.5 | 集合运算 | 见 §3.5 | 换骨架/换模式 |

### 3.5 DIV 多样性 / 防重复（跨探险，全局）

三个层次，分别防不同的重复：

**（a）单探险内防重复**
```
DIV_intra_pattern = 1 − max_run_length(同类 pattern_id) / point_count
DIV_intra_answer  = 1 − (重复 answer 的题数 / point_count)
```
**门槛**：同 `pattern_id` 连续出现 ≤2 次；`answer` 全部互异。对照 PRD：PolisSH 第五季 A、B、D 三个区域各 6 题，模式分布是混合的（观察/补全/知识/社交交错）——**没有连续 3 题同模式**。

**（b）同主题探险间防重复（榜货架的质量基础）**
```
DIV_inter = 1 − Jaccard(poi_ids(A), poi_ids(B))      # 对同一 (theme, duration) 下的任意两条已发布探险
```
**门槛**：同主题 TOP10 探险的两两 POI 重合度 ≤ 0.5。

**（c）答案文本防重复（同一城市的长周期）**
```
DIV_answer = 1 − (答案在近 90 天已发布探险中出现过的比例)
```
**门槛**：≤ 0.3。**理由**：一个"答案"关于一个城市而言数量有限（铭牌文字、建筑年份），若不设此约束，热门点位的答案会被反复使用，老玩家立刻失去新鲜感。这条在方法论上对应 `content-grounding.md` 的 `anti_search` 逻辑——**玩家社区本身就是一套"可检索数据库"**。

---

## 4. 基准集（Golden Set）构建

### 4.1 为什么用这两个集子

| 集子 | 类型 | 规模 | 为什么是它 |
|---|---|---|---|
| **外滩《建筑密码》** ⚠️ 负面样本 | 完整的"素材 → 题目"映射链 | 8 个检查点 + 3 项加分题 | **已被产品侧判定为低质量产出（2026-10-17，见 `docs/bund-orienteering-design.md` 头部标记）**，不再作为 golden 标准。保留价值有二：① 素材→特征的分析链路仍可溯源（素材图 → 画面分析 → 出题原则），验证 S2 素材治理；② 作为**负面基准**：其题目质量低，生成器产出若与其同构应判**不合格**。 |
| **PolisSH 第五季任务书** ✅ golden | 完整的活动结构 + 42 道真实题目 | A/B/D 共 18 题（C 区题面缺失）+ 隐藏区 + PASSWORD + FINAL | 唯一一份**逐字转录的真实题面**（`data/PolisSH-fudan-5/任务书.md`），含答案格式声明（"2位，汉字"）、世界观载体、非线性解锁结构。**唯一的 golden 标准**：验证难度梯度、格式规范化、叙事结构的真实分布 |

**注意两个集子的性质差异**：外滩集是**素材驱动**（从实拍出题），PolisSH 集是**现场驱动**（先有点位再去出题）。前者验证 S2→S4 的素材链路，后者验证 S4→S5 的叙事链路。**两者不可互相替代**。

### 4.2 外滩集的 golden 标注

```jsonc
// golden/bund/CP1_诸圣堂.json
{
  "point": {"name": "诸圣堂", "poi_type": 3, "region": "外滩源"},
  "clue_ground_truth": "不是欧洲是上海——灰墙红砖、尖顶高窗，外滩源的第一声钟",
  "answer_ground_truth": {"canonical": "诸圣堂", "format": null},   // 原题为"合影+特写"，非文字答案
  "pattern_ground_truth": ["task.photo_replica", "task.observation"],
  "difficulty_ground_truth": 1,
  "material_evidence": [
    {"ref": "bund/note03_1.jpg", "cell": "top-left", "feature": "红砖哥特教堂+尖顶", "kind": "shape"},
    {"ref": "bund/note03_2.jpg", "cell": "full", "feature": "红砖灰砖相间的砌法、尖拱长窗、双坡顶+钟塔", "kind": "color"}
  ],
  "copy_structure_slots": {"定位锚点": "外滩源", "注意力聚焦": "灰墙红砖、尖顶高窗"},
  "axiom_notes": {"A2": "起点，walk=0", "A1.2": "建筑外观非网络可查的解题细节"}
}
```

**8 个检查点全部按此标注**（含 CP2 `SHANGHAI` 补全、CP3 斑马线机位、CP4 绿顶同框、CP5 大钟对表、CP6 三件套同框、CP7 钢桁架、终点邮政博物馆）以及 3 项加分题。**标注内容直接来自 `docs/bund-orienteering-design.md`，不引入新的推断**。

### 4.3 PolisSH 集的 golden 标注

```jsonc
// golden/polish_v/A1.json
{
  "puzzle_id": "polish_v.A1",
  "zone": "A", "seq": 1,
  "clue_text": "从金碧辉煌的寺庙的西南角出发，你走向一个以数字为名称的广场，几片秋意被永远凝结在广场的马路对面。在其下部的介绍牌中，组成它们的金属废料有什么特征？",
  "answer_format_declared": "2位，汉字",
  "pattern_ground_truth": ["task.observation"],
  "difficulty_ground_truth": 3,
  "worldview_elements": ["识别牌", "区域", "解题顺序"],
  "structural_role": "intra_zone_sequential",
  "notes": "答案格式由题面方括号声明——本集最重要的可学习信号"
}
```

**可标注的题数**：A 区 6 题 + B 区 6 题 + D 区 6 题 = 18 题（C 区题面页与 PZA–PZD 题面页未包含在照片批次中，任务书已明确声明"本批照片未包含"）。外加：启程题（地铁站推理）、隐藏区 X、PASSWORD（7 位汉字，含 `D.six B.one a.Four d.threE = 一月二号` 的映射机制）、FINAL。

**从 PolisSH 集可提取的统计基线**（供生成器的难度/格式分布对齐）：

| 统计量 | 从 18 道题可观测量 |
|---|---|
| 答案格式分布 | 汉字为主；另有"字母+数字"（A4: 3位）、"字符+数字"（A5: 2位）、"字母"（B3: 6位, B6: 7位）、"数字"（D5: ?位） |
| 答案位数分布 | 2–8 位，中位数 4 位 |
| 难度分布 | 多数落在 L2–L4（L5 由前置依赖产生：X 区与 FINAL） |
| 世界观覆盖率 | 全部 18 题均可映射到"地下文明/权限/考古"词域 |

**生成器的对齐要求**：`answer_format` 分布应在上述范围内（位数 2–8），世界观覆盖率 ≥60%（即 A3 的阈值）。

### 4.4 基准集的三种用法

| 用法 | 方法 | 通过标准 |
|---|---|---|
| **反向同构测试** | 给定外滩集的素材包与点位，运行 S2→S4（关闭 S2 检索，直接注入素材），比较生成结果的 `pattern` 与 `difficulty` 分布与 golden 的距离 | `pattern` 集合交集非空；`difficulty` 中位差 ≤1 |
| **结构一致性测试** | 给定 PolisSH 集的主题与点位，运行 S1→S5，检查输出的拓扑与 PolisSH 真实结构是否同族（T2 区域解锁、4 区 + 1 隐藏区） | 拓扑一致；区域数差 ≤1 |
| **回归测试** | 每次修改 S1–S6 的规则或提示词，全量重跑两个集子，比较 L1/L2 指标 | 无指标回退（回退即阻断合并） |

**回归测试的数据量估计**：外滩 8 点 + PolisSH 18 题 = 26 个样本。单样本生成成本 ~30s + judge 成本 ~10k tokens → 一轮回归约 13 分钟、26 万 tokens。**在黑客松的 1000 元算力预算内完全可行**（按主流大模型定价，一轮回归的成本在个位数人民币量级）。

---

## 5. 迭代回路

### 5.1 三个闭环

```
闭环 1（分钟级，自动）：S6 校验失败 → escalate → 重生成        [无需人]
闭环 2（天级，半自动）：人审纠正 → 经验库 → few-shot 注入      [人签字]
闭环 3（周级，人工）：指标趋势 → 规则/提示词/阈值更新 → 回归    [人决策]
```

### 5.2 经验库（Experience Store）—— 闭环 2 的载体

人审台的每一次修正（`edit_clue` / `edit_answer` / `swap_pattern`）都被结构化入库：

```ts
type ExperienceEntry = {
  entry_id: string;
  kind: 'clue_rewrite' | 'answer_fix' | 'pattern_swap' | 'drop_point' | 'manual_material' | 'exemption';
  context: {
    poi_type: number; region: string; theme: ThemeTag[];
    material_profile: {   // 素材画像 —— 检索相似场景的键
      max_mp: number; overlay_ratio: number; feature_kinds: string[];
      relevance: number; age_days: number;
    };
    format_template: string;
  };
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  reviewer_note: string;              // 人写的"为什么"
  applied_count: number;              // 被复用次数
  success_rate: number;               // 复用后的 CCR/TFS 表现
};
```

**检索与注入**：S4 生成某点位任务前，按 `material_profile` 的余弦相似度检索 top-3 经验条目，作为 few-shot 注入 prompt。
**淘汰机制**：`success_rate < 0.5` 且 `applied_count ≥ 10` → 下架（避免错误经验污染生成）。

### 5.3 阈值标定（闭环 3 的核心工作）

文档中若干阈值是**经验值**，必须用 golden set 回归标定。诚实列出：

| 阈值 | 当前值 | 出处 | 标定方法 |
|---|---|---|---|
| A3 世界观覆盖率 | 0.60 | `methodology.md` §3 A3 | 用 PolisSH 18 题的真实答案标定：计算其真实故事的覆盖率作为上限，取 0.8×上限 |
| A1.2 探针命中通道数 | ≥2 拒 / =1 降级 | `methodology.md` A1 | 用外滩 4 个关键图的人工判定（"已主动摸排过网络可查性"）作为正样本；用 `query_content` 返回的高 readCount 笔记作为负样本 |
| `w1..w5` 融合权重 | 0.25/0.20/0.30/0.20/1.0 | `agent-architecture.md` §4 | 网格搜索 + 以外滩集"是否召回 4 张关键图的点位"为优化目标 |
| 素材可用率门槛 | ≥0.35 | `content-grounding.md` §7 | 以实测基线 0.12 为下界、外滩人工认定率 3/4=0.75 为上界 |
| `DIV_answer` 阈值 | ≤0.3 | 本文 §3.5 | 无外部基准，先按经验值运行，积累 90 天后按玩家复玩率回归 |
| `compositable_score` 各系数 | 0.45/0.35/0.20 | `content-grounding.md` §4.1 | 以外滩 4 张关键图能否排进 top-3 为优化目标 |

**标定纪律**：任何阈值改动必须记录在案（阈值、旧值、新值、标定数据、决策人），并在下一轮全量回归后确认无指标回退。

### 5.4 A/B 力学：骨架与权重的对照实验

在社区层面做真实对照（这是本项目相比纯离线评估的独有优势）：
```yaml
experiment:
  unit: adventure            # 一条探险为一个实验单元
  arms: [control_current_skeleton, treatment_alt_skeleton]
  metrics: [completion_rate, elapsed_vs_estimated_ratio, hint_usage_depth,
            photo_submit_rate, revisit_rate_30d]
  guardrails: [CCR, SJR]     # 护栏指标不得恶化
  min_sample: 200            # 每条臂
  decision: "completion_rate 提升 ≥5pp 且护栏不变 → 采纳"
```
**为什么评估体系必须包含线上指标**：离线指标测的是"文档是否自洽"，线上指标测的是"人是否玩得下去"。PolisSH 的实证表明二者可能背离——"第一名队伍 1 个多小时完成，耗时最长者 3 个多小时（后者抽到'运气加持'、把全部点位体验了一遍）"（复旦家园技能飞行棋）。**耗时最长不必然是失败**，所以 `elapsed_vs_estimated_ratio` 只能作观测项，不可作优化目标。

---

## 6. 报表规格（技术评委可读的呈现）

每次生成/每次回归输出的标准报表：

```
=== Adventure Eval Report ===
adventure_id: adv_20261017_xx   spec: {theme: architecture, half_day, walk}
───────────────────────────── L1 合规 ─────────────────────────────
CCR   1.00 (8/8)        豁免 0
RVR   0.00 leg / 0.00 zone / 0.03 detour
SJR   0.00 (data_gap 1/8 → 人工复核)
FRC   1.00   来源分布: text_body 0.55 / ocr 0.25 / vlm 0.20  ✅
───────────────────────────── L2 体验 ─────────────────────────────
TFS   0.78  (主导: architecture ✅)
NDC   0.91  (A3.1 8/8, A3.2 7/8, 桥接≥3: 7/7)
DIF   0.83  (期望 [1,2,3,3,4,4,5,5] / 实际 [1,2,3,4,4,4,5,5])
DIV   模式连续≤2 ✅ · 答案互异 ✅ · 与近90天重合 0.12 ✅
───────────────────────────── L3 效率 ─────────────────────────────
LAT   P50 41s  P95 68s      COST  82k tokens
HIT   缓存命中 首次生成         DSC  D1:1 D2:0 D3:2 D4:0 D5:0
───────────────────────────── 处置 ─────────────────────────────
unresolved: []   review_priority: P2 (抽检 10%)
```

**这份报表就是 S6 校验器 + 评估层的输出契约**——工程师按此字段建表即可。

---

## 7. 与其它三篇的契约关系

| 本文的指标 | 消费的产物 | 消费方 |
|---|---|---|
| CCR / RVR / SJR / FRC | `agent-architecture.md` §8 的 `CheckResult[]` | 发布门槛 |
| TFS / NDC / DIF | `methodology.md` §3 的 A3 校验 + judge | S5 重生成触发 |
| DIV | 全局探险库 | 社区货架去重（`design/community/`） |
| DSC | `content-grounding.md` §6 的降级决策树 | 素材池健康度监控 |
| golden set | `docs/bund-orienteering-design.md` + `data/PolisSH-fudan-5/任务书.md` | 回归测试 |

**最后一条纪律**：本文所有阈值都是**可被推翻的**。写死阈值而不给标定方法是评估体系最失败的形态——所以 §5.3 明确列出每一条阈值的出处与标定路径，任何一条被 golden set 回归证伪，都应直接改，而不是为迁就实现而放宽门槛。
