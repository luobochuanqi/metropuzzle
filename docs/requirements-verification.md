# 需求实现与验证矩阵

核对日期：2026-10-17。对象为当前仓库代码与 `docs/design/README.md` 指向的四组设计文档；这是实现澄清与验收索引，不是生产上线证明。原设计稿保留用于追溯，**本文件及 `agent-implementation.md` 对本次可执行范围、字段含义、验证边界的澄清优先于旧设计稿**。用户明确要求仍具有最高优先级。

## 1. 本次约束与规范字段

1. 产品是携程 App 内城市探索模块的 H5 原型，先做单人体验。不实现真实组队、手机号交换、NPC、商家协作、路人问答或消费前置条件。
2. 任务只依赖固定景观、已有可靠文化资料与游客本人。实时钟面、天气、亮灯表演、临时展品、末班车、掷骰随机答案不作为必答线索。摄影由本人确认，必须有文字备选；不冒充图像识别或到访证明。
3. 多个初始公开点可自由选择，指定任务条件开启隐藏点；推荐起点可由配置后的模型在公开点中选择。未配置模型使用主题规则与精选素材，不能称为 AI 生成成功。
4. 当前城市仅上海，`scope=district|city` 表示街区或上海同岸扩大范围，**不是旧稿的 `intra_city|cross_city`**。实际跨城、多日、高铁路线生成未开放。街区资料不足时邻近扩展须通过 `scopeNotice` 说明。
5. `format=region_unlock|score_rogaine|sequential_chain`；`zone_unlock` 是区域解锁的输入别名。关门制、技能卡、枢纽赛制未实现，不能仅凭 schema 枚举声称支持。
6. `stops` 是地点、事实、题目和叙事的唯一内容源；`nodes` 是图索引，不重复拷贝故事。`task.featureRef` 指向本站 `features[].id`；答案为 `task.answerSpec={type:'exact',answers:[...]}`，保留旧 `stop.answers` 兼容。`initialVisibleIds`、`recommendedStartId`、`initiallyVisible`、`unlockRequires`、`unlockRule` 描述实际图。
7. `unlockRule={condition:'on_any_k_of',of:[id...],k}` 是指定集合的 K 选 N；普通隐藏点仍支持全部前置完成。物理终点为 `requiresFinale=true`，`finale.kind='location'`、`targetStopId`、`prerequisiteIds`。解出地名只揭示终点，仍需完成终点观察才算完赛。
8. `source/narrativeSource` 表示内容是否含模型叙事；`origin=generated` 只表示用户触发生成，不能据此判断用了模型。`research_verified` 表示资料核对，不等于 `field_verified`、人审上线、当天开放或抗检索通过。
9. `onsite` 是用户选择的体验模式，不是已核验到访。浏览器离线快照和静态目录包含任务数据，隐藏仅是玩法控制；服务端能隔离私有记录并拒绝未解锁提交，但不能据此宣称防作弊保密。
10. 当前匿名标识由本机保存，服务端按标识隔离；不是携程 SSO。分享只应暴露公开活动信息，私人照片、答案、个人会话不得因分享变为公开。
11. 图、距离和用时是街区级估算。地图上的示意线不是实测道路、GPS 轨迹或导航，实际行走通过外部地图。
12. 设计稿中“国内首个”“边际成本为零”“15 秒可替代三个月策划”、用户数、转化率、历史赛事数字和所谓实测性能并非本次代码验证结果，不作为已实现功能或验收证据。

## 2. 状态和验证记号

- **已实现／代码测试**：存在可执行代码及相应自动化用例；不自动包含视觉或实地验收。
- **已实现／待浏览器验收**：代码存在，尚需在实际页面检查交互、排版、手机尺寸和持久化；不等于功能未开发。
- **部分实现**：已有可用子集，右栏列出未实现部分。
- **待外部验证**：接口可配置或资料具备，但本次未验证真实平台、实地、设备或数据授权。
- **明确不做／后续**：被当前用户约束排除，或原稿本身属后续阶段。

测试简称：A=`tests/agent.test.js`；E=`tests/engine.test.js`、`tests/adventure.test.js`；S=`tests/server.test.js`；C=`tests/community.test.js`；M=`tests/services.test.js`；L=`tests/storage.test.js`；R=`tests/review.test.js`。这些是可运行验证入口；最终执行结果和浏览器证据见 [本轮验收记录](acceptance-2026-10-17.md)，本地运行见 README。

最终回归：126/126项自动化测试通过、36个JavaScript文件语法检查通过、72/72种配置可运行，矩阵全部为needs_review且模型调用为0。精选内容可玩与资料覆盖不等于现场认证。2026-10-17 经用户授权，携程 `tools/list` 及内容、榜单、门票、酒店、餐饮、租车六类查询实际返回结果。B.AI `gpt-6-luna` 已完成历史全天六地点和金融半日四地点的真实生成，七阶段、固定任务保护及网页来源标签已核对，详见验收记录。

## 3. 总体架构、数据与权限

依据：`architecture/system-architecture.md`、`data-model.md`、`demo-plan.md`。

| ID | 需求与本次解释 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| AR01 | 本地单服务、低依赖启动 | `server.mjs`、`package.json` | 启动／健康页／静态资源请求 | 已实现；使用原生 Node.js，未迁移 Go／React／Vite |
| AR02 | SQLite 持久化活动、会话、评分、事件、缓存、分享、运行报告 | `services/store.js` | S：重启后恢复、幂等写入 | 已实现／代码测试；使用 Node.js 24 内置 `node:sqlite` |
| AR03 | 图结构而非固定线性打卡 | `src/engine.js`、`src/adventure.js` | E：图合法性、非线性解锁、72 配置 | 已实现／代码测试 |
| AR04 | 公共点、隐藏支线、隐藏物理终点 | 同上 | E：指定 K-of、终局前置、完成最终任务 | 已实现／代码测试；公开数量随赛制和时长变化，至少两个 |
| AR05 | 真实地点≥20、至少两个区域、可追溯固定特征 | `src/catalog.js` | E：数量、特征引用、来源、待审排除 | 已实现／代码测试；20 个资料核对点、2 个待审点，非实地审核 |
| AR06 | 现场验答不依赖模型 | `src/engine.js`、`server.mjs` | E/S：规范化答案、同义词、错误不推进 | 已实现／代码测试 |
| AR07 | 三级提示＋答案原理出口 | `src/engine.js`、`src/app.js` | E；浏览器连续取四次提示 | 已实现／浏览器通过：三级提示后第4次揭晓答案原理 |
| AR08 | 游玩进度、提示、计时、物理终局状态恢复 | `src/storage.js`、`services/store.js` | L/C/S：旧存档迁移与各终局阶段 round-trip | 已实现／代码测试 |
| AR09 | 私有会话隔离、未解锁提交权限 | `server.mjs`、`services/store.js` | S：无身份 401、跨用户 404、隐藏点 403 | 已实现／代码测试；不是强账号认证或客户端答案保密 |
| AR10 | 幂等操作和乐观版本冲突 | 同上 | S：相同 opId 不重复推进、不同内容冲突、旧 version 409 | 已实现／代码测试；浏览器通过服务不可用答题、刷新、恢复后队列同步；更多冲突分支由用例覆盖 |
| AR11 | 静态资源白名单、目录穿越与符号链接边界 | `server.mjs` | S：配置／数据库／server 文件不可下载 | 已实现／代码测试 |
| AR12 | 旧浏览器数据导入不丢失 | `src/storage.js`、`server.mjs`、`src/app.js` | L/S：去重、损坏记录、未核验模式隔离 | 已实现；端到端导入待浏览器验收 |
| AR13 | 公开货架和分享不含隐藏题目／答案／私照 | `src/community.js`、`server.mjs` | C/S：公共投影字段和不同匿名用户 | 已实现／代码测试；新访客分享开局另见 CM15 |
| AR14 | 实时路网、开放时间、预约、门票状态 | `src/adventure.js`、`src/catalog.js` | 报告保留 unknown；需地图／场馆实际核验 | 待外部验证；不得把同岸直线估算当安全步行保证 |
| AR15 | 实际跨城生成、支付、携程登录 | 无生产实现 | 范围检查 | 明确后续；原稿演示卡和字段不构成真实能力 |

## 4. Agent 方法论与生成流水线

依据：`agent/methodology.md`、`agent-architecture.md`；细节见 `agent-implementation.md`。

| ID | 需求与本次解释 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| AG01 | 主题、兴趣、时长、交通、范围规范化 | `agent/pipeline.js: normalizeSpec` | A：非法主题／城市／人数／范围／形式拒绝 | 已实现／代码测试；只支持上海、单人 |
| AG02 | 赛制选择可审查，不由万能模型自由执行 | `src/adventure.js`、`agent/pipeline.js` | E/A：三形式／至少两个公开点 | 已实现／代码测试；规则选择，非模型选赛制 |
| AG03 | 从整个可用目录检索，不局限旧主题 13 点 | `src/adventure.js: pickStops` | E：陆家嘴自定义兴趣、未知商家降级 | 已实现／代码测试；关键词匹配＋同岸邻近排序，非开放世界搜索 |
| AG04 | 无素材时不编地点／答案 | `src/adventure.js`、`agent/grounding.js` | E/A：待审排除、未知兴趣说明、缺证据拒绝 | 已实现／代码测试 |
| AG05 | 图校验、公开起点和不变任务约束 | `agent/validate.js`、`src/ai.js` | A/S：隐藏起点、重复 ID、篡改任务／终局 | 已实现／代码测试 |
| AG06 | S1–S7 可观测阶段 | `agent/pipeline.js`、`server.mjs` | A/S：真实 running/complete/cached/retrying/failed 事件 | 已实现／代码测试与浏览器通过；七个实际阶段，编号与旧稿不同 |
| AG07 | 阶段真实耗时、模型调用与 token | `agent/pipeline.js`、`src/ai.js`、`agent/evaluate.js` | A：mock usage、超时、离线 0 次 | 已实现；无 usage 时为 null，不估造成本或调用量 |
| AG08 | 失败局部重试 | `agent/pipeline.js` | A：仅 S6 重试一次，上游规划不重复 | 已实现／代码测试；未实现所有阶段的自动纠错搜索 |
| AG09 | 超时／取消不把半成品送入玩家流程 | `src/ai.js`、`agent/pipeline.js` | A/S：永不返回 provider、有界超时、abort | 已实现；各外部阶段有边界，不承诺实网生成≤15秒 |
| AG10 | 完整 JSON 与 schema／规则校验 | `src/ai.js`、`agent/validate.js`、`src/engine.js` | A/S：缺字段、错 ID、重复站点、过大输出 | 已实现／代码测试；provider strict schema 为可选配置，本地始终校验必需内容 |
| AG11 | AI 仅推荐公开起点、写独立虚构故事 | `src/ai.js` | A/S：可提前提公开点、不得提其他隐藏点 | 已实现／代码测试；间接隐喻与语义泄漏未获外部认证 |
| AG12 | 不给模型精确坐标／标准答案／提示 | `src/ai.js` | S：检查 provider 请求内容 | 已实现／代码测试；地点资料仍可包含公开事实，不声称绝对无泄谜信息 |
| AG13 | 固定景观＋本人硬约束 | `agent/validate.js`、`src/ai.js` | A：NPC、购买、电话、亮灯、时钟、随机任务拒绝 | 已实现／代码测试；禁令不只是一段页面告示 |
| AG14 | 知识题必须有在地资料，摄影不阻塞 | `src/catalog.js`、`src/engine.js` | E：文化题来源、本人确认／文字备选 | 已实现／代码测试；不承诺每题必须不能网上搜索 |
| AG15 | 真正观测→变码→最终地点 | `src/adventure.js: metaClues` | E：金融观察匹配映射，错误观察不能拼正确地点 | 已实现一种较深玩法；其他主题仍是偶数位提字，不等同完整 PolisSH 多层密码链 |
| AG16 | 各主题与每站有不同故事，公开点自由顺序 | `src/adventure.js`、`src/ai.js` | E：主题 intro 区分、各站独立；A：重排仍可通关 | 已实现；叙事质量待用户试玩，不以字数或词表覆盖当质量认证 |
| AG17 | 未配置模型明确 curated | `src/ai.js`、`agent/pipeline.js` | A/S：无外部调用、0 modelCalls、来源标签 | 已实现／代码测试与浏览器通过；金融半日生成明确精选模式，后续 B.AI 真实生成也已单独实测 |
| AG18 | AI 失败可玩精选回退 | 同上 | A/S：超时／HTTP／结构失败，report fallback | 已实现／代码测试；回退不写成功模型缓存 |
| AG19 | 并发同参合并、有效缓存与内容版本 | `agent/pipeline.js`、`services/store.js` | A/S：一次调用、后续 cached、偏好／版本失效 | 已实现；内容发版须更新显式版本，不能只依赖包装函数字符串 |
| AG20 | 缓存／模板复用不称 AI 推理 | `agent/pipeline.js`、`src/app.js` | 事件状态＋来源显示检查 | 已实现；精选来源及complete阶段已浏览器核对，缓存来源由代码用例覆盖 |
| AG21 | 运行报告可查看且只归请求者 | `agent/evaluate.js`、`server.mjs`、`src/app.js` | S：runs 权限；浏览器生成报告 | 已实现；浏览器生成结果报告可见，运行报告权限由服务端用例覆盖 |
| AG22 | 人审状态与实地复核队列 | `services/review.js`、`scripts/review-adventure.mjs` | R：真实材料契约、版本绑定、编辑后失效 | 已实现本地策划CLI、对照HTML、版本证据与审核动作；不是生产账号工作台，尚无真实现场材料 |
| AG23 | 文档数学与门槛纠错 | `agent/validate.js`、`tests/agent.test.js` | “金色山峦”4字、2250米40分钟、3000米53.33分钟 | 已实现／代码测试；修正 DIV 定义方向，不沿用错误断言 |
| AG24 | 技能卡／随机步数／真人互动模式 | 无 | 范围和禁用规则测试 | 明确不做；与当前单人固定景观约束冲突 |

## 5. Grounding 与评估

依据：`agent/content-grounding.md`、`evaluation.md`。

| ID | 需求与本次解释 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| GR01 | articleId 去重、空标题补全、去 HTML／poi 标记 | `agent/grounding.js` | A：重复笔记与脏文本 | 已实现／代码测试 |
| GR02 | 证据 URL 安全化、不公开检索 token | 同上 | A：note/provenance 查询参数、非法协议 | 已实现／代码测试 |
| GR03 | POI 名称／别名对齐、固定 featureRef | 同上、`agent/validate.js` | A：匹配候选、不存在 featureRef 不升格 | 已实现／代码测试 |
| GR04 | UGC 只能为待审核候选 | 同上、`services/mcp.js` | A/M：未知响应形状、字符串 JSON 不当文章 | 已实现／代码测试；不覆盖目录标准答案 |
| GR05 | 拍摄时间与发布时间区分，未知保留 unknown | `agent/grounding.js` | A：未知日期、来源时间处理 | 已实现／代码测试；没有基于抓取时间虚构新鲜度 |
| GR06 | 不推断免费／建造年／现场必有牌子 | 同上 | A：免预约≠免费、任意年份≠建造年 | 已实现／代码测试 |
| GR07 | VLM 图文对应、图像分辨率／水印／构图评分 | 未配置 | 报告 visionStatus=unconfigured | 待外部验证；没有执行视觉打分、OCR 或置信度标定 |
| GR08 | 图片版权、街景授权、可分发性 | 无授权流程；页面不用外部 UGC 图作题面 | 素材来源与下发范围检查 | 待外部验证；文献可访问不等于图片可再分发 |
| GR09 | 时效、现场可读与安全可达 | feature evidence＋unknown 状态 | 报告 field-check / route.network | 待实地验证；文献链齐备仅允许原型运行 |
| GR10 | 缺素材、动态特征和硬失败门禁 | `agent/validate.js`、`agent/pipeline.js` | A：QUALITY_REJECTED、失败报告保留 | 已实现／代码测试 |
| GR11 | 指标通过／失败／未知分离 | `agent/evaluate.js` | A：unknown 不记成功 | 已实现／代码测试；productionApproved 永远 false |
| GR12 | 抗检索探针 | 未配置 | antiSearch=unchecked | 待外部验证；不能声明 anti_cloud_ratio≥80% |
| GR13 | LLM judge 引文必须存在 | `agent/evaluate.js` | A：不存在引文拒绝 | 接口校验已实现；真实 judge 未运行，分数为 null |
| GR14 | 完整 Golden Set／PolisSH 基准 | `scripts/evaluate-agent.mjs` | CLI 当前目录 24 组合；原始文件完整性核对 | 部分实现；当前目录72种配置可运行，非26样本golden；原任务书缺页不补造答案 |
| GR15 | 多样性、难度、主题、人评相关性 | 仅报告结构检查及来源覆盖 | 实际玩家／人工盲评 | 后续；无经验阈值和实地完成率数据，不制造评分 |
| GR16 | Experience Store、A/B骨架、阈值反馈闭环 | `services/review.js`、运行报告 | R：审计、修正导出；A/B仍后续 | 已实现本地审核账本、修正经验导出和审计；仅导出当前已接受版本，未自动注入模型或做A/B实验 |

## 6. 社区、生命周期和商业范围

依据：`community/community-prd.md`、`growth-and-operations.md`。

| ID | 需求与本次解释 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| CM01 | 默认四主题成品货架，生成是二级入口 | `src/adventure.js`、`src/app.js`、`server.mjs` | E：四 stable ID；浏览器首屏 | 已实现／390×844浏览器通过：四主题货架及公开点详情 |
| CM02 | 今夜／本周末／本周内只重排，不隐藏活动 | `src/app.js` | 浏览器切换，仍有四张卡，不新增虚构活动 | 已实现时间分片重排；不生成虚构活动，浏览器切换覆盖待补 |
| CM03 | 续玩态与多次未完成旅程 | `src/app.js`、`server.mjs` | 中断刷新、选择大厅会话 | 已实现；待浏览器验收 |
| CM04 | 低样本不虚构人数，≥20 才显示社会证明 | `src/community.js`、`src/app.js` | 构造0/19/20完赛，核对 completedCount | 已实现样本门槛和字段投影／代码测试；当前不显示假人数 |
| CM05 | 人气日／周／月、口碑／疾风周／月 | `src/community.js`、`server.mjs`、`src/app.js` | C/S：不支持日口碑／疾风、排除未完赛／未来／演示 | 已实现／代码测试；仅本机参考榜 |
| CM06 | 口碑按提示权重＋30天衰减，疾风同活动比较 | `src/community.js` | C：加权评分、同活动边界、明确公式 | 已实现／代码测试；不按步数或未核验GPS排名 |
| CM07 | 完成后一次性1–5星，不可修改 | `server.mjs`、`services/store.js`、`src/app.js` | S：未完成拒绝、重复幂等、改评分409 | 已实现／代码测试与浏览器通过；5星提交后按钮禁用 |
| CM08 | 排名门槛：人审＋抗检索＋样本量 | `src/community.js`、`services/store.js` | 资格标记与不足样本测试 | 本机样本门槛已实现；生产人审与抗检索尚未完成，本机榜不冒称携程排名 |
| CM09 | 榜单04:00批次与可持久化快照 | `services/store.js`、`server.mjs` | 时区边界、快照冻结和变化测试 | 已实现每日／周一／月1的上海04:00边界与持久化快照；首次读取时冻结，非已部署定时作业 |
| CM10 | 结算查看本人名次与相邻成绩 | `server.mjs`、`src/app.js` | S：rank 同活动；浏览器入口 | 已实现；待浏览器验收 |
| CM11 | 个人足迹、徽章、Lv1–9与积分 | `src/community.js`、`src/app.js` | C：已解点聚合、零提示加成、阈值 | 已实现；均为本机解题资产，非到访证据 |
| CM12 | 夜行／组队徽章不凭空授予，行政区不推测 | 同上 | C：未开放徽章、缺行政区不计 | 已实现／代码测试；当前不开放动态夜景题 |
| CM13 | 本机照片保存／下载／删除，默认无GPS | `src/offline.js`、`src/app.js` | 浏览器图像重绘、EXIF移除、重启／删除 | 已实现／浏览器通过选图、JPEG重绘、画廊、下载JPG、刷新保留及删除空态；测试图已清理 |
| CM14 | 纪念卡与公开活动分享 | `src/app.js`、`server.mjs` | 导出PNG、无隐藏地点／照片；S公共投影 | 已实现／浏览器通过：PNG实际下载，分享摘要只列初始公开点；示意线非GPS |
| CM15 | 分享落地页可由新匿名访客开局 | `server.mjs`、`src/app.js` | 两个匿名身份分享生成活动→开局→解题 | 已实现／浏览器通过shareSlug独立开局0/6；不同匿名身份隔离有服务端用例 |
| CM16 | generated→archived→official晋级 | `services/review.js`、审核CLI | R：30人／4.2评分／15%零提示／80%反检索及人审 | 已实现本地CLI版本与晋级／降级门槛、审计和经验导出；未与玩家数据库及公开货架自动发布绑定 |
| CM17 | 复用减少重复模型调用 | `agent/pipeline.js`、`services/store.js` | A/S：同参缓存、已有官方活动开局不调模型 | 已实现／代码测试；不宣称边际成本为零或60%复用率已达成 |
| CM18 | 组队、邀请、补位、短信交换 | 无可执行多人系统 | UI明确后续开放 | 用户要求本次不做；不照搬单个赛事换人规则 |
| CM19 | UGC笔记、点位提名、路线编辑 | 无发布编辑器 | 检查无伪提交入口 | 明确后续；游客本机照片不是已授权UGC素材池 |
| CM20 | 真动作埋点与事件白名单 | `src/app.js`、`server.mjs`、`services/store.js` | S：拒绝未知类型／限制payload；浏览器触发 | 部分实现；尚非完整转化漏斗，不伪造下单／核销事件 |
| CM21 | 自动券包／会员／消费积分 | 无业务授权和发券接口 | 确认不显示可领取的示例券 | 待真实业务接入，未实现实际权益 |
| CM22 | B端定制／年费／企业团建／运营日历 | 无后台 | 范围检查 | 商业方案后续，不属于本次已交付功能 |
| CM23 | CTR、CVR、复购、ROI、活动复用率看板 | 本机事件与完赛数据为基础 | 需实际用户／交易数据和归因口径 | 后续；原设计数字是目标或假设，不是当前业绩 |

## 7. 页面与交互

依据：`experience/design-philosophy.md`、`design-system.md`、`screens.md`、`map-unfold-sequence.md`。以下“待浏览器验收”必须由真实页面更新，不以截图设计稿或源码存在代替。

| ID | 原屏／需求 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| UX01 | S1/S1-D：货架与详情、先看公开点 | `src/app.js: shelfScreen/detailScreen` | 手机与桌面选择卡片、返回、公开信息 | 已实现／390×844浏览器通过：四卡片及公开点详情；多个公开点优先于旧稿首点规则 |
| UX02 | S2：三类榜切换、空态、来源与公式 | `src/app.js: boardsScreen` | 真实空／有记录／低样本／请求失败 | 已实现／浏览器通过三类切换、个人实时与自然月快照、同活动筛选、公式及空态；不预置假玩家 |
| UX03 | S3：单人大厅、继续未完旅程 | `src/app.js: hallScreen` | 多个会话恢复、未开始空态 | 已实现／浏览器通过大厅在两条未完成旅程之间恢复；组队为后续说明 |
| UX04 | S4：参数、兴趣、scope、玩法 | `src/app.js: contractScreen` | 输入边界、切换参数后实际路线改变 | 已实现／浏览器通过金融半日、几何兴趣、自由集点生成；其他参数组合由矩阵覆盖 |
| UX05 | S4：真实阶段、缓存、重试、取消 | `src/app.js`、`src/api.js` | 请求拦截慢网／abort／截断流／错误事件 | 已实现／浏览器通过七阶段与精选来源；取消、失败及截流尚未逐分支完成浏览器验收 |
| UX06 | S4：长生成的“先用未校验部分” | 不提供不完整图 | 失败时旧进度保留、精选回退 | 范围调整：只下发过门禁完整活动，不把后台未确认点当可玩 |
| UX07 | S5：6.4秒地图展开、点位与红线 | `src/map.js`、`src/styles.css` | 录屏测时、跳过约0.9秒、结束能选择地点 | 已实现／浏览器通过完整展开后选点；自研WebGL＋SVG，不是three.js；精确录屏测时未执行 |
| UX08 | WebGL失败／慢帧／减少动态效果降级 | `src/map.js` | 禁用WebGL、CPU节流、reduced-motion | 待浏览器验收；不承诺旧稿精确机型帧率与包体测量 |
| UX09 | 单RAF时间轴、卸载释放资源 | `src/map.js`、`src/app.js` | 多次进入离开、context lost、内存观察 | 代码已实现；性能与资源释放待浏览器验收 |
| UX10 | 真实道路红线／底图／比例尺 | `src/map.js` | 核对“相对位置示意”标签 | 部分实现；仅经纬度投影＋示意线，没有路网polyline或官方地图底图 |
| UX11 | S6：公开点自由选、解锁条件与进度 | `src/app.js: boardScreen/dependencyLabel` | 逆序答题、K-of解锁、旧已解点回看 | 已实现／浏览器通过桥先于推荐起点、2/3公开点解锁两支线、自由顺序完成 |
| UX12 | 地点故事先于题面、外部地图导航 | `src/app.js: storyScreen` | 点位→故事→任务→返回、导航后恢复 | 已实现／浏览器通过故事→任务→返回；外部导航的返回兼容性未逐设备验证 |
| UX13 | S7：observe/text_complete/quiz/gamified | `src/app.js: taskScreen`、`src/catalog.js` | 各模式至少一题、错误保留输入、正确反馈 | 已实现／浏览器通过错误拒绝、提示后正确验答及积分100；全部模式由引擎用例覆盖 |
| UX14 | S7：摄影自证＋文字替代 | `src/offline.js`、`src/app.js`、`src/engine.js` | 图片选择、取消、本人确认、文字备选 | 已实现／浏览器通过摄影本人确认对话框、self_reported提交文案和文字备选；不冒称AI验图或到访认证 |
| UX15 | S7：局部特写／缺字照片／放大 | 无外部授权题图 | 验证不伪造素材存在 | 部分实现；现为固定特征文字题，图片题面需授权素材 |
| UX16 | 答案格式前置与同构输入 | `src/app.js`、`src/catalog.js` | 检查 answerSpec label 的真实覆盖、同义词可用 | 部分实现；通用文本输入，不强制每题拆字格以免拒绝同义词 |
| UX17 | S8：逐级提示、用量、答案原理 | `src/app.js: hintSection` | 四次点击、输入草稿保留、刷新计数 | 已实现／浏览器通过前三次提示与第4次原理揭晓；内联展开，非强制抽屉 |
| UX18 | S9：Meta线索、推理地名、终点任务 | `src/app.js`、`src/engine.js` | 金融完整流程、错误映射、辅助标记、最终观察 | 已实现／历史主题浏览器通过推理地名后仍需终点观察；金融映射终局由自动化覆盖 |
| UX19 | S10：结算计时／提示／评分／卡片／档案 | `src/app.js: resultScreen` | 重复提交、刷新、归档、分享失败不丢进度 | 已实现／浏览器通过结算、5星锁定、PNG下载和分享；每类失败分支不等同全端验证 |
| UX20 | S11：足迹、徽章、等级、历史、设置 | `src/app.js: profileScreen/recordScreen/settingsScreen` | 老存档、演示标记、设置持久化 | 已实现／浏览器通过档案、演示标记与照片刷新保留／删除；旧档迁移有代码测试，设置未逐项专项验收 |
| UX21 | S12：服务来源、触发理由、未配置和失败 | `src/app.js: servicesScreen` | unconfigured/cached/stale/empty/error/mock live | 已实现／实网及浏览器通过酒店、租车、餐饮、门票真实结果；门票明确外观任务无需买票 |
| UX22 | S12：预订链接／复制词／状态保存 | `src/app.js`、`services/catalog.js` | bookingUrl字段、离开返回、下一目标参数 | 已实现／浏览器看到真实H5链接、参考价和服务结果，未执行购买；跨应用返回兼容性不作全端保证 |
| UX23 | S13：分享落地→活动预览→开局 | `src/app.js`、`server.mjs` | 新浏览器匿名身份访问分享URL | 已实现／浏览器通过分享预览和独立0/6开局；本机URL不等于公网可访问 |
| UX24 | S14：加载／空／错误／离线 | `src/app.js`、`src/api.js`、`sw.js` | 阻断API、断网、恢复网络、错误后仍可回货架 | 已实现／浏览器通过服务不可用时答题、刷新与恢复；首次离线访问不支持 |
| UX25 | 离线队列、幂等同步与待同步标识 | `src/offline.js`、`src/app.js`、`server.mjs` | 断网答题→刷新→联网，队列顺序／冲突 | 已实现／浏览器通过1条离线队列、刷新保留1/4、恢复后队列清空、再刷新仍1/4 |
| UX26 | 已访问应用离线壳与本机照片 | `sw.js`、`src/offline.js` | 离线重载、SW更新、配额／权限失败 | 已实现／浏览器通过服务不可用时离线壳重载；存储配额／浏览器清理情形未全测 |
| UX27 | 纸／蓝图两域、红线、简洁信息层级 | `src/styles.css`、`src/icons.js`、`src/app.js` | 所有屏人工视觉检查 | 已实现／手机与桌面主流程视觉核对；纸与蓝图界面，最终截图另记验收记录 |
| UX28 | 响应式、安全区、按钮触达、强光 | `src/styles.css`、`src/app.js` | 375/390/720视口，放大字体，强光设置 | 已实现／390×844、1440×900、1280×720均无横向溢出；放大字体与真机强光未做专项认证 |
| UX29 | 标题／标签／焦点／键盘／读屏等价 | `src/app.js`、`src/map.js`、`src/styles.css` | Tab/Escape、焦点锁、屏幕阅读器、无WebGL | 待浏览器验收；不能因有aria属性宣称完整无障碍认证 |
| UX30 | 屏幕性能、耗电、字体子集与设备基准 | 当前无设备基准集 | 真机Profiler／网络与包体测量 | 待外部设备验证；不复用设计稿“实测”结论 |

## 8. 携程 MCP 与外部服务

依据：`architecture/mcp-integration.md`、体验 S12 与增长商业触点。

| ID | 需求 | 实现文件 | 验证方式 | 状态／边界 |
| --- | --- | --- | --- | --- |
| MC01 | 服务端凭证、HTTP JSON-RPC/SSE兼容 | `services/mcp.js` | M：请求头、JSON/SSE解析、错误 envelope；实网查询 | 已实现；凭证经用户授权仅配置在忽略的 `.env`，六类携程工具已实网返回 |
| MC02 | tools/list 实际 schema 优先、缺参不猜 | 同上、`services/catalog.js` | M：schema不符、未知工具、无参数组合；真实工具定义 | 已实现；已按实际酒店／门票／餐饮／租车字段适配，不能把未测交通工具算作实网通过 |
| MC03 | 分级TTL、相同请求合并、过期不冒充实时 | `services/mcp.js`、`services/store.js` | M：live/cached/stale/empty/error、超时 | 已实现／代码测试；并非所有外部状态已实网复现 |
| MC04 | query_content 给Agent候选证据 | `services/mcp.js`、`agent/grounding.js` | M/A：结构化笔记提取、无法识别即unsupported；实际内容响应 | 已实现且已获授权实网返回；UGC 保持待审核，不覆盖固定事实答案 |
| MC05 | query_rank已有公开点起点加权 | `services/mcp.js`、`agent/grounding.js` | M/A：真实9条榜项解析、别名精确匹配与缓存 | 已实现真实榜单提取与精确POI匹配，仅影响既有公开点起点推荐；不扩大图、自动灌入未审事实或伪造点位 |
| MC06 | 票务／附近餐饮／远距租车上下文触发 | `services/catalog.js` | M：票务属性、指定两点距离、餐饮300米可核对坐标 | 已实现自动触发及手动查询；浏览器通过酒店／租车／地区餐饮／金茂门票；未知距离明确标注 |
| MC07 | 租车不展示异常价格；未知结果不造商品 | 同上、`src/app.js` | M：未知形状、无可信链接、价格null | 已实现／浏览器通过5辆真实车辆不显示dailyPrice；最终价格／可订状态以携程页为准 |
| MC08 | 跨城交通／住宿预订模块 | `services/catalog.js`有触发和查询适配 | M：测试路线跨城／住宿条件 | 部分实现；当前生成器不产跨城路线，未开放真实端到端交通比价 |
| MC09 | 低价日历、候补／学生票、酒店多条件筛选 | 工具allowlist部分存在，无完整产品流程 | 实网字段与页面验收 | 未实现；不能伪造余票、到站时长或价格 |
| MC10 | query_tour下一程、真实券包与会员联动 | 无真实发券／会员／交易回调 | 业务系统授权和验收 | 后续，不假造可领取权益 |
| MC11 | 跳转携程／回程／归因 | `services/catalog.js`、`src/app.js`、`server.mjs` | HTTPS携程域链接、交互事件、状态恢复 | 部分实现；无实际订单、核销、跨应用回调归因 |

## 9. 本轮验收记录

完整操作证据和最终检查数量见 [2026-10-17验收记录](acceptance-2026-10-17.md)。

- [x] 最终126/126项测试、36个JavaScript语法文件、72/72种配置通过；矩阵均为needs_review、模型调用0。
- [x] 390×844货架与详情；桥先于推荐起点、错误验答、2/3解锁、历史终局与终点任务。
- [x] 三次提示和第4次答案原理；5星一次性评分；演示成绩排除。
- [x] 金融半日自由集点生成真实七阶段，明确精选模式，显示100积分。
- [x] 服务不可用答题→1条待同步→离线刷新1/4→恢复服务同步清空→再刷新仍1/4。
- [x] 纪念卡PNG实际下载；分享摘要仅公开点；shareSlug独立新开局0/6。
- [x] 用户授权后的携程tools/list与六工具真实查询；页面酒店、租车、地区餐饮和金茂门票真实结果。
- [x] 笔记与榜项真实解析；大区名称不冒充具体POI；凭证不进入仓库和前端。
- [x] 摄影本人确认、照片保存／下载／刷新／删除；移动390×844、桌面1440×900及1280×720无横向溢出。
- [x] 最终[手机截图](qa/metropuzzle-mobile.jpg)与[桌面截图](qa/metropuzzle-desktop.jpg)已保存并查看；无横向溢出及控制台错误。
- [x] B.AI 真实模型：历史全天六地点、金融半日四地点均成功，网页来源与真实调用记录一致；未声称72组均实网测试。
- [ ] 实地踏勘、UGC授权、真机性能和完整无障碍：当前不作通过结论。

代码测试、浏览器交互、公开资料核对、真实接口返回与生产上线是不同完成状态。未执行的外部／现场检查不因本机测试通过而升级为通过。
