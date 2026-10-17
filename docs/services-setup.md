# 本地服务与外部接口配置

本项目使用 Node.js 24 内置 HTTP、SQLite 和浏览器原生模块。外部凭证只由服务端读取；未配置时仍可游玩精选活动。

## 1. 启动与存储

在仓库根目录运行：

```sh
node --env-file-if-exists=.env server.mjs
```

默认访问 `http://127.0.0.1:4173`。`npm run dev`、`npm start` 与上述命令一致，无须安装依赖或构建。请使用 HTTP 地址，不要打开 `file:///.../index.html`。进程停止后预览地址也会停止服务。

首次配置时，可将 `.env.example` 复制为 `.env`；**已有 `.env` 时只补填缺项，不要覆盖**。下列是变量示例，均非真实凭证：

```dotenv
AI_BASE_URL=
AI_MODEL=
AI_API_KEY=
CTRIP_MCP_URL=https://u.ctrip.com/faas/mcp
CTRIP_MCP_TOKEN=
HOST=127.0.0.1
PORT=4173
METROPUZZLE_DB_PATH=
```

修改 `.env` 后需重启服务。默认数据库是 `.local/metropuzzle.sqlite`，同时可能存在 SQLite 的 `-wal`、`-shm` 文件；自定义数据库位置可填写 `METROPUZZLE_DB_PATH`。迁移或备份时先停止服务，再复制数据库及仍存在的配套文件。不要只删除部分文件来“重置进度”。

`.env`、`.local/` 不应提交，静态服务也不开放它们。照片保存在浏览器 IndexedDB，匿名身份与当前状态保存在浏览器；服务器数据库不包含照片。清理浏览器数据会失去本机身份和照片，重启服务器则不会清空已有数据库。

## 2. OpenAI 兼容模型

填写三项：

```dotenv
AI_BASE_URL=https://your-provider.example/v1
AI_MODEL=your-model-name
AI_API_KEY=your-api-key
```

接口需兼容 `POST /chat/completions` 并接受 JSON 对象输出。`AI_BASE_URL` 可填 API 根路径或完整 `/chat/completions` 地址；模型名以服务商实际可用值为准。仅当三项配置有效时，`GET /api/config` 的 `aiEnabled` 才为 `true`；这只证明配置可读取，不等于模型调用成功。

支持严格结构化输出的提供方可额外设置 `AI_STRICT_SCHEMA=true`。默认使用 `json_object`，无论哪种模式，本地仍检查输出字段、长度、地点 ID、公开起点及隐藏名称泄露。不要对不支持该能力的服务盲目启用 strict schema。

### B.AI 配置

根据 [B.AI 接口文档](https://docs.b.ai/llmservice/api/) 与当前凭证的 `/models` 返回结果，本机使用以下非敏感配置：

```dotenv
AI_BASE_URL=https://api.b.ai/v1
AI_MODEL=gpt-6-luna
AI_REASONING_EFFORT=none
AI_TOKEN_LIMIT_FIELD=max_completion_tokens
AI_STRICT_SCHEMA=true
```

`AI_API_KEY` 另填本机 `.env`，不要提交。B.AI 的 [GPT-6 Luna 文档](https://docs.b.ai/llmservice/models/gpt-6-luna/) 说明该模型支持关闭推理和结构化输出；本任务只需受约束的短篇叙事。API 密钥的可用模型可能不同，模型名须以该凭证实际返回为准。

`AI_REASONING_EFFORT` 留空时不传推理参数；非空只接受 `none/minimal/low/medium/high/xhigh/max`，具体可用值由模型决定。开启推理时不发送 `temperature`。`AI_TOKEN_LIMIT_FIELD` 仅接受 `max_tokens`（默认）或 `max_completion_tokens`。请求不跟随重定向，配置变化会使旧模型缓存失效。

实际测试中，B.AI 的 JSON 对象模式要求消息中明确出现小写 `json`，现已同时放入系统说明与输入的 `outputFormat`。严格输出使用当前路线的地点 ID 与地点数量约束；所有返回仍须通过本地验证。服务失败只记录安全类别与 HTTP 状态，不记录供应商原始错误文本或凭证。

从网页“定制探索”启动生成，查看实际阶段和生成报告。成功模型结果显示 AI 叙事来源；未配置、超时、服务错误或输出不合规时显示精选内容或回退说明。模型仅选择公开起点并创作虚构故事，不生成未经核对的地点、标准答案或现场可达结论。任务和答案仍由确定性规则校验。

默认评测不调用真实服务：

```sh
node scripts/evaluate-agent.mjs --matrix --output /tmp/metropuzzle-agent-evaluation.json
```

在确认配置及调用额度后，真实模型验证使用：

```sh
node --env-file-if-exists=.env scripts/evaluate-agent.mjs --live --output /tmp/metropuzzle-agent-live.json
```

`--live` 会产生实际模型请求。报告只保留实际耗时、调用数、服务返回的 token 用量和门禁结果；没有用量时记录 `null`，不伪造成本。2026-10-17 本机已用 B.AI 完成真实生成与页面验证，详见 [验收记录](acceptance-2026-10-17.md#7-bai-真实模型接入)。该结论限于已测样本，不是所有模型、参数与主题组合均完成实网评估。

## 3. 携程 MCP

服务器使用 `CTRIP_MCP_URL` 和 `CTRIP_MCP_TOKEN`，以 Bearer 请求头发送 JSON-RPC；支持 JSON 与 SSE 响应。先执行 `tools/list` 读取当前工具定义，再依据公布的 schema 验证参数。文档样例不能替代实时 schema，尤其是酒店／门票的 `keyword` 与详细条件互斥规则。

2026-10-17，本机在用户明确授权后已配置凭证，并真实验证以下工具；仓库不携带凭证，也不代表任意克隆环境自动获得权限。

| 工具 | 本次验证内容 | 用途与边界 |
| --- | --- | --- |
| `query_content` | 上海外滩相关内容查询 | Agent 候选资料；UGC 不覆盖标准答案 |
| `query_rank` | 上海景点榜单 | 与既有地点精确匹配，只影响已公开点的起点推荐，不补造地点或扩大图 |
| `query_ticket` | 上海景点票务结果 | 展示真实名称和携程链接，游玩任务不要求买票 |
| `query_hotel` | 上海外滩住宿结果 | 住宿服务信息；不等于已开放跨城多日生成 |
| `query_restaurant` | 上海外滩餐饮结果 | 缺坐标不标为“附近 300 米”；地区搜索需明确范围 |
| `car_rental` | 上海取还车结果 | 使用车辆与供应商返回链接，不展示未核实租车价格 |

通过网页的出行服务入口检查服务来源、更新时间、触发理由和返回链接。`GET /api/config` 的 `mcpEnabled` 仅表示服务端配置齐备。接口联通、页面适配、下单与支付是不同状态；本项目不下单、不发券、不伪造库存、交易或核销事件。

实际响应可能使用嵌套字段：酒店／门票的 `basicInfo`、`additionalInfo`、`urlInfo`，餐饮的 `linkUrls`，租车的车型组与供应商列表。适配器只读取已识别字段，使用返回的 HTTPS 携程／Trip 链接；无法识别或无可信链接时给出空态／搜索词，不拼造商品详情地址。租车报价不能直接把分组展示值当作最终可订价格。

## 4. 缓存与失败处理

| 内容 | 当前有效期 | 处理 |
| --- | --- | --- |
| 成功 AI 活动 | 6 小时 | 同参请求合并；命中后仍重新校验；版本变化失效 |
| 精选生成活动 | 30 分钟 | 明确标为精选／缓存，不增加模型调用数 |
| 携程内容与榜单 | 6 小时 | 返回 `fetchedAt`、`expiresAt` 与来源状态 |
| 携程租车 | 1 小时 | 不据此保证当前报价或库存 |
| 其他携程服务 | 10 分钟 | 以最终携程页面为准 |

携程状态区分 `unconfigured`、`live`、`cached`、`stale`、`empty`、`unsupported` 和 `error`。请求失败且有旧缓存时显示过期，不冒充实时结果。相同外部请求合并；缺少工具 schema 或参数不符合要求时拒绝猜测调用。模型不合规回退不会写成成功 AI 缓存。

每个外部请求有超时边界；叙事阶段单次最多25秒、最多重试一次，其余已完成阶段不重复跑。同参共享请求等待最多70秒，页面总等待上限75秒，覆盖素材检索、两次叙事和校验预算。取消生成不会把不完整路线作为可玩活动。外部服务失败不影响已有精选谜题验答。

## 5. 常见问题

| 现象 | 检查方式 |
| --- | --- |
| 页面只剩链接或白屏 | 确认地址为本地 HTTP 服务而非 `file://`，并保持服务运行 |
| 提示不支持 `node:sqlite` | 使用 Node.js 24 或更新版本 |
| 端口已占用 | 确认是否已有预览进程；也可修改 `.env` 的 `PORT` 后重启 |
| 改了配置仍是精选／未连接 | 重启服务，查看 `/api/config` 开关；开关为真后仍需实际生成或查询验证 |
| AI 配置齐备但回退 | 检查模型名、接口路径、服务额度和 JSON 支持；不要把凭证粘到聊天或前端日志 |
| 携程返回空结果 | 核对查询地区和实际 schema；空结果不应补造商品 |
| 本机数据“消失” | 检查是否换了 `localhost`／`127.0.0.1`、端口、浏览器或清理站点数据；这些会使用不同站点存储 |
| 分享链接对方打不开 | 默认只监听本机；本机链接不是公网部署结果 |

公网运行还需要真实身份接入、限流、模型预算和数据库运维。当前匿名标识用于原型会话隔离，不能替代携程 SSO；隐藏内容在离线快照中存在，不能用于竞技防作弊认证。
