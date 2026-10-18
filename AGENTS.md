## 项目速览

携程黑客松作品「城境探秘」。pnpm monorepo + Go 单体：`apps/web`（React 19 + Vite，移动端 H5）构建后由 `apps/server`（Go 1.26 + SQLite）embed 成单二进制。仓库结构、运行方式、环境变量见 `README.md`；产品与体验设计见 `docs/design/`（质量参差，不是硬约束，与代码冲突时以代码和本文件为准）。

## 开发规范

- 代码注释用中文，简洁有效：写意图与约束，不复述代码。禁止 `// ====` 之类装饰分隔符。
- 错误显式处理，输出必要日志（Go 用 `log/slog`；HTTP 错误体统一 `{"error":"中文可读信息"}`）。
- Go 只用标准库 + `modernc.org/sqlite`；前端新增依赖需轻量且有明确理由。
- 不写样板测试。只给有风险的纯逻辑留测试（现有：`internal/play` 解锁/计分/终局，`internal/agent` 口令长度、Held-Karp、主题标签必须命中词库、视觉细节交叉印证，`internal/geo` 坐标往返）。
- 提交前跑 `pnpm check`。提交信息用中文、简短；行尾必须 LF（`.gitattributes` 已配置，新二进制扩展名要登记）。

## 核心契约（改动前先读）

- **API 契约**：Go `apps/server/internal/model/model.go` ↔ TS `apps/web/src/api/types.ts` / `client.ts`，字段 snake_case。改一边必须同步另一边。
- **公开视图**（`internal/play/view.go`）：答案、提示正文、碎片、终局口令、POI 真名都不下发；节点答对后才在 `GET /api/sessions/:id` 中披露真名与 `reveals`，已解锁节点才下发 `backdrop` 背景图。不要在前端绕过。
- **解锁图**：`Unlock{From:""}` 开局解锁；`on_solve` / `on_any_k_of` / `on_arrive`。有 `finale` 的活动里，`kind=final` 节点就是终局地点，它的谜题即终局口令：只能经 `POST /finale` 解开（`/answer` 会返回 409），`AllSolved` 不计它。
- **不点名、不泄答案**：线索标题、故事、题面不得出现 POI 名或答案；生成流水线的 S6 校验器（T3 / T9 为硬规则）会拒绝发布。
- **坐标一律 GCJ-02**（携程 / 高德口径）。地图统一走 `apps/web/src/map/CityMap.tsx`（MapLibre + 自托管 OSM PMTiles，`scripts/bake-tiles.mjs` 构建期裁切），组件内部才转 WGS-84。签约后的纸面展开（`map/Unfold.tsx`）直接截取 CityMap 做牛皮纸化贴图，不再有烘焙底图。
- **携程 MCP** 只经 `internal/mcp` 调用（带 SQLite 分级缓存与过期兜底）；`car_rental` 日价不可靠，不展示单价。
- **种子内容** 在 `apps/server/internal/seed/data/`；种子会话 id / token 必须以 `seed-` 开头（社区统计据此区分），时间写 RFC3339 `+08:00`，加载时会整体平移到"现在"。`profile.json` 的演示会话（`seed-me-`）只在内存中、不进 sessions 表，因此不进榜单/大厅/热度；`posts.json` / `events.json` 写入通用文档表 `docs`，只插入不覆盖（保留点赞与报名）。
- **步行路线**：`internal/geo` 调 OSRM（routing.openstreetmap.de，GCJ↔WGS 进出各转一次，SQLite 长缓存，失败退回估算弧线）。官方活动路段烘焙在 `seed/data/routes.json`（key = 两端 GCJ 坐标 6 位小数），改了官方点位坐标或节点顺序必须重新烘焙，否则会在启动时现场请求 OSRM。
- **前端视觉**：整个 App（含游戏内）对齐国内主流 App 版式。设计令牌在 `apps/web/src/styles/tokens.css`，组件统一从 `components/ui` 取（`kit.tsx`，`k-` 前缀类名）；纸境 / 火漆只保留在签约展开仪式里。实景图一律经 `Img` / `lib/img.ts` 取图——携程图床只接受白名单尺寸，任意 `_C_w_h` 会 400。
- **演示数据**：首页时间线、社区、活动、我的都预置了演示内容，与真实功能产出的数据并存。新增 mock 一律放进 `seed/data/`，不要写进前端代码。

## 部署

演示环境：`http://101.200.145.184:5090`，systemd 服务 `metropuzzle-mvp`，目录 `/srv/metropuzzle`（二进制、`.env`、`var/` 数据）。凭据不入库，向队长索取。

- 更新：`CGO_ENABLED=0 GOOS=linux GOARCH=amd64` 交叉编译（先 `pnpm build:web`）→ 上传为 `/srv/metropuzzle/metropuzzle` → `systemctl restart metropuzzle-mvp`。
- 看图缓存：生成时视觉挖掘按图片 URL 缓存在同一个 SQLite。新环境先跑一次 `genbench -data /srv/metropuzzle/var`（同法交叉编译 `./cmd/genbench`），把 57 个精调点位的看图结果预热进库，现场生成即可全部命中缓存（实测热缓存 13–22 秒）。
- 同机还有一个**无关的** `metropuzzle.service`（`/opt/metropuzzle`，Node，127.0.0.1:4173），名字相近，切勿改动其 unit、用户或目录。

## 哲学

我们要讲的不是"AI 做了个解谜游戏"，而是:
    把稀缺的、手工的、三个月一季的探险活动策划能力，压缩成分钟级、人人可用的AI 原生能力，并且用携程的交易生态把它变成一门生意。

## Agent skills

### Issue tracker

Issues are tracked in this repo's GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
