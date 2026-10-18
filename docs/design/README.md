# 城境探秘 MetroPuzzle —— 软件设计套件

> 携程黑客松参赛作品 · 写代码前的最终设计资产 · 2026-10-17

## 产品定位（一句话）

把"城市定向探险"这种已被验证但供给稀缺的体验（复旦 PolisSH：9 人 × 3 个月策划一季，单场 2200 人报名截停；中国坐标：政府多部门联办、一年一场、单日 78000 人次客流），用 AI Agent 压缩成**分钟级、人人可用的原生能力**，并以携程 MCP 数据生态作为商业转化管道，打造携程体系内的**探险社区**业务板块。

## 三层架构

| 层 | 回答的问题 | 设计文档 |
|---|---|---|
| 探险社区 | 用户从哪来、留在哪、如何反哺业务 | [community/](community/) |
| Agent 构建层 | 供给从哪来（核心生产力，本项目的技术护城河） | [agent/](agent/) |
| 人机交互层 | 体验值多少钱（"探险契约"美学，世界级工艺） | [experience/](experience/) |
| 总体架构 | 三者如何拼成一个可运行的系统 | [architecture/](architecture/) |

## 文档索引

- [finals-plan.md](finals-plan.md) —— 决赛改进方案：初赛反馈诊断、「金融都市」打磨、出题升级、多模态判定、路演叙事

### architecture/（负责人本人）

- [system-architecture.md](architecture/system-architecture.md) —— 技术栈选型、模块拓扑、运行时架构
- [data-model.md](architecture/data-model.md) —— 数据脊柱：Adventure 实体模型（节点-依赖图结构）
- [mcp-integration.md](architecture/mcp-integration.md) —— 携程 MCP 接口 → 探险生命周期 → 转化场景映射
- [demo-plan.md](architecture/demo-plan.md) —— 7 分钟演示脚本与 MVP 范围切割

### agent/（Agent 构建层）

- methodology.md —— 方法论库：赛制模板族 × 任务模式谱系 × 质量公理（调研经验蒸馏）
- agent-architecture.md —— 生成流水线架构：模块、schema、校验器、失败对策
- content-grounding.md —— 实景素材获取与质量治理（query_content 研究专题）
- evaluation.md —— 生成质量评估体系（golden set、指标、迭代回路）

### experience/（人机交互层）

- design-philosophy.md —— 交互哲学：为什么是"探险"而不是"表单"
- design-system.md —— 设计系统：色彩、字体、材质、动效、组件规格
- screens.md —— 全屏详细设计（含携程数据挂载页）
- map-unfold-sequence.md —— 3D 牛皮纸地图展开序列：电影分镜级技术规格

### community/（探险社区）

- community-prd.md —— 社区产品方案：货架、榜单、组队、生命周期、UGC
- growth-and-operations.md —— 增长飞轮、商业闭环、B 端想象、冷启动

## 阅读顺序建议

1. 评委视角叙事 → `architecture/demo-plan.md`
2. 开工顺序 → `architecture/data-model.md`（脊柱先行）→ 各层文档
3. 技术深度证明 → `agent/` 四篇

## 关键事实锚点（供所有文档引用）

- PolisSH 第五季任务书实物：`data/PolisSH-fudan-5/任务书.md`（启程→ABCD 区域→LOC 答题卡→隐藏区 X→PASSWORD→KEY→TUNNEL→FINAL 的非线性解锁结构）
- 外滩《建筑密码》实拍出题实证：`docs/bund-orienteering-design.md`
- 城市定向调研三篇：`docs/research/urban-orienteering.p{1,2,3}.md`
- 携程 MCP 接口文档：`docs/MCP-usage.md`；实测报告：`docs/trip-hackson-mcp-report.md`
