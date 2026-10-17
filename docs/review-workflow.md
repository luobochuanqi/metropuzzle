# 本地策划审核与活动生命周期

这是本机可运行的审核入口，按设计文档的 ReviewTask、五项人工核验和内容晋级条件实现。它使用独立的 `.local/review.json`，不读取 `.env`，不调用模型或外网，不修改服务数据库、线上货架或玩家进度。`official` 在这里表示本地官方候选；所有记录始终带 `productionApproved: false`。正式发布仍需要携程账号、部署与运营权限。

## 开始审核

使用 Node 24 或更高版本，在仓库根目录运行。输入可以是活动 JSON，也可以是 Agent 导出的 `{ "route": ... }`。

```sh
node scripts/review-adventure.mjs init --route .local/adventure.json --reviewer 审核者姓名
# 没有活动文件时，从已核对资料的精选题库建立待审核草稿（不会调用 AI）
node scripts/review-adventure.mjs init --theme history --duration half --reviewer 审核者姓名
node scripts/review-adventure.mjs list
node scripts/review-adventure.mjs show --id 审核ID
node scripts/review-adventure.mjs export --id 审核ID --out .local/review-v1.html
```

HTML 在左右两栏展示固定事实、观察位置、资料来源与题面、答案、三级提示，提供地图链接，记录已有现场材料路径和哈希。内容包含隐藏地点和答案，不能当作玩家分享页。未记录的现场图片不会凭空补出。打开地图是操作者自己的外部导航行为；CLI 本身不访问网络。

输出使用新文件名，避免覆盖已有证据或代码。可加 `--db 其他路径/review.json` 建独立账本。默认目录已被 Git 忽略。

## 动作输入

把动作保存为 JSON 后执行：

```sh
node scripts/review-adventure.mjs action --id 审核ID --file .local/action.json --reviewer 审核者姓名
```

支持：

| kind | 必需字段 | 行为 |
| --- | --- | --- |
| `edit_clue` | `stopId`, `newText`, `note`；可附三条 `hints` | 改题面与任务 prompt |
| `edit_answer` | `stopId`, `canonical`, `note`；可附 `accepted` 数组 | 同步标准答案与 task.answerSpec |
| `swap_pattern` | `stopId`, `patternId`, `note` | 仅单人固定景观白名单；可附新题面、摄影替代题 |
| `replace_poi` | `stopId`, `replacement`, `note` | 必须提供完整固定事实、来源、任务与重新设计的字卡；保留原图槽位及解锁关系 |
| `record_evidence` | 见下方 | 记录当前版本的真实人工核验材料 |
| `accept` | `note` | 硬性校验可玩且所有点完成人工检查后接受当前版本 |
| `waive` | `stopId`, `ruleId`, `note` | 仅记录提示体验项的例外决定；不会把硬性失败改成通过 |
| `reject` | `note` | 驳回当前审核并撤销接受状态 |
| `rerun` | 无 | 重跑现有确定性校验；不会伪称重新调用 AI 或到现场 |

题目修改会增加版本、保留旧快照、撤销审核结论、使旧现场材料不能认证新版本，并返回 `generated`。所有动作重跑已有 `validateAdventure`。不能通过改模式绕过真人、购买消费、临时活动等限制。终点替换涉及终局文本与全部字卡，必须以完整新活动重新建审核，不能仅换一个名称。

`grounding.field-check`、来源、稳定性、反检索、路网及其他安全未知项不能豁免。提示例外也不会覆盖不可玩结论；接受前仍需修复硬性问题。

## 真实人工核验

以下是字段模板，**不是已经发生的外业记录**。实际到场与三渠道检索完成后，由审核者填写真实时间、结果、说明和自己拍摄/保存的材料路径。不要把本文件或测试文件当现场证据。

```json
{
  "kind": "record_evidence",
  "stopId": "填写地点ID",
  "visitedAt": "填写真实核验时间（ISO 8601）",
  "statement": "我本人已完成所记录的现场检查与检索，并确认所附材料真实",
  "checks": {
    "exists": false,
    "public": false,
    "findable_5min": false,
    "unique_answer": false,
    "hint_graduated": false
  },
  "searches": [
    { "channel": "小红书", "query": "填写实际检索词", "searchable": true },
    { "channel": "大众点评", "query": "填写实际检索词", "searchable": true },
    { "channel": "街景", "query": "填写实际检索词", "searchable": true }
  ],
  "evidencePaths": ["填写实际现场及检索材料的本地路径"],
  "note": "填写现场位置、检查过程与发现的问题"
}
```

五项检查对应设计文档：答案物存在且公共可达、5 分钟内无提示定位、答案唯一、三渠道检索可解性、提示递进。每点至少附一份材料（可为包含现场照片与检索结果的完整报告）。文件记录绝对路径、大小和 SHA256；再次接受或晋级时核对文件仍存在且未改变。时间不可在未来，检查不能省略；缺材料不视为通过。

`human-recorded` 只表示操作者提交并接受了这些材料，程序不能证明操作者真的到过现场，也不会自动把资料核对改成现场认证。当前仓库的单元测试全部使用临时目录中的明显标注测试材料，不会生成真实生产审核记录。

## 晋级与降级

系统从会话明细重新计算，拒绝直接提供“完赛 30 次、评分 4.8”这类汇总数字。真实会话导出文件结构如下（省略号不是真数据）：

```json
{
  "reviewer": "核对导出来源的人",
  "statement": "我已核对该文件来自真实会话导出，不含演示、补写或虚构完赛记录",
  "sessions": [
    {
      "id": "实际会话ID",
      "explorerId": "实际匿名玩家ID",
      "adventureId": "实际活动ID",
      "routeHash": "审核HTML显示的活动内容SHA256",
      "mode": "onsite",
      "integrity": "clean",
      "finishedAt": "真实完成时间",
      "hintsUsed": 0,
      "rating": 5
    }
  ]
}
```

此格式是本地审核导入契约，需要从实际后台会话记录做字段映射，尚未与服务数据库自动绑定；不能把手填模板作为真实完赛数据。无来源确认、活动版本不符、重复会话/重复玩家、演示、非 clean 或无有效完成时间的记录不参与晋级。CLI 不会替操作者填入任何真实玩家记录。

```sh
node scripts/review-adventure.mjs metrics --id 审核ID --file .local/真实会话导出.json
node scripts/review-adventure.mjs transition --id 审核ID --to archived --file .local/真实会话导出.json --reviewer 审核者 --note 达到存档条件
node scripts/review-adventure.mjs transition --id 审核ID --to official --reviewer 审核者 --note 当前版本人工审核通过
node scripts/review-adventure.mjs transition --id 审核ID --to archived --reviewer 审核者 --note 官方活动轮换
node scripts/review-adventure.mjs transition --id 审核ID --to deprecated --reviewer 审核者 --note 固定设施变化需要下架
```

`generated → archived` 同时要求至少 30 位有效完赛者、加权评分 ≥ 4.2、零提示比例 ≥ 15%、反检索任务比例 ≥ 80%，并完成当前版本全部点位的人工安全核验。评分采用 `1 / (1 + 0.4 × 每点平均提示数)` 权重和 30 天半衰期；只计算实际提供的有效评分，缺评分不当作零分。反检索比例来自逐点三渠道人工记录，不来自答案长度、GPS 或模型猜测。

`archived → official` 要求当前版本 `accept`，并再次检查材料存在、完整且反检索比例达到 80%。不能直接 `generated → official`。官方轮换可回到 archived，所有状态都可按允许路径 deprecated；下架保留历史快照及审计，不删除玩家数据。

这是本地有权限操作者的工作流，不是防伪的生产认证服务：文件哈希可发现意外改动，不能阻止有本地写权限者伪造完整材料。正式接入需要受信会话导出、审核账号和权限控制。

## 修正经验与审计

```sh
node scripts/review-adventure.mjs draft --id 审核ID --out .local/adventure-reviewed-v2.json
node scripts/review-adventure.mjs corrections --id 审核ID --out .local/approved-examples-v2.json
```

`draft` 导出活动、审核摘要和审计。`corrections` 只导出当前已接受版本的题面/答案/事实/来源修正，可供后续策划经验库使用；不会把未审核的修正自动喂给模型。

账本写入使用互斥锁与临时文件替换，旧读者写入会被拒绝；审计记录串联前一项哈希，保存活动内容哈希与不可变快照，读取时核对一致性。异常退出若遗留 `.lock`，应先确认没有审核进程运行，再人工清理该锁；不要删除账本来绕过冲突。

验证：`node --test tests/review.test.js`。测试覆盖未核验不能接受、未知安全项不能豁免、证据变更失效、编辑重跑约束、晋级原始记录门槛、缺少人工材料不能接受、版本快照及本地 CLI 导出。
