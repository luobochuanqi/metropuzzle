import { THEMES, DURATIONS, TRANSPORTS } from './data.js';
import { planRoute, createGame, arrive, hint, answer, advance, solveFinale } from './engine.js';
import { STORAGE_KEY, loadProgress, saveProgress } from './storage.js';
import { icon } from './icons.js';

const app = document.querySelector('#app');
const announcer = document.querySelector('#announcer');
let storage;
try { storage = window.localStorage; } catch { storage = { getItem() { throw new Error('浏览器未允许本地存储'); }, setItem() { throw new Error('浏览器未允许本地存储'); } }; }
const loaded = loadProgress(storage);
let progress = loaded.data;
let warning = loaded.warning;
let screen = progress.active && !progress.active.completedAt ? 'play' : 'home';
let config = { aiEnabled: false };
let pendingRoute = null;
let viewingRecord = null;
let busy = false;
let feedback = null;
let dialog = false;
let storageAvailable = true;
let syncMessage = '';
let preferences = { themeId: 'history', duration: 'half', transport: 'walk', interest: '' };
const e = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = (value) => new Date(value).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
const duration = (minutes) => `${(minutes / 60).toFixed(1).replace(/\.0$/, '')} 小时`;
const transportLabel = (id) => TRANSPORTS.find((item) => item.id === id)?.label || '步行';
const routeSource = (route) => route.source === 'ai-assisted' ? 'AI 选择起点 · 精选谜题' : '精选路线 · 主题推荐';

function announce(message) { announcer.textContent = message; }
function persist() {
  const failure = saveProgress(storage, progress);
  storageAvailable = !failure;
  warning = failure || warning;
}
function updateGame(game) { progress.active = game; persist(); }
function syncProgress() {
  if (!storageAvailable) return false;
  const current = loadProgress(storage);
  if (current.warning && !current.data.active && !current.data.history.length) return false;
  if (JSON.stringify(current.data) === JSON.stringify(progress)) return false;
  progress = current.data;
  syncMessage = '旅程已在另一个页面更新，这里已同步最新进度。';
  dialog = false;
  feedback = null;
  if (screen === 'play' && !progress.active) screen = 'home';
  render();
  announce(syncMessage);
  return true;
}
function go(next) {
  screen = next; feedback = null; viewingRecord = null; syncMessage = '';
  render(); window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('#page-title')?.focus({ preventScroll: true });
}

function shell(content) {
  const active = progress.active && !progress.active.completedAt;
  const section = screen === 'records' || screen === 'record' ? 'records' : screen === 'guide' ? 'guide' : 'home';
  const titles = { home: '发现一段新故事', overview: '你的城市探索任务', play: '故事正在发生', records: '把走过的路，留成故事', record: '一段值得收藏的旅程', guide: '第一次探索，从这里开始' };
  return `<aside class="sidebar">
    <a class="brand" href="#home" data-nav="home" aria-label="城境探谜首页"><span class="brand-mark">${icon('compass')}</span><span>城境探谜<small>METRO PUZZLE</small></span></a>
    <div class="sidebar-city"><span class="live-dot"></span> 上海 · 城市探索计划 <span>01</span></div>
    <nav class="navigation" aria-label="主导航">
      <button class="nav-item ${section === 'home' ? 'selected' : ''}" data-nav="home" ${section === 'home' ? 'aria-current="page"' : ''}>${icon('compass')}<span>探索城市</span>${icon('arrow')}</button>
      <button class="nav-item ${section === 'records' ? 'selected' : ''}" data-nav="records" ${section === 'records' ? 'aria-current="page"' : ''}>${icon('book')}<span>我的旅程</span><span class="nav-count">${progress.history.length.toString().padStart(2, '0')}</span></button>
      <button class="nav-item ${section === 'guide' ? 'selected' : ''}" data-nav="guide" ${section === 'guide' ? 'aria-current="page"' : ''}>${icon('hint')}<span>探索指南</span></button>
    </nav>
    <div class="sidebar-bottom"><div class="side-sketch">${icon('route')}</div><p>熟悉的街道，<br>未读的故事。</p><span>走进城市，发现另一面。</span><div class="sidebar-foot">SHANGHAI EDITION <span>2026</span></div></div>
  </aside>
  <div class="workspace"><header class="topbar"><div class="breadcrumb">城市探索 <span>/</span> <strong>${e(titles[screen])}</strong></div><div class="topbar-right"><span class="city-chip">${icon('pin')} 上海</span><span class="solo-chip">单人探索</span><span class="avatar" aria-label="城市探索者">旅</span></div></header>
  <main id="main">${warning ? `<div class="notice warning" role="status">${icon('info')}${e(warning)}</div>` : ''}${syncMessage ? `<div class="notice sync-notice" role="status">${icon('info')}${e(syncMessage)}</div>` : ''}${active && !['play', 'overview'].includes(screen) ? `<div class="resume-bar"><span><span class="live-dot"></span> 你有一段未完成的旅程：<strong>${e(progress.active.route.title)}</strong></span><button data-nav="play">继续探索 ${icon('arrow')}</button></div>` : ''}${content}</main>
  <footer class="page-footer"><span>城境探谜 <b>·</b> 把城市读成一个故事</span><span>上海首发 / 单人体验版</span></footer></div>
  ${dialog ? `<div class="dialog-backdrop"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><span class="eyebrow">A NEW CHAPTER</span><h2 id="dialog-title">准备开启新的旅程？</h2><p>当前尚未完成的「${e(progress.active?.route.title)}」将被替换。已完成的探索记录会保留。</p><div class="dialog-actions"><button class="button secondary" data-action="cancel-new">继续原旅程</button><button class="button primary" data-action="confirm-new">开始新旅程 ${icon('arrow')}</button></div></section></div>` : ''}`;
}

function home() {
  return `<section class="hero"><div class="hero-copy"><div class="eyebrow"><span class="short-rule"></span> CITY STORIES, WAITING FOR YOU</div><h1 id="page-title" tabindex="-1">换个方式，<br>读懂<span>一座城。</span></h1><p>让好奇心带路。跟随故事走进上海街巷，<br class="desktop-break">解开地标里的秘密，发现城市的另一面。</p><div class="hero-tags"><span>${icon('pin')} 上海首发</span><span>${icon('lock')} 逐站解锁</span><span>${icon('spark')} 故事驱动</span></div></div><div class="hero-art"><img src="/public/shanghai-skyline.svg" alt="由东方明珠、陆家嘴高楼与外滩老建筑组成的上海城市插画"/><div class="hero-art-caption"><span>城市，就是你的谜题现场。</span><span>31° N / 121° E</span></div></div></section>
  <div class="section-heading"><div><span class="eyebrow">YOUR NEXT ADVENTURE</span><h2>今天，想发现怎样的上海？</h2></div><span class="quiet-label">${icon('compass')} 每一条路，都有一个故事</span></div>
  <div class="home-grid"><form id="planner" class="planner panel" aria-busy="${busy}"><fieldset ${busy ? 'disabled' : ''}><legend><span class="step-number">01</span> 选择你的探索主题</legend><div class="theme-grid">${THEMES.map((theme) => `<label class="theme-card ${preferences.themeId === theme.id ? 'chosen' : ''}"><input type="radio" name="themeId" value="${e(theme.id)}" ${preferences.themeId === theme.id ? 'checked' : ''}/><span class="theme-icon theme-${e(theme.id)}">${icon(theme.id)}</span><strong>${e(theme.name)}</strong><span class="theme-subtitle">${e(theme.subtitle)}</span><span class="selection-dot">${icon('check')}</span></label>`).join('')}</div></fieldset>
  <div class="planner-options"><fieldset ${busy ? 'disabled' : ''}><legend><span class="step-number">02</span> 留多少时间给城市</legend><div class="segmented">${DURATIONS.map((item) => `<label><input type="radio" name="duration" value="${e(item.id)}" ${preferences.duration === item.id ? 'checked' : ''}/><span>${e(item.label)}<small>${e(item.detail)}</small></span></label>`).join('')}</div></fieldset><fieldset ${busy ? 'disabled' : ''}><legend><span class="step-number">03</span> 用什么方式出发</legend><div class="segmented transport">${TRANSPORTS.map((item) => `<label><input type="radio" name="transport" value="${e(item.id)}" ${preferences.transport === item.id ? 'checked' : ''}/><span>${icon(item.id)}${e(item.label)}</span></label>`).join('')}</div></fieldset></div>
  <label class="interest-label" for="interest">还想探索什么？<span>选填</span></label><div class="interest-input">${icon('spark')}<input id="interest" name="interest" maxlength="120" value="${e(preferences.interest)}" placeholder="例如：老建筑、弄堂生活、江岸风景" ${busy ? 'disabled' : ''}/></div>
  <div class="planner-bottom"><span>${icon('info')}${config.aiEnabled ? 'AI 按主题选择起点，谜题基于精选地标' : '当前为精选路线模式，按主题推荐起点'}</span><button class="button primary" type="submit" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span> 正在编排旅程…' : `${icon('spark')} 生成我的探索路线 ${icon('arrow')}`}</button></div>
  ${feedback ? `<p class="form-feedback ${feedback.type}" role="status">${e(feedback.message)}</p>` : ''}</form>
  <aside class="exploration-note"><div class="note-header"><span class="eyebrow">A LITTLE CURIOSITY</span>${icon('spark')}</div><h3>目的地，<br>下一站才揭晓。</h3><p>你会先收到一个起点。<br>藏在建筑、街角与江岸的线索，<br>将带你走向下一段故事。</p><div class="mini-journey"><span class="journey-point current">${icon('pin')}</span><i></i><span class="journey-point">${icon('lock')}</span><i></i><span class="journey-point">${icon('flag')}</span></div><div class="note-divider"></div><div class="note-feature">${icon('hint')}<div><strong>卡住也没关系</strong><span>循序渐进的提示，陪你发现答案。</span></div></div><div class="note-feature">${icon('book')}<div><strong>每一步，都会被记住</strong><span>进度保存在当前浏览器，随时继续。</span></div></div><button class="text-link" data-nav="guide">第一次玩？看看探索指南 ${icon('arrow')}</button></aside></div>
  <section class="bottom-ribbon"><span class="ribbon-number">01 — 04</span><p>四种主题，无数种认识上海的方式。</p><span>用脚步丈量，用好奇心发现 ${icon('compass')}</span></section>`;
}

function routeMetrics(route) {
  return `<div class="route-metrics"><div>${icon('clock')}<strong>${duration(route.estimatedMinutes)}</strong><span>预计探索时长</span></div><div>${icon('route')}<strong>约 ${e(route.distanceKm)} km</strong><span>路线距离估算</span></div><div>${icon('pin')}<strong>${route.stops.length} 个站点</strong><span>逐站揭晓</span></div><div>${icon(route.transport)}<strong>${e(transportLabel(route.transport))}</strong><span>探索方式</span></div></div>`;
}

function routeVisual(route, current = 0, completed = false) {
  return `<div class="route-visual"><img src="/public/shanghai-skyline.svg" alt="上海城市插画"/><div class="map-grain"></div><div class="map-label">${icon('compass')} SHANGHAI FIELD NOTES</div><div class="map-current"><span>${icon(completed ? 'flag' : 'pin')}</span><div><small>${completed ? '旅程已完成' : '当前目的地'}</small><strong>${e(completed ? route.area : route.stops[Math.min(current, route.stops.length - 1)].name)}</strong></div></div><div class="map-caption">城市意象示意 · 实际路线请查看地图</div></div>`;
}

function overview() {
  if (!pendingRoute) return home();
  const route = pendingRoute;
  return `<button class="back-link" data-nav="home">${icon('back')} 返回主题选择</button><div class="page-heading"><span class="eyebrow">YOUR STORY BEGINS HERE</span><h1 id="page-title" tabindex="-1">一封来自上海的邀请。</h1><p>你的探索任务已就绪，下一站的秘密，留给出发后的你。</p></div><div class="overview-grid"><section class="panel route-preview">${routeVisual(route)}<div class="route-preview-body"><div class="tag-row"><span class="tag">${e(route.themeName)}</span><span class="tag muted">${e(routeSource(route))}</span></div><h2>${e(route.title)}</h2><p class="route-intro">${e(route.intro)}</p>${routeMetrics(route)}<div class="first-stop"><span class="step-number">01</span><div><small>你的第一站</small><strong>${e(route.stops[0].name)}</strong><span>${e(route.stops[0].address)}</span></div>${icon('pin')}</div><div class="locked-stops">${route.stops.slice(1).map((_, i) => `<span>${icon('lock')} 第 ${i + 2} 站</span>`).join('')}</div></div></section><aside class="briefing panel"><span class="eyebrow">BEFORE YOU GO</span><h2>带上好奇心，<br>就可以出发。</h2><div class="brief-item">${icon('pin')}<div><strong>起点跟随主题选择</strong><p>路线从首个探索点开始，未包含你前往起点和返程的交通。</p></div></div><div class="brief-item">${icon('history')}<div><strong>从城市的公共空间发现</strong><p>谜题以街道和建筑外观为线索，无需购票入内。现场开放情况以实际为准。</p></div></div><div class="brief-item">${icon('hint')}<div><strong>按照自己的节奏探索</strong><p>没有倒计时。可以查看提示、揭晓答案，也可以保存进度稍后继续。</p></div></div><p class="small-note">距离与时长为估算，未接入实时路况或地铁时刻。${e(route.generationNotice || '')}</p><button class="button primary full-width" data-action="start">开启这段旅程 ${icon('arrow')}</button></aside></div>`;
}

function progressStrip(game) {
  return `<div class="progress-strip" aria-label="探索进度">${game.route.stops.map((stop, i) => `<div class="progress-stop ${i < game.index || game.solved.some((entry) => entry.id === stop.id) ? 'done' : ''} ${i === game.index ? 'current' : ''}"><span>${i < game.index ? icon('check') : i === game.index ? String(i + 1).padStart(2, '0') : icon('lock')}</span><small>${i <= game.index ? e(stop.name) : '待解锁'}</small></div>`).join('')}<div class="progress-stop ${game.index === game.route.stops.length ? 'current' : ''}"><span>${icon('flag')}</span><small>终局</small></div></div>`;
}

function notebook(game) {
  return `<aside class="notebook panel"><div class="notebook-heading"><span class="eyebrow">FIELD NOTES</span>${icon('book')}</div><h2>我的线索手记</h2><p>每解开一站，收藏一枚城市字卡。<br>它们会在终局派上用场。</p><div class="clue-collection">${game.route.stops.map((stop, i) => {
    const found = game.solved.find((entry) => entry.id === stop.id);
    return `<div class="clue-card ${found ? 'collected' : ''}"><span class="clue-order">${String(i + 1).padStart(2, '0')}</span><strong>${found ? e(found.clue.symbol) : icon('lock')}</strong><span>${found ? e(found.clue.label) : '等待发现'}</span></div>`;
  }).join('')}</div><div class="notebook-tip">${icon('hint')}<span>不必记住冷门知识。<br>答案就在你能看见的地方。</span></div><span class="save-status">${icon('check')} ${warning ? '本页已保留进度' : '探索进度已保存在此浏览器'}</span></aside>`;
}

function hintPanel(game, stop, finale = false) {
  const count = finale ? game.finaleHints : game.hintCounts[stop.id] || 0;
  const hints = finale ? game.route.finale.hints : stop.hints;
  const solution = finale ? game.route.finale.answer || game.route.finale.answers[0] : stop.answers[0];
  const explanation = finale ? game.route.finale.explanation : stop.explanation;
  return `<div class="hint-panel"><div class="hint-top"><span>${icon('hint')} 给我一点灵感</span><button class="text-link" data-action="hint" ${count >= 4 ? 'disabled' : ''}>${count >= 4 ? '答案已揭晓' : count === 3 ? '揭晓答案与原理' : `查看提示 ${count + 1} / 3`} ${count >= 4 ? icon('check') : icon('arrow')}</button></div>${count ? `<ol class="hint-list">${hints.slice(0, Math.min(count, 3)).map((text) => `<li>${e(text)}</li>`).join('')}</ol>` : '<p>先观察，再推理。需要时，提示会一步步带你接近答案。</p>'}${count >= 4 ? `<div class="solution"><strong>答案：${e(solution)}</strong><p>${e(explanation)}</p></div>` : ''}</div>`;
}

function play() {
  const game = progress.active;
  if (!game) return home();
  if (game.completedAt) return result(game);
  const route = game.route;
  const finale = game.index === route.stops.length;
  const stop = route.stops[game.index];
  const solved = stop && game.solved.some((entry) => entry.id === stop.id);
  return `<div class="play-title"><div><span class="eyebrow">${e(route.themeName)} / ${finale ? 'THE FINAL CHAPTER' : `CHAPTER ${String(game.index + 1).padStart(2, '0')}`}</span><h1 id="page-title" tabindex="-1">${e(route.title)}</h1></div><span class="chapter-count">${game.solved.length}<small> / ${route.stops.length} 站已解开</small></span></div>${progressStrip(game)}<div class="play-grid"><div class="play-main">${finale ? `<section class="panel finale-panel"><div class="finale-decoration">${icon('spark')}</div><span class="eyebrow">ALL CLUES LEAD HERE</span><h2>城市的最后一句话。</h2><p>所有线索都已在你的手记里。把沿途拾起的碎片，拼成这座城市写给你的回信。</p><div class="finale-letters">${game.solved.map((entry) => `<span>${e(entry.clue.symbol)}</span>`).join('')}</div><div class="question-block"><span class="eyebrow">终局谜题</span><h3>${e(route.finale.question)}</h3></div>${answerForm(true)}${hintPanel(game, null, true)}</section>` : `<section class="panel stop-panel"><div class="stop-title-row"><div><span class="eyebrow">DESTINATION ${String(game.index + 1).padStart(2, '0')}</span><h2>${e(stop.name)}</h2><p>${icon('pin')} ${e(stop.address)}</p></div><a class="button secondary map-button" href="https://uri.amap.com/search?keyword=${encodeURIComponent(`${stop.name} ${stop.address}`)}&city=${encodeURIComponent('上海')}" target="_blank" rel="noopener noreferrer">查看地图 ${icon('arrow')}</a></div>${routeVisual(route, game.index)}<div class="story-block"><span class="eyebrow">城市档案</span><p>${e(stop.description)}</p><span class="story-label">${icon('book')} 剧情片段 · 虚构故事</span><p class="story-text">${e(stop.story)}</p></div>${!game.arrived ? `<div class="arrival-prompt"><div>${icon('pin')}<p><strong>先走进这一站，再读它的秘密。</strong><span>抵达后开启谜题；远程体验也可手动确认。</span></p></div><button class="button primary" data-action="arrive">我已到达，开启谜题 ${icon('arrow')}</button></div>` : solved ? `<div class="solved-panel" role="status"><div class="solved-heading"><span>${icon('check')}</span><div><small>线索已收集</small><h3>你读懂了这一站。</h3></div><span class="earned-clue">${e(stop.clue.symbol)}</span></div><p>${e(stop.explanation)}</p><div class="clue-description">${e(stop.clue.description)}</div><button class="button primary" data-action="next">${game.index === route.stops.length - 1 ? '所有线索就位，开启终局' : '解锁下一站'} ${icon('arrow')}</button></div>` : `<div class="puzzle-body"><div class="question-block"><span class="eyebrow">${icon('compass')} 观察挑战</span><h3>${e(stop.question)}</h3></div>${answerForm(false)}${hintPanel(game, stop)}</div>`}</section>`}</div>${notebook(game)}</div>`;
}

function answerForm(finale) {
  return `<form id="answer-form" class="answer-form" data-finale="${finale}"><label for="answer-input">${finale ? '写下城市的回信' : '你的发现'}</label><div class="answer-input-row"><input id="answer-input" name="answer" maxlength="120" autocomplete="off" placeholder="${finale ? '按探索顺序拼出字卡上的文字' : '输入你观察到的答案'}" required aria-describedby="answer-feedback"/><button class="button primary" type="submit">${finale ? '解开终局' : '验证答案'} ${icon('arrow')}</button></div><p id="answer-feedback" class="form-feedback ${feedback?.type || ''}" role="status">${e(feedback?.message || '支持常见同义表达，不用担心空格或标点。')}</p></form>`;
}

function result(game) {
  const route = game.route;
  const assisted = game.solved.filter((entry) => entry.assisted).length;
  return `<section class="result-hero"><div><span class="eyebrow">ADVENTURE COMPLETED</span><h1 id="page-title" tabindex="-1">这座城，<br>又与你熟悉了一点。</h1><p>${e(route.finale.ending)}</p><div class="tag-row"><span class="tag">${e(route.themeName)}</span><span class="tag muted">${date(game.completedAt)} 完成</span></div></div><img src="/public/explorer-stamp.svg" alt="CITY EXPLORER 城市探索者纪念章"/></section><section class="panel result-card"><div class="section-heading"><div><span class="eyebrow">YOUR CITY FOOTPRINTS</span><h2>${e(route.title)}</h2></div><span class="completion-label">${icon('check')} 全程已解锁</span></div><div class="result-stats"><div><strong>${route.stops.length}<small> 站</small></strong><span>发现城市线索</span></div><div><strong>${e(route.distanceKm)}<small> km</small></strong><span>规划路线距离</span></div><div><strong>${game.solved.length - assisted}<small> 题</small></strong><span>独立解开谜题</span></div><div><strong>${game.attempts}<small> 次</small></strong><span>答案尝试</span></div></div><div class="unlocked-route">${route.stops.map((stop, i) => `<div><span class="stop-index">${String(i + 1).padStart(2, '0')}</span><div><strong>${e(stop.name)}</strong><p>${e(stop.description)}</p></div><span class="unlocked-letter">${e(stop.clue.symbol)}</span></div>`).join('')}</div><p class="small-note">记录保存在当前浏览器；路线距离为估算，并非 GPS 实际步行里程。未接入优惠券或交易服务。</p><div class="result-actions"><button class="button secondary" data-action="export">${icon('export')} 下载探索记录</button><button class="button primary" data-nav="home">开启下一段故事 ${icon('arrow')}</button></div></section>`;
}

function records() {
  const history = progress.history;
  const totalStops = history.reduce((sum, game) => sum + game.solved.length, 0);
  const km = history.reduce((sum, game) => sum + game.route.distanceKm, 0).toFixed(1);
  return `<div class="page-heading"><span class="eyebrow">MY CITY JOURNAL</span><h1 id="page-title" tabindex="-1">每一步，都有迹可循。</h1><p>这里收藏着你与上海的每一次相遇。</p></div><div class="journal-stats"><div>${icon('book')}<strong>${history.length}</strong><span>已完成旅程</span></div><div>${icon('pin')}<strong>${totalStops}</strong><span>累计解开站点</span></div><div>${icon('route')}<strong>${km}<small> km</small></strong><span>已完成路线估算距离</span></div></div>${history.length ? `<div class="records-list">${history.map((game) => `<article class="panel record-card"><span class="record-icon">${icon(game.route.themeId)}</span><div class="record-info"><span class="eyebrow">${e(game.route.themeName)} · ${date(game.completedAt)}</span><h2>${e(game.route.title)}</h2><p>${game.route.stops.length} 站探索 · 约 ${e(game.route.distanceKm)} km · ${e(transportLabel(game.route.transport))}</p></div><button class="button secondary" data-record="${e(game.route.id)}">翻开旅程 ${icon('arrow')}</button></article>`).join('')}</div>` : `<div class="panel empty-state"><span>${icon('book')}</span><h2>你的城市手记，等待第一篇。</h2><p>完成一次探索，沿途的线索和足迹就会收藏在这里。</p><button class="button primary" data-nav="home">去发现一个故事 ${icon('arrow')}</button></div>`}<p class="small-note">最多保留最近 50 段旅程。数据仅保存在当前浏览器，清除浏览器数据会删除记录；可在通关后下载留存。</p>`;
}

function guide() {
  return `<div class="page-heading"><span class="eyebrow">THE EXPLORER’S HANDBOOK</span><h1 id="page-title" tabindex="-1">只需好奇，不必无所不知。</h1><p>把脚步放慢一点，城市会给你线索。</p></div><div class="guide-grid">${[
    ['01', 'compass', '选一个你感兴趣的主题', '历史人文、金融都市、红色足迹或城市烟火。设定时长与交通方式，系统会推荐适合的探索起点。'],
    ['02', 'pin', '前往唯一已知的下一站', '路线不会一次性剧透。通过“查看地图”前往当前地点，确认到达后开启谜题。到达由你手动确认，不采集定位。'],
    ['03', 'hint', '观察、解谜，收集字卡', '题目基于地标的外观和标识。答错可以重试，三级提示之后还可以揭晓答案与设计原理。无需购票进入建筑。'],
    ['04', 'flag', '拼起城市写给你的回信', '解开所有站点后，用沿途字卡完成终局。你的探索记录会自动保存，也可以下载一份留作纪念。'],
  ].map(([n, symbol, title, copy]) => `<article class="panel guide-card"><div><span class="step-number">${n}</span>${icon(symbol)}</div><h2>${title}</h2><p>${copy}</p></article>`).join('')}</div><section class="guide-notes panel"><h2>关于这次体验</h2><p>当前提供上海的精选路线和观察题。配置模型后，AI 会从候选点位中选择起点并创作剧情；地标信息、题目与答案仍使用经过整理的内容。未配置时使用主题推荐，页面会注明模式。</p><p>街区路线距离和时间为估算，未接入实时导航、开放状态或交通数据。出发前请通过地图核实；路上在安全位置停下观察，现场变化时可用提示完成体验。</p><p>暂未接入携程 POI 接口、账号、组队或消费券。你可以先在电脑上用提示走完演示，再到城市里亲自发现。</p><button class="button primary" data-nav="home">准备好了，出发 ${icon('arrow')}</button></section>`;
}

function render() {
  const content = screen === 'overview' ? overview() : screen === 'play' ? play() : screen === 'records' ? records() : screen === 'record' && viewingRecord ? result(viewingRecord) : screen === 'guide' ? guide() : home();
  app.innerHTML = shell(content);
  document.title = `${screen === 'play' && progress.active ? progress.active.route.title : '把城市读成一个故事'} · 城境探谜`;
  if (dialog) document.querySelector('[data-action="cancel-new"]')?.focus();
}

async function generate() {
  if (busy) return;
  busy = true; feedback = null; render();
  announce(config.aiEnabled ? '正在选择探索起点与编排剧情。' : '正在根据主题规划精选路线。');
  try {
    const response = await fetch('/api/routes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(preferences), signal: AbortSignal.timeout(16000) });
    if (!response.ok) throw new Error(`路线服务返回 ${response.status}`);
    pendingRoute = await response.json();
  } catch (error) {
    console.warn('[MetroPuzzle] 在线路线服务不可用，使用本地精选路线：', error.message);
    try {
      pendingRoute = planRoute(preferences);
      pendingRoute.generationNotice = '在线路线服务暂不可用，已为你提供本地精选路线。';
    } catch (planningError) {
      feedback = { type: 'error', message: `暂时无法规划路线：${planningError.message}` };
      busy = false; render(); return;
    }
  }
  busy = false;
  if (screen === 'home') go('overview');
  else render();
  announce('探索路线已准备好。');
}

function start() {
  if (!pendingRoute) return;
  updateGame(createGame(pendingRoute)); dialog = false; go('play');
  announce('旅程已开始，请前往第一站。');
}

function exportRecord() {
  const game = viewingRecord || progress.active;
  if (!game?.completedAt) return;
  const text = [`城境探谜 · ${game.route.title}`, `主题：${game.route.themeName}`, `完成时间：${new Date(game.completedAt).toLocaleString('zh-CN')}`, `规划距离：约 ${game.route.distanceKm} km（非 GPS 里程）`, '', ...game.route.stops.map((stop, i) => `${i + 1}. ${stop.name}\n${stop.description}\n收集字卡：${stop.clue.symbol}`), '', game.route.finale.ending].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = `城境探谜-${game.route.title}.txt`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('探索记录已准备下载。');
}

app.addEventListener('change', (event) => {
  if (!event.target.closest('#planner')) return;
  const { name, value } = event.target;
  if (['themeId', 'duration', 'transport', 'interest'].includes(name)) preferences[name] = value;
  if (name === 'themeId') document.querySelectorAll('.theme-card').forEach((card) => card.classList.toggle('chosen', card.querySelector('input').checked));
});
app.addEventListener('input', (event) => {
  if (event.target.name === 'interest') preferences.interest = event.target.value;
});
app.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'planner') { generate(); return; }
  if (event.target.id !== 'answer-form' || !progress.active) return;
  if (syncProgress()) return;
  syncMessage = '';
  const value = new FormData(event.target).get('answer');
  const outcome = event.target.dataset.finale === 'true' ? solveFinale(progress.active, value) : answer(progress.active, value);
  updateGame(outcome.game);
  feedback = { type: outcome.correct ? 'success' : 'error', message: outcome.message };
  if (outcome.game.completedAt) {
    progress.history = [outcome.game, ...progress.history.filter((game) => game.route.id !== outcome.game.route.id)].slice(0, 50);
    persist();
  }
  render(); announce(outcome.message);
  if (!outcome.correct) {
    const input = document.querySelector('#answer-input'); input.value = value; input.focus(); input.select();
  } else if (outcome.game.completedAt) window.scrollTo({ top: 0, behavior: 'smooth' });
});
app.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-nav]');
  if (nav) { event.preventDefault(); go(nav.dataset.nav); return; }
  const record = event.target.closest('[data-record]');
  if (record) { viewingRecord = progress.history.find((game) => game.route.id === record.dataset.record); screen = 'record'; render(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (['start', 'confirm-new', 'arrive', 'hint', 'next'].includes(action) && syncProgress()) return;
  syncMessage = '';
  if (action === 'start') {
    if (progress.active && !progress.active.completedAt) { dialog = true; render(); }
    else start();
  } else if (action === 'cancel-new') { dialog = false; go('play'); }
  else if (action === 'confirm-new') start();
  else if (action === 'arrive') { updateGame(arrive(progress.active)); feedback = null; render(); announce('观察挑战已开启。'); document.querySelector('#answer-input')?.focus({ preventScroll: true }); }
  else if (action === 'hint') {
    const draft = document.querySelector('#answer-input')?.value;
    updateGame(hint(progress.active)); render();
    if (draft) document.querySelector('#answer-input').value = draft;
    announce('新的提示已展开。');
    document.querySelector('[data-action="hint"]')?.focus({ preventScroll: true });
  } else if (action === 'next') { updateGame(advance(progress.active)); feedback = null; render(); window.scrollTo({ top: 0, behavior: 'instant' }); document.querySelector('#page-title')?.focus({ preventScroll: true }); }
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

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY || event.key === null) syncProgress();
});

render();
fetch('/api/config', { signal: AbortSignal.timeout(3000) }).then((response) => {
  if (!response.ok) throw new Error('配置接口不可用');
  return response.json();
}).then((data) => {
  config = { aiEnabled: data.aiEnabled === true };
  if (screen === 'home' && !busy && !document.querySelector('#planner')?.contains(document.activeElement)) render();
}).catch((error) => console.info('[MetroPuzzle] 使用本地精选路线模式：', error.message));
