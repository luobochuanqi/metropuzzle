import { THEMES, DURATIONS, TRANSPORTS } from './data.js';
import { planRoute, createGame, isUnlocked, availableStops, selectStop, hint, answer, advance, solveFinale } from './engine.js';
import { STORAGE_KEY, loadProgress, saveProgress } from './storage.js';
import { icon } from './icons.js';

const app = document.querySelector('#app');
const announcer = document.querySelector('#announcer');
let storage;
try { storage = window.localStorage; } catch { storage = { getItem() { throw new Error('浏览器未允许本地存储'); }, setItem() { throw new Error('浏览器未允许本地存储'); } }; }
const loaded = loadProgress(storage);
let progress = loaded.data;
let warning = loaded.warning;
let screen = progress.active && !progress.active.completedAt ? 'board' : 'home';
let config = { aiEnabled: false };
let pendingRoute = null;
let viewingRecord = null;
let busy = false;
let feedback = null;
let dialog = false;
let storageAvailable = true;
let syncMessage = '';
let newlyUnlocked = [];
const preferences = { themeId: 'history', duration: 'half', transport: 'walk', interest: '' };
const e = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = (value) => new Date(value).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
const duration = (minutes) => `${(minutes / 60).toFixed(1).replace(/\.0$/, '')} 小时`;
const transportLabel = (id) => TRANSPORTS.find((item) => item.id === id)?.label || '步行';
const done = (game, id) => game.solved.some((entry) => entry.id === id);
const ongoing = () => progress.active && !progress.active.completedAt;
const routeSource = (route) => route.source === 'ai-assisted' ? 'AI 推荐起点' : '精选路线';

function announce(message) { announcer.textContent = message; }
function persist() {
  const failure = saveProgress(storage, progress);
  const previouslyFailed = !storageAvailable;
  storageAvailable = !failure;
  if (failure) warning = failure;
  else if (previouslyFailed) warning = '';
}
function updateGame(game) { progress.active = game; persist(); }
function syncProgress() {
  if (!storageAvailable) return false;
  const current = loadProgress(storage);
  if (current.warning && !current.data.active && !current.data.history.length) return false;
  if (JSON.stringify(current.data) === JSON.stringify(progress)) return false;
  progress = current.data;
  syncMessage = '旅程已在另一个页面更新，最新进度已同步。';
  dialog = false; feedback = null; newlyUnlocked = [];
  if (['board', 'play'].includes(screen) && !progress.active) screen = 'home';
  render(); announce(syncMessage);
  return true;
}
function go(next) {
  screen = next; feedback = null; viewingRecord = null; syncMessage = ''; newlyUnlocked = [];
  render(); window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('#page-title')?.focus({ preventScroll: true });
}
function back(target, text) { return `<button class="back-link" data-nav="${target}">${icon('back')}${text}</button>`; }
function title(text, sub = '') { return `<div class="page-heading"><h1 id="page-title" tabindex="-1">${e(text)}</h1>${sub ? `<p>${e(sub)}</p>` : ''}</div>`; }

function shell(content) {
  return `<header class="app-header"><div class="header-inner"><button class="module-brand" data-nav="home" aria-label="城境探谜首页"><span class="brand-icon">${icon('compass')}</span><span><strong>城境探谜</strong><small>携程旅行 · 城市探索</small></span></button><div class="header-actions"><span class="city-label">${icon('pin')} 上海</span><button class="icon-button ${['records', 'record'].includes(screen) ? 'selected' : ''}" data-nav="records" aria-label="我的探索记录">${icon('book')}<span>我的探索</span></button></div></div></header>
  <main id="main" class="main ${screen === 'home' ? 'home-width' : ['play', 'record'].includes(screen) ? 'focus-width' : ''}">
  ${warning ? `<div class="notice warning" role="status">${icon('info')}<span>${e(warning)}</span></div>` : ''}${syncMessage ? `<div class="notice" role="status">${icon('info')}<span>${e(syncMessage)}</span></div>` : ''}${content}</main>
  ${dialog ? `<div class="dialog-backdrop"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><h2 id="dialog-title">开始新的探索？</h2><p>未完成的「${e(progress.active?.route.title)}」将被替换，已完成的记录会保留。</p><div class="dialog-actions"><button class="button secondary" data-action="cancel-new">保留原旅程</button><button class="button primary" data-action="confirm-new">开始新探索</button></div></section></div>` : ''}`;
}

function home() {
  return `${ongoing() ? `<button class="resume-card" data-nav="board"><span class="resume-icon">${icon('route')}</span><span><small>继续上次探索 · 已完成 ${progress.active.solved.length}/${progress.active.route.stops.length}</small><strong>${e(progress.active.route.title)}</strong></span>${icon('arrow')}</button>` : ''}
  <section class="welcome"><div><span class="eyebrow">上海城市探索</span><h1 id="page-title" tabindex="-1">走进街巷，发现城市线索</h1><p>自由探索公开地点，解开谜题，发现隐藏目的地。</p></div><span class="welcome-symbol">${icon('compass')}</span></section>
  <form id="planner" class="panel planner" aria-busy="${busy}"><fieldset ${busy ? 'disabled' : ''}><legend>选择探索主题</legend><div class="theme-grid">${THEMES.map((theme) => `<label class="theme-card"><input type="radio" name="themeId" value="${e(theme.id)}" ${preferences.themeId === theme.id ? 'checked' : ''}/><span class="theme-content"><span class="theme-icon">${icon(theme.id)}</span><strong>${e(theme.name)}</strong><small>${e(theme.subtitle)}</small><span class="radio-dot"></span></span></label>`).join('')}</div></fieldset>
  <div class="options-grid"><fieldset ${busy ? 'disabled' : ''}><legend>探索时长</legend><div class="segmented duration-options">${DURATIONS.map((item) => `<label><input type="radio" name="duration" value="${item.id}" ${preferences.duration === item.id ? 'checked' : ''}/><span>${item.id === 'half' ? '半日' : '全天'}<small>${item.id === 'half' ? '4 个地点' : '6 个地点'}</small></span></label>`).join('')}</div></fieldset><fieldset ${busy ? 'disabled' : ''}><legend>出行方式</legend><div class="segmented">${TRANSPORTS.map((item) => `<label><input type="radio" name="transport" value="${item.id}" ${preferences.transport === item.id ? 'checked' : ''}/><span>${icon(item.id)}${item.id === 'metro' ? '地铁＋步行' : e(item.label)}</span></label>`).join('')}</div></fieldset></div>
  <details class="preferences"><summary>补充探索偏好 <span>选填</span></summary><label for="interest" class="sr-only">探索偏好</label><input id="interest" name="interest" maxlength="120" value="${e(preferences.interest)}" placeholder="例如：老建筑、江岸风景、弄堂生活" ${busy ? 'disabled' : ''}/></details>
  <button class="button primary generate-button" type="submit" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span> 正在规划探索路线' : `${icon('spark')} 生成探索路线`}</button>
  <p class="mode-note">${config.aiEnabled ? 'AI 按主题推荐起点 · 地标观察谜题' : '精选路线模式 · 按主题推荐起点'}</p>${feedback ? `<p class="form-feedback ${feedback.type}" role="status">${e(feedback.message)}</p>` : ''}</form>
  <section class="how-it-works" aria-label="玩法说明"><div>${icon('pin')}<span>任选公开地点</span></div><i></i><div>${icon('hint')}<span>观察细节解谜</span></div><i></i><div>${icon('lock')}<span>解锁隐藏地点</span></div></section>
  <details class="about-module"><summary>玩法与体验说明</summary><p>按自己的顺序探索，不限时，无需定位签到。每个地点都有三级提示；遇到困难还可以查看答案。收齐字卡后完成终局。</p><p>目前提供上海单人体验，路线以公共街面观察为主。进度保存在当前浏览器。</p><p>这是携程 App 功能模块的网页原型，尚未接入携程账号和 POI 服务。${config.aiEnabled ? '已配置 AI 路线服务。' : '尚未配置 AI 服务，当前使用精选内容。'}</p></details>`;
}

function routeHeader(route, game = null) {
  return `<section class="route-heading"><div><div class="tag-row"><span class="tag">${e(route.themeName)}</span><span class="quiet-tag">${e(routeSource(route))}</span></div>${title(route.title)}<div class="route-meta"><span>${icon('clock')}约 ${duration(route.estimatedMinutes)}</span><span>${icon(route.transport)}${e(transportLabel(route.transport))}</span><span>${icon('pin')}${route.stops.length} 个地点</span></div></div>${game ? `<div class="progress-summary"><strong>${game.solved.length}<small> / ${route.stops.length}</small></strong><span>地点已完成</span></div>` : ''}</section>`;
}

function pointList(game, preview = false) {
  const route = game.route;
  const open = availableStops(game);
  const locked = route.stops.filter((stop) => !isUnlocked(game, stop.id));
  return `<section class="panel points-panel"><div class="section-top"><h2>${preview ? '公开地点' : '探索地点'}</h2><span>${preview ? `${open.length} 个可自由选择` : `${open.length}/${route.stops.length} 已开放`}</span></div><div class="point-list">${open.map((stop) => {
    const index = route.stops.findIndex((item) => item.id === stop.id);
    const solved = done(game, stop.id);
    return `<${preview ? 'div' : 'button'} class="point-row ${solved ? 'is-done' : ''}" ${preview ? '' : `data-point="${e(stop.id)}"`}><span class="point-number">${String(index + 1).padStart(2, '0')}</span><span class="point-info"><span class="point-name">${e(stop.name)}${stop.id === route.recommendedStartId && !solved ? '<em>推荐起点</em>' : !stop.initiallyVisible ? '<em class="unlocked-tag">已解锁</em>' : ''}</span><span class="point-detail">${preview ? e(stop.area) : solved ? '已完成 · 查看线索' : e(stop.address)}</span></span>${preview ? '' : icon('arrow')}</${preview ? 'div' : 'button'}>`;
  }).join('')}</div>${locked.length ? `<div class="hidden-section"><div class="section-top"><h3>待解锁地点</h3><span>${locked.length} 个</span></div>${locked.map((stop) => `<div class="locked-card"><span class="lock-icon">${icon('lock')}</span><div><strong>${e(stop.lockedLabel)}</strong><p>完成以下地点的谜题后解锁</p><div class="dependencies">${stop.unlockRequires.map((id) => { const dependency = route.stops.find((item) => item.id === id); return `<span class="${done(game, id) ? 'met' : ''}">${icon(done(game, id) ? 'check' : 'pin')}${e(isUnlocked(game, id) ? dependency.name : dependency.lockedLabel)}</span>`; }).join('')}</div></div></div>`).join('')}</div>` : ''}</section>`;
}

// 只把已开放地点放入示意图，隐藏点的坐标和名称不进入页面。
function distribution(game, preview = false) {
  const stops = availableStops(game);
  const longitudes = stops.map((stop) => stop.coordinates.lng);
  const latitudes = stops.map((stop) => stop.coordinates.lat);
  const minX = Math.min(...longitudes); const maxX = Math.max(...longitudes);
  const minY = Math.min(...latitudes); const maxY = Math.max(...latitudes);
  const scale = Math.max((maxX - minX) * 0.855, maxY - minY, 0.001);
  const positions = stops.map((stop) => ({ stop, x: 150 + (stop.coordinates.lng - (minX + maxX) / 2) * 0.855 / scale * 180, y: 110 - (stop.coordinates.lat - (minY + maxY) / 2) / scale * 150 }));
  for (let pass = 0; pass < 12; pass += 1) {
    for (let i = 0; i < positions.length; i += 1) for (let j = i + 1; j < positions.length; j += 1) {
      const a = positions[i]; const b = positions[j]; const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance < 38) { const dx = distance ? (a.x - b.x) / distance : 1; const dy = distance ? (a.y - b.y) / distance : 0; const shift = (38 - distance) / 2; a.x += dx * shift; a.y += dy * shift; b.x -= dx * shift; b.y -= dy * shift; }
    }
  }
  return `<section class="panel distribution"><div class="section-top"><h2>地点分布</h2><span>${icon('compass')} 北</span></div><div class="point-map"><svg viewBox="0 0 300 220" role="img" aria-label="已开放地点的相对位置示意"><defs><pattern id="map-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#e5eaf2" stroke-width="1"/></pattern></defs><rect width="300" height="220" fill="url(#map-grid)"/><circle cx="150" cy="110" r="83" fill="none" stroke="#d8e3f3" stroke-dasharray="3 5"/>${positions.map(({stop, x, y}) => `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16" fill="${done(game, stop.id) ? '#168271' : '#1677ff'}" stroke="white" stroke-width="3"/><text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" fill="white" font-size="13" font-family="system-ui" font-weight="600">${game.route.stops.findIndex((item) => item.id === stop.id) + 1}</text></g>`).join('')}</svg></div><p class="map-caption">编号对应地点列表 · 相对位置示意</p>${preview ? '' : '<p class="small-note">选择地点后可打开地图导航。</p>'}</section>`;
}

function routeDetails(route) {
  return `<details class="route-details panel"><summary>路线故事与出行说明</summary><p>${e(route.intro)}</p><p>距离约 ${e(route.distanceKm)} km，为推荐顺序下的估算，不含前往起点和返程的交通。可自由调整探索顺序，实际距离和时间以出行为准。</p>${route.generationNotice ? `<p>${e(route.generationNotice)}</p>` : ''}<p>剧情为虚构创作；谜题依据地标外观与标识。无需购票入内，现场开放情况请以实际为准。</p></details>`;
}

function overview() {
  if (!pendingRoute) return home();
  const route = pendingRoute; const preview = createGame(route);
  return `${back('home', '调整主题')}${routeHeader(route)}<div class="inline-tip">${icon('info')}<span>从任意公开地点开始；推荐起点仅供参考。</span></div><div class="explore-layout"><div>${pointList(preview, true)}${routeDetails(route)}</div><aside>${distribution(preview, true)}<div class="start-card"><p>${route.initialVisibleIds.length} 个公开地点 · ${route.stops.length - route.initialVisibleIds.length} 个隐藏地点</p><button class="button primary full-width" data-action="start">开始探索 ${icon('arrow')}</button></div></aside></div>`;
}

function notebook(game) {
  return `<section class="panel notebook"><div class="section-top"><h2>${icon('book')} 线索手记</h2><span>${game.solved.length}/${game.route.stops.length}</span></div><div class="clue-collection">${game.route.stops.map((stop, i) => `<div class="clue-card ${done(game, stop.id) ? 'collected' : ''}"><small>${String(i + 1).padStart(2, '0')}</small><strong>${done(game, stop.id) ? e(stop.clue.symbol) : icon('lock')}</strong></div>`).join('')}</div><p class="small-note">收齐字卡后，按编号拼出城市的回信。</p></section>`;
}

function board() {
  const game = progress.active;
  if (!game) return home();
  if (game.completedAt) return result(game);
  return `${back('home', '探索首页')}${routeHeader(game.route, game)}<div class="progress-track" role="progressbar" aria-label="地点完成进度" aria-valuemin="0" aria-valuemax="${game.route.stops.length}" aria-valuenow="${game.solved.length}"><span style="width:${game.solved.length / game.route.stops.length * 100}%"></span></div><div class="inline-tip">${icon('compass')}<span>自由选择已开放地点，完成指定谜题可解锁隐藏地点。</span></div><div class="explore-layout"><div>${pointList(game)}${game.solved.length === game.route.stops.length ? `<section class="finale-entry"><span>${icon('flag')}</span><div><strong>所有线索已收齐</strong><p>把字卡拼成城市的回信。</p></div><button class="button primary" data-action="finale">开启终局 ${icon('arrow')}</button></section>` : ''}${routeDetails(game.route)}</div><aside>${notebook(game)}${distribution(game)}</aside></div>`;
}

function hintPanel(game, stop, finale = false) {
  const count = finale ? game.finaleHints : game.hintCounts[stop.id] || 0;
  const hints = finale ? game.route.finale.hints : stop.hints;
  return `<section class="hint-panel"><button class="hint-toggle" data-action="hint" ${count >= 4 ? 'disabled' : ''}>${icon('hint')}<span>${count >= 4 ? '答案已揭晓' : count === 3 ? '查看答案与解析' : `给我一点提示${count ? `（${count}/3）` : ''}`}</span>${icon(count >= 4 ? 'check' : 'arrow')}</button>${count ? `<ol class="hint-list">${hints.slice(0, Math.min(count, 3)).map((text) => `<li>${e(text)}</li>`).join('')}</ol>` : ''}${count >= 4 ? `<div class="solution"><strong>答案：${e(finale ? game.route.finale.answers[0] : stop.answers[0])}</strong><p>${e(finale ? game.route.finale.explanation : stop.explanation)}</p></div>` : ''}</section>`;
}

function answerForm(finale = false) {
  return `<form id="answer-form" class="answer-form" data-finale="${finale}"><label for="answer-input">${finale ? '城市的回信' : '你的答案'}</label><div class="answer-input-row"><input id="answer-input" name="answer" maxlength="120" autocomplete="off" placeholder="${finale ? '按字卡编号顺序输入' : '输入观察到的答案'}" required aria-describedby="answer-feedback"/><button class="button primary" type="submit">${finale ? '完成探索' : '验证答案'}</button></div><p id="answer-feedback" class="form-feedback ${feedback?.type || ''}" role="status">${e(feedback?.message || '支持常见同义表达，忽略空格和标点。')}</p></form>`;
}

function play() {
  const game = progress.active;
  if (!game) return home();
  if (game.completedAt) return result(game);
  const route = game.route;
  if (game.index === route.stops.length) {
    return `${back('board', '返回探索地点')}${title('最后一封城市来信', '所有地点已完成，用收集的字卡解开终局。')}${notebook(game)}<section class="panel task-card"><span class="task-label">${icon('flag')} 终局谜题</span><h2>${e(route.finale.question)}</h2>${answerForm(true)}${hintPanel(game, null, true)}</section>`;
  }
  const stop = route.stops[game.index];
  const solved = done(game, stop.id);
  const unlocked = newlyUnlocked.map((id) => route.stops.find((item) => item.id === id)).filter(Boolean);
  return `${back('board', '返回探索地点')}<div class="task-location"><div><span class="eyebrow">${e(route.themeName)} · 地点 ${String(game.index + 1).padStart(2, '0')}</span>${title(stop.name)}<p>${icon('pin')}${e(stop.address)}</p></div><a class="button secondary map-button" href="https://uri.amap.com/search?keyword=${encodeURIComponent(`${stop.name} ${stop.address}`)}&city=${encodeURIComponent('上海')}" target="_blank" rel="noopener noreferrer">地图导航 ${icon('arrow')}</a></div>
  <section class="panel task-card">${solved ? `<div class="success-heading"><span>${icon('check')}</span><div><h2>线索已收集</h2><p>字卡 ${String(game.index + 1).padStart(2, '0')} 已收入手记</p></div><strong class="earned-clue">${e(stop.clue.symbol)}</strong></div><p class="answer-explanation">${e(stop.explanation)}</p>${unlocked.length ? `<div class="unlock-result"><h3>${icon('lock')} 新地点已解锁</h3>${unlocked.map((item) => `<button data-point="${e(item.id)}"><span><strong>${e(item.name)}</strong><small>${e(item.area)}</small></span>${icon('arrow')}</button>`).join('')}</div>` : ''}<button class="button primary full-width" ${game.solved.length === route.stops.length ? 'data-action="finale"' : 'data-nav="board"'}>${game.solved.length === route.stops.length ? '开启终局' : '选择其他地点'} ${icon('arrow')}</button>` : `<span class="task-label">${icon('compass')} 观察挑战</span><h2>${e(stop.question)}</h2>${answerForm()}${hintPanel(game, stop)}`}</section>
  <details class="panel story-details"><summary>${icon('book')} 这个地点的故事</summary><p>${e(stop.description)}</p><span class="story-label">剧情片段 · 虚构故事</span><p>${e(stop.story)}</p></details><p class="save-note">${icon('check')} ${storageAvailable ? '进度自动保存在此浏览器，可随时返回地点列表' : '本页暂时保留进度，请勿关闭页面'}</p>`;
}

function result(game) {
  return `${back(screen === 'record' ? 'records' : 'home', screen === 'record' ? '我的探索' : '探索首页')}<section class="completion"><span class="completion-icon">${icon('flag')}</span>${title('探索完成', game.route.title)}<p>${e(game.route.finale.ending)}</p><div class="completion-stats"><div><strong>${game.route.stops.length}</strong><span>完成地点</span></div><div><strong>${game.solved.filter((entry) => !entry.assisted).length}</strong><span>独立解谜</span></div><div><strong>${game.route.stops.filter((stop) => !stop.initiallyVisible).length}</strong><span>隐藏地点</span></div></div></section><section class="panel result-points"><div class="section-top"><h2>这次探索的足迹</h2><span>${date(game.completedAt)}</span></div>${game.route.stops.map((stop, i) => `<div class="result-point"><span class="point-number">${String(i + 1).padStart(2, '0')}</span><strong>${e(stop.name)}</strong><span class="result-letter">${e(stop.clue.symbol)}</span></div>`).join('')}</section><div class="result-actions"><button class="button secondary" data-action="export">${icon('export')} 保存探索记录</button><button class="button primary" data-nav="home">再探索一个主题</button></div>`;
}

function records() {
  return `${back('home', '探索首页')}${title('我的探索', '收藏每一次发现城市的旅程。')}${ongoing() ? `<button class="resume-card" data-nav="board"><span class="resume-icon">${icon('route')}</span><span><small>进行中 · 已完成 ${progress.active.solved.length}/${progress.active.route.stops.length}</small><strong>${e(progress.active.route.title)}</strong></span>${icon('arrow')}</button>` : ''}${progress.history.length ? `<div class="records-list">${progress.history.map((game) => `<button class="panel record-row" data-record="${e(game.route.id)}"><span class="record-icon">${icon(game.route.themeId)}</span><span><small>${e(game.route.themeName)} · ${date(game.completedAt)}</small><strong>${e(game.route.title)}</strong><span>${game.route.stops.length} 个地点 · 已完成</span></span>${icon('arrow')}</button>`).join('')}</div>` : `<section class="panel empty-state">${icon('book')}<h2>还没有完成的探索</h2><p>完成一段旅程，线索和足迹会保存在这里。</p><button class="button primary" data-nav="home">去探索</button></section>`}<p class="small-note records-note">记录仅保存在当前浏览器，最多保留 50 次；可在完成页下载留存。</p>`;
}

function render() {
  const content = screen === 'overview' ? overview() : screen === 'board' ? board() : screen === 'play' ? play() : screen === 'records' ? records() : screen === 'record' && viewingRecord ? result(viewingRecord) : home();
  app.innerHTML = shell(content);
  document.title = `${['board', 'play'].includes(screen) && progress.active ? progress.active.route.title : '城市探索'} · 城境探谜`;
  if (dialog) document.querySelector('[data-action="cancel-new"]')?.focus();
}

async function generate() {
  if (busy) return;
  busy = true; feedback = null; render(); announce('正在规划探索地点。');
  try {
    const response = await fetch('/api/routes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(preferences), signal: AbortSignal.timeout(16000) });
    if (!response.ok) throw new Error(`路线服务返回 ${response.status}`);
    pendingRoute = createGame(await response.json()).route;
  } catch (error) {
    console.warn('[MetroPuzzle] 在线路线服务不可用，使用本地精选路线：', error.message);
    try { pendingRoute = planRoute(preferences); pendingRoute.generationNotice = '在线路线服务暂不可用，已使用本地精选路线。'; }
    catch (planningError) { feedback = { type: 'error', message: `暂时无法规划路线：${planningError.message}` }; busy = false; render(); return; }
  }
  busy = false;
  if (screen === 'home') go('overview'); else render();
  announce('探索地点已准备好。');
}
function start() {
  if (!pendingRoute) return;
  updateGame(createGame(pendingRoute)); dialog = false; go('board'); announce('探索已开始，可以自由选择公开地点。');
}
function exportRecord() {
  const game = viewingRecord || progress.active;
  if (!game?.completedAt) return;
  const text = [`城境探谜 · ${game.route.title}`, `主题：${game.route.themeName}`, `完成时间：${new Date(game.completedAt).toLocaleString('zh-CN')}`, '', ...game.route.stops.map((stop, i) => `${i + 1}. ${stop.name}${stop.initiallyVisible ? '' : '（隐藏地点）'}\n${stop.description}\n收集字卡：${stop.clue.symbol}`), '', game.route.finale.ending].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = `城境探谜-${game.route.title}.txt`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); announce('探索记录已准备下载。');
}

app.addEventListener('change', (event) => {
  if (!event.target.closest('#planner')) return;
  const { name, value } = event.target;
  if (['themeId', 'duration', 'transport', 'interest'].includes(name)) preferences[name] = value;
});
app.addEventListener('input', (event) => { if (event.target.name === 'interest') preferences.interest = event.target.value; });
app.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'planner') { generate(); return; }
  if (event.target.id !== 'answer-form' || !progress.active || syncProgress()) return;
  syncMessage = '';
  const value = new FormData(event.target).get('answer');
  const outcome = event.target.dataset.finale === 'true' ? solveFinale(progress.active, value) : answer(progress.active, value);
  updateGame(outcome.game);
  newlyUnlocked = outcome.unlockedIds || [];
  feedback = { type: outcome.correct ? 'success' : 'error', message: outcome.message };
  if (outcome.game.completedAt) { progress.history = [outcome.game, ...progress.history.filter((game) => game.route.id !== outcome.game.route.id)].slice(0, 50); persist(); }
  render(); announce(outcome.message);
  if (!outcome.correct) { const input = document.querySelector('#answer-input'); input.value = value; input.focus(); input.select(); }
  else { window.scrollTo({ top: 0, behavior: 'smooth' }); document.querySelector('.success-heading h2, #page-title')?.focus({ preventScroll: true }); }
});
app.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-nav]');
  if (nav) { event.preventDefault(); go(nav.dataset.nav); return; }
  const record = event.target.closest('[data-record]');
  if (record) { viewingRecord = progress.history.find((game) => game.route.id === record.dataset.record); screen = 'record'; render(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
  const point = event.target.closest('[data-point]');
  if (point) {
    if (!progress.active || syncProgress() || !isUnlocked(progress.active, point.dataset.point)) return;
    updateGame(selectStop(progress.active, point.dataset.point)); go('play'); return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (['start', 'confirm-new', 'hint', 'finale'].includes(action) && syncProgress()) return;
  syncMessage = '';
  if (action === 'start') { if (ongoing()) { dialog = true; render(); } else start(); }
  else if (action === 'cancel-new') { dialog = false; go('board'); }
  else if (action === 'confirm-new') start();
  else if (action === 'hint' && progress.active) {
    const draft = document.querySelector('#answer-input')?.value;
    updateGame(hint(progress.active)); render();
    if (draft) document.querySelector('#answer-input').value = draft;
    announce('提示已展开。'); document.querySelector('[data-action="hint"]')?.focus({ preventScroll: true });
  } else if (action === 'finale' && progress.active) { updateGame(advance(progress.active)); go('play'); }
  else if (action === 'export') exportRecord();
});
document.addEventListener('keydown', (event) => {
  if (!dialog) return;
  if (event.key === 'Escape') { dialog = false; render(); document.querySelector('[data-action="start"]')?.focus(); }
  if (event.key === 'Tab') {
    const buttons = [...document.querySelectorAll('.confirm-dialog button')];
    if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1).focus(); }
    else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0].focus(); }
  }
});
window.addEventListener('storage', (event) => { if (event.key === STORAGE_KEY || event.key === null) syncProgress(); });
render();
fetch('/api/config', { signal: AbortSignal.timeout(3000) }).then((response) => {
  if (!response.ok) throw new Error('配置接口不可用');
  return response.json();
}).then((data) => {
  config = { aiEnabled: data.aiEnabled === true };
  if (screen === 'home' && !busy && !document.querySelector('#planner')?.contains(document.activeElement)) render();
}).catch((error) => console.info('[MetroPuzzle] 使用本地精选路线模式：', error.message));
