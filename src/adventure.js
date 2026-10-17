import { THEMES, DURATIONS, TRANSPORTS } from './data.js';
import { getCatalog } from './catalog.js';
import { migrateRoute } from './engine.js';
export { getCatalog } from './catalog.js';
// 改变规划规则、叙事或终局映射时同步递增，防止复用旧内容缓存。
export const ADVENTURE_CONTENT_VERSION = 'adventure-2026-10-17-3';

const FORMATS = ['region_unlock', 'score_rogaine', 'sequential_chain'];
const PRESETS = {
  history: { title: '外滩建筑密码', subtitle: '从细节读懂城市的来信', area: '外滩 · 苏州河口', half: ['peace','bridge','postal','customs'], full: ['peace','bridge','postal','chenyi','hsbc','customs'] },
  finance: { title: '天际线的几何账本', subtitle: '用形状解读陆家嘴', area: '陆家嘴', half: ['tower','jinmao','swfc','pearl'], full: ['tower','jinmao','swfc','lujiazui','riverside','pearl'] },
  red: { title: '街巷里的地址档案', subtitle: '以建筑与文字追寻城市记忆', area: '新天地 · 思南路', half: ['congress','yuyang','sun','zhou'], full: ['congress','yuyang','sun','fuxing','erda','zhou'] },
  local: { title: '城市的形状收藏', subtitle: '从公共空间收集一张生活地图', area: '人民广场 · 思南路', half: ['museum','theatre','sun','fuxing'], full: ['museum','theatre','erda','sun','zhou','fuxing'] },
};
const REGIONS = { bund:'外滩 · 苏州河口',lujiazui:'陆家嘴',south:'新天地 · 思南路',civic:'人民广场周边' };
const NARRATIVES = {
  history:{ title:'建筑档案',intro:'虚构的城市档案员收到一份损坏的建筑索引。你将从颜色、材料与门牌中找回证据，替这份没有落款的档案找到投递地点。',lead:'档案员把这一页单独装进纸袋，等你补上现场证据。',ending:'你重新接上了城市档案的索引，建筑之间的联系从此有了自己的注脚。' },
  finance:{title:'几何账本',intro:'虚构的时间银行需要一次特别的盘点：不记金钱，只记录你看见的城市形状。每一处观察都是一笔存款，最后的账目将指向领取存单的地点。',lead:'时间银行给这一笔存款留了空位，凭据只能由你的观察补齐。',ending:'你领取的时间存单没有金额，只有你真正停下来观察的这些瞬间。'},
  red:{title:'街巷手记',intro:'你受一位虚构手记编者委托，为城市记忆编一张地址索引。历史事实来自资料，寻信故事属于创作；请以安静的观察把字与地点重新连接。',lead:'手记编者没有替你抄好这一页，他希望记忆从亲眼观察开始。',ending:'这份手记记下的不是远处的宏大词语，而是你认真的一次辨认与一次停留。'},
  local:{title:'日常收藏',intro:'一位虚构的街区邮差把生活里的小发现装进了空白明信片。你要收集形状、文字和公共空间的细节，替这封日常来信找到最后的收件地点。',lead:'邮差想把这处日常风景留在明信片上，请你替他添一笔。',ending:'你为熟悉的日常添了新的落款；下次经过这些地方，也许还会多看一眼。'},
};
const FRAGMENTS = {
  peace:'一幅天际线剪影缺了最高处的注记，请把颜色和轮廓一起补全。',customs:'日程纸上的数字都褪去了，建筑上仍有一个固定物件保存着时间的含义。',hsbc:'旧资料里的成对守护者变成一道计数题；请把文字记载转成数字。',chenyi:'地图上的地名太长，编辑留下了一个删字规则，让真正的名字显露出来。',bridge:'交错构件像一张织好的网。你可以亲自拍下它，也可以用文字辨认它的材料。',postal:'纸页把建造之年与百年后的年份并列，两个时刻之间恰好藏着一笔简单的账。',congress:'门框是一种建筑语言。请先读眼前的材料，再理解这条街的名字。',zhou:'一张地址标签被重新编了序号；按位置重排户名，才能确认你没有只凭印象。',sun:'手记里的地址少了一个号码，街面门牌可以把它补齐。',yuyang:'弄口的三个数不是最终密码；把它们当成独立的数位，完成一次校验。',fuxing:'园林文化卡被挖去一个风格词，给出的说明足以让你独自补完。',museum:'一张建筑草图的上部和下部分属两种几何形状，请把它们配成一组。',theatre:'屋顶像一张弯起的纸，决定这条线朝向的不是想象，而是你的视线。',tower:'沿着外轮廓向上追踪，你要记录的是一段连续变化，而不是高度排名。',jinmao:'另一张轮廓草图是有节奏的，请辨认它怎样一层层向上收拢。',swfc:'有时辨认一栋建筑，靠的是它故意留下的空白。看看高处有没有让天空穿过去。',pearl:'几条细长的线与膨大的主体交替出现，请把主体归为一个立体图形。',lujiazui:'入口雕塑把数量与动物合在一个字里；先观察，再把两个字段一起归档。',riverside:'这张地理卡用两岸关系描述面前的水道，名字可以由线索独立推出。',erda:'同样的城市记忆寄居在另一处里弄建筑中；从门框和住宅形式辨认它。',
};
const KEYWORDS = ['陆家嘴','外滩','人民广场','博物馆','建筑','几何','剧院','音乐','艺术','金融','天际线','现代','红色','石库门','历史','人文','公园','绿地','散步','滨江','江景','摄影'];
function assertOption(value, options, label) {
  if (!options.includes(value)) throw new RangeError(`不支持的${label}：${String(value)}`);
}
function km(a,b) {
  const rad = Math.PI / 180;
  const lat = (a.coordinates.lat+b.coordinates.lat)*rad/2;
  return Math.hypot((a.coordinates.lat-b.coordinates.lat)*111.2,(a.coordinates.lng-b.coordinates.lng)*111.2*Math.cos(lat));
}
function estimates(stops, duration, transport) {
  const legKm = stops.slice(1).map((stop,i) => km(stop,stops[i])*1.4);
  const distanceKm = Math.round(legKm.reduce((a,b)=>a+b,0)*10)/10;
  const travel = legKm.reduce((sum,d)=>sum+(transport==='bike'?d/10*60+5:transport==='metro'&&d>2.2?25+d/22*60:d/4*60),0);
  return { distanceKm, estimatedMinutes: Math.ceil((travel+stops.length*(duration==='full'?35:25)+30)/5)*5, distanceMethod:'geodesic_x_1.4', estimateNotice:'含终点的街区级估算，实际交通请使用地图导航。' };
}
function pickStops(preferences, catalog) {
  const preset = PRESETS[preferences.themeId];
  const count = preferences.duration === 'full' ? 6 : 4;
  const available = catalog.filter((stop)=>stop.reviewStatus==='research_verified');
  const words = KEYWORDS.filter((word)=>preferences.interest.includes(word));
  const matches = available.filter((stop)=>words.some((word)=>stop.tags.includes(word)||stop.name.includes(word)||stop.area.includes(word)));
  if (!words.length || !matches.length) return { stops:preset[preferences.duration].map((id)=>available.find((stop)=>stop.id===id)).filter(Boolean), candidateCount:available.length, selectionNotice:preferences.interest ? '暂未找到与补充兴趣直接对应、且已有可靠资料的地点。本次沿用所选主题库存；不会虚构商家或现场细节。' : '从已核对资料的主题地点库存规划。' };
  // 先选匹配最多的区域，步行路线不凭直线跨越黄浦江。
  const regionScores = new Map();
  for (const stop of matches) regionScores.set(stop.region,(regionScores.get(stop.region)||0)+1);
  const region = [...regionScores].sort((a,b)=>b[1]-a[1])[0][0];
  const sameRegion = available.filter((stop)=>stop.region===region);
  const areaPool = preferences.scope==='district' && sameRegion.length>=count ? sameRegion : available.filter((stop)=>region==='lujiazui'?stop.region==='lujiazui':stop.region!=='lujiazui');
  const score = (stop)=>words.filter((word)=>stop.tags.includes(word)||stop.name.includes(word)||stop.area.includes(word)).length*10+(stop.region===region?3:0);
  const first = [...matches].filter((stop)=>region==='lujiazui'?stop.region==='lujiazui':stop.region!=='lujiazui').sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
  const sorted = [...areaPool].sort((a,b)=>score(b)-score(a)||km(a,first)-km(b,first)||a.id.localeCompare(b.id));
  return { stops:sorted.slice(0,count), candidateCount:matches.length, selectionNotice:`在完整上海地点库中匹配“${words.join('、')}”，优先串联同岸邻近地点；不足的点位由已核对的邻近人文地点补齐。` };
}
function addGraph(stops, format) {
  const count = stops.length;
  const publicCount = format === 'score_rogaine' ? count-1 : format === 'sequential_chain' ? 2 : count===4?2:3;
  return stops.map((stop,index)=>{
    const initiallyVisible = index<publicCount;
    const target = index===count-1;
    let unlockRequires = initiallyVisible ? [] : target ? stops.slice(0,-1).map((s)=>s.id) : format==='sequential_chain' ? [stops[index-1].id] : stops.slice(0,publicCount).map((s)=>s.id);
    const unlockRule = !initiallyVisible && !target && format==='region_unlock' ? { condition:'on_any_k_of',of:[...unlockRequires],k:Math.max(1,publicCount-1) } : undefined;
    return { ...stop, initiallyVisible, unlockRequires, ...(unlockRule?{unlockRule}:{}), lockedLabel:initiallyVisible?'':target?'隐藏终点':`隐藏地点 ${String.fromCharCode(65+index-publicCount)}`, requiresFinale:target, points:target?150:100+(initiallyVisible?0:25) };
  });
}
function metaClues(stops, answer, observationLookup = false) {
  const chars = [...answer];
  const parts = Array.from({length:stops.length-1},()=>[]);
  chars.forEach((char,index)=>parts[Math.min(parts.length-1,Math.floor(index*parts.length/chars.length))].push(char));
  return stops.map((stop,index)=>{
    const fragment = parts[index]?.join('') || '';
    const encoded = fragment ? [...fragment].map((char)=>`城${char}`).join('') : '终';
    if(observationLookup && index<stops.length-1) {
      const alternatives = {tower:['逐级收分','贯穿开口'],jinmao:['连续扭转','贯穿开口'],swfc:['连续扭转','球体'],lujiazui:['两头牛','三匹马'],riverside:['苏州河','长江']}[stop.id] || ['其他形态','无法对应'];
      const choices=[{observation:stop.answers[0],letters:fragment},{observation:alternatives[0],letters:'海'},{observation:alternatives[1],letters:'城'}];
      for(let turn=0;turn<index%3;turn++) choices.push(choices.shift());
      return {...stop,clue:{symbol:choices.map((choice)=>`${choice.observation}→${choice.letters||'空白'}`).join(' / '),label:`第 ${index+1} 枚字卡`,description:'把本站实际观察答案与箭头左边对应，只取匹配项右边的字；空白不贡献文字。',cipher:'observation_lookup',order:index+1,choices}};
    }
    return { ...stop, clue:{ symbol:encoded, label:`第 ${index+1} 枚字卡`, description:index===stops.length-1?'终点的观察印记。':`仅取字卡中第 2、4、6…个汉字，然后按卡片编号排列；${fragment?'这张卡有 '+fragment.length+' 个有效字。':'本张为空白占位，不贡献文字。'}`, cipher:'even_positions', order:index+1 } };
  });
}

export function planAdventure(input = {}) {
  const themeId = input.themeId || 'history';
  const duration = input.duration || 'half';
  const transport = input.transport || 'walk';
  const format = input.format === 'zone_unlock' ? 'region_unlock' : input.format || 'region_unlock';
  assertOption(themeId,THEMES.map((item)=>item.id),'主题');
  assertOption(duration,DURATIONS.map((item)=>item.id),'时长');
  assertOption(transport,TRANSPORTS.map((item)=>item.id),'交通方式');
  assertOption(format,FORMATS,'探索形式');
  if (typeof (input.interest ?? '') !== 'string' || (input.interest||'').length>120) throw new TypeError('兴趣补充须为 120 字以内的文字。');
  const interest = (input.interest||'').trim();
  const scope = input.scope || 'district';
  assertOption(scope,['district','city'],'探索范围');
  const selection = pickStops({themeId,duration,transport,interest,scope},getCatalog());
  if(scope==='city') {
    const selectedIds=new Set(selection.stops.map((stop)=>stop.id));
    const selectedRegions=new Set(selection.stops.map((stop)=>stop.region));
    const onEast=selection.stops[0]?.region==='lujiazui';
    const expansion=getCatalog().filter((stop)=>stop.reviewStatus==='research_verified'&&!selectedIds.has(stop.id)&&!selectedRegions.has(stop.region)&&(onEast?stop.region==='lujiazui':stop.region!=='lujiazui')).sort((a,b)=>km(a,selection.stops[0])-km(b,selection.stops[0]))[0];
    if(expansion) { selection.stops[selection.stops.length-2]=expansion; selection.selectionNotice+=' 城市范围加入一个同岸相邻区域，扩大题材覆盖。'; }
    else selection.selectionNotice+=' 当前同岸已核对地点不足以扩展区域，保留可验证的街区路线。';
  }
  if (selection.stops.length !== (duration==='full'?6:4)) throw new Error('已核对的邻近地点不足，暂不能生成这一配置。');
  const preset = PRESETS[themeId];
  const endpoint = selection.stops.at(-1);
  const answer = endpoint.name;
  const narrative=NARRATIVES[themeId];
  const regions=[...new Set(selection.stops.map((stop)=>stop.region))];
  const area=regions.length===1?REGIONS[regions[0]]:regions.every((region)=>region==='south'||region==='civic')?'人民广场 · 思南街区':'浦西相邻街区';
  const scopeNotice=scope==='district' ? regions.length===1?`街区范围：${area}。`:`街区范围：${area}，本配置延伸至相邻片区以满足 ${selection.stops.length} 个已核对点位；不是单一行政区路线。` : `城市范围：${area}。当前规划保持同岸，不把跨江直线当成步行路线。`;
  const routeTitle=interest?`${area.split(' · ')[0]}的${narrative.title}`:preset.title;
  let stops = addGraph(selection.stops,format);
  const observationLookup=themeId==='finance';
  stops = metaClues(stops,answer,observationLookup).map((stop)=>({ ...stop, story:`${narrative.lead}${FRAGMENTS[stop.id] || '请从给出的固定线索中完成这一页。'}` }));
  const prerequisiteIds = stops.slice(0,-1).map((stop)=>stop.id);
  const route = {
    schemaVersion:2, contentVersion:ADVENTURE_CONTENT_VERSION, id:`shanghai-${themeId}-${duration}-${format}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
    title:routeTitle, subtitle:preset.subtitle, themeId,themeName:THEMES.find((item)=>item.id===themeId).name,duration,transport,interest,format,scope,
    area,scopeNotice, source:'curated',origin:'generated',candidateCount:selection.candidateCount,selectionNotice:selection.selectionNotice,
    intro:narrative.intro,playInstructions:format==='score_rogaine'?'各公开地点可自由选择，收集积分与字卡后推理终点。':format==='sequential_chain'?'先从两个公开地点自由出发，随后沿线索接力解锁。':'任选公开地点出发，收集指定数量的线索打开支线。',
    ...estimates(stops,duration,transport),stops,initialVisibleIds:stops.filter((stop)=>stop.initiallyVisible).map((stop)=>stop.id),recommendedStartId:stops[0].id,
    nodes:stops.map((stop)=>({id:stop.id,role:stop.requiresFinale?'finale':stop.initiallyVisible?'public':'hidden',region:stop.region,taskId:stop.task.id})),
    unlockRules:stops.filter((stop)=>!stop.initiallyVisible).map((stop)=>({targetId:stop.id,condition:stop.requiresFinale?'on_finale_solved':stop.unlockRule?.condition||'on_all_of',of:[...stop.unlockRequires],k:stop.unlockRule?.k??stop.unlockRequires.length})),
    quality:{ status:'research_verified',fieldVerified:false,reviewRequired:'出行前检查公开区域可达性；照片任务仅本人确认。',sourceCount:new Set(stops.flatMap((stop)=>stop.provenance.map((p)=>p.url))).size },
    serviceHooks:[{id:'navigation',type:'map_navigation',provider:'amap',enabled:true},{id:'trip-search',type:'travel_search',provider:'ctrip',enabled:true,mandatory:false}],
    finale:{kind:'location',targetStopId:endpoint.id,prerequisiteIds,question:'每张字卡都夹入了干扰字。取各张卡片的第 2、4、6…个汉字，再按卡片编号连接，得到隐藏终点的完整名称。它在哪里？',answer,answers:[answer],hints:['探索顺序与拼字顺序无关，以字卡编号为准。','每张卡只留下偶数位置的汉字，奇数位置是干扰字。','将提取出的字按卡片编号拼接；空白卡不贡献文字。'],explanation:'先去掉每张卡奇数位置的干扰字，再把偶数位置的字按编号拼成地点名称。解出名称只揭晓地点，到达后仍需完成最后的观察。',ending:narrative.ending,cipher:'even_positions',verification:'final_stop_task'},
  };
  if(observationLookup) {
    route.finale.cipher='observation_lookup';
    route.finale.question='先回看每一站已完成的观察答案，在该站字卡中找到与它相符的箭头左项，只取箭头右边的字；按卡片编号从小到大连接。标为空白的项不取字。这些城市特征共同指向哪个最终地点？';
    route.finale.hints=['线索来自你的观察结果：轮廓、雕塑数量、河流名称各自对应一项。','每张卡有三个选项，只选与本站答案一致的一项，不能把三个词都拼进去。','按字卡编号连接选中项右侧的文字；“空白”表示这一站用于排除错误结果。'];
    route.finale.explanation='每页字卡是对该站固定特征的对应表。使用已验证的观察答案选唯一一项，再按编号连接，结果是隐藏终点的完整地名。不同于直接拼字，选错建筑轮廓、雕塑数量或河流就无法得到完整名称。';
  }
  return migrateRoute(route);
}
export const generateAdventure = planAdventure;

export function getOfficialAdventures() {
  return THEMES.map((theme)=>{
    const route = planAdventure({themeId:theme.id,duration:'full',transport:'walk',format:'region_unlock'});
    return { ...route,id:`official-shanghai-${theme.id}-v1`,origin:'official',official:true,createdAt:'2026-10-17T00:00:00.000Z',version:1 };
  });
}
