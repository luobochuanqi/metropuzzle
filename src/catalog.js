import { STOPS } from './data.js';

// 来源核对不等于现场踏勘。坐标仅用于街区级规划，不能替代步行导航。
const SOURCES = {
  peace: ['上海市政府：和平饭店建筑', 'https://www.shanghai.gov.cn/nw5827/20200905/0001-5827_632318.html'],
  customs: ['上海市政府：江海关钟楼', 'https://www.shanghai.gov.cn/nw4411/20250929/222f09ea1ab4462592c433197d1d5330.html'],
  hsbc: ['上海市政府：上海通志', 'https://www.shanghai.gov.cn/shanghai/newshanghai/%E4%B8%8A%E6%B5%B7%E9%80%9A%E5%BF%97.pdf'],
  chenyi: ['上海市规划资源局：外滩滨水区', 'https://ghzyj.sh.gov.cn/ghgs/20191231/0032-174998.html'],
  bridge: ['上海市档案馆：外白渡桥', 'https://www.shda.gov.cn/archives/gdxw/202601/t20260120_76430.html'],
  postal: ['上海市政府：上海邮政博物馆', 'https://english.shanghai.gov.cn/en-MuseumsGalleries/20241203/6209dcae678c4c1382372f79209be2ac.html'],
  congress: ['上海市政府：黄浦文旅', 'https://www.shanghai.gov.cn/huangpu/index.html'],
  zhou: ['上海市政府：周公馆', 'https://www.shanghai.gov.cn/nw4411/20240717/c1f49c022e80443fbe4c016eb7dd5641.html'],
  sun: ['民革中央：孙中山故居', 'https://www.minge.gov.cn/BIG5/n1/2026/0212/c415172-40664540.html'],
  yuyang: ['上海市民政局：风雷激荡渔阳里', 'https://mzj.sh.gov.cn/lnb-wsws/20200518/MZ_LNB12_16565.html'],
  sihang: ['上海市政府：静安文旅', 'https://www.shanghai.gov.cn/jingan/index.html'],
  taiping: ['上海市政府：黄浦文旅', 'https://www.shanghai.gov.cn/huangpu/index.html'],
  fuxing: ['上海市文旅推广网：复兴公园', 'https://www.meet-in-shanghai.net/cn/tourist-attraction/fuxing-park-077263/'],
  museum: ['上海市政府：上海博物馆建筑', 'https://english.shanghai.gov.cn/en-Latest-WhatsNew/20240705/0514545f3deb415588bee550046e287f.html'],
  theatre: ['上海市政府新闻办：上海大剧院', 'https://touch.shio.gov.cn/jsp/jrsh_detail_mobile.jsp?id=20240312175933208'],
  pearl: ['上海市政府：东方明珠', 'https://english.shanghai.gov.cn/en-ScenicSpots/20231205/19a5f5184eca45728fd57a4d4c8efc61.html'],
  tower: ['建筑设计方 Gensler：上海中心', 'https://www.gensler.com/projects/shanghai-tower'],
  jinmao: ['建筑设计方 SOM：金茂大厦', 'https://www.som.com/projects/jin-mao-tower/'],
  swfc: ['建筑设计方 KPF：上海环球金融中心', 'https://www.kpf.com/project/shanghai-world-financial-center'],
  lujiazui: ['上海市政府：陆家嘴中心绿地', 'https://www.shanghai.gov.cn/pudong/index.html'],
  riverside: ['上海市政府：黄浦江滨水公共空间', 'https://www.shanghai.gov.cn/nw12344/20200813/0001-12344_58088.html'],
  erda: ['上海市政府：中共二大会址', 'https://www.shanghai.gov.cn/jingan/index.html'],
};

const EXTRA = [
  ['museum','上海博物馆人民广场馆','人民广场','黄浦区人民大道 201 号外侧公共广场',31.2284,121.4754,'博物馆 建筑 几何 历史 人民广场','圆顶方基','shape','把屋顶与基座分别看作平面图形，按“上部／下部”写出这一组形状。',['圆方','圆形方形','上圆下方','圆顶方基','圆形正方形'],'圆形屋顶与方形基座构成对照，可从公共广场辨认外轮廓。'],
  ['theatre','上海大剧院','人民广场','黄浦区人民大道 300 号外侧人行道',31.2313,121.4718,'剧院 音乐 艺术 建筑 人民广场','向上弯曲的弧形屋顶','shape','把屋顶轮廓想成一张纸：两端是向上翘还是向下垂？写出方向。',['向上','向上翘','上翘','上'],'屋顶的弧线和两端上扬的轮廓是建筑长期稳定的设计特征。'],
  ['pearl','东方明珠','陆家嘴','浦东新区世纪大道 1 号外围公共步道',31.2397,121.4998,'陆家嘴 金融 天际线 建筑 摄影','球体','shape','忽略塔身直线，把上下两处主要膨大部分都归为一种立体几何形状。它是什么？',['球体','球','球形','圆球'],'这座电视塔的球体轮廓可从外围步道观察，任务无需购票登塔。'],
  ['tower','上海中心大厦','陆家嘴','浦东新区银城中路 501 号外侧公共人行道',31.2336,121.5055,'陆家嘴 金融 天际线 建筑 现代','螺旋','shape','沿外立面轮廓从下往上追踪：连续扭转、逐级台阶、多个球体，哪一种最贴近眼前建筑？',['连续扭转','螺旋','旋转','扭转'],'设计方将外形描述为螺旋；这里只观察连续扭转，不要求判断角度。'],
  ['jinmao','金茂大厦','陆家嘴','浦东新区世纪大道 88 号外侧公共人行道',31.2352,121.5055,'陆家嘴 金融 天际线 建筑 现代','逐级收分','shape','沿两侧外轮廓向上看：它是连续旋转，还是一节节向内收窄？用“逐级收分”或“连续旋转”作答。',['逐级收分','一节节向内收窄','台阶','层层收分'],'建筑设计参考了中国塔的层叠形式，收分节奏不同于附近连续扭转的高楼。'],
  ['swfc','上海环球金融中心','陆家嘴','浦东新区世纪大道 100 号外侧公共人行道',31.2360,121.5077,'陆家嘴 金融 天际线 建筑 现代','贯穿开口','shape','看接近顶部的轮廓：那里是实体尖顶，还是可以透过天空的贯穿开口？',['贯穿开口','开口','孔洞','镂空'],'设计方资料确认高处留有开口；不要求辨认容易受视角影响的精确多边形。'],
  ['lujiazui','陆家嘴中心绿地','陆家嘴','浦东新区陆家嘴东路中心绿地公共入口',31.2392,121.5067,'陆家嘴 公园 绿地 雕塑 金融','三头铜牛','sculpture','在入口寻找“犇腾”雕塑，先辨认动物再数主体，按“数量＋动物”写出观察。',['三头牛','3头牛','三头铜牛','3头铜牛','三牛'],'官方资料说明入口的“犇腾”由三头铜牛组成，任务不涉及喷泉是否开启。'],
  ['riverside','陆家嘴滨江大道','陆家嘴','浦东新区丰和路西端滨江公共步道',31.2400,121.4949,'陆家嘴 滨江 江景 散步 摄影','黄浦江','cultural','地理卡：苏州河在外白渡桥附近汇入这条江，江水把市区分成浦西与浦东。结合你面前的江岸，写出河流名称。',['黄浦江','黃浦江'],'城市规划将外滩与陆家嘴列为黄浦江沿岸核心区，任务使用固定地理关系。'],
  ['erda','中共二大会址纪念馆街口','静安南部','静安区老成都北路 7 弄 30 号街面公共区域',31.2290,121.4653,'红色 石库门 历史 建筑','石库门','architecture','观察街面入口，把厚实石门框与里弄住宅组合起来，对应哪一种上海建筑类型？',['石库门','石庫門'],'官方介绍将会址建筑归为石库门里弄住宅，外观任务不要求入馆。'],
];

function makeStop(raw, facts, source, tags, mode = 'observe', reviewStatus = 'research_verified') {
  const [value, kind = 'fixed_feature'] = facts;
  const featureId = `${raw.id}:fixed`;
  const hints = raw.hints || ['在外侧公共区域观察题目指定的主体。','先辨认整体形态，再按题目要求组织答案。',`文字备选答案是“${raw.answers[0]}”。`];
  const provenance = [{ title: source[0], url: source[1], checkedAt: '2026-10-17', supports: value }];
  return {
    ...raw, hasTicket: ['pearl','tower','swfc','jinmao'].includes(raw.id), hints, region: raw.area === '陆家嘴' ? 'lujiazui' : ['外滩','苏州河口','苏州河畔'].includes(raw.area) ? 'bund' : ['人民广场','静安南部'].includes(raw.area) ? 'civic' : 'south',
    tags: tags.split(' '), reviewStatus, provenance, coordinatesReviewStatus: 'approximate',
    features: [{ id: featureId, kind, value, onSiteLocator: raw.address, sourceRefs: [source[1]], reviewStatus, stability: 'fixed' }],
    task: {
      id: `${raw.id}:task`, mode, interaction: 'self_only', prompt: raw.question, hints,
      answerSpec: { type: 'exact', answers: [...raw.answers], normalization: 'nfkc_ignore_punctuation_space_case' },
      featureRef: featureId, rationale: raw.explanation, dependencies: ['fixed_landmark'],
      ...(mode === 'photo_replicate' ? { photoInstruction: '在公共步道停稳，独自拍摄包含题目指定固定轮廓的照片；不用拍摄自己或其他人。不具备拍照条件时直接完成文字备选。', verification: 'self_reported', alternative: { mode: 'observe', prompt: raw.question, answerSpec: { type: 'exact', answers: [...raw.answers] } } } : {}),
    },
    access: { scope: 'public_exterior', ticketRequired: false, currentAccessVerified: false },
  };
}

const overrides = {
  peace: { question: '屋顶档案缺少两个字段。观察最高处铜顶，按“主要颜色＋立体形状”填写，例如“红色圆柱”；这里应填什么？', answers: ['绿色金字塔','绿金字塔','墨绿色金字塔','绿色金字塔形','墨绿色金字塔形'], explanation: '官方建筑资料记载绿色金字塔形铜顶。把颜色与立体轮廓组合辨认；不使用夜间灯光颜色。' },
  yuyang: { question: '在淮海中路入口找到三个连续数字的弄号。把这三个数字相加，作为本页校验码；只填结果。', answers: ['18','十八'], explanation: '固定弄号为 567，三个数字之和为 5＋6＋7＝18；先观察地址，再做一次独立推理。' },
  zhou: { question: '读出入口三字户名牌，再按“第 2 字、第 3 字、第 1 字”重排。请填写重排后的三个字。', answers: ['公馆周','公館周'], explanation: '官方修缮记录确认户名牌为“周公馆”；按 2、3、1 的位置重排，得到“公馆周”。' },

  hsbc: { question: '史料卡：1923 年大楼入口放置了一对铜狮。先观察眼前入口，再把“一对”换成数字：史料所说的雕塑共有几尊？', answers: ['2','二','两','两尊','2尊'], explanation: '上海通志记载入口的一对铜狮；本题使用史料数量，不断言现存雕塑均为历史原件。' },
  bridge: { question: '观察桥的桁架并拍一张包含交错构件的构图。文字备选：这些主体构件采用钢还是木？', answers: ['钢','钢铁','钢结构','钢材'], explanation: '档案馆确认这是一座全钢结构桥。摄影由游客自证，也可用固定材质作答。' },
  postal: { question: '资料卡写明这栋大楼建于 1924 年，2024 年满一百年。先看眼前的建筑，再计算：2024 减去建成年份是多少？', answers: ['100','一百','100年','一百年'], explanation: '官方博物馆资料核对建成年份为 1924 年；任务是基于提供的文化资料独立计算，不虚构现场铭文。' },
  chenyi: { question: '城市规划把这里命名为陈毅广场。将名称中的“广场”去掉，保留下来的两个字是什么？', answers: ['陈毅','陳毅'], explanation: '固定地名来自官方外滩规划资料；不使用尚未核对的雕像细节。' },
  fuxing: { question: '文化卡：这座公园保留法国古典园林布局。将“法国”与“园林”合成一种风格名称，填“____园林”前的两个字。', answers: ['法式','法国','法國'], explanation: '文旅推广机构介绍其法式园林布局；题目使用已提供的人文资料，不依赖季节花卉。' },
};
const facts = { peace:['绿色金字塔形铜顶','color_shape'], customs:['钟楼','architecture'], hsbc:['一对铜狮','cultural'], chenyi:['陈毅广场','cultural'], bridge:['钢结构','material'], postal:['1924','cultural'], congress:['石库门','architecture'], zhou:['周公馆','inscription'], sun:['7','address'], yuyang:['567','address'], sihang:['战斗痕迹','heritage'], taiping:['湖面','landscape'], fuxing:['法式园林','cultural'] };
const pending = new Set(['sihang','taiping']);
const existing = Object.values(STOPS).map((stop) => makeStop({ ...stop, ...overrides[stop.id], ...(overrides[stop.id] ? { hints: overrides[stop.id].hints } : {}) }, facts[stop.id], SOURCES[stop.id], ['congress','zhou','sun','yuyang','sihang'].includes(stop.id) ? '红色 历史 石库门 人文' : ['taiping','fuxing'].includes(stop.id) ? '公园 绿地 散步 人文' : '外滩 金融 历史 建筑', stop.id === 'bridge' ? 'photo_replicate' : ['hsbc','postal','chenyi','fuxing'].includes(stop.id) ? 'quiz' : ['zhou','yuyang'].includes(stop.id) ? 'text_complete' : 'observe', pending.has(stop.id) ? 'pending_field_review' : 'research_verified'));
const added = EXTRA.map(([id,name,area,address,lat,lng,tags,value,kind,question,answers,explanation]) => makeStop({ id,name,area,address,coordinates:{lat,lng},description:explanation,question,answers,explanation },[value,kind],SOURCES[id],tags,id === 'riverside' ? 'quiz' : id === 'museum' ? 'gamified' : 'observe'));
const CATALOG = [...existing, ...added];

export function getCatalog() { return structuredClone(CATALOG); }
export function getCatalogSources() { return structuredClone(SOURCES); }
