# 数据模型：Adventure 实体（系统脊柱）

## 1. 核心洞察：探险活动的本质是"带依赖关系的节点图"

 PolisSH 第五季任务书实物（`data/PolisSH-fudan-5/任务书.md`）证明：**真实的优秀探险活动不是线性点位链，而是一张解锁依赖图**：

```
启程(地铁站解谜) ──→ 区域A×6题 ──┐
                 ──→ 区域B×6题 ──┼──→ LOC A-D(线索卡) ──→ 隐藏区X×6题 ──→ PASSWORD ──→ KEY ──→ TUNNEL ──→ FINAL
                 ──→ 区域C×6题 ──┤         ↑                                      ↑
                 ──→ 区域D×6题 ──┘    PZA-D(权限支线, ≥2道解锁后续) ──────────────┘
```

因此数据模型的脊柱是 **Adventure = 叙事世界观 + 赛制模板 + 节点图（Node）+ 解锁边（UnlockRule）+ 服务挂载点（ServiceHook）**。线性路线只是这张图的一个退化形态——模型按图设计，MVP 演示用链式，零浪费。

## 2. 实体定义（Go 结构即数据库 schema）

### Adventure —— 探险活动

| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | 主键 |
| title | string | 如「外滩建筑密码」 |
| theme | string | 主题标签（历史人文/金融都市/红色足迹/城市烟火/自定义） |
| worldview | text | 叙事世界观（PolisSH"来自地下的通讯"式序章，交互层契约叙事的文案源） |
| format | enum | 赛制模板：`sequential_chain` / `score_rogaine` / `region_unlock` / `closing_time` / `skill_card`（谱系见 `../agent/methodology.md`） |
| scope | enum | `intra_city` / `cross_city` —— 决定服务挂载策略 |
| city / region | string | 城市 / 区域锚点（如"外滩源→外白渡桥"） |
| duration_hours | float | 预估时长 |
| team_size | string | 建议人数（1/2/4-5） |
| origin | enum | `official`（货架精调）/ `generated`（Agent 实时生成）/ `archived`（社区沉淀复用） |
| quality | struct | 校验器输出：各公理得分、人审状态（`pending`/`approved`） |
| stats | struct | 完赛人数、评分、平均用时（社区榜单数据源） |
| created_at / created_by | — | 审计 |

### Node —— 节点（点位/谜题/叙事/终局的统一抽象）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | string | 主键 |
| adventure_id | string | 所属活动 |
| kind | enum | `checkpoint`（实地点位）/ `puzzle`（纯推理单元，如 PZA-D）/ `narrative`（剧情过场）/ `final`（终局） |
| poi_id | string? | 关联地点库点位（checkpoint 必填） |
| story | text | 点位故事/剧情片段（故事前置，PRD 5.1.3） |
| task | struct? | 任务实例（见 §3），narrative 节点可为空 |
| answer_spec | string? | 答案格式锚，如「2位，汉字」「3位，字母+数字」——PolisSH 实证的关键设计，既约束 Agent 生成也引导用户作答 |
| media | json | 素材引用（实景图、局部特写、参考机位照；来源与质量分见 `../agent/content-grounding.md`） |

### UnlockRule —— 解锁边（依赖关系）

| 字段 | 类型 | 说明 |
|---|---|---|
| from_node / to_node | string | 依赖方向 |
| condition | enum | `on_solve`（答对即解锁）/ `on_any_k_of`（K 选 N，如"PZ 解出 2 道"）/ `on_arrive`（GPS 到达） |
| params | json | 条件参数（如 k=2, of=[PZA..PZD]） |

MVP 链式路线 = 每个节点仅一条 `on_solve` 入边；`region_unlock` 赛制 = 区域汇合节点带 `on_any_k_of`。同一套存储，两种玩法。

### POI —— 地点库（PRD 7.2 字段规范的超集）

`point_id, name, longitude, latitude, tags[], introduction, landmark_feature, has_ticket`，增补：
- `region`（区域标注，动线规划的分桶依据，对应 PRD 8.2"地点库提前标注点位区域"）
- `verifiable_features[]`（结构化可验证特征清单：铭牌文字、颜色、数量、机位——任务实例化的原料）
- `source`（curated 人工精调 / mcp_content 笔记抽取 / mcp_rank 榜单导入）
- `content_refs`（query_content 笔记/图片溯源，供人审核对）

## 3. Task —— 任务实例（引导方式的统一载体）

引导方式不止谜题（调研任务谱系七类），但**存储上是同一个结构，行为按 mode 分发**：

```json
{
  "mode": "observe | photo_replicate | text_complete | social | quiz | experience | gamified",
  "prompt": "题面/引导文案",
  "hints": ["方向引导", "特征描述", "接近答案", "最终提示+设计原理"],
  "answer": { "type": "text|photo|gps|action", "value": "...", "tolerance": "..." },
  "rationale": "谜题设计原理（最终提示同步展示）",
  "verify": { "anti_cloud": true, "feature_ref": "verifiable_features[3]" }
}
```

- `answer.type=text`：规范化后字符串比对（答案格式锚先行提示位数）
- `photo`：MVP 用"拍照上传 + 人审/图观校验占位"，赛后接图像比对——Demo 期如实标注
- `hints` 固定四级（三级阶梯 + 最终提示），与 PRD 5.1.3 一致
- `verify.anti_cloud` 标记该答案是否通过反云玩家校验（公理见 `../agent/methodology.md`）

**模式命名规范**：`Task.mode` 的 7 个存储枚举是**唯一规范名**，与方法论谱系（`../agent/methodology.md` §2）的映射——`observe`←M1 `task.observation`、`photo_replicate`←M2、`text_complete`←M3、`social`←M4、`quiz`←M5、`experience`←M6、`gamified`←M7。M8 无障碍变体不是独立 mode，是正交修饰（与主模式叠加，如 `observe + wheelchair_accessible`），存储于 `task.accessibility` 可选字段。

## 4. 游玩态：Session

| 字段 | 说明 |
|---|---|
| id / adventure_id / team_name | 会话与活动引用 |
| unlocked_nodes[] / solved_nodes[] | 图遍历状态 |
| hints_used{node_id: level} | 提示消耗（成就与难度评估数据源） |
| started_at / finished_at / elapsed | 计时（榜单口径） |
| photos[] | 任务产出物（相册/结算页素材） |

MVP 无账号体系：Session 存 localStorage 令牌 + 服务端记录，个人档案即本地 Session 列表聚合（PRD 5.1.4）。

## 5. 社区沉淀：一条记录三种身份

Adventure.origin 的状态机即社区内容生命周期（详见 `../community/community-prd.md`）：

`generated`（一次生成）→ 完赛数据积累 → 高分活动转 `archived`（货架复用，直接省去重复算力——这是 one-paper 已承诺的"路线存档复用降低算力消耗"）→ 人工精调后升 `official`（四大主推位）。

## 6. 明确不做（MVP）

不做用户表、不做权限、不做 UGC 编辑器的存储（接口预留）、不做跨城市实体（scope 字段预留）。这些字段已留位，加时不改表结构，只填值。
