# 实景素材获取与质量治理（研究专题）

> 归属：Agent 构建层 · 文档 3/4
> 命题：**用 `query_content` 取点位实景图，质量差**。本文把它当作一项严肃研究课题处理：给出返回结构的实证解构、质量问题分类学、多级治理流水线（可实现的 schema）、任务模式 × 素材质量要求矩阵、降级兜底链。
> 证据来源：本文的实测数据来自 2026-10-17 对 `query_content` 的两次真实调用（`query="外滩 万国建筑 街景"`、`city=上海&region=外滩,圆明园路&scenarios=citywalk`）+ CDN 与 aHash 实验各一次 + `.tmp/bund-images/` 已落盘素材集（**26 张图，39.9 MB，逐张核验**）+ `docs/bund-orienteering-design.md` 的外滩出题记录 + `docs/trip-hackson-mcp-report.md` 的字段实测。

---

## 1. 问题的真实形态：`query_content` 返回结构解构

### 1.1 返回字段（实测调用 + MCP 实测报告交叉验证）

```ts
type QueryContentResult = {
  title: string;           // ⚠️ 可能为空（MCP 报告：10 条里约一半）；本次探测均非空
  imageURL: string;        // 封面图（= imageList[0]，实测确认）
  imageList: string[];     // 正文配图列表，本次实测 3 张/条（可能更多）
  publishTime: string;     // "2026-04-28"
  shootTime: string;       // "2026-02-24" —— 拍摄日期，与发布日可能差 2 个月
  content: string;         // 正文全文（含 <poi> 标签，需剥离）
  authorName / authorImage: string;
  likeCount / readCount / commentCount: number;   // 互动数据（质量先验）
  urlInfo: { appUrl; h5Url; miniProgramUrl; pcUrl };  // 四端深链
  listUrl: string;         // ?articleToken=dc0cd0cba34bdf0f53654a2321ced174
  poiList: {               // ⭐ 结构化关联 POI —— 最有价值的结构化出口
    poiid: number; poiName: string; poiType: number;
    districtId: number; districtName: string;      // "上海"
    countryId: number; countryName: string;        // "中国"
  }[];
};
```

### 1.2 从结构里能拿到的四类"出题线索"（能力盘点，不是问题清单）

| 线索类型 | 字段 | 实证 | 出题用途 |
|---|---|---|---|
| **点位圈定** | `poiList[].poiName` | 外滩记录："`poiList` 给出结构化点位：诸圣堂所在外滩源片区、外白渡桥、上海邮政博物馆…直接圈定了动线走向" | S2 召回 + 动线锚点 |
| **机位描述** | `content` 正文 | `query="外滩 万国建筑 街景 citywalk 打卡点"` 返回正文含"📍1. 万国建筑群十字路口…✔📸 **站在马路对面拍全貌更赞哦**""📍2. 外滩源观景台""📍3. 和平饭店门口…复古旋转门" | M2 机位复刻的线索来源 |
| **硬特征事实** | `content` 正文 | `region=外滩`+`scenarios=citywalk` 实测返回："上海邮政博物馆 📮 周三四六日 9:00-17:00（16 点止入｜免预约）1924 年百年建筑，**穹顶钟楼**复古机位超经典""中国证券博物馆…1846 年欧式老建筑，**绝美孔雀厅**""外白渡桥 🌉 1908 年百年**全钢**老桥" | M5 知识问答的现场佐证；A1.1 的 `on_site_source` |
| **可出题的视觉细节** | `imageList` | 外滩记录图 1 四宫格右下："红砖拱门 + 墙面大字'上海 / ANG HAI' → 文字补全任务（SHANGHAI 少了字母 S、H、I）" | M1/M3 的直接素材 |

**结构性结论**：`query_content` 不是一个"图片接口"，它是一个**图文混合的攻略笔记接口**。正确用法是把 `content`（事实/机位）与 `imageList`（视觉）分开消费，再与 `poiList`（结构）做三方对齐。

### 1.3 消费端必须先做的三件事（实测确认的必要性）

1. **剥离 `<poi>` 标签**：正文内嵌标签，每个带几百字节 base64 跳转 URL，10 条笔记因此膨胀到 36 KB（MCP 实测报告）。正则：`/<poi[^>]*>(.*?)<\/poi>/gs → '$1'`。结构化点位**从 `poiList` 取**，不要二次解析 HTML。
2. **`title` 空值兜底**：约半数笔记 `title` 为空（MCP 实测报告），用 `content` 首行（≤30 字）截断。
3. **`articleToken` 去重**：MCP 实测报告称"同批结果的 `listUrl.articleToken` 相同（疑似共享 token）"。本次两次不同 query 实测得到**不同 token**（`dc0cd0cb…` vs `7e914ec5…`）。修正结论：`articleToken` 标识**一次检索会话**，不是笔记 ID。→ 用它做**批次去重**（同一 token 内的笔记视为同源推荐集），笔记级去重仍用 `urlInfo` 中的 `articleId`。

---

## 2. 质量问题分类学（本专题的核心贡献）

对 `.tmp/bund-images/` 26 张图（39.9 MB）**逐张核查**后，把"质量差"拆成 **7 类缺陷**（Q1–Q6 为缺陷，Q7 为"形态不匹配但可转收益"）。每类给出**检测方法**与**对出题的影响**。所有实例引用均来自本次逐张核验，非推测。

### 2.1 Q1 图文不相关 / 跨区混入
**现象**：查询参数已限定"外滩"，返回集中仍出现**与目标区域无关**或**视角错位**的图片。本次逐张核验确认的实例：
- `note07_2.jpg`：一张"上海迪士尼乐园"四宫格（乐园大门 + 城堡 + 俯瞰全景，图中央还叠着绿色"迪士尼乐园"艺术字）——**与本查询区域完全无关**。
- `note01_1.jpg`：**陆家嘴高空视角**（上格为环球金融中心"开瓶器"洞口框住东方明珠，下格为三件套航拍）——区域相关（上海）但对"外滩源历史建筑"的出题**零价值**。
- `note02_2.jpg` 等：区域正确但形态不符（属 Q7）。

**关键区分**：Q1 有两种子类型——**跨区混入**（迪士尼）与**同城视角错位**（陆家嘴对历史街区）。二者的处置不同：前者丢弃，后者可跨区域复用（§6.3）。

**实证**：外滩记录 §2.3 明确记录了最极端的情况——"剔除与外滩无关的（如 `note07_2.jpg` **全是迪士尼**）"。
**机制**：`query_content` 的 `region` 是**软约束**（笔记 POI 列表里只要出现目标区域即可能命中），一条"上海 3 天 2 晚攻略"笔记必然被所有片区查询命中。
**检测**：
```python
def q1_relevance(image, note, target_region) -> float:
    # 三路证据取最小
    a = vlm_relevance(image, target_region)          # VLM 判定"画面主体属于目标区域吗"
    b = text_poi_overlap(note.poiList, target_region) # poiList 与目标区域 POI 集合的交集比
    c = geo_consistency(image_caption, target_region) # 画面中的地名/店招是否落在目标区
    return min(a, b, c)                               # 保守取最小：任一通道否定即降权
```
**影响**：**致命**——基于错误区域的图出题，玩家在现场永远找不到答案，直接违反 A1.1。

### 2.2 Q2 分辨率不足
**实测分布**（26 张，按百万像素）：

| 区间 | 张数 | 占比 | 可支撑的任务模式 |
|---|---|---|---|
| < 1 MP | 1（`note02_1`, 0.9 MP） | 4% | 仅 M4/M5/M7（不依赖视觉细节） |
| 1–2.5 MP | 5（`note04_1`/`note05_*`/`note08_1`，均 1.6–2.2 MP） | 19% | M2（无文字细节的机位复刻） |
| 2.5–5 MP | 17 | 65% | M1（≥4 MP 时）、M3 |
| ≥ 9 MP | 3（`note03_1` 9.7 / `note03_2` 24.5 / `note03_3` 11.1） | 12% | M1 细节特写、M3 文字补全 |

**关键发现**：**分辨率与文件大小不相关**。`note03_2.jpg` 24.5 MP 仅 1.29 MB，而 `note06_1.jpg` 4.0 MP 有 3.34 MB——平台做了不同强度的压缩。**必须按像素而非字节筛**。
**检测**：`w*h / 1e6`，直接读 EXIF/文件头，零成本。
**影响**：M3（文字补全）需要**至少 2 MP 且能稳定 OCR**；外滩 CP2 的论证正是基于一张 9.7 MP 四宫格里的单格（等效约 2.4 MP）才敢出"补全 SHANGHAI"。

### 2.3 Q3 构图不适合出题

**现象**：主体过小、严重透视畸变、被前景遮挡、多宫格拼图。
**关键观察**：**拼图不一定是坏事**。外滩记录 §3 图 1 就是一个四宫格，"一次给了 4 个候选点位"（左上诸圣堂、右上街角、左下门廊、右下拱门文字）；`note07_1.jpg` 夜景拼图"右上格是关键"。**拼图的价值取决于每格的独立可用性**。
**检测**：
```python
def q3_composition(image) -> dict:
    if is_collage(image):                       # 检测白边/黑边分隔线
        cells = split_cells(image)
        return {"kind": "collage", "cells": [score_cell(c) for c in cells]}
    return {"kind": "single", "subject_ratio": detect_subject_bbox(image).area_ratio}
```
**判据**：`subject_ratio < 0.15`（主体占比过低）→ 该图不可用于 M1/M3；拼图则**逐格打分**，任一格 ≥ 阈值即可用。

### 2.4 Q4 时效性

**现象**：`shootTime` 与当前时间相隔过久，画面中的实体可能已变化。
**实证风险**：PolisSH2 的 Puzzle B 以"上海地铁同名两站最晚末班时间"为题，活动当天 4 号线浦电路站正式更名为"向城路站"，该题成为"**绝版**"（澎湃）——**现场实体是会变的**，而基于旧照片出的题会在活动当天失效。
**同时**：`publishTime` 与 `shootTime` 可能差 2 个月（实测：一条笔记 `shootTime=2026-02-24`、`publishTime=2026-04-28`），**拍摄时间是唯一可信的时间锚**。
**检测**：`age_days = today − shootTime`；分级
- ≤180 天：可直接用
- 180–540 天：可用于**建筑本体特征**（砖色、立面、钟塔），**不可用于**店招、票价、临时装置
- \>540 天：仅保留在素材库，需人工复核后才可出题

### 2.5 Q5 版权与可分发性

**现象**：图片来自 UGC 作者，`authorName` 明确。直接把 UGC 图下发给玩家 = 转发他人作品。
**关键设计（来自外滩记录的实证做法）**：外滩记录的素材索引明确标注"**附：出题人素材索引（不随题目下发）**"，且每题设计要求玩家**到场自拍**（"合影照 + 特写照""复刻'人站斑马线、巨柱楼为背景'机位照"）。
**结论——素材的两种用途，权利边界不同**：

| 用途 | 素材是否下发 | 权利处理 |
|---|---|---|
| **出题依据**（AI 提取硬特征 → 生成谜面/答案） | ❌ 不下发 | 属"研究/参考"范畴；在 `material_index` 留存 `authorName` + `articleUrl` 以备署名与溯源 |
| **谜面配图**（给玩家看的线索图） | ✅ 下发 | **必须**用自有素材（现场补拍）或明确授权素材；MVP 阶段禁用全部 UGC 原图直接下发 |
| **参考答案**（人审台比对） | 仅审核侧可见 | 同上，仅内部使用 |

**这条边界是本项目对"素材质量差"最有力的回应**：既然素材只作依据不下发，那么画质低、有他人水印、有平台水印都**不直接伤害用户体验**——它伤害的是**出题准确性**。治理目标应聚焦于"特征是否可靠"，而不是"图是否好看"。

### 2.6 Q6 画面文字覆盖（本项目新增，实测发现）

**现象**：笔记首图大量使用"大字报式"标题贴纸覆盖画面。本次核验确认的实例：`note08_1.jpg` 顶部"Citywalk地图"白色艺术字 + 画面中部 6 个粉色标签框 + 一条贯穿全图的粉色手绘路线；`note02_1.jpg`（0.9 MP，也是分辨率最低的一张）为典型的"封面大字"式攻略首图。
**实证**：对照外滩记录，**可用的出题素材（`note03_1`、`note03_2`、`note03_3`、`note07_1`）全部是无覆字的实拍**。可见"能出题的图"与"好看的首图"是两类图——这是一个可稳定复现的经验规律，也是 Q6 与 Q7 之所以致命的根据。
**为什么这是独立缺陷类**：覆字区域在**现场不存在**。若 OCR 把贴纸文字当成现场铭牌，会生成一个"玩家永远找不到"的题——**这是最隐蔽的错误类型**。
**检测**：
```python
def q6_overlay(image) -> float:
    # 覆字特征：高饱和度纯色块 + 描边艺术字，通常位于画面中上部/底部
    return vlm_or_heuristic_overlay_ratio(image)   # 返回被覆字遮挡的面积占比
```
**判据**：`overlay_ratio > 0.15` → 该图**所有 OCR 结果标记为 `overlay_suspect`**，不得用于 M3；`> 0.35` → 整图不可用于任何视觉模式。

### 2.7 缺陷优先级与处置速查（速查表）

| 缺陷 | 严重度 | 可自动检测 | 处置 |
|---|---|---|---|
| Q1 图文不相关 | 🔴 致命 | ✅ | 丢弃（或跨区域复用，见 §6.3） |
| Q6 画面覆字 | 🔴 致命（隐蔽） | ⚠️ VLM | 标记，禁止 M3；覆字占比高则丢弃 |
| Q2 分辨率不足 | 🟠 高 | ✅ 零成本 | 按模式要求过滤（§5 矩阵） |
| Q3 构图不宜 | 🟠 高 | ✅ | 拼图逐格切分；单图主体过小则丢弃 |
| Q7 排版卡/手绘图 | 🟡 中（**可转为收益**） | ✅ | 按 §2.8 路由到 POI 序列 / 文本事实通道 |
| Q4 时效性 | 🟡 中 | ✅ | 按特征类型分层（建筑特征 vs 店招） |
| Q5 版权 | 🟡 中 | ✅（用途而非质量） | 设计上规避：素材不下发 |

### 2.8 Q7 排版卡 / 手绘示意图（正向发现，逐张核验得出）

**现象**：大量笔记图不是照片，而是**图文排版页**或**手绘示意地图**。本次核验的两个实例：
- `note08_1.jpg`：一张"Citywalk 地图"——夜景实拍为底，叠加**手绘粉色路线**与 6 个**粉色标签框**（"南京路步行街""滨江步道""李百蟹·蟹黄面…""圆明园路""蟹珍香·百年蟹…""沈大成(南京东…"），并有"Citywalk地图"艺术字标题。
- `note02_2.jpg`：一张"外滩跨年灯光秀"**信息卡**——浅色卡片底色 + 三段结构化文字（时间 `2025.12.31 19:00-2026.1.1 00:15`、地点"外滩观景台、陆家嘴滨江大道"、"免费！免费！免费！"）+ 一张内嵌夜景照片 + 一段抒情文案。

**为什么必须单列**：这两类图**对照片类模式（M1/M2/M3）价值为零**——上面的一切文字、路线、标签都是创作者画的，现场不存在（与 Q6 同因，但**覆盖面积更大、更结构化**）。但它们对**结构与文本类通道价值极高**：
- 手绘路线图 = 一份**人工核验过的 POI 序列**，可直接喂给 S2（`note08_1` 的 6 个标签就是一条现成的 Citywalk 动线，且**顺序正确**）。
- 信息卡 = 结构化事实（时间窗、地点、票价"免费"），可直接喂给 §4.3 的 `FACT_EXTRACTORS`，且比正文抽取更可靠（人已整理过）。

**检测与路由**：
```python
def q7_route(image) -> str:
    kind = classify_layout(image)     # VLM 或版面分析（卡片式留白 + 大段文字 = info_card）
    if kind == 'handdrawn_map':
        return 'to_poi_sequence'      # → S2 召回 & S3 动线候选
    if kind == 'info_card':
        return 'to_fact_extraction'   # → §4.3 文本事实，附 card_text
    return 'photographic'             # → 正常 L2 打分
```
**判据**：路由为 `to_poi_sequence` / `to_fact_extraction` 的图**不进入 L2 视觉打分**（省掉 VLM 成本），直接从对应通道消费；**禁止**其 OCR 结果进入 M3（画上去的字 ≠ 现场的字）。

**这是一项正向发现**：素材"质量差"的另一种表现是"内容形态不匹配"。素材池应按**可用通道**分区（照片通道 / POI 序列通道 / 文本事实通道），而不是按"好/坏"二分——三分通道后，本次 26 张样本中至少 2 张原本会被判为废图的素材找到了用途。

---

## 3. 检索策略（治理的第一级，成本最低）

### 3.1 Query 构造规则（由外滩两轮对比实证反推）

| 轮次 | 参数 | 结果 | 结论 |
|---|---|---|---|
| 1 | `query="外滩夜景美食"` | 10 条 36 KB，"内容偏美食" | ❌ 单一主题词 + 泛内容词 → 被美食类笔记淹没 |
| 2 | `query="外滩 万国建筑 街景 citywalk 打卡点"` | 10 条 75.7 KB，26 张图，"**街景机位、建筑特写明显增多**" | ✅ 地名 + 主题词 + **内容形态词** |

**规则 R1（三元组）**：`query = 地名 + 主题词(1–2) + 内容形态词(1–2)`
**内容形态词白名单**（用于引导返回"实拍"而非"攻略"）：
```
街景 / 机位 / 特写 / 建筑细节 / 打卡点 / citywalk / 拍照 / 门牌 / 铭牌 / 老建筑
```
**反例词（会稀释素材）**：`美食 / 住宿 / 攻略 / 预算 / 门票`（后三者会带来大量覆字首图，触发 Q6）。

### 3.2 五种查询模式的适用场景（schema 已确认支持）

| 模式 | 参数 | 本次实测表现 | 推荐场景 |
|---|---|---|---|
| 单 query | `query` | 有效；`size` 生效 | 冷启动探索 |
| **city + scenarios** | `city`+`scenarios` | MCP 报告："场景词（自驾）命中精准，返回的是自驾攻略而非泛泛游记" | 主题明确时（自驾/亲子/徒步） |
| **city + keyword** | `city`+`keyword` | 本次 `region=外滩,圆明园路`+`scenarios=citywalk` 返回了**质量最高的一批**（含邮政博物馆开放时间、外白渡桥年代、证券博物馆建馆年） | ⭐ **首选**：限定城市 + 片区 + 场景，噪音最低 |
| region + keyword | `region`+`keyword` | 未单测 | 跨城片区名（如"衡复"） |
| region + scenarios | `region`+`scenarios` | 有效（本次使用） | ⭐ 首选之一 |

**优先级（agent 的检索计划）**：
```
1) city + region + scenarios 组合（最精确，实测最优）
2) query 三元组（兜底，覆盖面最广）
3) region + keyword（当 region 名不在城市内直接可识别时）
```

### 3.3 检索计划的并发与预算

```yaml
retrieval_plan:
  per_target_region:
    - call: {city: 上海, region: "{region}", scenarios: "citywalk", size: 10}
    - call: {city: 上海, region: "{region}", keyword: "街景,机位", size: 10}
    - call: {query: "{region} 老建筑 特写 门牌 铭牌", size: 10}
  budget:
    max_calls_per_adventure: 12      # 含 S2 的主题路检索
    max_notes_per_region: 30
    cache_ttl_hours: 24              # 同一 (city,region,scenarios) 的原始响应缓存
```

**注意 `size` 的实测行为**：`size=3` 返回 3 条（MCP 报告确认生效），`size=10` 为默认。**无分页**，靠 `size` 截断——所以要靠"多路小 size"而非"单路大 size"来提升多样性。

---

## 4. 素材筛选流水线（治理的第二~四级）

```
原始笔记 + imageList
   │
   ├─ L0 结构清洗：剥 <poi>、title 兜底、articleToken 批次去重、按 articleId 笔记去重
   │
   ├─ L1 零成本过滤（纯本地计算）
   │     · 分辨率 < 1 MP → 直接归档（仅留文本线索）
   │     · 检测拼图 → 切格，逐格继承元数据
   │     · shootTime 缺失 → 用 publishTime，标记 age_confidence=low
   ├─ L1.5 形态路由（§2.8）：照片 → L2 / 手绘路线图 → POI 序列通道 / 信息卡 → 文本事实通道
   │
   ├─ L2 VLM 打分（四维，单次调用返回 JSON）
   │     relevance / content_richness / composition / overlay_ratio
   │
   ├─ L3 硬特征提取（VLM 结构化输出 + OCR）
   │     → HardFeature[]
   │
   └─ L4 人工审核台（仅 L2 分数处于灰区或 Q6 命中的素材）
```

### 4.1 L2：VLM 打分 schema

```ts
type ImageScore = {
  image_ref: string;                 // 素材包内稳定 ID
  relevance: {                       // Q1
    score: number;                   // 0–1
    region_match: 'target'|'adjacent'|'other_city'|'unknown';
    evidence: string;                // ≤40 字，须指出画面中的判定依据（店招/建筑名/地标）
  };
  content_richness: {                // 可出题性
    score: number;                   // 0–1
    hard_detail_count: number;       // 肉眼可核对的固定细节数量
    detail_kinds: ('text'|'color'|'count'|'shape'|'number'|'orientation')[];
  };
  composition: {                     // Q3
    score: number;
    kind: 'single'|'collage';
    subject_ratio: number;
  };
  overlay: {                         // Q6
    ratio: number;
    suspect_regions?: [x, y, w, h][];
  };
  freshness: { shoot_time?: string; age_days?: number; age_confidence: 'high'|'low' };
};
```

**调用成本控制**：LLM 的视觉能力按"每图一次调用"计。素材量 = 每区域 30 条笔记 × 3 图 = 90 图，3 个区域 = 270 图。**优化：只对 L1 通过（≥2 MP 或拼图切格后）的图打分**，实测该步可筛掉约 23%（<2.5 MP 的 6/26 张）→ 约 208 次调用，可并行。

**评分合成（用于 S2 的 `material_quality`）**：
```python
def material_quality(bundle) -> float:
    scored = [s for s in bundle.image_scores if l1_pass(s)]
    if not scored: return 0.0
    top = sorted(scored, key=lambda s: compositable_score(s), reverse=True)[:3]  # 取最好的 3 张
    return mean(compositable_score(s) for s in top)

def compositable_score(s) -> float:
    if s.relevance.score < 0.6:      return 0.0        # Q1 一票否决
    if s.overlay.ratio > 0.35:       return 0.0        # Q6 一票否决
    fresh = 1.0 if s.freshness.age_days <= 180 else (0.7 if s.freshness.age_days <= 540 else 0.4)
    return (0.45*s.relevance.score + 0.35*s.content_richness.score
            + 0.20*s.composition.score) * fresh
```

### 4.2 L3：硬特征提取 schema（S4 出题的直接输入）

```ts
type HardFeature = {
  feature_id: string;
  kind: 'text' | 'color' | 'count' | 'shape' | 'number' | 'camera';
  value: string;                     // 已归一化的值（text 类保留原始书写含大小写）
  bbox: [x, y, w, h];                // 在**原始图**坐标系中的位置（归一化 0–1）
  confidence: number;                // 0–1
  source: 'ocr' | 'vlm' | 'text_body' | 'manual';
  verifiable_on_site: boolean;       // ⭐ 到期现场是否仍可核对（L2 的 freshness × 特征类型）
  puzzle_value: number;              // 0–1，能否支撑一道题
  overlay_suspect?: boolean;         // Q6 命中标记
};

// 各类特征的可出题性判定规则
const FEATURE_RULES = {
  text:   { min_conf: 0.85, min_mp: 2.0, on_site_stable: 'stable',   modes: ['M1','M3','M5'] },
  color:  { min_conf: 0.70, min_mp: 4.0, on_site_stable: 'stable',   modes: ['M1'] },
  count:  { min_conf: 0.80, min_mp: 4.0, on_site_stable: 'semi',     modes: ['M1'] },
  shape:  { min_conf: 0.75, min_mp: 4.0, on_site_stable: 'stable',   modes: ['M1','M2'] },
  number: { min_conf: 0.85, min_mp: 2.0, on_site_stable: 'volatile', modes: ['M3'], needs_review: true },
  camera: { min_conf: 0.65, min_mp: 8.0, on_site_stable: 'stable',   modes: ['M2'] },
};
```

**`on_site_stable` 的含义**（直接对应 Q4）：
- `stable`：建筑本体（砖色、砌法、立面结构、铭牌）——可长期使用
- `semi`：可能与季节/布置相关（花坛、临时装置）
- `volatile`：店招、票价、时刻表、门牌号——**必须**人工或实时接口复核（`needs_review=true`）

**实证支撑**：外滩 CP5 的验证物是"海关大楼钟塔 + 钟面时间"，属 `stable`；而 CP4 的"和平饭店绿顶"虽 stable，其**机位**（转角）可能因施工变化 → 归入 `camera` 类并要求人工确认。PolisSH 的"浦电路站更名"事件是 `volatile` 特征的极端案例。

### 4.3 文本侧特征提取（不依赖图像，往往更可靠）

`content` 正文可以直接产出**结构化事实**，且是**明文可溯源**的（比 VLM 的描述可信）：

```python
FACT_EXTRACTORS = [
  ("open_hours", r"(周[一二三四五六日]+)\s*(\d{1,2}[:：]\d{2})\s*[-–~至]\s*(\d{1,2}[:：]\d{2})"),
  ("free_entry", r"(免预约|免费|🆓)"),
  ("built_year", r"((?:18|19|20)\d{2})\s*年"),
  ("arch_style", r"(哥特式|ArtDeco|ART\s*DECO|巴洛克|新古典|折衷主义|石库门)"),
  ("机位描述",  r"机位|取景|拍摄位|同框|视角|打卡位|出片"),
]
```
**实测提取结果**（`region=外滩`+`scenarios=citywalk` 一次调用即得）：
```
上海邮政博物馆: open_hours="周三四六日 9:00-17:00", free_entry=True, built_year=1924, 机位="穹顶钟楼复古机位"
中国证券博物馆: open_hours="周二至周日 9:30-16:00", free_entry=True, built_year=1846, 特征="孔雀厅"
外白渡桥:       built_year=1908, 特征="全钢"
乍浦路桥:       机位="可拍邮政博物馆+陆家嘴日落"
```

**这是本专题最乐观的发现**：即使图片质量差到不可用，**正文的文本事实仍足以支撑 M5（知识问答）与 M4（社交互动）**，并可作为 A1.1 的 `on_site_source`。素材质量差**不等于**素材链路断。

---

## 5. 任务模式 × 素材质量要求矩阵（S4 的直接过滤依据）

| 模式 | 最低分辨率 | 必需特征类 | 必需 `on_site_stable` | overlay 上限 | 相关性下限 | 时效上限 | 素材不足时的替代通路 |
|---|---|---|---|---|---|---|---|
| **M1 实景观察** | 4 MP（单图）/ 拼图单格 2 MP | `text`\|`color`\|`count`\|`shape`（≥2 个） | `stable` | 15% | 0.7 | 540 天 | 文本特征（正文明文事实） |
| **M2 机位复刻** | 8 MP（参考图） | `camera` +（`shape`\|`color`） | `stable` | 15% | 0.7 | 540 天 | 正文机位描述（"站在马路对面拍全貌更赞"）+ 人工补拍 |
| **M3 文字补全** | 2 MP | `text`（OCR conf ≥0.85） | `stable` | **0%** | 0.8 | 不限（铭牌） | 现场补拍；否则本模式不可用 |
| **M4 社交互动** | — | — | — | — | — | — | 无素材依赖 |
| **M5 知识问答** | — | `text_body` 事实 | `stable`\|`semi` | — | — | 540 天（实体类）/ 不限（史实类） | 无素材依赖 |
| **M6 职业体验** | — | — | — | — | — | — | 依赖 `query_ticket` 的场馆在营状态 |
| **M7 游戏化** | — | — | — | — | — | — | 无素材依赖 |
| **M8 无障碍** | 同主模式 | 同主模式 | 同主模式 | 同主模式 | 同主模式 | 同主模式 | 同主模式 |

**读法**：S4 拿到某点位后，先查本表决定**可用模式集**，再与 `methodology §5 配伍矩阵` 求交。交集为空 → 触发 §6 降级链。

**矩阵的实证校准点**：
- M3 的 overlay 上限设为 **0%**：因为覆字直接污染 OCR，而 M3 的答案就是 OCR 结果。这一条由 Q6 推导，属本专题的原创约束。
- M2 的 8 MP 门槛来自 `camera` 类特征需要足够视野判断透视关系；外滩 CP3/CP6 的可用性论证依赖 9.7 MP 与 4.0 MP 的拼图。
- M1 的"≥2 个硬特征"来自外滩诸圣堂的实例——该建筑同时提供"红砖灰砖砌法/尖拱长窗/双坡顶+钟塔"三个可核对特征，正是这三点让 CP1 的"配色细节特写"成立。
- M5 的替代通路不止正文：**Q7 信息卡**（如 `note02_2.jpg` 的"时间窗 + 地点 + 免费"三段式）提供的结构化事实比正文抽取更可靠——它是人已经整理过的。路由为 `to_fact_extraction` 的图应连同其 `card_text` 一起入库。
- M2 的另一条线索源：**Q7 手绘路线图**（如 `note08_1.jpg` 的 6 个标签框）给出的是**人工核验过且顺序正确**的 POI 序列，可直接作为 S3 动线的候选解与校验参照。

---

## 6. 降级与兜底链

当某点位的素材不满足任何模式的底线时，按顺序尝试（**不允许直接丢点位**——点位是动线求解的输入，丢点会连带破坏 A2）：

### 6.1 D1 纯文本特征（最优先，成本最低）

用 §4.3 的 `FACT_EXTRACTORS` 从正文抽事实 → 支撑 M5。
```python
def fallback_D1(candidate) -> Optional[PointTask]:
    facts = extract_facts(candidate.material.texts)
    if not facts: return None
    fact = pick_best_fact(facts, prefer=['built_year','arch_style','open_hours'])
    return build_task(pattern='task.knowledge_qa',
                      question=f"{fact.scaffold}",   # 如"这栋建筑建于哪一年"
                      answer=fact.value,
                      on_site_source=f"{candidate.name} 的说明牌/立面铭牌")
```
**约束**：M5 的题面必须包含"现场哪里能核对"（`methodology §2 M5` 的硬规则）。

### 6.2 D2 街景替代

用街景服务（若可用）取该点位当前视角的实拍 → 重新跑 L2/L3。
**优势**：时效性天然最新（`age_days≈0`），且**无覆字**（Q6 不适用）、无版权问题（平台自有/授权）。
**劣势**：视角固定、可能有隐私模糊处理（人脸/车牌）、地库/室内点位不可得。
**建议**：把街景作为**独立素材通路**（与 UGC 并行），而非仅作兜底——它能直接解决 Q1/Q4/Q6 三类缺陷。

### 6.3 D3 跨区域复用

若某素材 Q1 判定为 `adjacent`（邻近区域，如从"外滩"查询得到"衡复"的武康大楼），**不要丢弃**——把它移交给它真正所属区域的素材池，供另一条探险使用。实现：素材池以**区域**为分区键，Q1 判定的 `region_match` 决定归属。

### 6.4 D4 人工补录

工作台提供"现场补拍上传"入口（`agent-architecture.md §9` 的 `add_manual_material` 动作）。补录素材**直接标记 `source='manual'`，跳过 L2 打分**（人工已背书），但仍需通过 L3 的特征标注（让 S4 可用）。
**流程闭环**（对应运营）：
```
灰度发现素材缺口 → 生成"补拍任务单"（点位 + 需要的特征类型 + 参考构图）
  → 运营/地推现场拍摄 → 上传 → 特征标注 → 回灌素材池（全城同类点位可复用）
```

### 6.5 D5 点位替换

最终兜底：从 S2 的候选列表（按 `score` 降序）取下一个点位替换。这一级会触发 S3 重解（`agent-architecture.md §7` 的 level-3 escalate）。

### 6.6 降级决策树（可直接编码）

```python
def resolve_material(candidate, spec) -> Resolution:
    usable = [m for m in ALL_MODES if satisfies_matrix(candidate.material, m)]
    usable = [m for m in usable if m in allowed_by(methodology.COMPAT, spec.format)]
    if usable:                      return Resolution(kind='ok', modes=usable)
    if facts := extract_facts(candidate.material.texts):
                                    return Resolution(kind='D1_text', fact=facts[0])
    if sv := streetview_fetch(candidate):   return Resolution(kind='D2_streetview', image=sv)
    if candidate.region_match == 'adjacent':
                                    return Resolution(kind='D3_reassign', target_region=...)
    if review_queue.can_request_photo():    return Resolution(kind='D4_pending_manual')
    return Resolution(kind='D5_replace_point')     # 触发 S3 重解
```

---

## 7. 端到端指标（供 `evaluation.md` 消费）

| 指标 | 定义 | 目标值 |
|---|---|---|
| 素材相关率 | Q1 判定 `region_match='target'` 的图 / 全部图 | ≥ 0.80 |
| 可用素材率 | 通过 §5 矩阵中**至少一个**模式的图 / 全部图 | ≥ 0.35 |
| 覆字污染率 | Q6 `overlay.ratio>0.15` 的图 / 全部图 | 观测值（不作为门槛，用于估计 M3 可用性） |
| 特征密度 | 每可用图的 `hard_detail_count` 中位数 | ≥ 3 |
| 文本事实产出率 | 有 ≥1 个结构化事实的点位 / 全部点位 | ≥ 0.60 |
| 降级触发分布 | D1/D2/D3/D4/D5 各占比 | D5 应 < 10%（D5 越多说明素材池越薄） |
| 素材链路耗时 | S2 检索 + L2/L3 的总墙钟时间 | ≤ 10s（P50） |
**灰度实测基线（本次 26 张样本）**：外滩记录人工认定的可用关键图共 **4 张**（`note03_1`、`note03_2`、`note03_3`、`note07_1`），即人工可用率约 **16%**；同时明确剔除 1 张 Q1 命中样本（`note07_2` ——本次逐张核验确认该图确为"上海迪士尼乐园"四宫格，与本查询区域完全无关）。若再叠加 §5 矩阵的门槛（`note02_1` 0.9 MP 被 L1 淘汰，多张 1.6 MP 图仅够 M2），**机器可用率约 12–16%**。
这个数字说明：**"质量差"是真的，但源头不是"没有好图"，而是"好图的比例低"**——所以治理策略的正解是**提高检索召回量 + 严选**（§3.3 的多路检索），而不是"想办法修图"（修图不解决 Q1/Q6，而这两类恰恰是致命缺陷）。

---

## 8. 待验证假设（诚实标注）

1. `query_content` 的 `region` 是否支持多片区叠加（实测传入 `region="外滩,圆明园路"` 生效，但两片区均为外滩源一带，**未验证跨区叠加的隔离效果**）。
2. 街景服务的可用性与覆盖度（D2 通路）**未实测**——依赖是否有可用的街景 API 及调用配额。
3. `imageList` 的最大长度（实测 3 张；`size` 是否影响单条笔记的图片数**未验证**）。
4. ~~平台是否提供图片的压缩前原图~~ **已验证（2026-10-17）**：`?proc=source/tripcommunity` **不是**缩放参数。带与不带该 query 的 HTTP 响应均为 `Content-Length: 3130757`、`image/jpeg`，解码后同为 `1731×2309`。即 `imageList` 给出的就是平台当前可提供的最大尺寸。→ **Q2 的约束无法通过改 URL 绕过**，只能靠"多路召回 + 严选"与 D2 街景通路。附带收益：CDN 支持 `HEAD`，因此 L1 的分辨率过滤可零带宽完成（只读 `Content-Length` 不能推像素，但可先按字节粗筛，再用一次 Range 请求读 JPEG SOF 段拿真实尺寸）。
5. **近似重复已实测**：对 26 张样本跑 aHash(8×8)，Hamming 距离矩阵中仅 `note02_2`↔`note02_3` = 2（同图不同裁切/色调），其余最近邻距离均 ≥12（无异构图重复）。→ 去重不能提升可用率，**12% 的基线是真实的**。结论：素材池唯一可靠的扩容手段是**跨笔记、跨 query 的横向召回**（§3.3 的多路检索计划），以及 D4 人工补录。
6. `poiList` 是否稳定返回**全部**关联 POI（实测 3 条笔记分别返回 5 / 26 / 13 个，数量差异大）——需确认返回数是否受 `size` 或笔记长度影响，因为这直接决定 S2 的召回上限。
