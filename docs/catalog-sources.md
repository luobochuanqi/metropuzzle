# 上海地点库与谜题证据

核对日期：2026-10-17。规则、叙事和终局映射由 `ADVENTURE_CONTENT_VERSION` 管理；修改这些内容必须递增版本，并与地点库摘要一起纳入生成缓存键。`src/catalog.js` 共 22 个候选地点、4 个规划区域；其中 20 个 `research_verified` 可用于新 Adventure，2 个 `pending_field_review` 仅保留候选资料，不会被自动生成器选中。所有点位均未进行本项目现场踏勘，不能标为 `field_verified`。街区示意坐标未经过地图服务的步行导航核验。

## 来源与可用事实

| ID | 地点 / 固定事实 | 第一方或主管部门资料 | 状态与任务处理 |
| --- | --- | --- | --- |
| peace | 和平饭店北楼 / 绿色铜屋顶 | [上海市政府](https://www.shanghai.gov.cn/nw5827/20200905/0001-5827_632318.html) | research_verified；白天观察，不使用夜间灯光 |
| customs | 江海关 / 钟楼 | [上海市政府](https://www.shanghai.gov.cn/nw4411/20250929/222f09ea1ab4462592c433197d1d5330.html) | research_verified；只认固定钟面，不读取当前时间 |
| hsbc | 原汇丰银行 / 史料中的一对铜狮 | [上海通志，上海市政府](https://www.shanghai.gov.cn/shanghai/newshanghai/%E4%B8%8A%E6%B5%B7%E9%80%9A%E5%BF%97.pdf) | research_verified；提供史料做数量换算，不断言现存雕塑均为原件 |
| chenyi | 陈毅广场 / 固定地名 | [上海市规划资源局外滩规划](https://ghzyj.sh.gov.cn/ghgs/20191231/0032-174998.html) | research_verified；文化卡提取地名，不使用未核对的雕像姿态 |
| bridge | 外白渡桥 / 全钢结构 | [上海市档案馆](https://www.shda.gov.cn/archives/gdxw/202601/t20260120_76430.html) | research_verified；摄影任务由游客本人确认，文字备选回答材质 |
| postal | 邮政总局大楼 / 1924 年建成 | [上海市政府邮政博物馆介绍](https://english.shanghai.gov.cn/en-MuseumsGalleries/20241203/6209dcae678c4c1382372f79209be2ac.html) | research_verified；提供建成年份计算百年跨度，不编造现场铭文 |
| congress | 中共一大会址 / 石库门 | [上海市政府黄浦区介绍](https://www.shanghai.gov.cn/huangpu/index.html) | research_verified；从公共街面观察固定建筑特征 |
| zhou | 周公馆 / 入口户名牌 | [上海市政府修缮介绍](https://www.shanghai.gov.cn/nw4411/20240717/c1f49c022e80443fbe4c016eb7dd5641.html) | research_verified；文章明确记载户名牌文字 |
| sun | 孙中山故居 / 香山路 7 号 | [民革中央](https://www.minge.gov.cn/BIG5/n1/2026/0212/c415172-40664540.html) | research_verified；街面门牌，不含购票入馆 |
| yuyang | 新渔阳里 / 淮海中路 567 弄 | [上海市民政局](https://mzj.sh.gov.cn/lnb-wsws/20200518/MZ_LNB12_16565.html) | research_verified；不能与南昌路老渔阳里混淆 |
| fuxing | 复兴公园 / 法式园林文化 | [上海市文旅推广网](https://www.meet-in-shanghai.net/cn/tourist-attraction/fuxing-park-077263/) | research_verified；提供文化卡，不依赖季节花卉或新开夜游装置 |
| museum | 上海博物馆人民广场馆 / 圆顶方基 | [上海市政府](https://english.shanghai.gov.cn/en-Latest-WhatsNew/20240705/0514545f3deb415588bee550046e287f.html) | research_verified；两项形状组合，公共广场观察 |
| theatre | 上海大剧院 / 上扬弧形屋顶 | [上海市政府新闻办](https://touch.shio.gov.cn/jsp/jrsh_detail_mobile.jsp?id=20240312175933208) | research_verified；观察屋顶轮廓 |
| pearl | 东方明珠 / 球体轮廓 | [上海市政府景点资料](https://english.shanghai.gov.cn/en-ScenicSpots/20231205/19a5f5184eca45728fd57a4d4c8efc61.html) | research_verified；不要求数全部球体或付费登塔 |
| tower | 上海中心 / 螺旋外形 | [建筑设计方 Gensler](https://www.gensler.com/projects/shanghai-tower) | research_verified；不要求测算旋转角度 |
| jinmao | 金茂大厦 / 塔式层层收分 | [建筑设计方 SOM](https://www.som.com/projects/jin-mao-tower/) | research_verified；与连续旋转轮廓作区分 |
| swfc | 环球金融中心 / 高处贯穿开口 | [建筑设计方 KPF](https://www.kpf.com/project/shanghai-world-financial-center) | research_verified；避开不同视角下容易混淆的精确多边形问题 |
| lujiazui | 陆家嘴中心绿地 / 三头铜牛 | [上海市政府浦东新区介绍](https://www.shanghai.gov.cn/pudong/index.html) | research_verified；数量与动物组合，不使用喷泉状态 |
| riverside | 陆家嘴滨江大道 / 黄浦江两岸关系 | [上海市政府两岸规划批复](https://www.shanghai.gov.cn/nw12344/20200813/0001-12344_58088.html) | research_verified；提供固定地理文化卡 |
| erda | 中共二大会址 / 石库门里弄建筑 | [上海市政府静安区介绍](https://www.shanghai.gov.cn/jingan/index.html) | research_verified；街面外观 |
| sihang | 四行仓库 / 西墙坑洞 | [上海市政府静安区介绍](https://www.shanghai.gov.cn/jingan/index.html) | pending_field_review；当前资料不足以核实具体观察任务，不选入新路线 |
| taiping | 太平桥公园 / 固定水景 | [上海市政府黄浦区介绍](https://www.shanghai.gov.cn/huangpu/index.html) | pending_field_review；当前资料不足以确认观察点可达性，不选入新路线 |

这里只摘录支撑谜题所需的简短事实，未把媒体照片当作本项目现场照片。文化卡题会把参考事实明确提供给游客，区分“依据给出的资料推理”和“辨认现场特征”。官方网页未保证当日通行、天气、施工围挡和取景条件，正式上线前仍需现场复核。

## 玩法契约

- 新路线保持 `schemaVersion: 2` 与旧 `stops` 结构；`nodes` 仅是图索引，不重复故事内容。`origin` 区分官方库存和生成结果，游玩 session ID 由存储层独立分配。
- `region_unlock` 的半日路线为 2 个公开点、1 个支线隐藏点、1 个终局隐藏点；全天为 3 个公开点、2 个支线隐藏点、1 个终局隐藏点。支线 `on_any_k_of` 使用指定集合的任意 k 项，终局仍需完成所有前置任务。
- `score_rogaine` 初始公开全部非终点地点，允许自由排序；`sequential_chain` 从 2 个公开点出发逐步解锁。两者同样保留最终隐藏地点，禁止单公开点的强制起步。
- 终点已计入 `stops` 和预计路程，不是通关后的额外路程。阶段为 `locked → deduction → travel → complete`。终局推理只揭晓坐标与现场任务，正确完成终点任务才完成整局。
- `beginFinale` 与 `canBeginFinale` 检查前置任务；`solveFinale` 验证终点名称。金融主题的字卡把各站已答轮廓、雕塑数量和河流名称映射到文字，必须按实际观察选择对应项后再按卡号拼接；其余主题采用偶数位取字；`revealFinale` / `finishAssisted` 对物理终局只揭晓位置，并标注使用辅助，不伪造到场。
- AI 调整推荐起点只重排初始公开点，保留字卡编号、支线依赖与终点身份。完整来源、答案和隐藏坐标只存在服务端路线，客户端投影由 session API 处理。
- 旧存档没有 `finale.kind` 时继续原数字终局，不迁移成物理终点。旧字卡、答案、进度、时间均保留。
- `photo_replicate` 不上传或存储图片，由游客本人确认；文字备选可独立完成。验证结果为 `self_reported`，无 AI 视觉验证或真实到场保证。评分扣除自证与提示对应分数，完整性接口不把本原型标为具备可信竞技排名资格。
- 自定义兴趣从完整地点库匹配，优先同岸邻近点；缺少相关事实时明确说明回退，不生成不存在的商家或猜测铭牌。`district` 优先同一区域库存，缺少足够已核对点位时以 `scopeNotice` 明示相邻片区扩展；`city` 实际加入同岸的另一区域，仍不把跨江直线当作步行路线。标题和简短区域标签随实际候选区域变化。
- 四个主题各有独立虚构主线，每个地点有与其观察对象对应的短片段；历史与建筑事实来自证据字段，寻信剧情不作为历史事实。

## 与复旦参考任务的边界

复旦任务书借鉴的是区域解锁、任务卡和隐藏终点；仓库缺失的参考照片不能补写为“已识别”。本实现不使用与 NPC、工作人员、陌生游客协作的任务；不要求消费，不依赖临时海报、动态灯光、当前钟面时刻。所有地理或文化推理都能由单个游客依据提供信息独立完成。
