# 城境探谜 · MetroPuzzle

面向携程 App 内城市探索场景的单人 H5 原型。玩家从多个公开地点自由出发，通过固定景观与人文线索解锁支线，最后推理出隐藏目的地并完成终点任务。网站可独立运行，尚未嵌入携程 App 或接入携程登录。

## 启动

需要 **Node.js 24 或以上版本**，使用原生浏览器模块和 Node 内置 SQLite；前端 Leaflet 地图库已随仓库附带，无须安装依赖或构建。

```sh
node --env-file-if-exists=.env server.mjs
```

也可以使用 `npm run dev` 或 `npm start`。打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)，不要直接双击 `index.html`：页面模块、服务接口和离线壳需要通过 HTTP 服务加载。默认仅监听本机，可通过 `HOST`、`PORT` 修改。启动后应保持服务进程运行。

首次运行自动创建 `.local/metropuzzle.sqlite`。没有 `.env` 也可以使用精选活动；AI 与携程服务配置见 [服务接入说明](docs/services-setup.md)。已有 `.env` 时请补充配置，避免覆盖现有凭证。

服务器部署使用 [IP 部署说明](docs/deployment.md) 和 `deploy/` 中的 Nginx、systemd 配置；支持 HTTP IP 访问，HTTPS 专属的离线页面缓存需绑定域名后开启。

## 可游玩的功能

- **地点实景图**：22 个内置地点各一张实景照片，地点手记、公开地点列表和地图选中卡片复用同一资源；来源署名可展开，旧存档自动匹配。见[图片清单与许可](docs/place-photos.md)。

- **活动货架与定制**：四类上海主题；半日／全天、步行／骑行／地铁、补充兴趣、街区／上海同岸扩大范围。地点库含 20 个有资料依据的可选点和 2 个待审点，待审点不进入路线。
- **三种探索形式**：区域解锁、自由积分、顺序线索。所有形式至少开放两个初始地点。默认区域解锁的半日活动为 2 个公开点＋1 个支线＋1 个终点，全天为 3 个公开点＋2 个支线＋1 个终点；完成指定集合中的足够数量即可打开支线。
- **固定景观解谜**：观察、固定文字、文化知识、确定性线索与本人摄影。公开点自由选择，无须定位签到；摄影有文字备选，本人确认不等同 AI 验图或到访认证。
- **完整终局**：三级提示，第 4 次可揭晓答案原理；线索编号不随游览顺序变化。金融主题用观察结果选择映射项，其他主题采用提字规则。推理正确只解锁真实终点，完成终点任务后才结算。
- **进度与个人档案**：本地缓存、服务端会话、离线操作队列、旧存档导入、历史回看、足迹示意、徽章、等级、一次性评分和纪念卡。照片保存在当前浏览器，可下载或删除，保存时重绘图片以去除原文件元数据。
- **本机参考榜**：人气／口碑／疾风，展示公式、样本门槛及上海时间 04:00 的持久化快照；个人成绩可实时查看。演示记录不计入现场模式榜，所有成绩均未作到访或反作弊认证。
- **活动分享**：公开落地页只包含初始公开信息。访客可从分享快照独立开局；不会获得原玩家的私人会话或照片。本机地址仅在能访问该服务的环境中有效。
- **携程服务**：服务端发现实际工具参数、读取内容证据及出行服务，区分实时／缓存／过期／空结果／错误，采用返回的携程跳转链接。租车价格不自行推断，缺少坐标的餐饮不标成“附近 300 米”。
- **本地策划审核**：命令行建立待审草稿、导出事实与题面对照页、记录真实核验材料、修改题目并保留版本，按完赛与审核条件验证活动晋级。它不自动发布到玩家货架，详见 [审核工作流](docs/review-workflow.md)。

默认内容是**精选内容模式**。真实 AI 只在完整配置后启用，负责从公开候选中推荐起点和编写虚构叙事；地点事实、谜底和解锁依赖不会交给模型自由改写。故事不要求按推荐顺序阅读，也不要求从携程办公点出发。

## Agent 与验证

七阶段流水线包括参数规范化、赛制、候选证据、图检查、任务绑定、叙事和质量门禁；页面显示真实阶段事件。相同请求合并、内容版本缓存、模型阶段局部重试、超时取消及精选回退均有独立实现。运行报告将确定性检查与尚未完成的现场核验、视觉评价、抗检索评价分开。

```sh
node scripts/check.mjs
node --test tests/*.test.js
node scripts/evaluate-agent.mjs --matrix --output /tmp/metropuzzle-agent-evaluation.json
```

本地策划审核快捷入口（不会调用模型、发布网站或更改玩家进度）：

```sh
node scripts/review-adventure.mjs init --theme history --duration half --reviewer 策划者
node scripts/review-adventure.mjs list
```

用返回的审核 ID 按 [审核工作流](docs/review-workflow.md) 导出对照页、修改题目和记录现场材料；缺少真实材料时不会通过接受或晋级门槛。

测试包括图与终点状态、固定景观约束、模型响应校验、存档迁移、匿名会话隔离、幂等冲突、分享、榜单和 MCP 响应适配。服务端测试会监听本机临时端口；默认测试与评测使用模拟外部服务或精选内容，不消耗真实模型额度。评测添加 `--live` 才使用已配置模型。

2026-10-17 已获得本机携程接口授权，并实际验证 `query_content`、`query_rank`、`query_ticket`、`query_hotel`、`query_restaurant`、`car_rental` 返回结果。授权配置保留在本机忽略文件中，不随仓库分发。本机也已接通 B.AI 的 `gpt-6-luna`：历史全天六地点与金融半日四地点均完成真实 AI 生成，网页明确显示“AI 辅助叙事”；配置方法与验收样本见下方文档。

最终回归 **126项测试、36个代码文件语法检查、72种配置矩阵全部通过**；矩阵均为待现场审核，模型调用为0。已在浏览器走通自由选点、K选N解锁、物理终点、评分、纪念卡、分享、摄影与离线恢复；手机及桌面没有横向溢出。真实页面已展示酒店、租车、餐饮和门票结果。逐项证据见 [本轮验收记录](docs/acceptance-2026-10-17.md)；剩余现场及外部验证边界见 [需求实现与验证矩阵](docs/requirements-verification.md)。

## 接口入口

浏览器自动生成本机匿名标识，以 `X-Explorer-Id` 请求私有数据；这不是携程账号认证。主要入口如下，具体字段以当前代码和测试为准。

| 接口 | 用途 |
| --- | --- |
| `GET /api/config` | 公开能力开关，不返回凭证 |
| `GET /api/shelf`、`GET /api/adventures/:id` | 活动货架及公开摘要 |
| `POST /api/adventures/generate` | 按偏好生成，SSE 返回 `stage`、`result` 或 `error` |
| `POST /api/sessions`、`GET /api/sessions/:id` | 开局及恢复私人会话；支持 `adventureId` 或 `shareSlug` |
| `POST /api/sessions/:id/{answer,hint,finish,proof,select,rating}` | 验答、提示、终局、本人确认、选点、评分 |
| `POST /api/sessions/import` | 导入旧／离线记录，按未核验演示记录处理 |
| `GET /api/me`、`GET /api/board` | 本机档案及参考榜 |
| `GET /api/adventures/:id/services` | 根据已开放地点和服务偏好查询携程 |
| `POST /api/share`、`GET /api/share/:slug` | 创建分享及读取公开落地页 |
| `GET /api/agent/runs/:id` | 当前匿名用户的生成报告 |

生成偏好示例：

```json
{
  "themeId": "history",
  "duration": "half",
  "transport": "walk",
  "format": "region_unlock",
  "scope": "district",
  "interest": "老建筑"
}
```

`themeId` 支持 `history|finance|red|local`，`duration` 为 `half|full`，`transport` 为 `walk|bike|metro`，`format` 为 `region_unlock|score_rogaine|sequential_chain`，`scope` 为 `district|city`，`interest` 最多 120 字。`POST /api/routes` 仍保留为旧版兼容接口；新页面使用完整 Agent 入口。

## 文件与文档

```text
server.mjs                 HTTP、会话 API、SSE 与静态资源边界
src/app.js                 页面和交互
src/catalog.js             地点、固定特征、题目和来源
src/adventure.js           选点、三种图结构和终局
src/engine.js              确定性验答、提示、解锁和积分
src/map.js                 WebGL 展开与 SVG 地点示意
src/offline.js / sw.js     本机照片、待同步操作和离线壳
agent/                    七阶段流水线、证据归一和验证报告
services/                 SQLite、携程 MCP、服务结果适配
tests/                    Node 内置测试
```

- [本次范围与逐项验证](docs/requirements-verification.md)
- [本轮测试与浏览器验收](docs/acceptance-2026-10-17.md)
- [Agent 实现与门禁](docs/agent-implementation.md)
- [服务配置、缓存与排错](docs/services-setup.md)
- [本地策划审核与生命周期](docs/review-workflow.md)
- [地点事实与来源](docs/catalog-sources.md)
- [设计文档索引](docs/design/README.md)与 [PolisSH 参考任务书](data/PolisSH-fudan-5/任务书.md)

旧 PRD、交互模型和内容来源文件保留历史决策；关于当前点位数量、物理终点、接口和存储的描述，以本 README、当前代码及验证矩阵为准。

## 使用边界

谜题不依赖路人、NPC、店员、消费或临时事件。地点已经核对公开资料，尚未实地踏勘，现场开放、施工、标识可见性仍需复核。街道底图采用 Leaflet + OpenStreetMap，青绿色实线使用 OSRM 步行路网返回的完整道路几何，并显示步行距离和预计时间（不含游览）；只串联已公开、已解锁地点，不代表玩家 GPS 轨迹。22 处内置地点统一使用有地图来源的 WGS84 坐标，以建筑、雕塑或已标注门口为锚点；建筑中心不等于已确认入口。服务在 200 米内匹配道路，实际入口及通行以现场为准。路线失败时仅显示地点并允许重试，不生成直线替代路线。底图开启高清屏瓦片、整数缩放及原色合成，配置见 `public/map-config.js`；旧进度自动读取修正坐标，详见[坐标与清晰度核对](docs/location-audit.md)。离线简图只展示方位；不预下载或离线打包 OpenStreetMap 瓦片。

步行接口为 `POST /api/walking-route`，仅接收上海范围内的 2–24 个坐标。服务端默认使用 [FOSSGIS 的全球 foot 路由](https://routing.openstreetmap.de/about.html)，合并重复请求、缓存成功结果 24 小时、请求间隔至少 1.1 秒，并限制排队数量；浏览器复用结果 5 分钟，切换选中地点不会重复请求。公共服务适合低流量演示，正式部署请用 `WALKING_ROUTER_URL` 指向自建或有容量保障的 OSRM 步行图，不能用汽车路由冒充步行。详见 [步行路线实现与验证](docs/walking-routes.md)。

数据库保存在运行服务的机器；浏览器匿名标识、离线缓存和照片保存在当前浏览器。清除站点数据会失去匿名身份和本机照片，SQLite 备份不能代替照片导出。隐藏题目存在于离线数据中，隐藏只控制玩法，不构成防作弊保密。向公网部署前仍需真实登录、限流、预算、运维和隐私管理。

尚未提供真实多人、跨城多日路线、支付／发券／会员、UGC 发布、授权图片题面、AI 图像核验或生产质量认证。设计稿中的商业目标和性能数字未视为本次实测结果。
