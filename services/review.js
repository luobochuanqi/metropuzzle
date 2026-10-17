import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync, openSync, closeSync, unlinkSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { groundAdventure } from '../agent/grounding.js';
import { validateAdventure } from '../agent/validate.js';

const copy = (value) => structuredClone(value);
const hash = (value) => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const required = (value, label, max = 1000) => { if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label}须为非空文本（最多 ${max} 字）`); return value.trim(); };
const allowedPatterns = new Set(['observe', 'text_complete', 'quiz', 'gamified', 'assemble', 'photo_replicate']);
const fieldKeys = ['exists', 'public', 'findable_5min', 'unique_answer', 'hint_graduated'];
const stamp = () => new Date().toISOString();
const isDate = (date) => typeof date === 'string' && Number.isFinite(Date.parse(date)) && Date.parse(date) <= Date.now();
export const HUMAN_STATEMENT = '我本人已完成所记录的现场检查与检索，并确认所附材料真实';
export const DATA_STATEMENT = '我已核对该文件来自真实会话导出，不含演示、补写或虚构完赛记录';

export function evidenceReceipt(path) {
  const absolute = resolve(required(path, '证据路径', 2000));
  const stat = statSync(absolute);
  if (!stat.isFile() || stat.size < 1 || stat.size > 20 * 1024 * 1024) throw new Error('证据必须为 1 字节至 20 MiB 的本地文件');
  return { path: absolute, sha256: hash(readFileSync(absolute)), size: stat.size, recordedAt: stamp() };
}
function evidenceStillExists(receipt) {
  try { return evidenceReceipt(receipt.path).sha256 === receipt.sha256; } catch { return false; }
}
function evaluation(route) { return validateAdventure(groundAdventure(route).route); }
function appendAudit(record, kind, reviewer, details = {}) {
  const previousHash = record.audit.at(-1)?.hash || null;
  const item = { at: stamp(), kind, reviewer, revision: record.revision, previousHash, ...details };
  record.audit.push({ ...item, hash: hash(item) });
}
function snapshot(record, reason) {
  record.snapshots.push({ revision: record.revision, state: record.lifecycle, at: stamp(), reason, routeHash: hash(record.route), route: copy(record.route) });
}
export function createReview(route, reviewer) {
  reviewer = required(reviewer, '审核者', 100);
  if (!route || typeof route !== 'object' || !Array.isArray(route.stops)) throw new Error('须提供活动 JSON');
  const record = { reviewId: randomUUID(), adventureId: required(route.id, '活动 ID', 200), revision: 1, lifecycle: 'generated', priority: 'P0', reviewer, route: copy(route), verdict: evaluation(route), observations: {}, decisions: [], corrections: [], audit: [], snapshots: [], approvedRevision: null, certification: 'not-reviewed', productionApproved: false };
  appendAudit(record, 'created', reviewer, { routeHash: hash(route) });
  snapshot(record, 'initial');
  return record;
}

function recordObservation(record, action, reviewer) {
  const stop = record.route.stops.find((item) => item.id === action.stopId);
  if (!stop) throw new Error('现场记录必须对应现有地点');
  if (action.statement !== HUMAN_STATEMENT || !isDate(action.visitedAt)) throw new Error('现场核验需要审核者本人确认和不晚于当前的核验时间');
  const checks = action.checks;
  if (!checks || fieldKeys.some((key) => typeof checks[key] !== 'boolean')) throw new Error('现场存在、公共可达、5 分钟内找到、唯一答案和提示递进须逐项填写');
  const searches = action.searches;
  if (!Array.isArray(searches) || !['小红书', '大众点评', '街景'].every((channel) => searches.some((item) => item.channel === channel && typeof item.searchable === 'boolean' && required(item.query, '检索词', 200)))) throw new Error('须记录小红书、大众点评、街景三个检索渠道');
  if (!Array.isArray(action.evidencePaths) || action.evidencePaths.length < 1 || action.evidencePaths.length > 10) throw new Error('须附至少一份现场/检索证据文件，最多 10 份');
  record.observations[stop.id] = { stopId: stop.id, reviewer, visitedAt: new Date(action.visitedAt).toISOString(), statement: action.statement, checks: copy(checks), searches: searches.map(({ channel, searchable, query }) => ({ channel, searchable, query: required(query, '检索词', 200) })), evidence: action.evidencePaths.map(evidenceReceipt), revision: record.revision, note: required(action.note, '核验说明') };
}
export function reviewCoverage(record, { verifyFiles = true } = {}) {
  const results = record.route.stops.map((stop) => {
    const item = record.observations[stop.id];
    const recorded = Boolean(item && item.revision === record.revision && item.statement === HUMAN_STATEMENT && (!verifyFiles || item.evidence.every(evidenceStillExists)));
    const safe = recorded && fieldKeys.every((key) => item.checks[key] === true);
    return { stopId: stop.id, recorded, safe, antiCloud: safe && item.searches.every((search) => search.searchable === false) };
  });
  return { results, complete: results.length > 0 && results.every((item) => item.recorded), safe: results.length > 0 && results.every((item) => item.safe), antiCloudRatio: results.length ? results.filter((item) => item.antiCloud).length / results.length : null };
}

export function applyReviewAction(input, action, reviewer) {
  const record = copy(input);
  reviewer = required(reviewer, '审核者', 100);
  if (!action || typeof action !== 'object') throw new Error('须提供审核动作');
  const kind = action.kind;
  const editable = ['edit_clue', 'edit_answer', 'swap_pattern', 'replace_poi'].includes(kind);
  if (editable) {
    const note = required(action.note, '改题理由');
    const index = record.route.stops.findIndex((item) => item.id === action.stopId);
    if (index < 0) throw new Error('地点不存在');
    const stop = record.route.stops[index];
    const before = copy(stop);
    snapshot(record, `before-${kind}`);
    if (kind === 'edit_clue') {
      const text = required(action.newText, '新题面', 1000);
      stop.question = text; stop.task = { ...stop.task, prompt: text };
      if (action.hints !== undefined) {
        if (!Array.isArray(action.hints) || action.hints.length !== 3) throw new Error('提示须恰好三条');
        stop.hints = action.hints.map((hint) => required(hint, '提示', 500));
      }
    } else if (kind === 'edit_answer') {
      const canonical = required(action.canonical, '标准答案', 200);
      const accepted = action.accepted === undefined ? [] : action.accepted;
      if (!Array.isArray(accepted) || accepted.length > 20) throw new Error('同义答案最多 20 项');
      stop.answers = [...new Set([canonical, ...accepted.map((value) => required(value, '同义答案', 200))])];
      stop.task = { ...stop.task, answerSpec: { ...stop.task?.answerSpec, answers: [...stop.answers] } };
      if (stop.task.alternative?.answers) stop.task.alternative.answers = [...stop.answers];
    } else if (kind === 'swap_pattern') {
      if (!allowedPatterns.has(action.patternId)) throw new Error('任务模式不在固定景观单人白名单中');
      stop.task = { ...stop.task, mode: action.patternId };
      if (action.newText) { stop.question = required(action.newText, '新题面'); stop.task.prompt = stop.question; }
      if (action.alternative !== undefined) stop.task.alternative = copy(action.alternative);
    } else {
      if (stop.requiresFinale) throw new Error('终点替换影响终局文字与线索，应以完整新活动重新创建审核');
      const replacement = action.replacement;
      if (!replacement || typeof replacement !== 'object' || !replacement.name || !replacement.features?.length || !replacement.provenance?.length || !replacement.task || !replacement.clue) throw new Error('替换地点须包含名称、固定事实、来源、任务和重新设计的字卡');
      record.route.stops[index] = { ...copy(replacement), id: stop.id, initiallyVisible: stop.initiallyVisible, unlockRequires: copy(stop.unlockRequires), unlockRule: stop.unlockRule ? copy(stop.unlockRule) : undefined, requiresFinale: false, points: stop.points };
    }
    record.revision += 1;
    record.approvedRevision = null; record.certification = 'not-reviewed'; record.lifecycle = 'generated';
    record.corrections.push({ kind, stopId: action.stopId, revision: record.revision, reviewer, note, before, after: copy(record.route.stops[index]), approved: false });
    appendAudit(record, kind, reviewer, { stopId: action.stopId, note, routeHash: hash(record.route) });
  } else if (kind === 'record_evidence') {
    recordObservation(record, action, reviewer);
    record.approvedRevision = null; record.certification = 'not-reviewed';
    appendAudit(record, kind, reviewer, { stopId: action.stopId, evidenceHashes: record.observations[action.stopId].evidence.map((item) => item.sha256) });
  } else if (kind === 'accept') {
    record.verdict = evaluation(record.route);
    const coverage = reviewCoverage(record);
    if (!record.verdict.playable || !coverage.safe) throw new Error('接受前须修复硬性失败，并完成当前版本全部地点的真实人工核验材料');
    const note = required(action.note, '审核结论');
    record.approvedRevision = record.revision; record.certification = 'human-recorded';
    record.corrections.forEach((item) => { item.approved = hash(item.after) === hash(record.route.stops.find((stop) => stop.id === item.stopId) || null); item.approvedAtRevision = item.approved ? record.revision : null; });
    record.decisions.push({ kind, reviewer, note, revision: record.revision, at: stamp() });
    appendAudit(record, kind, reviewer, { note });
  } else if (kind === 'waive') {
    const note = required(action.note, '豁免理由');
    const check = record.verdict.checks.find((item) => item.ruleId === action.ruleId && item.targetId === action.stopId);
    if (!check || check.status === 'pass' || check.ruleId !== 'task.hints') throw new Error('安全、现场、来源、路网与检索未知项不可豁免；仅可记录提示体验项的人工例外');
    record.decisions.push({ kind, reviewer, note, ruleId: check.ruleId, stopId: check.targetId, revision: record.revision, at: stamp() });
    appendAudit(record, kind, reviewer, { note, ruleId: check.ruleId, stopId: check.targetId });
  } else if (kind === 'reject') {
    const note = required(action.note, '驳回理由');
    record.approvedRevision = null; record.certification = 'rejected';
    record.decisions.push({ kind, reviewer, note, revision: record.revision, at: stamp() });
    appendAudit(record, kind, reviewer, { note });
  } else if (kind === 'rerun') {
    // 此入口只重跑确定性校验，不假称调用 AI 或完成现场访问。
    appendAudit(record, kind, reviewer, { stage: 'deterministic-validation' });
  } else throw new Error('不支持的审核动作');
  record.verdict = evaluation(record.route);
  record.priority = record.verdict.checks.some((item) => item.status !== 'pass') ? 'P0' : 'P2';
  return record;
}

export function lifecycleMetrics(record, data, now = Date.now()) {
  if (!data || data.statement !== DATA_STATEMENT || typeof data.reviewer !== 'string' || !data.reviewer.trim() || !Array.isArray(data.sessions)) throw new Error('晋级须提供真实会话原始记录及导出来源的人工确认');
  const seen = new Set(); const players = new Set();
  const sessions = data.sessions.filter((item) => {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id) || typeof item.explorerId !== 'string' || !item.explorerId || players.has(item.explorerId) || item.adventureId !== record.adventureId || item.routeHash !== hash(record.route) || item.mode !== 'onsite' || item.integrity !== 'clean' || !isDate(item.finishedAt) || !Number.isInteger(item.hintsUsed) || item.hintsUsed < 0) return false;
    seen.add(item.id); players.add(item.explorerId); return true;
  });
  let numerator = 0; let denominator = 0;
  for (const item of sessions) if (Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5) {
    const hintsAvg = item.hintsUsed / record.route.stops.length;
    const ageDays = Math.max(0, (now - Date.parse(item.finishedAt)) / 86400000);
    const weight = (1 / (1 + 0.4 * hintsAvg)) * 2 ** (-ageDays / 30);
    numerator += item.rating * weight; denominator += weight;
  }
  const coverage = reviewCoverage(record);
  const metrics = { completedCount: sessions.length, ratedCount: sessions.filter((item) => Number.isInteger(item.rating) && item.rating >= 1 && item.rating <= 5).length, weightedRating: denominator ? numerator / denominator : null, zeroHintRatio: sessions.length ? sessions.filter((item) => item.hintsUsed === 0).length / sessions.length : null, antiCloudRatio: coverage.complete ? coverage.antiCloudRatio : null, evidenceComplete: coverage.safe };
  return { ...metrics, eligible: metrics.completedCount >= 30 && metrics.weightedRating >= 4.2 && metrics.zeroHintRatio >= 0.15 && metrics.antiCloudRatio >= 0.8 && coverage.safe };
}
export function transitionLifecycle(input, target, reviewer, { note, data, dataPath } = {}) {
  const record = copy(input); reviewer = required(reviewer, '操作人', 100); note = required(note, '状态变更理由');
  const allowed = { generated: ['archived', 'deprecated'], archived: ['official', 'deprecated'], official: ['archived', 'deprecated'], deprecated: [] };
  if (!allowed[record.lifecycle]?.includes(target)) throw new Error('不允许该生命周期转换');
  let metrics = null; let dataReceipt = null;
  if (record.lifecycle === 'generated' && target === 'archived') {
    if (!dataPath) throw new Error('晋级须保留原始会话导出文件');
    dataReceipt = evidenceReceipt(dataPath);
    const disk = JSON.parse(readFileSync(dataReceipt.path, 'utf8'));
    if (hash(disk) !== hash(data)) throw new Error('统计数据必须与所附原始导出文件一致');
    metrics = lifecycleMetrics(record, data);
    if (!metrics.eligible) throw new Error('当前真实完赛、加权评分、零提示比例或人工反检索记录尚未达到晋级门槛');
  }
  if (target === 'official' && (record.approvedRevision !== record.revision || !reviewCoverage(record).safe || reviewCoverage(record).antiCloudRatio < 0.8 || record.certification !== 'human-recorded')) throw new Error('官方候选须通过当前版本人工审核');
  snapshot(record, `before-${record.lifecycle}-to-${target}`);
  const from = record.lifecycle; record.lifecycle = target;
  appendAudit(record, target === 'deprecated' || from === 'official' ? 'adventure.demoted' : 'adventure.promoted', reviewer, { from, to: target, note, metrics, dataReceipt });
  return record;
}

export function exportReviewHtml(record) {
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const cards = record.route.stops.map((stop) => {
    const coords = stop.coordinates;
    const map = Number.isFinite(coords?.lat) && Number.isFinite(coords?.lng) ? `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=18/${coords.lat}/${coords.lng}` : null;
    const sources = (stop.provenance || []).filter((item) => { try { return ['http:', 'https:'].includes(new URL(item.url).protocol); } catch { return false; } });
    return `<article><header><h2>${esc(stop.name)}</h2><p>${esc(stop.id)} · ${stop.initiallyVisible ? '公开地点' : '隐藏地点'} ${map ? `· <a href="${esc(map)}" target="_blank" rel="noreferrer">打开地图</a>` : ''}</p></header><div class="columns"><section><h3>固定事实与观察位置</h3>${(stop.features || []).map((item) => `<p><b>${esc(item.value)}</b><br>${esc(item.onSiteLocator)}<br><small>${esc(item.reviewStatus)}</small></p>`).join('')}<h3>资料来源</h3>${sources.map((item) => `<p><a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.title || item.url)}</a></p>`).join('')}<p>现场图片及检索材料：${(record.observations[stop.id]?.evidence || []).map((item) => `<code>${esc(item.path)}</code> SHA256 ${esc(item.sha256)}`).join('<br>') || '尚未记录。请人工核验后提供本地文件。'}</p></section><section><h3>题面与答案</h3><p>${esc(stop.question)}</p><p><b>答案：</b>${esc((stop.answers || []).join(' / '))}</p><ol>${(stop.hints || []).map((hint) => `<li>${esc(hint)}</li>`).join('')}</ol><p>字卡：${esc(stop.clue?.symbol)}</p><h3>人工检查</h3><p>存在且公共可达 · 5 分钟定位 · 唯一答案 · 三渠道检索 · 提示递进</p><pre>${esc(JSON.stringify(record.observations[stop.id]?.checks || { status: '未核验' }, null, 2))}</pre></section></div></article>`;
  }).join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>本地策划审核 · ${esc(record.route.title)}</title><style>body{margin:0;padding:32px;background:#f5f4ef;color:#20352e;font:16px/1.7 system-ui}main{max-width:1100px;margin:auto}article{background:white;padding:24px;margin:24px 0;border:1px solid #d8ded5;border-radius:12px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:32px}a{color:#1767a8}small,code{overflow-wrap:anywhere}pre{white-space:pre-wrap}h1,h2,h3{line-height:1.3}@media(max-width:700px){body{padding:16px}.columns{grid-template-columns:1fr}}</style><main><h1>${esc(record.route.title)} · 策划审核</h1><p>本地审核材料，含隐藏地点与答案，不能作为玩家分享页。</p><p>审核 ${esc(record.reviewId)} · 版本 ${record.revision} · 状态 ${esc(record.lifecycle)} · 结论 ${esc(record.certification)}</p><p>程序检查不能替代本人到场；本工具不会发布或修改线上玩家进度。</p><p>内容 SHA256：<code>${hash(record.route)}</code></p>${cards}<h2>校验报告</h2><pre>${esc(JSON.stringify(record.verdict, null, 2))}</pre></main></html>`;
}

export function verifyReviewAudit(record) {
  let previousHash = null;
  for (const entry of record.audit || []) {
    const { hash: recordedHash, ...payload } = entry;
    if (entry.previousHash !== previousHash || hash(payload) !== recordedHash) throw new Error('审核审计链不一致，请恢复原始账本后再操作');
    previousHash = recordedHash;
  }
  const latestContent = record.audit?.findLast((entry) => entry.routeHash);
  if (!latestContent || latestContent.routeHash !== hash(record.route)) throw new Error('活动内容与审核版本不一致');
  if ((record.snapshots || []).some((item) => item.routeHash !== hash(item.route))) throw new Error('历史快照内容已改变');
  return true;
}

export function createReviewStore(path = '.local/review.json') {
  const file = resolve(path); mkdirSync(dirname(file), { recursive: true });
  const read = () => { try { const raw = readFileSync(file, 'utf8'); if (raw.length > 50 * 1024 * 1024) throw new Error('审核账本过大'); const db = JSON.parse(raw); if (db.version !== 1 || !db.reviews) throw new Error('审核账本格式错误'); Object.values(db.reviews).forEach(verifyReviewAudit); return db; } catch (error) { if (error.code === 'ENOENT') return { version: 1, reviews: {} }; throw error; } };
  return {
    list() { return Object.values(read().reviews).map(({ reviewId, adventureId, revision, lifecycle, certification, priority }) => ({ reviewId, adventureId, revision, lifecycle, certification, priority })); },
    get(id) { const entries = read().reviews; const found = Object.hasOwn(entries, id) ? entries[id] : null; if (!found) throw new Error('审核记录不存在'); return copy(found); },
    save(record, expectedAuditHash) {
      let lock;
      try { lock = openSync(`${file}.lock`, 'wx', 0o600); } catch { throw new Error('审核账本正被其他进程写入，请稍后重试'); }
      try {
        const db = read(); verifyReviewAudit(record); const previous = db.reviews[record.reviewId];
        if (previous && previous.audit.at(-1)?.hash !== expectedAuditHash) throw new Error('审核记录已改变，请重新读取后再操作');
        db.reviews[record.reviewId] = copy(record);
        const temporary = `${file}.${randomUUID()}.tmp`;
        writeFileSync(temporary, JSON.stringify(db, null, 2), { mode: 0o600 }); renameSync(temporary, file);
      } finally { closeSync(lock); unlinkSync(`${file}.lock`); }
      return copy(record);
    },
  };
}
