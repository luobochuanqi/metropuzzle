# 总体系统架构

## 1. 技术栈选型（选型即表态）

| 层 | 选型 | 理由 |
|---|---|---|
| 后端 | **Go**（单体，单二进制部署） | 仓库位于 Go 工作区；黑客松需要的是一个跑得稳、部署一条命令的产物；Go 的并发模型天然适配"并行调多个 MCP 工具聚合结果"的场景 |
| 数据 | **SQLite**（内嵌） | 黑客松阶段零运维；地点库、活动存档、榜单全部单文件。接口层按可替换 Postgres 设计，但不提前实现 |
| 前端 | **Vite + React + TypeScript**（移动端 H5 优先） | PRD 明确移动端 H5、不做 PC 端；生态成熟，评委现场手机扫码即开 |
| 3D 地图 | **three.js**（按需引入，独立 chunk） | 地图展开序列是唯一重渲染场景，懒加载隔离；WebGL 不可用时降级 2D（方案见 `../experience/map-unfold-sequence.md`） |
| LLM | 大模型 API（OpenAI 兼容协议），走环境变量配置 | 算力经费 1000 元/队，仅限直接算力消耗，需留发票 |
| 携程数据 | **trip-hackson MCP**（Streamable HTTP，直接 HTTP POST `tools/call` 模式） | 见 `docs/MCP-usage.md` 方式二：业务系统无需 MCP Client，普通 HTTP 调用即可 |

**不引入的东西**（同样重要）：不引入微服务、不引入消息队列、不引入账号体系（MVP 本地标识）、不引入地图 SDK 重依赖（导航跳转第三方地图 App，见 PRD 5.1.2）。

## 2. 运行时拓扑

```mermaid
graph LR
  subgraph 移动端H5
    UI[React App<br>交互层]
    Map3D[three.js 地图场景<br>懒加载 chunk]
  end
  subgraph Go 单体服务
    API[HTTP API 层]
    GEN[Adventure 生成器<br>编排 Agent 流水线]
    VAL[质量校验器<br>公理逐条校验]
    MCP[MCP 客户端<br>HTTP POST tools/call]
    DB[(SQLite<br>地点库/活动/榜单)]
  end
  LLM[大模型 API]
  CTRIP[携程 trip-hackson MCP<br>u.ctrip.com/faas/mcp]
  UI --> API
  Map3D --> API
  API --> GEN --> VAL
  GEN --> MCP --> CTRIP
  GEN --> LLM
  API --> DB
  VAL --> LLM
```

关键决策：**Agent 流水线住在 Go 进程内**，LLM 调用只是流水线中被编排的步骤之一（选点、出题、叙事、校验各自是独立调用，提示词即方法论库的实例化）。不做"一个万能 Agent 自由发挥"——那正是谜题质量不稳定风险的根源（PRD 8.2 高风险项）；流水线式编排让每一步可校验、可重生、可人工介入。

## 3. 请求路径（两条主链路）

**生成链路**（≤15s，PRD 6.1）：
`POST /api/adventures` → 参数解析 → 赛制模板选择 → 地点库筛选 + MCP 锚定 → 动线规划 → 任务实例化（LLM，按任务模式槽位填充）→ 叙事编织（LLM）→ 质量校验器（公理校验，失败局部重生）→ 持久化 → 返回 Adventure 完整图。

生成过程对前端是**流式可见**的（SSE）：每个阶段的进展即"生成等待页"的表演素材（交互层设计见 `../experience/screens.md`）。

**游玩链路**（实时，≤1s）：
`POST /api/sessions/:id/answer` → 答案规范化（大小写/空格/标点，答案格式锚如「2位，汉字」）→ 比对 → 更新解锁图 → 返回下一节点 + 叙事片段。所有状态推进是**纯图遍历**，不经过 LLM，保证现场响应实时。

**数据挂载链路**（转化触点）：
`GET /api/adventures/:id/services` → 按活动类型（城内/跨城）并行调用对应 MCP 工具（城内：car_rental/query_ticket/query_restaurant；跨城：query_flight/query_train/query_bus/query_hotel）→ 聚合裁剪后返回。映射规则详见 `mcp-integration.md`。

## 4. 与三层设计文档的接口

| 本架构消费 | 本架构提供 |
|---|---|
| `../agent/methodology.md` 的模板/谱系/公理 → 流水线与校验器的实现依据 | `data-model.md` 的 Adventure 图结构 → 前端渲染与社区货架的统一数据源 |
| `../experience/` 的屏与组件 → API 字段需求 | SSE 生成进度事件 → 生成等待页 |
| `../community/` 的榜单/生命周期 → 持久化与统计口径 | 完赛/评分事件 → 榜单数据飞轮 |

## 5. 部署形态

单二进制：Go embed 内嵌前端构建产物 + SQLite 文件落盘 + 环境变量注入（LLM Key、MCP Token）。`./metropuzzle` 一条命令起服务。黑客松现场不依赖任何外部基础设施（MCP 与 LLM 除外，均有静态兜底数据：地点库本地备份，对应 PRD 8.2 的携程接口失效预案）。
