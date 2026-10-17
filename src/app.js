import { THEMES, DURATIONS, TRANSPORTS } from './data.js';
import * as engine from './engine.js';
import { getOfficialAdventures, planAdventure } from './adventure.js';
import { STORAGE_KEY, loadProgress, saveProgress } from './storage.js';
import { request, generateStream } from './api.js';
import { enqueue, listQueue, removeQueued, savePhoto, listPhotos, deletePhoto } from './offline.js';
import { mapSvg, unfoldMap, relativeDirection } from './map.js';
import { icon } from './icons.js';

const app = document.querySelector('#app');
const announcer = document.querySelector('#announcer');
let storage;
try { storage = localStorage; } catch { storage = { getItem: () => null, setItem() { throw new Error('浏览器存储不可用'); } }; }
const stored = loadProgress(storage);
let progress = stored.data;
let notice = stored.warning;
let screen = 'shelf';
let official = getOfficialAdventures();
let shelf = official.map(summary);
let shelfSource = '精选内容';
let shelfSlice = 'tonight';
let shelfTheme = 'all';
let sharedSlug = null;
let pending = null;
let currentSession = null;
let viewing = null;
let me = null;
let boardData = null;
let services = null;
let report = null;
let photos = [];
let feedback = null;
let busy = false;
let loading = false;
let dialog = null;
let animation = null;
let generationController = null;
let stages = [];
let startedGenerating = 0;
let newIds = [];
let queuedCount = 0;
let synced = false;
let photoUrls = [];
let rating = null;
let serviceError = '';
let serviceTarget = '';
let mapSelectedId = '';
let serviceKind = '';
let serviceRequest = 0;
let apiReady = false;
let generationResult = null;
let settings = readSetting();
const boardFilter = { type:'heat', period:'week', adventure:'', view:'personal' };
const preferences = { themeId:'history', duration:'half', transport:'walk', interest:'', format:'region_unlock', scope:'district' };
const e = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = (value) => value ? new Date(value).toLocaleDateString('zh-CN',{month:'long',day:'numeric'}) : '';
const hours = (minutes = 0) => `${(minutes/60).toFixed(1).replace(/\.0$/, '')} 小时`;
const solved = (game,id) => game.solved.some((s) => s.id===id);
const active = () => progress.active;
const currentStop = () => active()?.route.stops[active().index];
const gameKey = (game) => game.sessionId || game.id || game.route.id;
const theme = (id) => THEMES.find((t) => t.id===id) || THEMES[0];
const title = (text,sub='') => `<div class="page-heading"><h1 id="page-title" tabindex="-1">${e(text)}</h1>${sub ? `<p>${e(sub)}</p>` : ''}</div>`;
const button = (text,action,style='primary',extra='') => `<button class="button ${style}" data-action="${action}" ${extra}>${text}</button>`;
const empty = (heading,copy,action='shelf',label='去挑选活动') => `<section class="empty-state">${icon('compass')}<h2>${e(heading)}</h2><p>${e(copy)}</p><button class="button secondary" data-nav="${action}">${e(label)}</button></section>`;
const coverFor = (id) => `/public/covers/${({finance:'skyline',history:'history',red:'red',local:'local'})[id] || 'skyline'}.jpg`;
const cover = (id, cls='') => `<img class="cover-image ${cls}" src="${coverFor(id)}" alt="" loading="lazy" decoding="async"/>`;
const labelFormat = (format) => ({region_unlock:'区域解锁',score_rogaine:'自由集点',sequential_chain:'线索接力'}[format] || '自由探索');
function summary(route) {
  if (!route.stops) return route;
  return { ...route, stopCount:route.stops.length, publicCount:route.initialVisibleIds.length, publicStops:route.stops.filter((s) => s.initiallyVisible), summary:route.subtitle || route.intro };
}
function readSetting() { try { return { skipAnimation:false, sunlight:false, nickname:'探索者', ...JSON.parse(storage.getItem('metropuzzle.settings') || '{}') }; } catch { return {skipAnimation:false,sunlight:false,nickname:'探索者'}; } }
function saveSetting() { try { storage.setItem('metropuzzle.settings',JSON.stringify(settings)); } catch { notice='设置暂时不能保存。'; } }
function announce(text) { announcer.textContent=text; }
function persist() { const error=saveProgress(storage,progress); if (error) notice=error; }
function applyGame(game) {
  progress.active=game;
  if (game.completedAt) progress.history=[game,...progress.history.filter((record) => gameKey(record)!==gameKey(game))].slice(0,100);
  persist();
}
function applySession(session) {
  currentSession=session;
  const game={...session.game,sessionId:session.id,adventureId:session.adventureId,playMode:session.mode};
  applyGame(game);
  try { storage.setItem('metropuzzle.current-session',JSON.stringify({id:session.id,version:session.version,rating:session.rating})); } catch { /* 进度内存仍可使用。 */ }
  rating=session.rating;
}
function canFinale(game) {
  if(engine.canBeginFinale)return !game.finaleRevealed && engine.canBeginFinale(game);
  if (game.completedAt) return false;
  const required=game.route.finale.prerequisiteIds || game.route.stops.map((s) => s.id);
  return required.every((id) => solved(game,id)) && (!game.finaleStage || !['travel','verification','complete'].includes(game.finaleStage));
}
function go(next,{replace=false}={}) {
  animation?.dispose(); animation=null;
  screen=next; feedback=null; dialog=null; newIds=[]; if(next!=='record')viewing=null;
  if (!replace) history.pushState({screen:next},'',`#${next}`);
  render(); window.scrollTo({top:0,behavior:'instant'}); document.querySelector('#page-title')?.focus({preventScroll:true});
  if (next==='profile') loadMe();
  if (next==='boards') loadBoard();
  if (next==='photos') loadPhotos();
}
function currentTab() { return ['profile','record','settings','photos'].includes(screen) ? 'profile' : screen==='boards' ? 'boards' : screen==='hall' ? 'hall' : 'shelf'; }
function shell(content) {
  const isRoot=['shelf','boards','hall','profile'].includes(screen);
  const backTo=['task','story','clues','services','result'].includes(screen) ? 'board' : ['record','settings','photos'].includes(screen) ? 'profile' : ['report','generating'].includes(screen) ? 'contract' : 'shelf';
  return `<header class="topbar"><div class="topbar-inner">${isRoot ? `<span class="module-wordmark">${icon('compass')}<span class="brand-name">城境探谜<small>携程 · 城市探索</small></span></span>` : `<button class="icon-button" data-nav="${backTo}" aria-label="返回">${icon('back')}</button>`}<span class="topbar-title">${isRoot ? '' : ({detail:'活动详情',contract:'定制探索',generating:'准备探索',unfold:'展开地图',board:'探索地图',story:'地点手记',task:'线索任务',clues:'线索手记',result:'探索完成',record:'探索档案',settings:'偏好设置',photos:'我的照片',services:'旅途服务',report:'生成记录',shared:'分享的探索'}[screen] || '城境探谜')}</span><span class="topbar-city">上海 ${icon('pin')}</span></div></header>
    <main id="main" class="main ${isRoot?'with-tabs':''}">${notice ? `<div class="notice" role="status">${icon('info')}<span>${e(notice)}</span><button class="icon-button" data-action="dismiss-notice" aria-label="关闭提示">${icon('close')}</button></div>` : ''}${queuedCount ? `<div class="sync-line" role="status">${icon('clock')} ${queuedCount} 条操作待同步 ${button('重试','sync','text')}</div>` : ''}${content}</main>
    ${isRoot || screen==='contract' ? `<nav class="tabbar icon-tabbar" aria-label="主导航">${[['shelf','compass','探索'],['boards','rank','榜单'],['contract','spark','AI 定制'],['hall','route','探索大厅'],['profile','user','我的档案']].map(([key,ic,text]) => `<button class="${key==='contract'?'nav-create':''}" data-nav="${key}" aria-label="${text}" title="${text}" ${((screen==='contract'?'contract':currentTab())===key)?'aria-current="page"':''}>${icon(ic)}${key==='contract'?'<span class="nav-ai" aria-hidden="true">AI</span>':''}<span class="nav-tooltip" aria-hidden="true">${text}</span></button>`).join('')}</nav>` : ''}
    ${dialog ? modal() : ''}`;
}
function modal() {
  if (dialog==='replace') return `<div class="scrim"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">开始新的探索？</h2><p>当前旅程的本机进度会被替换。已同步的旅程可在大厅继续，完成记录会保留。</p><div class="button-row">${button('继续原旅程','cancel-replace','secondary')}${button('开始新探索','confirm-start')}</div></section></div>`;
  if(dialog==='photo') return `<div class="scrim"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">确认你的摄影记录</h2><p>照片已保存在本机。请自行核对：这是你本人拍摄的固定景观，并符合题面的构图要求。</p><p>此项由本人确认，未进行图像识别或到场核验。</p><div class="button-row">${button('改做文字题','close-modal','secondary')}${button('本人确认完成','confirm-photo')}</div></section></div>`;
  if (dialog==='assist') return `<div class="scrim"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">揭示最终地点</h2><p>这次探索将标记为使用辅助。揭示后仍需前往最终地点，完成现场任务。</p><div class="button-row">${button('再想一想','close-modal','secondary')}${button('揭示地点','confirm-assist')}</div></section></div>`;
  return '';
}
const metric = (name,value,label) => `<span class="icon-metric" role="img" aria-label="${e(label)}" title="${e(label)}">${icon(name)}<span aria-hidden="true">${e(value)}</span></span>`;
function shelfCard(item) {
  const publicCount=item.publicCount ?? item.publicStops?.length ?? 0, hiddenCount=Math.max(0,(item.stopCount || item.stops?.length || 0)-publicCount);
  return `<article class="journey-card"><button class="journey-open" data-adventure="${e(item.id)}" aria-label="查看${e(item.title)}"><div class="journey-image">${cover(item.themeId)}<span class="journey-theme" title="${e(item.themeName || theme(item.themeId).name)}">${icon(item.themeId)}<span>${e(item.themeName || theme(item.themeId).name)}</span></span><div class="journey-heading"><span>${icon('pin')}${e(item.area || '上海')}</span><h2>${e(item.title)}</h2></div><span class="journey-arrow">${icon('arrow')}</span></div><div class="journey-copy"><p>${e(item.subtitle || item.summary || '从街巷中的细节，读懂一段城市故事。')}</p><div class="journey-metrics">${metric('clock',hours(item.estimatedMinutes),`预计 ${hours(item.estimatedMinutes)}`)}${metric('walk',`${item.distanceKm} km`,`估算路程 ${item.distanceKm} 公里`)}${metric('pin',publicCount,`${publicCount} 处公开地点`)}${metric('lock',hiddenCount,`${hiddenCount} 处待解锁地点`)}</div></div></button></article>`;
}
function shelfScreen() {
  const order={tonight:['finance','history','local','red'],weekend:['history','red','local','finance'],week:['local','red','history','finance']}[shelfSlice];
  const ordered=[...shelf].filter(item=>shelfTheme==='all'||item.themeId===shelfTheme).sort((a,b)=>order.indexOf(a.themeId)-order.indexOf(b.themeId));
  const ongoing=active() && !active().completedAt ? active() : null;
  return `<section class="discovery-intro"><div><span class="discovery-eyebrow">把日常，走成故事</span><h1 id="page-title" tabindex="-1">今天，想发现哪里？</h1></div><button class="round-action" data-nav="contract" aria-label="AI 定制探索" title="AI 定制探索">${icon('spark')}</button></section>
    ${ongoing?`<button class="discovery-resume" data-nav="board" aria-label="继续上次探索 · ${ongoing.solved.length}/${ongoing.route.stops.length} 处 ${e(ongoing.route.title)}"><span class="resume-cover">${cover(ongoing.route.themeId)}</span><span class="resume-copy"><small>继续探索</small><strong>${e(ongoing.route.title)}</strong></span><span class="resume-progress" aria-label="${ongoing.solved.length} / ${ongoing.route.stops.length} 处已完成"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="${ongoing.solved.length/ongoing.route.stops.length*100} 100"/></svg><span aria-hidden="true">${ongoing.solved.length}<small>/${ongoing.route.stops.length}</small></span></span>${icon('arrow')}</button>`:''}
    <div class="discovery-filters"><div class="theme-pills" role="group" aria-label="探索主题">${[['all','grid','全部主题','全部'],...THEMES.map(t=>[t.id,t.id,t.name,({history:'历史',finance:'都市',red:'足迹',local:'烟火'})[t.id]])].map(([id,ic,name,short])=>`<button data-shelf-theme="${id}" aria-label="${name}" title="${name}" aria-pressed="${shelfTheme===id}">${icon(ic)}<span aria-hidden="true">${short}</span></button>`).join('')}</div><details class="discovery-sort"><summary class="round-action" aria-label="出发时间排序" title="出发时间排序">${icon('sliders')}</summary><div class="sort-options" role="group" aria-label="出发时间">${[['tonight','今夜'],['weekend','本周末'],['week','本周内']].map(([value,label])=>`<button data-time-slice="${value}" aria-pressed="${shelfSlice===value}">${label}${shelfSlice===value?icon('check'):''}</button>`).join('')}</div></details></div>
    <section class="discovery-routes" aria-labelledby="curated-title"><div class="discovery-section-heading"><h2 id="curated-title">${shelfTheme==='all'?'精选探索':e(theme(shelfTheme).name)}</h2><div class="rail-controls"><button class="round-action" data-rail-direction="-1" aria-label="上一组路线" title="上一组路线">${icon('back')}</button><button class="round-action" data-rail-direction="1" aria-label="下一组路线" title="下一组路线">${icon('arrow')}</button></div></div><div class="journey-rail" tabindex="0" role="region" aria-label="探索路线，可左右滑动">${ordered.length?ordered.map(shelfCard).join(''):empty('暂时没有这类路线','试试其他主题。','contract','定制探索')}</div></section>
    <button class="discovery-custom" data-nav="contract"><img src="/public/covers/home-riverside.jpg" alt="" loading="lazy"/><span class="custom-orbit">${icon('spark')}</span><span><strong>你的兴趣，你的路线</strong><small>AI 为你规划新的城市故事</small></span>${icon('arrow')}</button>
    ${shelfSource==='离线精选内容'?'<p class="quiet">当前使用离线精选内容，联网后可刷新。</p>':''}<p class="discovery-footnote">${icon('user')}单人探索<span>·</span>${icon('lock')}线索解锁<span>·</span>封面为 AI 主题意象<button class="round-action" data-action="refresh" aria-label="刷新探索活动" title="刷新探索活动">${icon('refresh')}</button></p>`;
}
function routeFacts(item) {
  return `<div class="route-facts"><div><strong>${hours(item.estimatedMinutes)}</strong><small>预计体验</small></div><div><strong>${item.stopCount ?? item.stops?.length} 处</strong><small>探索地点</small></div><div><strong>${e(item.distanceKm)} km</strong><small>估算路程</small></div></div>`;
}
function detailScreen() {
  if (!pending) return empty('活动暂不可用','请返回活动页重新选择。');
  const item=summary(pending); const pub=item.publicStops || [];
  const hiddenCount=Math.max(0,(item.stopCount ?? item.stops?.length ?? 0)-pub.length);
  return `<div class="adventure-detail"><div class="detail-cover">${cover(item.themeId)}<span class="cover-caption">AI 主题意象</span></div><div class="detail-sheet"><span class="sheet-handle" aria-hidden="true"></span><div class="detail-heading-row"><span class="detail-theme">${icon(item.themeId)}${e(item.themeName)}</span><span class="detail-format" title="${e(labelFormat(item.format))}" aria-label="${e(labelFormat(item.format))}">${icon('route')}</span></div>${title(item.title)}<p class="detail-location">${icon('pin')}${e(item.area || '上海')}</p><div class="detail-metrics">${metric('clock',hours(item.estimatedMinutes),`预计 ${hours(item.estimatedMinutes)}`)}${metric('walk',`${item.distanceKm} km`,`估算路程 ${item.distanceKm} 公里`)}${metric('pin',`${pub.length} 处`,`${pub.length} 处公开地点`)}${metric('lock',`${hiddenCount} 处`,`${hiddenCount} 处待解锁地点`)}</div>
    <p class="detail-story">${e(item.intro || item.summary || item.subtitle)}</p>
    <section class="detail-stops"><div class="discovery-section-heading"><h2>从这里开始</h2><span>${icon('pin')}${pub.length}</span></div><div class="detail-stop-list">${pub.map((stop,i)=>`<div class="detail-stop"><span class="detail-stop-number">${String(i+1).padStart(2,'0')}</span><div><strong>${e(stop.name)}</strong><small>${e(stop.address || stop.area)}</small></div>${stop.id===item.recommendedStartId?`<span title="推荐起点" aria-label="推荐起点">${icon('flag')}</span>`:icon('pin')}</div>`).join('')}</div><p class="detail-unlock-note">${icon('lock')}${hiddenCount} 处地点，等待线索解锁</p></section>
    <details class="detail-map-disclosure"><summary>${icon('compass')}探索方位图${icon('arrow')}</summary><div class="detail-map">${mapSvg(pub,{pathIds:pub.map(stop=>stop.id)})}</div></details>
    <details class="details-block"><summary>玩法、来源与出行说明</summary><p>仅与固定景观、人文信息和你自己的观察互动。无需询问路人、购买商品或联系工作人员。</p><p>可使用三级提示和答案解析；摄影为自主记录，也可用文字题继续。不会核验 GPS，不将答对等同于真实到访。</p><p>距离和时间为估算，不含往返起点。当前点位来自公开资料核对，开放与预约情况以现场为准。</p>${item.scopeNotice?`<p>${e(item.scopeNotice)}</p>`:''}${item.selectionNotice?`<p>${e(item.selectionNotice)}</p>`:''}<p>剧情为虚构创作。${item.source==='ai-assisted' ? '内容包含模型生成的叙事。' : '当前使用精选谜题与规则规划。'}</p></details>
    </div><div class="actionbar detail-actionbar"><button class="button secondary demo-icon" data-action="demo-start" aria-label="演示体验" title="演示体验">${icon('play')}</button><button class="button primary" data-action="start">开始探索${icon('arrow')}</button></div></div>`;
}
function contractScreen() {
  return `${title('这一次，想发现什么？','把兴趣写下来，起点由路线规划推荐。')}
  <form id="planner" class="contract"><fieldset><legend>探索主题</legend><div class="theme-options">${THEMES.map((t) => `<label class="theme-choice"><input type="radio" name="themeId" value="${t.id}" ${preferences.themeId===t.id?'checked':''}/><span>${icon(t.id)}<strong>${e(t.name)}</strong><small>${e(t.subtitle)}</small></span></label>`).join('')}</div></fieldset>
  <fieldset><legend>可用时间</legend><div class="segmented">${DURATIONS.map((d) => `<label><input type="radio" name="duration" value="${d.id}" ${preferences.duration===d.id?'checked':''}/><span>${d.id==='half'?'半日 · 4 处':'全天 · 6 处'}</span></label>`).join('')}</div></fieldset>
  <fieldset><legend>出行方式</legend><div class="segmented">${TRANSPORTS.map((t) => `<label><input type="radio" name="transport" value="${t.id}" ${preferences.transport===t.id?'checked':''}/><span>${icon(t.id)}${e(t.label)}</span></label>`).join('')}</div></fieldset>
  <label class="field-label" for="interest">补充兴趣 <span>选填</span></label><input id="interest" name="interest" maxlength="120" value="${e(preferences.interest)}" placeholder="例如：虹口老建筑、江岸风景、历史铭文"/>
  <details class="advanced"><summary>探索规则</summary><label class="field-label" for="format">玩法</label><select id="format" name="format">${[['region_unlock','区域解锁'],['score_rogaine','自由集点'],['sequential_chain','线索接力']].map(([v,l]) => `<option value="${v}" ${preferences.format===v?'selected':''}>${l}</option>`).join('')}</select><label class="field-label" for="scope">探索范围</label><select id="scope" name="scope"><option value="district" ${preferences.scope==='district'?'selected':''}>相邻街区</option><option value="city" ${preferences.scope==='city'?'selected':''}>同城多区域</option></select><p class="quiet">所有玩法均有多个公开起始地点。步行距离受所选时长约束。</p></details>
  <p class="contract-note">固定景观 · 自主解谜 · 无消费前置条件</p><button class="button primary full" type="submit">${icon('spark')}规划探索</button>
  ${feedback?`<p class="feedback ${feedback.type}" role="status">${e(feedback.message)}</p>`:''}</form>`;
}
function generatingScreen() {
  const stageNames=['理解偏好','选择玩法','核对素材','串联地点','配置谜题','编写叙事','质量校验'];
  const byId=new Map(stages.map((s) => [s.id || s.stage,s]));
  return `<div class="generation-heading">${icon('spark')}${title(generationResult?'你的探索，准备好了':'正在准备你的探索','每一步都来自实际处理记录。')}</div><ol class="stage-list">${stageNames.map((name,i) => {const stage=byId.get(`S${i+1}`); return `<li class="${stage?.status || 'pending'}"><span class="stage-mark">${['complete','cached','completed','passed','success','ready','done'].includes(stage?.status)?icon('check'):i+1}</span><div><strong>${e(stage?.name || stage?.label || name)}</strong><p>${e(typeof stage?.details==='string'?stage.details:stage?.message || (stage?.status==='running'?'正在处理':stage?.durationMs!=null?`${(stage.durationMs/1000).toFixed(2)} 秒`:'等待处理'))}</p></div></li>`;}).join('')}</ol><p class="quiet">${generationResult ? `已完成 · ${((report?.metrics?.durationMs || performance.now()-startedGenerating)/1000).toFixed(1)} 秒` : '可取消生成，原有探索进度会保留。'}</p>${generationResult?`${button('查看路线','generated-detail')}${button('查看生成报告','generation-report','text')}`:button('取消生成','cancel-generation','secondary')}`;
}
function unfoldScreen() {
  const game=active(); if (!game) return shelfScreen();
  const visible=engine.availableStops(game);
  return `${title(game.route.title,'展开公开地点，隐藏目的地留给线索。')}<div class="unfold-stage"><canvas aria-hidden="true"></canvas><div class="unfold-svg">${mapSvg(visible,{pathIds:visible.map((s) => s.id)})}</div><div class="paper-fold" aria-hidden="true"></div></div><p class="map-caption">${visible.length} 处可自由探索 · 相对位置示意</p><div class="button-row">${button('跳过演出','skip-animation','secondary')}${button('查看地点','open-map','primary','hidden')}</div>`;
}
function clueValue(stop) {
  if (stop.clue.cipher==='observation_lookup') return `<dl class="clue-lookup">${stop.clue.choices.map((choice)=>`<div><dt>${e(choice.observation)}</dt><dd>→ ${e(choice.letters || '空白')}</dd></div>`).join('')}</dl>`;
  return `<strong>${e(stop.clue.symbol)}</strong>`;
}
function clueCards(game) {
  const stops=game.route.stops.filter((s)=>s.id!==game.route.finale.targetStopId).sort((a,b)=>(a.clue.order || 0)-(b.clue.order || 0));
  return `<div class="clue-cards ${stops.some((s)=>s.clue.cipher==='observation_lookup')?'with-lookup':''}">${stops.map((s,i)=>`<div class="clue-card ${solved(game,s.id)?'collected':''}"><small>字卡 ${s.clue.order || i+1}</small>${solved(game,s.id)?clueValue(s):icon('lock')}</div>`).join('')}</div>`;
}
function dependencyLabel(game,stop) {
  const rule=stop.unlock || {};
  const ids=rule.allOf || stop.unlockRequires || [];
  const groups=rule.anyOf || [];
  const name=(id) => {const item=game.route.stops.find((s) => s.id===id);return engine.isUnlocked(game,id)?item?.name:'一处待解锁地点';};
  if (stop.requiresFinale) return '收集前置线索后，综合推理最终地点';
  if(stop.unlockRule?.condition==='on_any_k_of')return `${stop.unlockRule.of.map(name).join('、')}中完成 ${stop.unlockRule.k} 处`;
  if (groups.length) return groups.map((g) => `${g.nodeIds.map(name).join('、')}中完成 ${g.minSolved} 处`).join('；');
  return ids.length ? `完成${ids.map(name).join('、')}的线索` : '完成指定线索后解锁';
}
function boardScreen() {
  const game=active(); if (!game) return empty('还没有开始探索','选一条感兴趣的活动，从任意公开地点开始。');
  if (game.completedAt) return resultScreen(game);
  const visible=engine.availableStops(game); const locked=game.route.stops.filter((s) => !engine.isUnlocked(game,s.id));
  const selected=visible.find(s=>s.id===mapSelectedId) || visible.find(s=>!solved(game,s.id)) || visible[0];
  const reference=visible.find(s=>s.id===game.route.recommendedStartId) || visible[0];
  const direction=selected&&reference?relativeDirection(reference,selected):'';
  const directionPath=[...visible].sort((a,b)=>b.coordinates.lat-a.coordinates.lat || a.coordinates.lng-b.coordinates.lng).map(s=>s.id);
  return `<div class="tag-row"><span class="tag">${e(game.route.themeName)}</span><span>${game.playMode==='demo'?'演示体验':'单人探索'}</span></div>${title(game.route.title)}<div class="progress-line"><span>${game.solved.length} / ${game.route.stops.length} 处已完成${game.route.format==='score_rogaine'?` · ${engine.calculateScore(game).total} 分`:''}</span><span>${e(labelFormat(game.route.format))}</span></div><div class="progress-track"><span style="width:${game.solved.length/game.route.stops.length*100}%"></span></div>
    <section class="board-map direction-board" aria-label="探索方位指引"><div class="direction-map-heading"><span>${icon('compass')}探索方位</span><small>点选地点，自由探索</small></div>${mapSvg(visible,{solvedIds:game.solved.map((s) => s.id),pathIds:directionPath,interactive:true,selectionOnly:true,selectedId:selected?.id})}
      ${selected?`<div class="direction-place-card"><div class="direction-place-copy"><span class="direction-place-status">${solved(game,selected.id)?'已完成':'待探索'}<i></i>${direction==='参照点'?'方位参照点':e(direction)}</span><h2>${e(selected.name)}</h2><p>${direction==='参照点'?'以此为参照，查看其他地点的方位':`相对${e(reference.name)}`}</p></div><button class="direction-open" data-point="${e(selected.id)}" aria-label="查看${e(selected.name)}">${icon('arrow')}<span>查看地点</span></button></div>`:''}
    </section>
    <div class="section-heading"><h2>选择下一处</h2><button class="text-button" data-nav="clues">${icon('book')}线索手记</button></div>
    <div class="point-list">${visible.map((s) => `<button class="point-row ${solved(game,s.id)?'done':''}" data-point="${e(s.id)}"><span class="point-symbol">${icon(solved(game,s.id)?'check':'pin')}</span><span><strong>${e(s.name)}</strong><small>${solved(game,s.id)?'已完成 · 回看答案与原理':e(s.address)}</small></span>${s.id===game.route.recommendedStartId&&!game.solved.length?'<span class="tag">推荐</span>':icon('arrow')}</button>`).join('')}</div>
    ${canFinale(game)?`<section class="finale-entry"><span>${icon('flag')}</span><div><h2>线索已集齐</h2><p>将城市的细节拼在一起，找出最终地点。</p></div>${button('综合推理','begin-finale')}</section>`:''}
    ${locked.length?`<div class="locked-list">${locked.map((s) => `<div class="locked-row">${icon('lock')}<div><strong>${e(s.lockedLabel || '隐藏地点')}</strong><p>${e(dependencyLabel(game,s))}</p></div></div>`).join('')}</div>`:''}
    <div class="board-actions"><button class="text-button" data-nav="services">${icon('ticket')}旅途服务</button><button class="text-button" data-action="replay-map">${icon('route')}展开地图</button><button class="text-button" data-nav="photos">${icon('camera')}照片</button></div>`;
}
function storyScreen() {
  const game=active(),stop=currentStop(); if (!game||!stop) return boardScreen();
  const isDone=solved(game,stop.id);
  return `<span class="eyebrow">${e(stop.area)} · ${isDone?'已收集线索':'地点手记'}</span>${title(stop.name)}<p class="location-line">${icon('pin')}${e(stop.address)}</p><div class="story-illustration">${icon(game.route.themeId)}<span>${e(stop.name)}</span><i></i></div><section class="story-block"><h2>${isDone?'你读懂的城市细节':'留意眼前的细节'}</h2><p>${e(stop.story || stop.description)}</p>${stop.description && stop.story!==stop.description?`<details><summary>了解这个地点</summary><p>${e(stop.description)}</p></details>`:''}</section>
    <a class="navigation-link" href="https://uri.amap.com/search?keyword=${encodeURIComponent(`${stop.name} ${stop.address}`)}&city=${encodeURIComponent('上海')}" target="_blank" rel="noopener noreferrer">${icon('pin')}打开地图导航${icon('arrow')}</a>
    <p class="quiet">在安全的公共空间观察。无需定位签到或进入收费区域。</p><div class="actionbar">${button(isDone?'查看线索':'开始观察','open-task')}${button('返回地图','back-map','secondary')}</div>`;
}
function hintSection(game,stop,isFinale) {
  const count=isFinale?game.finaleHints:(game.hintCounts[stop.id] || 0);
  const target=isFinale?game.route.finale:stop;
  return `<section class="hint-section"><div class="section-heading"><h2>${icon('hint')}需要一点帮助</h2><span>${Math.min(count,3)} / 3</span></div>${count?`<ol class="hint-list">${target.hints.slice(0,Math.min(count,3)).map((h) => `<li>${e(h)}</li>`).join('')}</ol>`:''}${count>=4?`<div class="answer-reveal"><strong>答案：${e(target.answers[0])}</strong><p>${e(target.explanation)}</p></div>`:button(count===3?'揭晓答案与原理':'查看下一条提示','hint','secondary')}<p class="quiet">使用提示会记入本次记录，不影响继续探索。</p></section>`;
}
function taskScreen() {
  const game=active(); if (!game) return boardScreen(); if (game.completedAt) return resultScreen(game);
  const isFinale=game.index===game.route.stops.length;
  const stop=isFinale?null:currentStop(); const target=isFinale?game.route.finale:stop;
  if (!target) return boardScreen();
  if (!isFinale&&solved(game,stop.id)) return `<div class="success-seal">${icon('check')}</div>${title('线索已收集',stop.name)}<div class="earned-card"><small>你的城市线索</small>${clueValue(stop)}<p>${e(stop.clue.label)}</p><p class="quiet">${e(stop.clue.description || '')}</p></div><section class="solution-block"><h2>答案与原理</h2><strong>${e(stop.answers[0])}</strong><p>${e(stop.explanation)}</p>${game.solved.find((entry)=>entry.id===stop.id)?.verification==='self_reported'?'<p class="quiet">摄影任务由你自行确认，未进行图像识别核验。</p>':''}</section>${newIds.length?`<section class="unlock-message"><h2>${icon('lock')}新地点已开放</h2>${newIds.map((id) => `<p>${e(game.route.stops.find((s) => s.id===id)?.name)}</p>`).join('')}</section>`:''}${button('回到地图','back-map')} ${button('添加照片','add-photo','text')}`;
  const mode=target.task?.mode || 'observe';
  const format=target.task?.answerSpec?.label || target.task?.answerFormat?.label;
  const photo=mode==='photo_replicate';
  return `<div class="task-kicker">${icon(isFinale?'flag':'compass')}${isFinale?'最终地点推理':({observe:'实景观察',text_complete:'文字补全',quiz:'人文线索',photo_replicate:'构图记录',gamified:'规则推理'}[mode] || '观察挑战')}</div>${title(isFinale?'城市的最后一封信':stop.name)}${isFinale?clueCards(game):''}
    <section class="task-question"><span class="question-label">${icon('compass')}观察与发现</span><h2>${e(target.question || target.task?.prompt)}</h2>${format?`<p class="answer-spec">答案格式：${e(format)}</p>`:''}${target.task?.transform?.type==='lookup'?`<div class="rule-table">${e(JSON.stringify(target.task.transform.params))}</div>`:''}</section>
    ${photo?`<section class="photo-task"><p>${e(target.task.photoInstruction || '选择你本人拍摄的建筑照片，保留主体与固定细节。')}</p><label class="button secondary photo-upload">${icon('camera')}选择照片<input type="file" accept="image/jpeg,image/png,image/webp" data-photo-proof hidden/></label><p class="quiet">照片仅保存在本机，由你自行确认。也可以完成下方文字题。</p></section>`:''}
    <form id="answer-form" class="answer-form" data-finale="${isFinale}"><label for="answer-input">${isFinale?'你推理出的地点':'你的发现'}</label><div class="answer-row"><input id="answer-input" name="answer" maxlength="120" autocomplete="off" required placeholder="写下你的答案" ${busy?'disabled':''}/><button class="button primary" type="submit" ${busy?'disabled':''}>${busy?'提交中':'提交答案'}</button></div><p class="feedback ${feedback?.type || ''}" role="status" id="answer-feedback">${e(feedback?.message || '常见同义词可识别，无需在意空格和标点。')}</p></form>
    ${hintSection(game,stop,isFinale)}${isFinale?button('辅助揭示地点','assist','text'):''}<button class="text-button task-return" data-nav="board">${icon('back')}回到探索地图</button>`;
}
function cluesScreen() {
  const game=active(); if (!game) return boardScreen();
  return `${title('把发现留在这里',`${game.solved.length} 枚线索已收集`)}${clueCards(game)}<div class="clue-notes">${game.route.stops.filter((s) => solved(game,s.id)).map((s) => `<article><span class="clue-letter">${s.clue.order}</span><div><h2>${e(s.name)}</h2>${clueValue(s)}<p>${e(s.clue.label)}</p>${s.clue.description?`<p>${e(s.clue.description)}</p>`:''}<details><summary>答案与原理</summary><p>${e(s.answers[0])}。${e(s.explanation)}</p></details></div></article>`).join('')}</div>${!game.solved.length?empty('第一条线索，等你发现','回到地图，任选一个公开地点开始。','board','回到地图'):''}${canFinale(game)?button('开启最终推理','begin-finale'):''}`;
}
function resultScreen(game=active()) {
  if (!game) return shelfScreen();
  const hintCount=Object.values(game.hintCounts).reduce((sum,n) => sum+n,0)+game.finaleHints;
  const minutes=Math.max(1,Math.round((Date.parse(game.completedAt)-Date.parse(game.startedAt))/60000));
  return `<div class="completion-cover">${cover(game.route.themeId)}<span>${icon('check')}</span></div><div class="result-mark">${icon('flag')}<span>探索完成</span></div>${title(game.route.title,'城市的这一页，已经有了你的笔迹。')}<p class="result-ending">${e(game.route.finale.ending)}</p><div class="result-stats"><div><strong>${game.solved.length}</strong><small>处线索完成</small></div><div><strong>${minutes}</strong><small>分钟 · 本次计时</small></div><div><strong>${hintCount}</strong><small>次提示</small></div></div><div class="result-map">${mapSvg(engine.availableStops(game),{solvedIds:game.solved.map((s) => s.id),pathIds:game.solved.map((s) => s.id),compact:true})}</div>
    <p class="score-summary">本次集点 ${engine.calculateScore(game).total} / ${engine.calculateScore(game).possible} 分</p><p class="quiet">${game.playMode==='demo'?'演示完成，不计入实地模式的成绩榜。':'记录反映答题过程，不作为真实到访证明。'}${game.finaleAssisted?' · 终局使用辅助':''}</p>
    <section class="rating-panel"><h2>这次探索，感觉如何？</h2><div class="rating-stars" aria-label="活动评分">${[1,2,3,4,5].map((n) => `<button data-rating="${n}" ${rating?'disabled':''} class="${n<=(rating || 0)?'selected':''}" aria-label="${n} 星">${icon('star')}</button>`).join('')}</div><p class="quiet">${rating?`已记录 ${rating} 星评价，谢谢你的反馈。`:'完成后可评一次分。'}</p></section>${feedback?`<p class="feedback ${feedback.type}" role="status">${e(feedback.message)}</p>`:''}
    <div class="button-row">${button('保存纪念卡','share-card')}${button('封存进档案','archive','secondary')}</div><button class="text-button" data-action="show-rank">查看本次成绩</button><div id="rank-result"></div>${lastShare?button('复制活动分享链接','copy-share','text'):''}`;
}
function boardsScreen() {
  const entries=boardData?.entries || [];
  return `${title('值得再走的一程','从真实探索记录中，寻找下一次出发。')}<div class="board-tabs" role="tablist">${[['heat','人气'],['rating','口碑'],['skill','疾风']].map(([key,text]) => `<button role="tab" aria-selected="${boardFilter.type===key}" data-board-type="${key}">${text}</button>`).join('')}</div><div class="board-view"><label for="board-view">数据视图</label><select id="board-view"><option value="personal" ${boardFilter.view==='personal'?'selected':''}>个人实时记录</option><option value="snapshot" ${boardFilter.view==='snapshot'?'selected':''}>${({day:'每日',week:'每周一',month:'每月 1 日'})[boardFilter.period]} 04:00 快照</option></select></div><div class="board-controls"><div class="segmented small">${(boardFilter.view==='snapshot'?[['day','昨日'],['week','上周'],['month','上月']]:[['day','今日'],['week','本周'],['month','本月']]).filter(([key]) => boardFilter.type==='heat'||key!=='day').map(([key,text]) => `<button data-board-period="${key}" class="${boardFilter.period===key?'active':''}">${text}</button>`).join('')}</div>${boardFilter.type==='skill'?`<select aria-label="选择活动榜单" id="board-adventure"><option value="">选择活动</option>${shelf.map((s) => `<option value="${e(s.id)}" ${boardFilter.adventure===s.id?'selected':''}>${e(s.title)}</option>`).join('')}</select>`:''}</div>
    ${loading?'<p class="loading-state" role="status">正在计算本机榜单…</p>':entries.length?`<ol class="ranking-list">${entries.slice(0,10).map((entry,i) => `<li><span class="rank-number">${entry.rank ?? '—'}</span><div><strong>${e(entry.title || entry.adventureTitle || entry.nickname || '本机探索者')}</strong><small>${e(entry.subtitle || entry.note || `${entry.completedCount || entry.completions || entry.finishedCount || 0} 次完成`)}</small></div><span class="rank-value">${e(entry.score ?? entry.rating ?? entry.heat ?? '')}</span></li>`).join('')}</ol>`:empty('榜单正在积累记录',boardData?.notice || '还没有足够的合格记录。完成探索后，就能看到本机统计。')}
    <div class="source-note"><span>${icon('info')}本机记录</span><p>${e(boardData?.notice || '未连接携程账号与公共排名，不展示虚构玩家或人数。')}</p>${boardData?.periodStart?`<p>统计区间：${e(new Date(boardData.periodStart).toLocaleString('zh-CN'))} — ${e(new Date(boardData.periodEnd).toLocaleString('zh-CN'))}</p>`:''}${boardData?.computedAt?`<small>更新于 ${e(new Date(boardData.computedAt).toLocaleString('zh-CN'))}</small>`:''}</div><details class="details-block"><summary>排名如何计算</summary><p>${e(typeof boardData?.formula==='string'?boardData.formula:boardFilter.type==='skill'?'同活动比较完成耗时与提示使用，演示、导入记录不参与。':'人气依据新增完成，口碑依据有效评分；不足门槛时不展示排名。')}</p></details>`;
}
function hallScreen() {
  const unfinished=me?.sessions?.filter((s) => !s.game.completedAt) || [];
  return `${title('今天，按自己的节奏走','单人探索已开放，随时开始，也可以中途继续。')}
    ${active()&&!active().completedAt?`<section class="hall-current"><span class="tag">正在探索</span><h2>${e(active().route.title)}</h2><p>${active().solved.length} / ${active().route.stops.length} 处已完成</p>${button('继续探索','back-map')}</section>`:empty('一个人，也能读懂城市','选择一条路线，故事会在你走过的地方展开。')}
    ${unfinished.filter((s) => s.id!==active()?.sessionId).length?`<section><h2>未完成的旅程</h2>${unfinished.filter((s) => s.id!==active()?.sessionId).map((s) => `<button class="point-row" data-session="${e(s.id)}"><span><strong>${e(s.game.route.title)}</strong><small>${s.game.solved.length} 处已完成</small></span>${icon('arrow')}</button>`).join('')}</section>`:''}
    <div class="group-coming">${icon('users')}<div><h2>组队探索</h2><p>后续开放。当前所有谜题均可独立完成，无需他人配合。</p></div></div>`;
}
function profileScreen() {
  const historyItems=progress.history;
  const completed=me?.stats?.completed ?? me?.stats?.completedCount ?? historyItems.length;
  const stopCount=me?.stats?.solvedPointCount ?? me?.stats?.solvedNodes ?? me?.stats?.solvedCount ?? historyItems.reduce((n,g) => n+g.solved.length,0);
  const distance=me?.stats?.distanceKm ?? historyItems.reduce((n,g) => n+g.route.distanceKm,0);
  const level=typeof me?.level==='object' ? me.level.level : me?.level || 1;
  const points=me?.points || 0;
  const solvedStops=[...new Map(historyItems.flatMap((g) => g.route.stops.filter((s) => solved(g,s.id))).map((s) => [s.id,s])).values()];
  return `<div class="profile-cover"><span>每一次出发，都留下足迹。</span>${icon('route')}</div><section class="profile-heading"><span class="avatar">${icon('compass')}</span><div><h1 id="page-title" tabindex="-1">${e(settings.nickname)}</h1><p>Lv.${e(level)} · ${e(points)} 探索积分</p></div><button class="icon-button" data-nav="settings" aria-label="设置">${icon('settings')}</button></section><div class="result-stats"><div><strong>${completed}</strong><small>次完成</small></div><div><strong>${stopCount}</strong><small>处线索</small></div><div><strong>${Number(distance).toFixed(1)}</strong><small>估算公里</small></div></div>
    <section><div class="section-heading"><h2>我的城市足迹</h2><button class="text-button" data-nav="photos">${icon('camera')}照片</button></div>${solvedStops.length?`<div class="profile-map">${mapSvg(solvedStops,{solvedIds:solvedStops.map((s) => s.id),compact:true})}</div>`:'<p class="quiet empty-inline">完成的地点会逐一出现在这里。</p>'}</section>
    <section><div class="section-heading"><h2>探索徽章</h2><span>点按查看解锁条件</span></div><div class="badge-row">${(me?.badges?.length?me.badges:[{name:'初次启程',description:'完成一次探索解锁',earned:historyItems.length>0},{name:'独立解谜',description:'不用提示完成解锁',earned:historyItems.some((g) => !g.finaleHints&&!Object.values(g.hintCounts).some(Boolean))}]).map((b) => `<details class="badge ${b.earned===false || b.unlocked===false?'locked':''}"><summary>${icon('badge')}<strong>${e(b.name || b.title || b.id)}</strong></summary><small>${e(b.description || '')}</small></details>`).join('')}</div></section>
    <section><div class="section-heading"><h2>探索档案</h2><span>${historyItems.length} 份</span></div>${historyItems.length?historyItems.map((g) => `<button class="record-row" data-record="${e(gameKey(g))}"><span class="record-stamp">${icon('flag')}</span><span><strong>${e(g.route.title)}</strong><small>${fmtDate(g.completedAt)} · ${g.solved.length} 处${g.playMode==='demo'?' · 演示':''}</small></span>${icon('arrow')}</button>`).join(''):empty('下一份档案，属于你','完成探索后，线索与故事都会留在这里。')}</section>`;
}
function recordScreen() {
  const game=viewing; if (!game) return profileScreen();
  return `${title(game.route.title,`${fmtDate(game.completedAt)} · 探索档案`)}${routeFacts(summary(game.route))}<section class="record-notes">${game.route.stops.map((s,i) => `<details><summary><span>${i+1}</span>${e(s.name)}<strong>${e(s.clue.cipher==='observation_lookup'?'观察字卡':s.clue.symbol)}</strong></summary>${s.clue.cipher==='observation_lookup'?clueValue(s):''}<p>${e(s.question)}</p><p><strong>答案：${e(s.answers[0])}</strong></p><p>${e(s.explanation)}</p></details>`).join('')}</section><div class="button-row">${button('再走一次','replay-record')}${button('保存纪念卡','share-card','secondary')}</div>`;
}
function settingsScreen() {
  return `${title('探索偏好','设置仅影响当前浏览器。')}<form id="settings-form"><label class="field-label" for="nickname">档案署名</label><input id="nickname" name="nickname" maxlength="20" value="${e(settings.nickname)}"/><div class="setting-row"><div><strong>跳过地图演出</strong><small>直接进入可交互地图</small></div><input type="checkbox" name="skipAnimation" ${settings.skipAnimation?'checked':''} aria-label="跳过地图演出"/></div><div class="setting-row"><div><strong>强光模式</strong><small>增加对比度，户外更易阅读</small></div><input type="checkbox" name="sunlight" ${settings.sunlight?'checked':''} aria-label="强光模式"/></div><div class="setting-row"><div><strong>照片坐标</strong><small>始终关闭。保存时自动移除照片元数据。</small></div>${icon('lock')}</div><button class="button primary" type="submit">保存设置</button></form><details class="details-block"><summary>数据与离线使用</summary><p>进度保存在本机，并同步到当前服务的本机数据库。照片仅保存在浏览器内，不上传服务器。清理浏览器数据会删除照片，请及时下载。</p><p>已经打开过的应用可离线继续解谜；网络恢复后按顺序同步操作。新生成和服务查询需要网络。</p><p>本机匿名标识不等同于携程登录。未接入多人匹配、支付或真实会员权益。</p></details>`;
}
function photosScreen() {
  return `${title('把路上的片刻留下','仅保存你主动选择的照片，不上传、不保存坐标。')}<label class="button primary photo-upload">${icon('camera')}添加照片<input type="file" accept="image/jpeg,image/png,image/webp" data-photo hidden/></label>${loading?'<p role="status">正在读取照片…</p>':photos.length?`<div class="photo-grid">${photos.map((p) => {const url=URL.createObjectURL(p.blob);photoUrls.push(url);return `<figure><img src="${url}" alt="${e(p.caption || '我拍摄的探索照片')}"/><figcaption>${e(p.caption || '城市一瞥')}<small>${fmtDate(p.createdAt)} · 自主记录</small></figcaption><div><a href="${url}" download="城境探谜-${p.id}.jpg" class="text-button">下载</a><button class="text-button" data-delete-photo="${p.id}">删除</button></div></figure>`;}).join('')}</div>`:empty('还没有照片','可选择自己拍摄的固定景观，留下这次探索的记忆。','board','回到探索地图')}`;
}
function servicesScreen() {
  const labels={hotel:'住宿',train:'交通',ticket:'门票',car:'租车',restaurant:serviceKind==='restaurant'?'本区域餐饮':'附近补给'};
  const raw=services?.services || services?.modules || services?.items || [];
  const modules=Array.isArray(raw)?raw:Object.entries(raw).map(([kind,v]) => ({kind,...v}));
  return `${title('让探索，轻松一点','可选的旅途服务，不影响谜题推进。')}${active()?`<label class="field-label" for="service-target">下一目标</label><select id="service-target"><option value="">当前地点附近</option>${engine.availableStops(active()).filter((s)=>s.id!==currentStop()?.id).map((s)=>`<option value="${e(s.id)}" ${serviceTarget===s.id?'selected':''}>${e(s.name)}</option>`).join('')}</select>`:''}<label class="field-label" for="service-kind">服务类型</label><select id="service-kind">${[['','按行程推荐'],['hotel','查看住宿'],['ticket','查看景点门票'],['restaurant','查看本区域餐饮'],['car','查看租车']].map(([value,label])=>`<option value="${value}" ${serviceKind===value?'selected':''}>${label}</option>`).join('')}</select>${loading?'<p class="loading-state" role="status">正在查询可用服务…</p>':serviceError?`<div class="notice">${e(serviceError)}</div>${button('重新查询','load-services','secondary')}`:modules.length?modules.map((module) => `<section class="service-module"><div class="section-heading"><h2>${e(labels[module.kind || module.type] || module.title || '旅途服务')}</h2><span class="source-tag">${e(({live:'实时查询',cached:'有效缓存',stale:'历史缓存',unconfigured:'未配置',empty:'暂无结果',error:'暂不可用',unsupported:'接口未开放'})[module.status] || module.status)}</span></div><p>${e(module.triggerReason || module.reason || '')}</p>${module.items?.length?module.items.map((item) => `<article class="service-item"><h3>${e(item.name || item.title || item.trainNo || '服务方案')}</h3>${item.description?`<p>${e(item.description)}</p>`:''}${item.price!=null?`<strong>¥${e(item.price)} 起</strong><small class="source-note">${e(item.priceLabel || '参考价，以预订页为准')}</small>`:''}${safeUrl(item.bookingUrl || item.url || item.deepLink)?`<a class="button secondary" href="${e(item.bookingUrl || item.url || item.deepLink)}" target="_blank" rel="noopener noreferrer" data-service-link="${e(module.kind)}">前往查看</a>`:`<button class="button secondary" data-copy="${e(item.searchTerm || item.name || item.title || '')}">复制搜索词</button>`}</article>`).join(''):`<p class="quiet">${e(module.message || module.notice || (module.status==='unconfigured'?'当前未连接携程服务，请配置后查询真实结果。':'当前条件下没有可用方案。'))}</p>`}<p class="source-note">${e(module.source==='ctrip'?'携程':module.source || '携程接口适配')} ${module.fetchedAt?`· ${e(new Date(module.fetchedAt).toLocaleString('zh-CN'))}`:''}</p></section>`).join(''):`<div class="empty-inline"><h2>当前路线暂无附加服务</h2><p>仅在行程需要且接口有真实结果时展示交通、住宿或门票。</p></div>`}<details class="details-block"><summary>服务接入说明</summary><p>价格、库存和预订以携程实际页面为准。没有实时响应时不显示虚构价格，也不会自动发放示例券。离开本页前已保存当前探索进度。</p></details>${button('回到地图','back-map','secondary')}`;
}
function safeUrl(value) { try { const url=new URL(value);return url.protocol==='https:'; } catch { return false; } }
function reportScreen() {
  if (!report) return empty('暂无生成报告','先按兴趣生成一条活动。','contract','开始规划');
  return `${title('这条路线如何生成','查看真实阶段、素材依据与未验证项。')}<div class="report-summary"><span class="tag">${report.mode==='ai-assisted'?'AI 辅助叙事':'精选内容模式'}</span><span>${e(({needs_review:'可体验 · 现场待核实',ready:'已校验',fallback:'使用精选回退'})[report.status] || report.status)}</span><span>${((report.metrics?.durationMs || 0)/1000).toFixed(2)} 秒</span></div><ol class="stage-list">${(report.stages || []).map((s) => `<li class="done"><span class="stage-mark">${icon('check')}</span><div><strong>${e(s.name)}</strong><p>${e(({complete:'完成',cached:'复用已校验内容',failed:'未完成'})[s.status] || s.status)} · ${((s.durationMs || 0)/1000).toFixed(2)} 秒</p></div></li>`).join('')}</ol><details class="details-block"><summary>查看详细校验记录</summary>${(report.checks || []).map((c) => `<div class="check-row"><span class="check-status ${e(c.status)}">${e(({pass:'通过',fail:'未通过',unknown:'未验证',warn:'提示'})[c.status] || c.status)}</span><div><strong>${e(c.ruleId)}</strong><p>${e(c.message)}</p></div></div>`).join('')}</details>${report.fallbackReasons?.length?`<section><h2>回退说明</h2>${report.fallbackReasons.map((r) => `<p>${e(r)}</p>`).join('')}</section>`:''}<p class="quiet">未配置街景或图像核验时，现场状态保持“未验证”。文献核对不等同于实地测试。</p>${button('查看路线','generated-detail')}`;
}
function render() {
  animation?.dispose(); animation=null;
  photoUrls.forEach((url) => URL.revokeObjectURL(url));photoUrls=[];
  document.documentElement.dataset.surface='travel';
  document.documentElement.dataset.screen=screen;
  document.documentElement.classList.toggle('sunlight',settings.sunlight);
  const pages={shelf:shelfScreen,detail:detailScreen,shared:detailScreen,contract:contractScreen,generating:generatingScreen,unfold:unfoldScreen,board:boardScreen,story:storyScreen,task:taskScreen,clues:cluesScreen,result:resultScreen,boards:boardsScreen,hall:hallScreen,profile:profileScreen,record:recordScreen,settings:settingsScreen,photos:photosScreen,services:servicesScreen,report:reportScreen};
  app.innerHTML=shell((pages[screen] || shelfScreen)());
  if (screen==='unfold') animation=unfoldMap(document.querySelector('.unfold-stage'),{reducedMotion:settings.skipAnimation || matchMedia('(prefers-reduced-motion: reduce)').matches,onComplete:() => {const b=document.querySelector('[data-action="open-map"]'); if(b){b.hidden=false; b.focus();} document.querySelector('[data-action="skip-animation"]')?.setAttribute('hidden','');}});
  if (dialog) document.querySelector('.modal button')?.focus();
}
async function loadShelf() {
  try { const data=await request('/api/shelf'); shelf=data.items; shelfSource='精选活动 · 本机统计';apiReady=true;if(screen==='shelf') render(); }
  catch { shelfSource='离线精选内容'; }
}
async function openAdventure(id) {
  sharedSlug=null;pending=shelf.find((s) => s.id===id) || official.find((s) => s.id===id);
  try { const data=await request(`/api/adventures/${encodeURIComponent(id)}`); pending=data.adventure; apiReady=true; }
  catch { /* 精选路线可在离线时打开。 */ }
  if (pending) {go('detail');eventLog('card_open',{adventureId:id});}
}
async function startSession(mode='onsite',confirmed=false) {
  if (!pending||busy) return;
  if (active()&&!active().completedAt&&!confirmed) {dialog='replace';settings.pendingMode=mode;render();return;}
  busy=true;
  try {
    const data=await request('/api/sessions',{adventureId:pending.id,mode,...(sharedSlug?{shareSlug:sharedSlug}:{})});applySession(data.session);notice='';
  } catch(error) {
    if (!error.offline) {notice=error.message;busy=false;render();return;}
    const route=pending.stops?pending:official.find((r) => r.id===pending.id);
    if (!route) {notice='这条活动尚未缓存，请联网后开始。';busy=false;render();return;}
    currentSession=null;applyGame({...engine.createGame(route),sessionId:`local-${crypto.randomUUID()}`,localOnly:true,playMode:mode});notice='当前为离线探索，进度保存在本机；联网后可作为未核验记录同步。';
  }
  busy=false;rating=null;go('unfold');eventLog('card_cta',{adventureId:pending.id,mode,...(sharedSlug?{shareSlug:sharedSlug}:{})});
}
async function generate() {
  if (busy) return;
  busy=true; stages=[]; generationResult=null;report=null;startedGenerating=performance.now();
  generationController=new AbortController();go('generating');
  try {
    const data=await generateStream(preferences,{signal:AbortSignal.any([generationController.signal,AbortSignal.timeout(75000)]),onStage(stage){stages=stages.filter((s) => (s.id || s.stage)!==(stage.id || stage.stage));stages.push(stage);if(screen==='generating')render();}});
    generationResult=data;pending=data.adventure;sharedSlug=null;report=data.report;apiReady=true;
    if(screen==='generating') render();
  } catch(error) {
    if(error.name==='AbortError') return;
    notice=error.message || '生成失败，请重试。';
    if(!navigator.onLine) { pending=planAdventure(preferences); generationResult={adventure:pending};notice='网络不可用，已按偏好使用本机精选素材规划。';go('detail'); }
    else { go('contract');feedback={type:'error',message:notice};render(); }
  } finally {busy=false;generationController=null;}
}
function localAction(action,payload) {
  let game=active();
  if(payload.nodeId) game=engine.selectStop(game,payload.nodeId);
  if(action==='answer') return engine.answer(game,payload.answer);
  if(action==='hint') return {game:engine.hint(game),message:'提示已展开。'};
  if(action==='proof') return engine.completeTask(game,payload);
  if(action==='finish') {
    if(payload.assisted) return {game:engine.finishAssisted(game),correct:true,message:'最终地点已揭示，请继续完成终点任务。'};
    if(typeof payload.answer==='string') return engine.solveFinale(game,payload.answer);
    return {game:engine.beginFinale ? engine.beginFinale(game):engine.advance(game)};
  }
  return {game};
}
async function mutate(action,payload={}) {
  if(busy||!active()) return;
  if(flushing){notice='正在同步之前的操作，请稍后提交。';render();return;}
  busy=true;
  const body={...payload,opId:crypto.randomUUID()};
  let result;
  try {
    if(active().sessionId && !active().localOnly && queuedCount===0) {
      try { result=await request(`/api/sessions/${active().sessionId}/${action}`,body);applySession(result.session); }
      catch(error) {
        if(error.status===409&&error.data?.session) {applySession(error.data.session);throw new Error('旅程已更新，请查看最新进度后重试。');}
        if(!error.offline) throw error;
      }
    }
    if(!result) {
      result=localAction(action,body);
      if(active().sessionId && !active().localOnly) {await enqueue({sessionId:active().sessionId,action,body});queuedCount=(await listQueue()).length;}
      else {result.game.localOnly=true;notice='离线记录已保存在本机。';}
      applyGame(result.game);
    }
    newIds=result.unlockedIds || [];
    feedback={type:result.correct===false?'error':'success',message:result.message || ''};
    if(active().completedAt) { screen='result'; rating=currentSession?.rating || null;loadMe(false); }
    else if(action==='finish' && active().index<active().route.stops.length) {screen='story';}
  } catch(error) {feedback={type:'error',message:error.message};}
  finally {busy=false;render();announce(feedback?.message || '进度已保存');}
  return result;
}
let flushing=false;
async function flushQueue() {
  if(flushing||busy) return;flushing=true;
  try {
    const queue=await listQueue();queuedCount=queue.length;
    const results=new Map();
    for(const operation of queue) {
      const response=await request(`/api/sessions/${operation.sessionId}/${operation.action}`,operation.body);
      results.set(operation.sessionId,response.session);
      await removeQueued(operation.id);queuedCount--;
    }
    if(results.has(active()?.sessionId)) applySession(results.get(active().sessionId));
    if(queue.length) {notice='离线操作已同步。';synced=true;render();}
  } catch(error) {if(!error.offline){notice=`同步尚未完成：${error.message}`;render();}}
  finally {flushing=false;}
}
async function loadMe(repaint=true) {
  try {
    me=await request('/api/me');apiReady=true;
    for(const session of me.sessions) {
      if(!session.game.completedAt) continue;
      const game={...session.game,sessionId:session.id,adventureId:session.adventureId,playMode:session.mode};
      progress.history=progress.history.filter((g) => !(g.route.id===game.route.id&&g.startedAt===game.startedAt));
      progress.history.push(game);
    }
    progress.history.sort((a,b) => Date.parse(b.completedAt)-Date.parse(a.completedAt));persist();
    if(repaint&&['profile','hall'].includes(screen)) render();
  } catch { /* 保留可用的本机档案。 */ }
}
async function loadBoard() {
  loading=true;render();
  try {boardData=await request(`/api/board?${new URLSearchParams(boardFilter)}`);}
  catch(error){boardData={entries:[],notice:error.message};}
  finally{loading=false;if(screen==='boards')render();}
}
async function loadServices() {
  if(!active()) {services=null;return;}
  const requestId=++serviceRequest;
  loading=true;serviceError='';if(screen==='services')render();
  try {
    const params=new URLSearchParams({sessionId:active().sessionId || ''});
    if(serviceKind){params.set('kind',serviceKind);params.set('explicit','true');if(serviceKind==='restaurant')params.set('regional','true');}
    const stop=currentStop() || engine.availableStops(active()).at(-1);if(stop&&engine.isUnlocked(active(),stop.id))params.set('nodeId',stop.id);if(serviceTarget&&engine.isUnlocked(active(),serviceTarget))params.set('nextNodeId',serviceTarget);
    const received=await request(`/api/adventures/${encodeURIComponent(active().adventureId || active().route.id)}/services?${params}`);
    if(requestId!==serviceRequest)return;services=received;
    eventLog('service_module_view',{adventureId:active().adventureId || active().route.id,nodeId:stop?.id || ''});
  } catch(error){if(requestId===serviceRequest)serviceError=error.message;}
  finally{if(requestId===serviceRequest){loading=false;if(screen==='services')render();}}
}
async function loadPhotos() {
  loading=true;if(screen==='photos')render();
  try {photos=await listPhotos();}
  catch(error){notice=error.message;photos=[];}
  finally{loading=false;if(screen==='photos')render();}
}
async function addPhoto(file,proof=false) {
  if(!active()&&!viewing){notice='先开始一次探索，再为它添加照片。';render();return;}
  try {
    const game=viewing || active();const stop=game.route.stops[game.index];
    const photo=await savePhoto(file,{sessionId:gameKey(game),nodeId:stop?.id || null,caption:stop?.name || game.route.title});
    if(proof){pendingPhoto=photo;dialog='photo';render();}
    else{notice='照片已保存在本机，坐标与元数据已移除。';await loadPhotos();render();}
  } catch(error){notice=error.message;render();}
}
let pendingPhoto=null;
async function saveRating(score) {
  if(!active()?.completedAt||rating) return;
  try {const response=await request(`/api/sessions/${active().sessionId}/rating`,{score,opId:crypto.randomUUID()});applySession(response.session);rating=score;feedback={type:'success',message:'评价已保存。'};}
  catch(error){feedback={type:'error',message:active().localOnly?'离线记录联网同步后可评分。':error.message};}
  render();
}
function eventLog(name,payload={}) {request('/api/events',{name,payload,opId:crypto.randomUUID()}).catch(() => {});}
async function exportCard() {
  const game=viewing || active();if(!game?.completedAt)return;
  try {
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1440;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#E7D6B6';ctx.fillRect(0,0,1080,1440);
    ctx.strokeStyle='#C9AE82';ctx.lineWidth=2;ctx.strokeRect(52,52,976,1336);
    ctx.fillStyle='#5C5245';ctx.font='24px sans-serif';ctx.fillText('携程城市探索 · 城境探谜',100,125);
    ctx.fillStyle='#2A241C';ctx.font='bold 54px serif';
    const chars=[...game.route.title];ctx.fillText(chars.slice(0,14).join(''),100,250);if(chars.length>14)ctx.fillText(chars.slice(14,28).join(''),100,320);
    ctx.font='28px sans-serif';ctx.fillText(`${fmtDate(game.completedAt)}  ·  ${game.solved.length} 处线索完成`,100,390);
    const visible=game.route.stops.filter((s) => s.initiallyVisible);
    ctx.strokeStyle='#9E2418';ctx.lineWidth=5;ctx.beginPath();
    visible.forEach((s,i) => {const x=180+(i%2)*560,y=520+i*120;if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();
    visible.forEach((s,i) => {const x=180+(i%2)*560,y=520+i*120;ctx.fillStyle='#A02C22';ctx.beginPath();ctx.arc(x,y,16,0,Math.PI*2);ctx.fill();ctx.fillStyle='#2A241C';ctx.font='26px sans-serif';ctx.fillText(s.name,Math.min(x+35,760),y+8);});
    ctx.fillStyle='#5C5245';ctx.font='24px sans-serif';ctx.fillText('隐藏目的地，留给你亲自揭晓。',100,1120);ctx.fillText('示意连线，不是导航路线或到访证明。',100,1170);
    ctx.fillStyle='#A02C22';ctx.font='bold 40px serif';ctx.fillText('这一程，已收入档案。',100,1280);
    const blob=await new Promise((resolve) => canvas.toBlob(resolve,'image/png'));
    if(!blob) throw new Error('图片生成失败');
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`城境探谜-${game.route.title}.png`;link.click();setTimeout(() => URL.revokeObjectURL(url),1000);
    notice='纪念卡已准备下载，只展示公开地点，不包含照片和隐藏答案。';
    if(!game.localOnly&&game.sessionId) {
      const shared=await request('/api/share',{sessionId:game.sessionId});
      if(shared.url || shared.slug) notice+=' 分享链接仅在当前本机服务可访问。';
      lastShare=new URL(shared.url || `/a/${shared.slug}`,location.origin).href;
    }
    render();
  } catch(error){notice=`纪念卡保存失败：${error.message}`;render();}
}
let lastShare='';
app.addEventListener('change',async (event) => {
  const target=event.target;
  if(target.closest('#planner')&&target.name in preferences)preferences[target.name]=target.value;
  if(target.id==='board-view'){boardFilter.view=target.value;loadBoard();}
  if(target.id==='service-target'){serviceTarget=target.value;loadServices();}
  if(target.id==='service-kind'){serviceKind=target.value;loadServices();}
  if(target.id==='board-adventure'){boardFilter.adventure=target.value;loadBoard();}
  if(target.matches('[data-photo],[data-photo-proof]')&&target.files?.[0]) await addPhoto(target.files[0],target.hasAttribute('data-photo-proof'));
});
app.addEventListener('input',(event) => {if(event.target.closest('#planner')&&event.target.name in preferences) preferences[event.target.name]=event.target.value;});
app.addEventListener('submit',async(event) => {
  event.preventDefault();
  if(event.target.id==='planner'){generate();return;}
  if(event.target.id==='settings-form') {
    const form=new FormData(event.target);settings={...settings,nickname:String(form.get('nickname') || '探索者').trim().slice(0,20),skipAnimation:form.has('skipAnimation'),sunlight:form.has('sunlight')};saveSetting();notice='偏好已保存。';go('profile');return;
  }
  if(event.target.id==='answer-form') {
    const value=String(new FormData(event.target).get('answer'));const isFinale=event.target.dataset.finale==='true';
    const submit=event.target.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='提交中';
    const outcome=await mutate(isFinale?'finish':'answer',{answer:value,...(!isFinale?{nodeId:currentStop()?.id}:{})});
    if(outcome?.correct===false){const input=document.querySelector('#answer-input');if(input){input.value=value;input.focus();input.select();}}
    else window.scrollTo({top:0,behavior:'smooth'});
  }
});
app.addEventListener('click',async(event) => {
  const nav=event.target.closest('[data-nav]');
  if(nav){event.preventDefault();const next=nav.dataset.nav;if(screen==='generating'&&busy)generationController?.abort();go(next);if(next==='services')loadServices();if(next==='hall')loadMe();return;}
  const themeButton=event.target.closest('[data-shelf-theme]');
  if(themeButton){shelfTheme=themeButton.dataset.shelfTheme;render();app.querySelector(`[data-shelf-theme="${shelfTheme}"]`)?.focus({preventScroll:true});announce(`${shelfTheme==='all'?'全部主题':theme(shelfTheme).name}，${shelf.filter(item=>shelfTheme==='all'||item.themeId===shelfTheme).length} 条路线`);return;}
  const railButton=event.target.closest('[data-rail-direction]');
  if(railButton){const rail=app.querySelector('.journey-rail');if(rail)rail.scrollBy({left:Number(railButton.dataset.railDirection)*rail.clientWidth*.85,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;}
  const slice=event.target.closest('[data-time-slice]');if(slice){shelfSlice=slice.dataset.timeSlice;eventLog('time_slice_change',{sort:shelfSlice});render();return;}
  const adventure=event.target.closest('[data-adventure]');if(adventure){openAdventure(adventure.dataset.adventure);return;}
  const selection=event.target.closest('[data-map-select]');
  if(selection){
    event.preventDefault();
    const stop=active()&&engine.availableStops(active()).find(s=>s.id===selection.dataset.mapSelect);
    if(stop){mapSelectedId=stop.id;render();[...app.querySelectorAll('[data-map-select]')].find(el=>el.dataset.mapSelect===stop.id)?.focus({preventScroll:true});announce(`已选择${stop.name}`);}
    return;
  }
  const point=event.target.closest('[data-point]');
  if(point){event.preventDefault();if(active()&&engine.isUnlocked(active(),point.dataset.point)){mapSelectedId=point.dataset.point;applyGame(engine.selectStop(active(),point.dataset.point));go('story');}return;}
  const record=event.target.closest('[data-record]');if(record){viewing=progress.history.find((g) => gameKey(g)===record.dataset.record);go('record');return;}
  const session=event.target.closest('[data-session]');if(session){try{const data=await request(`/api/sessions/${session.dataset.session}`);applySession(data.session);go('board');}catch(error){notice=error.message;render();}return;}
  const ratingButton=event.target.closest('[data-rating]');if(ratingButton){saveRating(Number(ratingButton.dataset.rating));return;}
  const type=event.target.closest('[data-board-type]');if(type){boardFilter.type=type.dataset.boardType;if(boardFilter.type!=='heat'&&boardFilter.period==='day')boardFilter.period='week';loadBoard();return;}
  const period=event.target.closest('[data-board-period]');if(period){boardFilter.period=period.dataset.boardPeriod;loadBoard();return;}
  const deletion=event.target.closest('[data-delete-photo]');if(deletion){await deletePhoto(deletion.dataset.deletePhoto);loadPhotos();return;}
  const copy=event.target.closest('[data-copy]');if(copy){try{await navigator.clipboard.writeText(copy.dataset.copy);notice='搜索词已复制。';}catch{notice=`搜索词：${copy.dataset.copy}`;}render();return;}
  const serviceLink=event.target.closest('[data-service-link]');if(serviceLink){persist();eventLog('service_handoff',{kind:serviceLink.dataset.serviceLink});return;}
  const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;
  if(action==='refresh'){await loadShelf();return;}
  if(action==='dismiss-notice'){notice='';render();}
  else if(action==='start'||action==='demo-start')startSession(action==='demo-start'?'demo':'onsite');
  else if(action==='confirm-start')startSession(settings.pendingMode || 'onsite',true);
  else if(action==='cancel-replace'){dialog=null;go('board');}
  else if(action==='close-modal'){dialog=null;render();}
  else if(action==='back-map'||action==='open-map')go('board');
  else if(action==='open-task')go('task');
  else if(action==='skip-animation')animation?.skip();
  else if(action==='replay-map')go('unfold');
  else if(action==='cancel-generation'){generationController?.abort();busy=false;go('contract');}
  else if(action==='generated-detail')go('detail');
  else if(action==='generation-report')go('report');
  else if(action==='hint') {const draft=document.querySelector('#answer-input')?.value;await mutate('hint',currentStop()?{nodeId:currentStop().id}:{});const input=document.querySelector('#answer-input');if(input&&draft)input.value=draft;}
  else if(action==='begin-finale'){await mutate('finish');screen='task';render();window.scrollTo({top:0,behavior:'instant'});}
  else if(action==='assist'){dialog='assist';render();}
  else if(action==='confirm-assist'){dialog=null;await mutate('finish',{assisted:true});}
  else if(action==='archive'){viewing=null;go('profile');}
  else if(action==='replay-record'){sharedSlug=null;pending=viewing.route;viewing=null;go('detail');}
  else if(action==='add-photo'){viewing=null;go('photos');}
  else if(action==='share-card')exportCard();
  else if(action==='copy-share'){if(lastShare){try{await navigator.clipboard.writeText(lastShare);notice='分享链接已复制，仅当前本机可访问。';}catch{notice=lastShare;}render();}}
  else if(action==='show-rank'){try{const rank=await request(`/api/sessions/${active().sessionId}/rank`);document.querySelector('#rank-result').textContent=rank.eligible?`本机同活动排名第 ${rank.rank}。${rank.notice || ''}`:rank.notice;}catch(error){document.querySelector('#rank-result').textContent=error.message;}}
  else if(action==='load-services')loadServices();
  else if(action==='sync')flushQueue();
  else if(action==='confirm-photo'){dialog=null;await mutate('proof',{nodeId:pendingPhoto.nodeId,kind:'self_reported',confirmed:true,photoId:pendingPhoto.id});pendingPhoto=null;}
});
document.addEventListener('keydown',(event) => {
  if(event.key===' '&&event.target.closest('[data-map-select]')){event.preventDefault();event.target.closest('[data-map-select]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));return;}
  if(screen==='unfold'&&event.key==='Escape'){animation?.skip();return;}
  if(!dialog)return;
  if(event.key==='Escape'){dialog=null;render();}
  if(event.key==='Tab'){const nodes=[...document.querySelectorAll('.modal button,.modal input')];const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
});
window.addEventListener('popstate',(event) => {if(screen==='generating')generationController?.abort();screen=event.state?.screen || 'shelf';render();});
window.addEventListener('online',() => {flushQueue();loadShelf();});
window.addEventListener('storage',(event) => {if(event.key===STORAGE_KEY&&!busy&&!flushing){progress=loadProgress(storage).data;notice='本机其他页面的最新进度已同步。';render();}});
window.addEventListener('pagehide',() => {persist();animation?.dispose();});
async function initialize() {
  render();
  try {queuedCount=(await listQueue()).length;await flushQueue();}catch{notice='当前浏览器无法使用离线队列，进度仍保存在本机。';}
  await loadShelf();
  const oldGames=[...progress.history,...(active()?[active()]:[])].filter((g) => !g.sessionId || g.localOnly);
  if(oldGames.length) {
    try {const data=await request('/api/sessions/import',{games:oldGames.slice(0,50)});const restored=data.sessions.find((s) => s.game.route.id===active()?.route.id&&s.game.startedAt===active()?.startedAt);if(restored)applySession(restored);} catch { /* 下次联网再导入。 */ }
  }
  if(active()?.sessionId&&!active().localOnly&&queuedCount===0){try{const data=await request(`/api/sessions/${active().sessionId}`);applySession(data.session);}catch{ /* 保留本地快照。 */ }}
  await loadMe(false);
  const shared=location.pathname.match(/^\/a\/([^/]+)$/);
  if(shared){try{const data=await request(`/api/share/${encodeURIComponent(shared[1])}`);pending=data.adventure || data;sharedSlug=shared[1];screen='shared';}catch(error){notice=error.message;}}
  render();eventLog('shelf_view');
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch((error) => console.info('[MetroPuzzle] 离线缓存未启用：',error.message));
}
initialize();
