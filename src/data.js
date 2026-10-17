import { locationCoordinates } from './locations.js';

export const THEMES = [
  { id: 'history', name: '历史人文', subtitle: '读懂建筑的留白', description: '沿江寻找老建筑留下的城市密码。' },
  { id: 'finance', name: '金融都市', subtitle: '沿着时间的账本', description: '从外滩的银行、钟楼与邮政建筑，阅读城市的流动。' },
  { id: 'red', name: '红色足迹', subtitle: '在街巷中寻找初心', description: '从石库门到思南路，在真实遗址外寻找历史的回声。' },
  { id: 'local', name: '城市烟火', subtitle: '把日常走成故事', description: '在公园、街巷和老房子之间，慢慢拾起上海的日常。' },
];

export const DURATIONS = [
  { id: 'half', label: '半日轻探索', detail: '4 个谜题 · 留出约 3–4 小时' },
  { id: 'full', label: '全天慢旅行', detail: '6 个谜题 · 留出约 6–8 小时' },
];

export const TRANSPORTS = [
  { id: 'walk', label: '步行', detail: '沿街慢走，读懂细节' },
  { id: 'bike', label: '骑行', detail: '道路骑行，点位下车步行' },
  { id: 'metro', label: '地铁＋步行', detail: '较远路段换乘，街区步行' },
];

// 坐标来自统一的 WGS84 地标表；不是玩家实时定位或现场入口认证。
export const STOPS = {
  customs: {
    id: 'customs', name: '江海关大楼', area: '外滩', address: '黄浦区中山东一路 13 号外侧人行道', coordinates: locationCoordinates('customs'),
    description: '外滩沿线醒目的钟楼建筑。请在公共人行区域观察外立面，无需进入大楼。',
    question: '抬头看建筑顶端：负责把时间告诉整条江岸的圆形装置是什么？请填一个物件名称。',
    answers: ['钟', '时钟', '大钟', '钟表', '钟面'],
    hints: ['视线从入口往上移，答案在高处。', '寻找带有指针、可以显示时间的圆形装置。', '它不是装饰窗，而是一只会报时的“大____”。'],
    explanation: '答案是“大钟”。谜题依赖可辨识的钟面，不要求读取会不断变化的时刻，也不要求知道报时曲。',
  },
  peace: {
    id: 'peace', name: '和平饭店北楼', area: '外滩', address: '黄浦区中山东一路 20 号外侧人行道', coordinates: locationCoordinates('peace'),
    description: '北楼原为沙逊大厦，屋顶的金字塔形铜顶是外滩的鲜明标识。白天更适合辨认颜色。',
    question: '寻找最高处的金字塔形屋顶。它主要呈现什么颜色？',
    answers: ['绿', '绿色', '墨绿', '墨绿色', '铜绿', '铜绿色', '深绿色'],
    hints: ['不看招牌，先找建筑最高处的尖顶。', '屋顶的色调与下方浅色外墙明显不同。', '它接近树叶的颜色，但色调更深。'],
    explanation: '答案是“绿色／墨绿色”。以固定的铜顶为观察对象，避免依赖招牌、灯光或临时活动装饰。',
  },
  hsbc: {
    id: 'hsbc', name: '原汇丰银行大楼', area: '外滩', address: '黄浦区中山东一路 12 号外侧人行道', coordinates: locationCoordinates('hsbc'),
    description: '外滩的历史银行建筑，门前的动物雕塑是辨认入口的线索。仅观察外观，不进入银行。',
    question: '看看正门两侧的动物雕塑：守着入口的是什么动物？',
    answers: ['狮', '狮子', '铜狮', '铜狮子', '雄狮'],
    hints: ['留意正门左右两侧，不需要数楼上的柱子。', '它们有鬃毛，姿态庄重，是大型猫科动物。', '“百兽之王”的另一种常见称呼，两个字。'],
    explanation: '答案是“狮子”。这里只辨认雕塑的动物种类，不把现存雕塑当作最初铸造的原件。',
  },
  chenyi: {
    id: 'chenyi', name: '陈毅广场', area: '外滩', address: '黄浦区中山东一路南京东路口滨江一侧', coordinates: locationCoordinates('chenyi'),
    description: '外滩滨水公共空间，广场以人物雕像为中心景观。请在不妨碍通行的位置停留。',
    question: '观察广场中央的人物雕像。人物是“站立”还是“骑马”？',
    answers: ['站立', '站着', '站', '站姿', '立着'],
    hints: ['先确认广场中央的整个人物轮廓。', '观察人物脚下是否有坐骑。', '人物双脚落地，身体直立。'],
    explanation: '答案是“站立”。观察姿态即可作答，不考察人物生平和历史年代。',
  },
  bridge: {
    id: 'bridge', name: '外白渡桥', area: '苏州河口', address: '外白渡桥南侧桥头公共人行道', coordinates: locationCoordinates('bridge'),
    description: '横跨苏州河的钢结构桥梁。可从桥头观察桁架，不需要走入车道或在桥中停留。',
    question: '观察桥侧交错的钢梁：斜杆与横杆围出许多具有三条边的稳定形状。这是什么形状？',
    answers: ['三角', '三角形', '三角型', 'triangle'],
    hints: ['从桥头看侧面的斜杆，别数车道。', '选一组斜杆与横杆围出的最小轮廓。', '名字以“三”开头，与四边形不同。'],
    explanation: '答案是“三角形”。钢桁架的斜杆形成可直接辨认的几何轮廓，题目不要求统计全部结构数量。',
  },
  postal: {
    id: 'postal', name: '上海邮政总局大楼', area: '苏州河畔', address: '虹口区北苏州路四川北路口外侧公共区域', coordinates: locationCoordinates('postal'),
    description: '上海邮政博物馆所在的历史建筑，转角的钟塔与沿街列柱呈现出鲜明轮廓。此站只看外观。',
    question: '沿街外墙有一排跨越多个楼层、竖直支撑立面的构件。它们是“柱子”还是“拱桥”？',
    answers: ['柱子', '柱', '立柱', '列柱', '石柱', '圆柱'],
    hints: ['看沿街立面，不必寻找博物馆入口。', '这些构件一根根竖直排列，连接下方与上方。', '答案与“梁”经常一起出现：梁与____。'],
    explanation: '答案是“柱子／列柱”。观察沿街立面的巨柱即可，不需要在馆内找展品或邮筒。',
  },
  congress: {
    id: 'congress', name: '中共一大会址', area: '新天地', address: '黄浦区兴业路 76 号外侧人行道', coordinates: locationCoordinates('congress'),
    description: '一大会址保留了上海石库门里弄建筑的风貌。请在兴业路街面观察，与新建纪念馆区分。',
    question: '观察大门周围浅色、厚实的门框：它主要是“石材”还是“玻璃”？',
    answers: ['石', '石材', '石头', '石料', '石制', '石质'],
    hints: ['看门的四周，别只看深色门板。', '门框厚实、不透光，表面具有天然建筑材料的质感。', '这种建筑的名字就叫“石库门”。'],
    explanation: '答案是“石材”。由门框的可见材料理解石库门特征，不要求记忆会议内容。',
  },
  zhou: {
    id: 'zhou', name: '周公馆', area: '思南路', address: '黄浦区思南路 73 号外侧人行道', coordinates: locationCoordinates('zhou'),
    description: '这里曾是中国共产党代表团驻沪办事处，对外使用“周公馆”的名称。观察西侧街面门牌即可。',
    question: '寻找入口的“周公馆”三个字。牌子上的第一个字是什么？',
    answers: ['周', '周字'],
    hints: ['在思南路一侧寻找入口名称。', '题目要的是“公馆”前面的姓氏。', '与“周末”的第一个字相同。'],
    explanation: '答案是“周”。入口户名牌见证了这座办事机构曾使用的对外名称，题目不要求进入庭院。',
  },
  sun: {
    id: 'sun', name: '孙中山故居街口', area: '香山路', address: '黄浦区香山路 7 号外侧人行道', coordinates: locationCoordinates('sun'),
    description: '香山路上的故居记录了孙中山与宋庆龄在上海的生活。此任务仅看街面门牌，不含收费入馆参观。',
    question: '请在故居入口外寻找门牌：香山路的门牌号码是多少？只填数字。',
    answers: ['7', '七', '7号', '七号'],
    hints: ['门牌在街面入口附近，不需要入馆找展签。', '这是一个个位数。', '它位于 6 和 8 之间。'],
    explanation: '答案是“7”。使用长期稳定的街道门牌，避开需要购票才能看到的室内陈设。',
  },
  yuyang: {
    id: 'yuyang', name: '渔阳里入口', area: '淮海中路', address: '黄浦区淮海中路 567 弄街面入口', coordinates: locationCoordinates('yuyang'),
    description: '渔阳里与中国社会主义青年团早期历史相关。本任务停留在淮海中路的弄口，不要求进入里弄或展馆。',
    question: '观察淮海中路的弄口号码，按从左到右读出这三个连续数字。',
    answers: ['567', '567弄', '五六七'],
    hints: ['确认自己在淮海中路街面，找“弄”字旁的数字。', '三个数字连续递增，中间是 6。', '前一个是 5，后一个是 7。'],
    explanation: '答案是“567”。用街面弄号连接真实地址与故事，不要求走进居民区域寻找私人门牌。',
  },
  sihang: {
    id: 'sihang', name: '四行仓库西墙', area: '苏州河畔', address: '静安区晋元路光复路口纪念广场公共区域', coordinates: locationCoordinates('sihang'),
    description: '四行仓库抗战纪念地保存和展示了这段城市历史。请从公共纪念广场安静观察西侧墙面。',
    question: '面向仓库西墙：墙面被保留展示的大小坑洞是在记录“战斗痕迹”还是“花卉图案”？',
    answers: ['战斗痕迹', '弹孔', '炮弹孔', '弹痕', '炮痕', '战争痕迹'],
    hints: ['看墙面大小不同的孔洞，不用计算数量。', '这些痕迹与纪念地的抗战主题有关。', '它们不是装饰，而是以弹孔、炮痕呈现的历史印记。'],
    explanation: '答案是“战斗痕迹／弹孔”。观察西墙展示的战争印记，不把修复展示误说成每一处均为未经修复的原物。',
  },
  taiping: {
    id: 'taiping', name: '太平桥公园', area: '新天地', address: '黄浦区黄陂南路兴业路东侧公共绿地', coordinates: locationCoordinates('taiping'),
    description: '新天地旁的公园把水景与城市绿地连接起来。只在开放的公共步道停留，避开活动围挡。',
    question: '从公共步道观察公园中心：能映出周围建筑的是“湖面”还是“沙丘”？',
    answers: ['湖面', '湖', '水面', '人工湖', '太平湖', '湖水'],
    hints: ['寻找公园里面积较大、会映出天空的区域。', '它会随风产生波纹。', '答案是一个有水的景观。'],
    explanation: '答案是“湖面”。使用公园的固定水景，不依赖花展装置、季节花卉或临时喷泉状态。',
  },
  fuxing: {
    id: 'fuxing', name: '复兴公园北门', area: '雁荡路', address: '黄浦区雁荡路 105 号街面入口', coordinates: locationCoordinates('fuxing'),
    description: '公园与雁荡路街区相接，是观察上海日常生活的一处窗口。本任务在北侧街面入口完成。',
    question: '在公园入口读出名称：“____公园”。请填前两个字。',
    answers: ['复兴', '復興', '复兴公园', '復興公園'],
    hints: ['找到入口上的公园名称，不需要走进园内。', '名称最后两个字是“公园”。', '前两字也是附近“复兴中路”的开头。'],
    explanation: '答案是“复兴”。用固定的公园名称作为街区观察点，不把园内消费设施纳入必经任务。',
  },
};
