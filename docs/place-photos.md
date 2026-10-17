# 地点实景图片

2026-10-17：替换地点手记的通用图标横幅；每个内置地点绑定一张独立照片。

## 使用位置

- 地点手记：一张大图，保留完整图片链接与折叠署名。
- 活动详情公开地点列表、探索地图选中卡片、可探索地点列表：复用同一张图的缩略显示。
- 隐藏地点解锁前不渲染图片或图片署名；不增加照片墙或轮播。
- 图片通过 ID 与名称共同匹配，旧存档无需重新生成；未知自定义地点不套用其他地标照片。
- 地点照片为真实摄影资料，不能据此认定当前开放、天气、季节或精确观察位置。公园、滨江、三座高楼的照片可能是环境视角，替代文本已说明；原首页 AI 主题意象封面保持原标注。

## 本地资源与许可

22 张 WebP 图片合计约 4.45 MB；按比例缩小至最长宽度 1200 像素并压缩，不修改景观内容。大图与缩略图使用 CSS 裁切，可在地点手记查看完整图片。单独图片按下表原许可发布；元数据完整保存在 `public/places/credits.json`。

仅请求页面实际显示的图片，缩略图延迟加载。Service Worker 只缓存已浏览的地点图片，不启动预下载全库；未缓存且离线时显示“图片暂不可用”。

| 地点 | 作者 | 许可 | 原图文件 |
| --- | --- | --- | --- |
| 和平饭店北楼 | Jan Kranendonk (https://www.jankranendonk.nl) | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en) | [Fairmont Peace hotel in Shanghai.jpg](https://commons.wikimedia.org/wiki/File:Fairmont_Peace_hotel_in_Shanghai.jpg) |
| 江海关大楼 | Gary Todd | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en) | [2015 Shanghai Bund- Customs House, 1927 (center).jpg](https://commons.wikimedia.org/wiki/File:2015_Shanghai_Bund-_Customs_House,_1927_(center).jpg) |
| 原汇丰银行大楼 | ScareCriterion12 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [上海外滩汇丰银行大楼2021.jpg](https://commons.wikimedia.org/wiki/File:%E4%B8%8A%E6%B5%B7%E5%A4%96%E6%BB%A9%E6%B1%87%E4%B8%B0%E9%93%B6%E8%A1%8C%E5%A4%A7%E6%A5%BC2021.jpg) |
| 陈毅广场 | 钉钉 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Statue of Chen Yi, The Bund 1.jpg](https://commons.wikimedia.org/wiki/File:Statue_of_Chen_Yi,_The_Bund_1.jpg) |
| 外白渡桥 | kallerna | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Waibaidu Bridge Shanghai.jpg](https://commons.wikimedia.org/wiki/File:Waibaidu_Bridge_Shanghai.jpg) |
| 上海邮政总局大楼 | Legolas1024 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [眺望上海市邮政局.jpg](https://commons.wikimedia.org/wiki/File:%E7%9C%BA%E6%9C%9B%E4%B8%8A%E6%B5%B7%E5%B8%82%E9%82%AE%E6%94%BF%E5%B1%80.jpg) |
| 中共一大会址 | Pyzhou | [CC BY-SA 3.0](http://creativecommons.org/licenses/by-sa/3.0/) | [The First National Congress of CPC.jpg](https://commons.wikimedia.org/wiki/File:The_First_National_Congress_of_CPC.jpg) |
| 周公馆 | Fayhoo | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Zhougongguan.jpg](https://commons.wikimedia.org/wiki/File:Zhougongguan.jpg) |
| 复兴公园北门 | Jpbowen | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Fuxing Park, Shanghai.JPG](https://commons.wikimedia.org/wiki/File:Fuxing_Park,_Shanghai.JPG) |
| 陆家嘴中心绿地 | Stefan Wagener | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Shanghai (26447068072).jpg](https://commons.wikimedia.org/wiki/File:Shanghai_(26447068072).jpg) |
| 陆家嘴滨江大道 | Baycrest | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5) | [Riverside Avenue.jpg](https://commons.wikimedia.org/wiki/File:Riverside_Avenue.jpg) |
| 孙中山故居街口 | Fayhoo | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Shanghai Zhongshan Guju.JPG](https://commons.wikimedia.org/wiki/File:Shanghai_Zhongshan_Guju.JPG) |
| 上海大剧院 | Coolcaesar | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Shanghaigrandtheatre.jpg](https://commons.wikimedia.org/wiki/File:Shanghaigrandtheatre.jpg) |
| 中共二大会址纪念馆街口 | Fayhoo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Zhongguogongchandang Di'erci Quanguodaibiaodahui Huizhi.JPG](https://commons.wikimedia.org/wiki/File:Zhongguogongchandang_Di%27erci_Quanguodaibiaodahui_Huizhi.JPG) |
| 渔阳里入口 | Fayhoo | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Zhongguo Shehuizhuyi Qingniantuan Zhongyangjiguan Jiuzhi.JPG](https://commons.wikimedia.org/wiki/File:Zhongguo_Shehuizhuyi_Qingniantuan_Zhongyangjiguan_Jiuzhi.JPG) |
| 四行仓库西墙 | ScareCriterion12 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Sihang Warehouse 2017.jpg](https://commons.wikimedia.org/wiki/File:Sihang_Warehouse_2017.jpg) |
| 太平桥公园 | Another Believer | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Shanghai, China, December 2015 - 142.JPG](https://commons.wikimedia.org/wiki/File:Shanghai,_China,_December_2015_-_142.JPG) |
| 上海博物馆人民广场馆 | Hanjiang 2009 (寒江2009) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Shanghai Museum exterior 1.jpg](https://commons.wikimedia.org/wiki/File:Shanghai_Museum_exterior_1.jpg) |
| 东方明珠 | Balon Greyjoy | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en) | [20191112 Lujiazui skyline-13.jpg](https://commons.wikimedia.org/wiki/File:20191112_Lujiazui_skyline-13.jpg) |
| 上海中心大厦 | Milkomède | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [3 main Shanghai Tower 11-08-2018.jpg](https://commons.wikimedia.org/wiki/File:3_main_Shanghai_Tower_11-08-2018.jpg) |
| 金茂大厦 | Baycrest | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5) | [Lujiazui tallest buildings.jpg](https://commons.wikimedia.org/wiki/File:Lujiazui_tallest_buildings.jpg) |
| 上海环球金融中心 | Bairuilong | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Shanghai tre skyskrapor.jpg](https://commons.wikimedia.org/wiki/File:Shanghai_tre_skyskrapor.jpg) |

## 验证

- 逐张检查 22 张照片的主体，全部文件可解码；每个地点一个独立资源。
- 自动化覆盖地点完整性、资源存在、图片不重复、许可信息、旧存档身份匹配及隐藏地点过滤。
- 浏览器检查地点手记、公开列表、地图选中卡片，以及桌面和手机布局。
- 148 项自动化测试通过，47 个 JavaScript 文件语法检查通过；1280、390、320 像素宽度无横向溢出。已有外滩旅程保持 2/6，三个初始公开地点的活动详情只显示对应三张照片。
- 截图：`docs/qa/place-photo-desktop.jpg`、`docs/qa/place-photo-mobile.jpg`。
