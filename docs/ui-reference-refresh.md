# 参考图 UI 更新（2026-10-17）

## 视觉依据
- `assets/探险社区旅行应用界面展示.png`：白色卡片、深青绿、紧凑移动端、城市封面和清晰导航。
- `assets/携程 AI 城市探险全链路海报-high.png`：城市天际线、主题图卡、地图和任务层级。
- 保留城境探谜作为携程功能模块的定位。主题、规则、公开地点和谜题解锁关系不因装饰素材改变。

## 本次落地
- 首页城市头图、桌面四列与手机双列主题卡片、继续探索入口与简化的定制入口。
- 活动详情统一为封面、核心信息、公开地图、故事和地点列表；来源说明保持可展开。
- 解谜页使用浅色题目卡、独立答题区、青绿提示区。移动端输入字号为 16px。
- 个人页统一档案、统计、徽章样式；徽章条件点按展开。
- 共用主题覆盖定制、地图、故事、服务、榜单与完成页；保留强光模式。
- 离线缓存包含新样式和封面；离线精选状态仍明确显示。

## 资源来源与生成方式
四张装饰封面使用内置 `image_gen` 生成，未使用 CLI 或外部图片下载。原始生成图保留于 Codex 生成目录；仓库中的副本仅转换为 JPEG（质量 80，像素尺寸不变），合计约 2.7 MB。页面标注“AI 主题意象”，不作为题目参考图或现场事实依据。

| 文件 | 使用位置 |
| --- | --- |
| `public/covers/skyline.jpg` | 首页头图、金融都市封面 |
| `public/covers/history.jpg` | 历史人文封面 |
| `public/covers/red.jpg` | 红色足迹封面 |
| `public/covers/local.jpg` | 城市烟火封面 |

### 最终生成提示词

#### skyline

A cinematic editorial travel photograph of the Shanghai Pudong skyline seen across the Huangpu River, Oriental Pearl Tower left of center, Shanghai Tower and other skyscrapers on the right, warm sunset fading into desaturated blue sky, teal water, elegant atmospheric depth. Wide landscape 3:2 image. Skyline in lower two-thirds, open sky on top left for a web heading. Modern premium Chinese travel app cover. Entire image is a single photo, no typography, no logos, no frames, no UI. Decorative city mood artwork, not a puzzle reference.

#### history

A premium editorial travel photograph evoking historic Shanghai Bund architecture, one grand early twentieth-century European-style stone building with a domed corner tower, intricate warm cream facade, dark green mature trees partly framing its base, clear soft blue late-afternoon sky. Wide landscape 3:2 composition, building fills frame, sophisticated natural muted teal and warm stone palette. Entire image single scene. No text, no people posing, no signage, no graphic overlays, no border, no UI. Decorative architectural mood artwork, not evidentiary imagery.

#### red

A premium editorial travel photograph evoking Shanghai's historic shikumen lanes: dignified two-storey red brick building, weathered dark stone portal, classic black tiled roofs, leafy green plane tree on the left, soft warm morning sunlight, serene small lane. Wide landscape 3:2 composition, brick building centered. Natural muted red brick, deep green and cream tones, elegant realistic detail. Entire image single scene. No text, banners, flags, signs, crowds, overlays, border or UI. Decorative city-history mood artwork, not evidentiary imagery.

#### local

A premium editorial travel photograph of a quiet Shanghai lane with charming old residential buildings, plane-tree canopy arching above, small warm amber-lit shop windows without readable signage, a bicycle parked by a facade, lived-in atmosphere at dusk. Wide landscape 3:2 composition. Deep teal greenery, warm natural amber and muted stone, contemporary sophisticated travel-app cover. Entire image a single scene. No people posing, no readable text, logos, graphic overlays, borders, or UI. Decorative everyday-city mood artwork, not a puzzle reference.


## 验证记录
- 原有 126 项测试全部通过；36 个 JavaScript 文件语法检查通过。
- 1440×1000、390×844、320×740 下检查首页；无横向溢出，全部封面加载正常。
- 手机实测活动详情、定制表单、个人页及徽章条件展开。
- 独立测试浏览器来源 `localhost:4173` 实测：进入演示、地图展开、任选公开地点、错误反馈、提示、正确作答、收集字卡。
- 完成和平饭店北楼与外白渡桥后，陈毅广场和原汇丰银行大楼正确解锁。
- 测试未覆盖真实户外行走或真实携程 App WebView。用户在 `127.0.0.1:4173` 的存档未重置。
- 截图：[桌面](qa/reference-ui-desktop.png)、[手机](qa/reference-ui-mobile.png)。截图中的记录为本机测试数据。

## 手绘探索地图更新（2026-10-17）
- 用可交互 SVG 替换方格底图：纸张颗粒、街区排线、柔和河流、树木、小船、方向标与贴纸地名。建筑按类型绘制，细节仅为意象，不作为谜题的现场证据。
- 普通探索地图采用有限位置的最小位移分配，让密集地点的插画、编号和两行名称互不遮挡；档案小地图采用编号避让。点位仍按原坐标尽量保留相对方位，但明确标注为非导航地图。
- 已完成地点显示绿色编号和勾选印记，探索足迹使用暖棕色虚线。仅渲染已公开地点，保留点按、键盘选择、地图展开和隐藏地点机制。
- 地图插画位于 `src/map-art.js`，无需新增图片资源或外部地图请求；离线缓存包含该模块。
- 验证：129 项测试全部通过（新增密集点位避让、紧凑地图、公开信息与文本转义检查），38 个 JavaScript 文件通过语法检查。
- 浏览器检查：1440px 桌面、390px 与 320px 手机宽度；无横向溢出，320px 下点位触达区域高度约 63px。点按邮政大楼和键盘选择陈毅广场均正确进入对应地点，无控制台错误。
- 截图：[地图特写](qa/handdrawn-map-preview.png)、[完整桌面](qa/handdrawn-map-desktop.png)、[手机](qa/handdrawn-map-mobile.png)。


## 简洁方位图更新（2026-10-17，替代上方手绘方案）
- 采用新参考图的「简洁点位、细线连接、底部地点卡」结构，配色沿用网站现有的白色、浅青与深青。移除建筑插画、纸张纹理和贴纸编号；抽象浅色轮廓只作装饰，不代表真实地形。
- 根据地点经纬度等比例投影，上北下南；不再为避免遮挡移动地点，只避让名称并用引线连接。隐藏地点未解锁前不会传入地图。
- 点选地点仅更新高亮与底部卡片，点击「查看地点」进入原有地点手记。支持点按、Enter 与空格选择，返回地图保留本次选择；已完成地点仍可回看。
- 卡片显示相对推荐起点（不可见时取首个公开地点）的八方向方位，并明确参照地点名称。未使用 GPS 定位；连线仅为方位示意，实际导航仍使用地点详情中的地图入口。
- 删除已不用的 `src/map-art.js`，离线缓存更新至 v7。
- 验证：130 项测试通过，37 个 JavaScript 文件语法检查通过；新增真实方位不变、9 个密集地名避让、八方向判断、公开信息与状态检查。
- 浏览器验证：1280px 桌面、390px 和 320px 手机宽度，无横向溢出；点选更新卡片，Enter/空格选择，详情跳转、返回、完成状态回看正常。没有观察到控制台警告或错误。使用独立 `localhost:4173` 测试存档，未重置用户存档。
- 截图：[方位图预览](qa/direction-map-preview.png)、[完整桌面](qa/direction-map-desktop.png)、[手机](qa/direction-map-mobile.png)。

## 首页风景杂志版更新（2026-10-17）
- 参考用户提供的 GlobalTrails 风格截图，将首屏改为大幅上海江岸背景、左下方大标题、右侧精选活动卡片，以及下方衔接的白色圆角内容区；整体保留现有青绿体系。
- 桌面首页导航放入顶部，手机保留底部导航。手机上精选卡片并排展示；保留定制、继续上次探索、原有活动列表和出发时间排序入口。
- 精选卡片读取现有活动数据，点击进入活动详情；不添加虚构评分、席位、社交人数或旅游预订承诺。
- 首页样式独立放在 `src/home.css`，地图与解谜页面不使用首页样式。离线缓存升级为 v8，并包含新样式及背景。
- 背景采用内置 `image_gen` 生成，未使用 CLI。项目文件为 [home-riverside.jpg](../public/covers/home-riverside.jpg)，从原始 PNG 转换为 JPEG（质量 82，像素不变）。页面标注为 AI 主题意象，作为装饰，不作谜题依据。原始生成图保留在 Codex 生成目录。
- 验证：130 项测试全部通过，37 个 JavaScript 文件语法检查通过。浏览器检查 1280px 桌面、390px 与 320px 手机宽度，图片加载正常、无横向溢出。已实测顶部精选区导航、时间排序、精选详情、定制入口、继续已有探索。未重置用户存档。
- 截图：[首页预览](qa/editorial-home-preview.png)、[完整桌面](qa/editorial-home-desktop.png)、[手机](qa/editorial-home-mobile.png)。

### 首页背景生成提示词

Use case: photorealistic-natural. Asset type: wide landscape photograph for the hero background of a sophisticated Shanghai city exploration website. Create a new editorial travel photograph, not a website mockup. Scene: a tranquil Shanghai Huangpu riverside promenade with muted sage green ornamental grasses and an elegant pale stone walkway in the lower foreground, a low weathered stone parapet following the river into the distance, soft green-gray river water, distant Shanghai skyline with the Oriental Pearl Tower and slender Pudong towers emerging softly through gentle haze in the center-right. Eye level, calm lived-in city landscape. Composition: panoramic 16:9, wide generous pale warm gray sky in the upper half; foreground foliage across bottom, skyline moderately sized and positioned in middle-right, open calm visual space on the left for large website copy. Soft late afternoon light, natural muted sage, warm stone, pale ivory sky, subdued teal water, subtle fine photographic texture, understated European travel magazine mood. Keep saturation restrained and shadows soft, no orange sunset, no bright blue sky, no dramatic HDR. No text, no graphics, no logos, no frames, no website components, no people in the foreground. Decorative city mood imagery, not a precise geographic map or puzzle evidence.


## 移动端简约卡片版（2026-10-17，替代上方杂志版首页）
- 按最新手机旅行界面参考，将首页整理为问候、继续探索、主题图标、横滑路线卡片和轻量定制入口。手机保留下一张卡片露出；桌面显示三张卡片，方向按钮和键盘可用于浏览。
- 主题图标可实际筛选路线，选中项显示简短名称。出发时间排序放入筛选图标，沿用既有排序规则。
- 底部导航改为五个图标，中央突出 AI 定制。图标按钮补齐可访问名称、悬停提示和键盘焦点；路线名称、剧情和“开始探索”等主要操作保留文字。
- 路线卡片用图标加数字表示时长、估算距离、公开地点和待解锁地点。继续探索以圆环显示现有进度，不新增虚构评分或玩家人数。
- 详情采用大幅主题封面与白色圆角面板；地点列表保留名称和地址，地图及规则按需展开。仅公开地点进入详情地图，隐藏地点继续通过原有解谜流程解锁。
- 沿用白色、浅青、深青配色和已有 AI 装饰封面，本次未生成或引入新图片。加深辅助文字、放大手机行程数字，避免过浅或过小的信息。
- 去掉首页已不再显示的榜单请求，榜单入口和对应页面保留。离线缓存升级至 v9。
- 验证：130 项测试全部通过；37 个 JavaScript 文件语法检查通过；差异格式检查通过。浏览器检查 1280px 桌面、390px 和 320px 手机宽度，无页面横向溢出，图片正常加载，未观察到控制台警告或错误。
- 交互实测：历史主题筛选、恢复全部、出发时间排序、横滑方向按钮、详情跳转、展开公开地图、演示入口及取消、中央定制入口、键盘导航、继续已有 2/6 进度。测试使用独立 localhost 存档，未重置用户 127.0.0.1 存档；未验证真实携程 App WebView 或户外操作。
- 截图：[桌面首页](qa/minimal-home-desktop.png)、[手机首页](qa/minimal-home-mobile.png)、[手机详情](qa/minimal-detail-mobile.png)。


## 恢复风景杂志版（2026-10-17，当前采用）
- 根据用户提供的实际页面截图，恢复 `c5853ad` 的 UI：上海江岸大图、顶部文字导航、右侧两张精选卡片、白色圆角内容区。撤回上一节的移动端简约卡片改版，详情与导航同步恢复。
- 代码恢复采用新提交，保留历史；探索方位图与单人解谜功能沿用原版本。离线缓存升至 v10，避免旧页面样式残留。
- 验证：130 项测试通过，37 个 JavaScript 文件语法检查通过；1280px 桌面与 390px 手机页面无横向溢出，图片正常，精选卡片正确进入详情，未观察到控制台错误或警告。已有探索存档未重置。
- 当前效果：[恢复后的首页](qa/editorial-home-restored.png)。


## 街道底图与探索路径（2026-10-17）
- 将详情、探索、展开地图、完成页和个人足迹中的地图接入 Leaflet 1.9.4 与 OpenStreetMap 标准街道底图。上海街道、河流与地标真实加载；编号标记、虚线路径、选中卡片沿用青绿和米白。
- 支持拖动、缩放、全览、点选、Enter/空格选择；点选后保留视野，返回地图保留本次选择。手机改为上下排列，信息卡留出地图和署名空间。
- 地图只接收当前可见点位的 ID、名称、坐标、完成状态；不将题目、答案或尚未解锁的坐标传入地图组件。坐标沿用原有街区级参考值，虚线只示意连接，实际步行导航仍使用地点手记的外部入口。
- 网络或底图库失败时显示明确提示；可手动切换原有离线简图，切换后选择地点仍保留该模式。未添加 GPS 定位或新的到场条件。
- 第三方文件位于 `public/vendor/leaflet/`，附带原 BSD-2-Clause LICENSE；从官方文档指定的 unpkg 1.9.4 下载，JS/CSS 分别通过官方 SHA-256 校验。原版首页、谜题和 Agent 流程保持原状。
- 底图配置独立放在 `public/map-config.js`。保留 Leaflet、OpenStreetMap 可见署名；瓦片按当前视野加载，使用浏览器正常缓存，不预取、不写入 Service Worker 离线包。服务端现有 Referrer-Policy 支持正常来源标识。正式大流量使用需单独选择有保障的地图服务，公共瓦片没有 SLA。
- 参考：[Leaflet 官方快速入门](https://leafletjs.com/examples/quick-start/)、[下载与校验值](https://leafletjs.com/download.html)、[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。
- 离线壳升级至 v12，包含本地地图库、配置和新地图组件；不缓存外部地图瓦片。
- 验证：133 项测试通过，39 个项目 JavaScript 文件语法检查通过；新增公开数据最小化、隐藏节点过滤、坐标有效性和名称转义测试。修复初始化及配置加载问题后，浏览器未观察到新增警告或错误。
- 浏览器实测：1280px、390px、320px 无页面横向溢出；上海底图加载、点选与详情跳转、缩放、全览、键盘选择、简图切换和模式保持正常；详情仅显示 3 个初始地点，测试存档地图按 2/6 进度显示 5 个已公开地点。未重置用户存档；未验证真实携程 App WebView、真实断网切换或户外行走。
- 当前效果：[桌面地图](qa/street-map-desktop.png)、[手机地图](qa/street-map-mobile.png)。
