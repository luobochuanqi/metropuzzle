import { THEMES, DURATIONS, TRANSPORTS, STOPS } from './data.js';

const CHAPTERS = {
  history: { title: '外滩的未寄来信', subtitle: '在建筑之间，找回一座城的记忆', area: '外滩 · 苏州河口', intro: '你收到一封没有落款的城市来信。信里说，建筑把想说的话藏进了颜色、轮廓和街角。请在每一站找回一个字，读完这封信。', half: ['postal', 'bridge', 'peace', 'customs'], full: ['postal', 'bridge', 'peace', 'chenyi', 'customs', 'hsbc'] },
  finance: { title: '时间银行的密钥', subtitle: '城市最珍贵的财富，是被看见的时间', area: '外滩 · 苏州河口', intro: '一家虚构的“时间银行”寄来邀请：它保存的不是金钱，而是这座城市被认真注视的瞬间。找出建筑留下的密码，领取你的时间存单。', half: ['hsbc', 'customs', 'peace', 'postal'], full: ['hsbc', 'customs', 'chenyi', 'peace', 'bridge', 'postal'] },
  red: { title: '街巷里的回声', subtitle: '用脚步读一页真实的城市历史', area: '新天地 · 思南路 · 苏州河', intro: '你正在编写一本城市观察手记。每一处遗址都是一页真实的历史，而页面里的寻信任务是虚构的串联。完成观察，为手记补齐最后一句话。', half: ['congress', 'yuyang', 'sun', 'zhou'], full: ['congress', 'zhou', 'sun', 'yuyang', 'sihang', 'postal'] },
  local: { title: '弄堂寄来的明信片', subtitle: '在熟悉的日常里，发现新的上海', area: '新天地 · 雁荡路 · 思南路', intro: '一位虚构的街区邮差，把一张明信片拆成了几段。去水边、街口和老房子前，收集城市日常留下的字句；最后，明信片会写给认真走过这里的你。', half: ['taiping', 'congress', 'fuxing', 'zhou'], full: ['taiping', 'congress', 'fuxing', 'zhou', 'sun', 'yuyang'] },
};

// 每个碎片可独立阅读，避免起点重排后出现剧情断裂或提前泄露谜底。
const STORIES = {
  history: {
    customs: '档案员的信封里夹着一张空白日程表，只有一句批注：“有人把时间记在纸上，城市却把它留在了高处。”抬起头，为这份档案找到实物证据。',
    peace: '一张褪色的建筑剪影滑出档案袋，最高处被剪成了空白。档案员写道：“旧照片失去的那一点色彩，今天仍能由你的眼睛补回。”',
    hsbc: '档案袋里有一幅入口速写，两侧的轮廓被墨迹遮住了。画纸背面写着：“它们从不替访客开门，却一直守着来来往往的目光。”',
    chenyi: '档案员想给广场留一张没有人群遮挡的剪影。他没有请你猜人物的经历，只留下一个任务：“看清完整轮廓，再为这页城市相册作注。”',
    bridge: '一页描图纸画满交错的线，落款却只有“连接”二字。档案员相信，读懂这些线如何彼此相接，就能取回这封来信里遗落的一个字。',
    postal: '档案员找到一封退回的旧信，收件地址只有一幅建筑立面草图。草图上的竖向笔画格外醒目；把纸上的线与眼前对应，信件便能归档。',
  },
  finance: {
    customs: '时间银行有一张特殊账单：上面没有金额，只有约定兑现的时刻。保管员说，校对它的凭据就在建筑高处，不必掏出手机查询。',
    peace: '一位客户把旅行中最难忘的色彩存进保险匣，却忘记填写名称。保管员递来一幅屋顶轮廓：“请替他确认这份存款，它一直留在城市天际线上。”',
    hsbc: '时间银行的两位无声守卫收下了你的申请，却把钥匙锁进一道观察题。开户须知写得很短：“先认清入口的守护者，再谈财富。”',
    chenyi: '银行收到一笔无法估价的存款：一位旅人认真看广场的片刻。保管员请你核对凭证上的人物轮廓，证明这份观察不是匆匆经过。',
    bridge: '保管员把一道桥影画进账本，标注为“连接账户”。他说，账户能否成立不靠猜数字，而要看你能否发现线条之间反复出现的关系。',
    postal: '时间银行正在清点“送达”的价值，一张汇款单背面留下了沿街建筑的速写。保管员圈出一排竖直轮廓，等你补上它们的名称。',
  },
  red: {
    congress: '观察手记的这一页画着一扇门，门外留出一小块空白。编者写道：“先看清承载记忆的建筑，再读发生在这里的故事。”请为门的细节补上一笔。',
    yuyang: '手记里夹着一张没有写完的地址卡。编者没有让你走进里弄，只请你站在街面核对入口：“记忆需要具体的位置，才能被认真寻访。”',
    sun: '观察手记给这一页取名“地址的重量”。没有室内展品的插图，也没有人物知识问答，只有一处等待核对的门牌空格。答案就在街面。',
    zhou: '手记编者画下入口，却没有抄录牌上的文字。他留下一句提醒：“有时，一个简单的户名，也保存着一段值得了解的历史。”请从现场补全它。',
    sihang: '这页手记没有安排热闹的追逐。编者请你留出安静的片刻，看一看墙面为何与普通建筑不同，再用一个词记下你所理解的印记。',
    postal: '手记的页边画着许多信封，旁边却留了一幅未完成的建筑草图。编者想知道：让这处街面一眼可辨的竖向轮廓，你能叫出名字吗？',
  },
  local: {
    taiping: '邮差把这片景色称作“城市的空白页”。明信片没有贴照片，只写着：“找到那处能把天空收进画面的地方，为我留一个词就好。”',
    congress: '一张明信片画着街区里的门，却把门框留成了空白。邮差笑着说：“每天经过同一扇门，也可能从未认真看过它。今天就从这里慢下来。”',
    fuxing: '邮差的口袋里有一张模糊的入口照片，地点名称恰好缺了开头。他请你核对眼前的字：“把名字写完整，这张日常风景才有了落款。”',
    zhou: '邮差在明信片上画了一个小小的门铃，却没有写收件人。他说，街边入口的户名已经给出了线索，认真读一读，就能补齐这张投递卡。',
    sun: '明信片的地址栏留着一个小方格。邮差不催你敲门，也不请你入内，只想让你从街面核对号码：“送达一封信，常常从这样的小事开始。”',
    yuyang: '邮差把弄口画成一枚书签，夹在城市日常的章节里。他在书签背面写道：“不用打扰任何住户，街面上的号码已经足够认出这条小路。”',
  },
};

function assertEnum(value, options, name) {
  if (!options.some((option) => option.id === value)) throw new RangeError(`不支持的${name}：${String(value)}`);
}

export function normalizeAnswer(text) {
  if (typeof text !== 'string') return '';
  return text.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[\p{P}\p{Z}\s]/gu, '');
}

function distance(a, b) {
  const radians = (value) => value * Math.PI / 180;
  const dLat = radians(b.coordinates.lat - a.coordinates.lat);
  const dLng = radians(b.coordinates.lng - a.coordinates.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.coordinates.lat)) * Math.cos(radians(b.coordinates.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function estimate(stops, duration, transport) {
  // 直线距离乘街区绕行系数，只是规划参考，不宣称实时导航路程。
  const legDistances = stops.slice(1).map((stop, i) => distance(stops[i], stop) * 1.4);
  const distanceKm = Math.round(legDistances.reduce((sum, km) => sum + km, 0) * 10) / 10;
  const travel = legDistances.reduce((sum, km) => {
    if (transport === 'bike') return sum + (km < 0.5 ? km / 4 * 60 : km / 10 * 60 + 5);
    if (transport === 'metro' && km > 2.2) return sum + 25 + km / 22 * 60;
    return sum + km / 4 * 60;
  }, 0);
  const stay = duration === 'full' ? 45 * stops.length + 75 : 30 * stops.length + 30;
  return { distanceKm, estimatedMinutes: Math.ceil((travel + stay) / 5) * 5 };
}

function assignClues(stops, duration) {
  const letters = duration === 'full' ? [...'城市与你有约'] : [...'城市有信'];
  return stops.map((stop, index) => ({ ...structuredClone(stop), clue: { symbol: letters[index], label: `第 ${index + 1} 枚字卡`, description: `把「${letters[index]}」放在来信的第 ${index + 1} 个位置。` } }));
}

function nearestOrder(stops, startStopId) {
  const start = stops.find((stop) => stop.id === startStopId);
  if (!start) throw new RangeError('推荐起点不在本条路线的候选点中。');
  const ordered = [start];
  const pending = stops.filter((stop) => stop.id !== startStopId);
  while (pending.length) {
    const previous = ordered.at(-1);
    pending.sort((a, b) => distance(previous, a) - distance(previous, b));
    ordered.push(pending.shift());
  }
  return ordered;
}

export function planRoute({ themeId, duration, transport, interest = '' } = {}) {
  assertEnum(themeId, THEMES, '主题');
  assertEnum(duration, DURATIONS, '时长');
  assertEnum(transport, TRANSPORTS, '交通方式');
  if (typeof interest !== 'string' || interest.length > 120) throw new TypeError('兴趣补充须为 120 字以内的文字。');
  const chapter = CHAPTERS[themeId];
  const cleanInterest = interest.trim();
  let ids = [...chapter[duration]];
  // 精选模式只识别明确的兴趣关键词，不把规则匹配描述成大模型生成。
  if (themeId === 'history' && /金融|银行/.test(cleanInterest)) ids = [...CHAPTERS.finance[duration]];
  if (themeId === 'local' && /历史|建筑/.test(cleanInterest)) ids = duration === 'half' ? ['congress', 'fuxing', 'sun', 'zhou'] : [...chapter.full];
  let stops = ids.map((id) => ({ ...STOPS[id], story: STORIES[themeId][id] }));
  // 地铁模式从靠近站点的主题入口开始；短距离仍以步行为主。
  if (transport === 'metro' && (themeId === 'history' || themeId === 'finance')) stops = nearestOrder(stops, 'peace');
  const theme = THEMES.find((item) => item.id === themeId);
  const answer = duration === 'full' ? '城市与你有约' : '城市有信';
  return {
    id: `shanghai-${themeId}-${duration}-${transport}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: chapter.title, subtitle: chapter.subtitle, themeId, themeName: theme.name, duration, transport,
    interest: cleanInterest, source: 'curated', intro: chapter.intro, area: chapter.area,
    ...estimate(stops, duration, transport), stops: assignClues(stops, duration),
    finale: {
      question: `把已收集的 ${stops.length} 枚字卡按第 1 站到最后一站的顺序连起来。城市给你的最后一句话是什么？`,
      answer, answers: [answer],
      hints: ['每张字卡都标有顺序，不需要再去新的地点。', '从第一站开始，依次读出每张字卡上的大字。', `这句话以“城市”开头，一共有 ${stops.length} 个字。`],
      explanation: `每站的字卡按探索顺序拼成“${answer}”。终局只使用已收集的信息，无须额外导航或猜测隐藏地点。`,
      ending: '你读完了这封城市来信。原本匆匆经过的街角，如今有了值得记住的细节。下一次，带着新的目光再出发吧。',
    },
  };
}

export function reorderRoute(route, startStopId) {
  validateRoute(route);
  const stops = assignClues(nearestOrder(route.stops, startStopId), route.duration);
  return { ...structuredClone(route), stops, ...estimate(stops, route.duration, route.transport) };
}

function validateRoute(route) {
  if (!route || typeof route !== 'object') throw new TypeError('缺少有效的探索路线。');
  assertEnum(route.themeId, THEMES, '主题');
  assertEnum(route.duration, DURATIONS, '时长');
  assertEnum(route.transport, TRANSPORTS, '交通方式');
  const count = route.duration === 'half' ? 4 : 6;
  if (!Array.isArray(route.stops) || route.stops.length !== count || new Set(route.stops.map((s) => s?.id)).size !== count) throw new TypeError('路线点位数量不正确或存在重复。');
  for (const stop of route.stops) {
    if (!stop?.id || !Array.isArray(stop.answers) || !stop.answers.length || !stop.answers.every((a) => normalizeAnswer(a)) || !Array.isArray(stop.hints) || stop.hints.length !== 3 || !stop.clue?.symbol || !Number.isFinite(stop.coordinates?.lat) || !Number.isFinite(stop.coordinates?.lng)) throw new TypeError('路线点位信息不完整。');
  }
  if (!route.finale?.answers?.length || !Array.isArray(route.finale.hints) || route.finale.hints.length !== 3) throw new TypeError('缺少终局谜题。');
}

export function createGame(route) {
  validateRoute(route);
  return { route: structuredClone(route), index: 0, arrived: false, solved: [], hintCounts: {}, attempts: 0, startedAt: new Date().toISOString(), completedAt: null, finaleHints: 0 };
}

function currentStop(game) { return game.route.stops[game.index]; }
function isSolved(game, stop) { return game.solved.some((item) => item.id === stop?.id); }
function allSolved(game) { return game.route.stops.every((stop) => isSolved(game, stop)); }

export function arrive(game) {
  if (game.completedAt || !currentStop(game) || game.arrived) return game;
  return { ...game, arrived: true };
}

export function hint(game) {
  if (game.completedAt) return game;
  const stop = currentStop(game);
  if (!stop) {
    if (game.index !== game.route.stops.length || !allSolved(game) || game.finaleHints >= 4) return game;
    return { ...game, finaleHints: game.finaleHints + 1 };
  }
  if (!game.arrived || isSolved(game, stop)) return game;
  const count = game.hintCounts[stop.id] || 0;
  if (count >= 4) return game;
  return { ...game, hintCounts: { ...game.hintCounts, [stop.id]: count + 1 } };
}

export function answer(game, text) {
  const stop = currentStop(game);
  if (game.completedAt || !stop) return { game, correct: false, message: '当前不在点位解谜阶段。' };
  if (!game.arrived) return { game, correct: false, message: '请先确认已到达，再开始观察和作答。' };
  if (isSolved(game, stop)) return { game, correct: true, message: '这一站已完成，可以继续下一站。' };
  const normalized = normalizeAnswer(text);
  if (!normalized) return { game, correct: false, message: '先写下你的答案吧。' };
  const attempted = { ...game, attempts: game.attempts + 1 };
  if (!stop.answers.some((value) => normalizeAnswer(value) === normalized)) return { game: attempted, correct: false, message: '还差一点。再观察一下眼前的细节，也可以打开下一条提示。' };
  return { game: { ...attempted, solved: [...game.solved, { id: stop.id, answer: stop.answers[0], assisted: (game.hintCounts[stop.id] || 0) > 0, clue: { ...stop.clue } }] }, correct: true, message: '线索已找到，新的字卡收入你的手记。' };
}

export function advance(game) {
  const stop = currentStop(game);
  if (game.completedAt || !stop || !isSolved(game, stop)) return game;
  return { ...game, index: game.index + 1, arrived: false };
}

export function solveFinale(game, text) {
  if (game.completedAt) return { game, correct: true, message: '城市来信已经读完。' };
  if (game.index !== game.route.stops.length || !allSolved(game)) return { game, correct: false, message: '先完成所有点位，收齐字卡后再开启终局。' };
  const normalized = normalizeAnswer(text);
  if (!normalized) return { game, correct: false, message: '把字卡连成一句话，写在这里。' };
  const attempted = { ...game, attempts: game.attempts + 1 };
  if (!game.route.finale.answers.some((value) => normalizeAnswer(value) === normalized)) return { game: attempted, correct: false, message: '字卡的顺序还需要调整。请按探索顺序再读一遍。' };
  return { game: { ...attempted, completedAt: new Date().toISOString() }, correct: true, message: '来信完整了。恭喜你完成这次城市探索！' };
}
