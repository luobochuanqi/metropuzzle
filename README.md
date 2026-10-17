# 都市谜境 MetroPuzzle

携程 AI Hackathon 参赛作品：把需要 9 人 × 3 个月策划的城市定向探险，压缩成分钟级的 AI 原生能力，并让每一场探险的每个节点都长出携程的交易触点。

- **Agent 构建层**：S0–S6 分阶段流水线（主题归一 → 赛制查表 → 三路召回 → Held-Karp 动线 → 特征驱动出题 → 骨架叙事 → 公理校验与局部修复），SSE 实时可见。
- **人机交互层**：「探险契约」体验——纸境 / 蓝图双材质域，盖章后 3D 牛皮纸地图展开，七种任务形态、四级提示阶梯、终局碎片拼合。
- **探险社区**：货架、人气 / 口碑 / 疾风三榜、组队大厅、个人档案与分享落地页；生成内容经完赛数据沉淀复用。
- **携程 MCP**：门票 / 租车 / 餐饮 / 酒店 / 高铁 / 汽车票 / 跟团游按剧情挂载（`query_content`、`query_rank` 用于供给侧召回）。

设计文档见 [`docs/design/`](docs/design/README.md)。

## 仓库结构

```
apps/web      Vite + React 19 + TypeScript（移动端 H5），构建产物输出到 apps/server/internal/webui/dist
apps/server   Go 单体：API、游玩引擎、生成流水线、MCP 客户端、SQLite 存储、内嵌前端
  cmd/metropuzzle         入口
  internal/agent          生成流水线 S0–S6
  internal/play           游玩引擎（纯图遍历，不经 LLM）
  internal/community      货架 / 榜单 / 大厅 / 档案
  internal/services       携程 MCP 服务挂载
  internal/mcp            MCP 直连客户端 + SQLite 分级缓存 + 过期兜底
  internal/seed/data      地点库与官方探险内容
docs/         设计文档、调研、MCP 文档
```

```mermaid
graph LR
  UI[React H5] -->|REST / SSE| API[Go httpapi]
  API --> PLAY[play 引擎]
  API --> GEN[agent 流水线]
  API --> SVC[services 挂载]
  GEN --> MCP[mcp 客户端]
  SVC --> MCP
  GEN --> LLM[OpenAI 兼容 LLM]
  MCP --> CTRIP[携程 trip-hackson MCP]
  API --> DB[(SQLite)]
  MCP --> DB
```

## 运行

依赖：Go 1.26+、Node 24+、pnpm 9。

```bash
cp .env.example .env        # 填 MCP_TOKEN；LLM_* 可选
pnpm install

# 开发：两个终端
pnpm dev:server             # :8080
pnpm dev:web                # :5173，/api 代理到 :8080

# 生产：单二进制（前端已 embed）
pnpm build
./bin/metropuzzle
```

| 环境变量 | 说明 |
|---|---|
| `MCP_TOKEN` | 携程 MCP Token。未配置时只能读本地缓存 |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | OpenAI 兼容大模型。未配置时语义阶段走规则词库与叙事骨架，流水线照常可用 |
| `ADDR` | 监听地址，默认 `:8080` |
| `DATA_DIR` | 数据目录，默认 `var`（SQLite 与上传照片） |

检查：`pnpm check`（前端类型检查 + `go vet` + `go test`）。

## 部署

演示环境 <http://101.200.145.184:5090>（systemd 服务 `metropuzzle-mvp`，目录 `/srv/metropuzzle`）。更新流程与注意事项见 [`AGENTS.md`](AGENTS.md#部署)，服务器凭据向队长索取。

## 当前进度（MVP，分支 `feat/mvp`）

已可用：

- 5 个官方探险（外滩建筑密码、金融都市、梧桐深处的来信〔区域解锁〕、老城厢烟火账本、平江夜行〔跨城〕），57 个 GCJ-02 点位
- 完整游玩链路：签约盖章 → 地图展开 → 七种任务形态 → 四级提示 → 终局碎片拼合 → 结算 / 评分 / 分享 / 档案
- 现场生成：DeepSeek 并行叙事约 10 秒；未配置 LLM 时模板模式 < 1 秒；3 小时 4 人自动走区域解锁
- 携程服务挂载实时可用：门票、餐饮、租车、酒店、高铁、跟团游

已知缺口（打磨方向）：

- 生成仅覆盖地点库已有片区：上海 6 片区与苏州平江路；扩城市需补 `pois.json` 并烘焙底图
- 照片任务为"上传即完成 · 待人审"，未做图像比对
- 组队为共享会话令牌，无实时同步（游玩页轮询刷新）
- 地图展开需在真机上复核首帧与降级路径
- 生成结果尚未做预存档兜底（现场网络不稳时的预案）

## 协作

- 从 `feat/mvp` 拉分支开发，PR 合回；提交信息用中文。
- 改动前读 [`AGENTS.md`](AGENTS.md)：开发规范、API 契约、解锁与终局语义、坐标与种子约定都在里面。
- 提交前跑 `pnpm check`。
