import { createHash, randomUUID } from 'node:crypto';
import { THEMES } from '../src/data.js';
import { getCatalog } from '../src/catalog.js';
import { ADVENTURE_CONTENT_VERSION } from '../src/adventure.js';
import { addAiNarrative, getAiConfig, validateNarrative, AI_TIMEOUT_MS } from '../src/ai.js';
import { CONTENT_POLICY_VERSION, groundAdventure } from './grounding.js';
import { validateAdventure } from './validate.js';
import { evaluateAdventure } from './evaluate.js';

export const PIPELINE_VERSION = 'landmark-agent-2';
export const STAGES = [
  ['S1', '理解探索偏好'], ['S2', '选择单人定向赛制'], ['S3', '核对地点与素材来源'],
  ['S4', '检查路线和解锁图'], ['S5', '实例化固定景观任务'], ['S6', '编织独立剧情'], ['S7', '校验并生成报告'],
];
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const defaultPlanner = async (input) => (await import('../src/adventure.js')).planAdventure(input);
const memory = new Map();
const inflight = new Map();
const objectIds = new WeakMap();
let nextObjectId = 1;
const identity = (value) => {
  if (!value || !['object', 'function'].includes(typeof value)) return String(value);
  if (!objectIds.has(value)) objectIds.set(value, nextObjectId++);
  return objectIds.get(value);
};
const defaultCache = {
  get(key) { const hit = memory.get(key); if (hit && hit.expiresAt > Date.now()) return structuredClone(hit.value); memory.delete(key); return null; },
  set(key, value, ttlMs) { if (memory.size >= 100) memory.delete(memory.keys().next().value); memory.set(key, { value: structuredClone(value), expiresAt: Date.now() + ttlMs }); },
};

export function normalizeSpec(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Object.assign(new TypeError('请选择有效探索偏好。'), { code: 'INVALID_PREFERENCES' });
  const themeId = value.themeId || value.theme || 'history';
  const duration = value.duration || 'half';
  const transport = value.transport || 'walk';
  const format = value.format === 'zone_unlock' ? 'region_unlock' : value.format || 'region_unlock';
  const scope = value.scope || 'district';
  if (!THEMES.some((theme) => theme.id === themeId) || !['half', 'full'].includes(duration) || !['walk', 'bike', 'metro'].includes(transport)) throw Object.assign(new RangeError('主题、时长或交通方式不受支持。'), { code: 'INVALID_PREFERENCES' });
  if (typeof (value.interest ?? '') !== 'string' || (value.interest || '').length > 120) throw Object.assign(new TypeError('探索偏好最多 120 字。'), { code: 'INVALID_PREFERENCES' });
  if (value.city && value.city !== '上海') throw Object.assign(new RangeError('当前仅支持上海。'), { code: 'INVALID_PREFERENCES' });
  if (value.groupSize !== undefined && value.groupSize !== 1) throw Object.assign(new RangeError('当前只开放单人探索。'), { code: 'INVALID_PREFERENCES' });
  if (!['region_unlock', 'score_rogaine', 'sequential_chain'].includes(format) || !['district', 'city'].includes(scope)) throw Object.assign(new RangeError('探索形式或范围不受支持。'), { code: 'INVALID_PREFERENCES' });
  return {
    city: '上海', themeId, duration, transport, interest: (value.interest || '').trim(),
    groupSize: 1, format, scope, constraints: { dependencies: ['landmark', 'self'], maxTicketPrice: 0, mandatoryPurchase: false },
  };
}

function cancelled(signal) { signal?.throwIfAborted(); }
async function bounded(work, timeoutMs, signal) {
  cancelled(signal);
  let timer;
  let onAbort;
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('阶段超时'), { code: 'STAGE_TIMEOUT' })), timeoutMs); }),
      new Promise((_, reject) => { onAbort = () => reject(signal.reason || new DOMException('已取消', 'AbortError')); signal?.addEventListener('abort', onAbort, { once: true }); }),
    ]);
  } finally { clearTimeout(timer); if (onAbort) signal?.removeEventListener('abort', onAbort); }
}

function safeNotify(callback, event) {
  try { callback?.(structuredClone(event)); } catch { /* 进度订阅失败不能污染已校验的内容。 */ }
}

export async function generateAdventure(preferences, options = {}) {
  const spec = normalizeSpec(preferences);
  const config = getAiConfig(options.env || process.env);
  const routePlanner = options.routePlanner || defaultPlanner;
  const narrative = options.narrative || addAiNarrative;
  const cache = options.cache === false ? null : options.cache || defaultCache;
  const cacheKey = `adventure:${digest({ spec, version: PIPELINE_VERSION, policy: CONTENT_POLICY_VERSION, contentVersion: [ADVENTURE_CONTENT_VERSION, options.contentVersion || digest(getCatalog())], plannerVersion: digest(String(routePlanner)), ai: config ? digest(config) : null })}`;
  const sharedKey = `${cacheKey}:${identity(cache)}:${identity(routePlanner)}:${identity(narrative)}:${identity(options.groundingProvider)}:${identity(options.fetchImpl)}`;
  const active = inflight.get(sharedKey);
  if (active) {
    active.events.forEach((event) => safeNotify(options.onStage, event));
    if (options.onStage) active.listeners.add(options.onStage);
    try { const result = await bounded(() => active.promise, 70_000, options.signal); return { ...structuredClone(result), report: { ...structuredClone(result.report), shared: true } }; }
    finally { active.listeners.delete(options.onStage); }
  }
  const entry = { listeners: new Set(options.onStage ? [options.onStage] : []), events: [], promise: null };
  const emit = (event) => { entry.events.push(structuredClone(event)); entry.listeners.forEach((listener) => safeNotify(listener, event)); };
  inflight.set(sharedKey, entry);
  entry.promise = execute(spec, { ...options, routePlanner, narrative, cache, cacheKey, config, emit });
  try { return await entry.promise; } finally { inflight.delete(sharedKey); }
}

async function execute(spec, options) {
  const runId = randomUUID();
  const startedAt = performance.now();
  const stages = [];
  const fallbackReasons = [];
  let modelCalls = 0; let tokens = null; let missingTokenUsage = false; let retries = 0; let cacheHits = 0;
  let route; let baseline; let grounding;
  const signal = options.signal;
  const stage = async (index, work, details = {}) => {
    cancelled(signal);
    const [id, name] = STAGES[index];
    const record = { id, name, status: 'running', startedAt: new Date().toISOString(), durationMs: 0, attempts: 1, details };
    stages.push(record); options.emit(record);
    const start = performance.now();
    try {
      const value = await work(record);
      record.status = record.status === 'cached' ? 'cached' : 'complete';
      return value;
    } catch (error) { record.status = 'failed'; throw error; }
    finally { record.durationMs = Math.max(0, Math.round(performance.now() - start)); options.emit(record); }
  };
  await stage(0, () => spec, { city: spec.city, mode: 'rules', groupSize: 1 });
  await stage(1, () => ({ format: spec.format }), { format: spec.format, mode: 'rules', publicStart: true });
  let cached;
  if (options.cache) {
    try { cached = await bounded(() => options.cache.get(options.cacheKey), 1000, signal); }
    catch { cancelled(signal); fallbackReasons.push('缓存读取不可用'); }
  }
  if (cached?.route && cached.expiresAt > Date.now() && cached.version === PIPELINE_VERSION && cached.report?.status !== 'fallback') {
    const validation = validateAdventure(cached.route);
    if (validation.playable) {
      cacheHits = 1; route = structuredClone(cached.route);
      for (const index of [2, 3, 4, 5]) await stage(index, (record) => { record.status = 'cached'; record.details = { source: 'validated-cache', generatedAt: cached.createdAt }; });
      const verdict = await stage(6, () => validateAdventure(route), { mode: 'deterministic', cacheRevalidated: true });
      const report = makeReport(verdict, { cacheHit: true, cachedAt: cached.createdAt, generatedWith: cached.report.mode, grounding: structuredClone(cached.report.grounding || null) });
      route.agentRunId = runId; route.qualitySummary = qualitySummary(report);
      return { route, report };
    }
  }
  await stage(2, async (record) => {
    route = await options.routePlanner(spec);
    let external = { status: 'unconfigured' };
    if (options.groundingProvider) {
      try {
        external = await bounded(() => options.groundingProvider({ spec, candidates: route.stops.map(({ id, name, area }) => ({ id, name, area })), signal }), 8500, signal);
      } catch { cancelled(signal); external = { status: 'error' }; fallbackReasons.push('外部素材不可用，使用资料核对过的地点库'); }
    }
    grounding = groundAdventure(route, external || {}); route = grounding.route;
    record.details = { mode: 'grounded-catalog', ...grounding.summary };
  });
  await stage(3, () => {
    const result = validateAdventure(route);
    if (result.checks.some((check) => check.ruleId.startsWith('schema.') && check.status === 'fail')) throw Object.assign(new Error('路线结构无法通过校验。'), { code: 'INVALID_ROUTE' });
  }, { mode: 'graph-validation', distanceSource: 'estimated', order: 'free-public-points' });
  await stage(4, () => {
    route.stops = route.stops.map((stop) => ({ ...stop, task: { ...stop.task, mode: stop.task?.mode || 'observe', dependencies: stop.task?.dependencies || ['landmark', 'self'], interactionPolicy: 'self-only' } }));
    baseline = structuredClone(route);
  }, { mode: 'grounded-templates', generatedFacts: false });
  await stage(5, async (record) => {
    const attempts = options.config ? Math.min(2, Math.max(1, (options.maxLocalRetries ?? 1) + 1)) : 1;
    const timeoutMs = Number.isFinite(options.aiTimeoutMs) ? Math.min(AI_TIMEOUT_MS, Math.max(1, options.aiTimeoutMs)) : AI_TIMEOUT_MS;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      cancelled(signal); record.attempts = attempt;
      if (attempt > 1) { retries += 1; record.status = 'retrying'; record.details = { mode: 'llm', repair: 'narrative-only' }; options.emit(record); }
      const result = await bounded(() => options.narrative(baseline, { env: options.env || process.env, fetchImpl: options.fetchImpl, timeoutMs, logger: options.logger || console, signal }), timeoutMs + 500, signal)
        .catch((error) => { cancelled(signal); return { ...baseline, narrativeSource: 'curated', generationMeta: { modelCalls: options.config ? 1 : 0, tokens: null, outcome: 'fallback' } }; });
      modelCalls += result.generationMeta?.modelCalls || 0;
      if (Number.isFinite(result.generationMeta?.tokens)) tokens = (tokens || 0) + result.generationMeta.tokens;
      else if (result.generationMeta?.modelCalls) missingTokenUsage = true;
      const gate = validateAdventure(result, { baseline });
      const narrativeShape = result.narrativeSource === 'ai' ? validateNarrative({ startStopId: result.recommendedStartId, title: result.title, intro: result.intro, stories: result.stops.map(({ id, story }) => ({ id, story })) }, baseline) : true;
      if (result.narrativeSource === 'ai' && gate.playable && narrativeShape) { route = result; record.details = { mode: 'llm', validated: true }; break; }
      if (!options.config) { route = result; record.details = { mode: 'curated', modelConfigured: false }; break; }
      if (attempt === attempts) {
        route = { ...baseline, narrativeSource: 'curated', source: 'curated', generationNotice: 'AI 生成未通过校验或暂不可用，已保留固定景观精选任务与剧情。' };
        record.details = { mode: 'curated-fallback', validated: true };
        fallbackReasons.push('AI 叙事失败或违反约束，局部重试后保留精选内容');
      }
    }
  });
  const verdict = await stage(6, () => validateAdventure(route, { baseline }), { mode: 'deterministic', semanticJudge: 'not-run' });
  const report = makeReport(verdict, { grounding: grounding.summary });
  route.agentRunId = runId; route.qualitySummary = qualitySummary(report);
  if (!report.playable) {
    // 保留可审查的失败报告，不把缺证据或硬约束失败的草稿送入玩家流程。
    const error = Object.assign(new Error('候选路线未达到固定景观任务的质量门槛。'), { code: 'QUALITY_REJECTED', report });
    throw error;
  }
  if (options.cache && !(options.config && route.narrativeSource !== 'ai')) {
    const ttlMs = options.config ? 6 * 60 * 60 * 1000 : 30 * 60 * 1000;
    try { await bounded(() => options.cache.set(options.cacheKey, { version: PIPELINE_VERSION, route, report, createdAt: new Date().toISOString(), expiresAt: Date.now() + ttlMs }, ttlMs), 1000, signal); }
    catch { cancelled(signal); report.fallbackReasons.push('本次结果未写入缓存'); }
  }
  return { route, report };

  function makeReport(verdict, extra) {
    return {
      runId, pipelineVersion: PIPELINE_VERSION, policyVersion: CONTENT_POLICY_VERSION,
      mode: route?.narrativeSource === 'ai' ? 'ai-assisted' : 'curated',
      status: !verdict.playable ? 'rejected' : options.config && route?.narrativeSource !== 'ai' ? 'fallback' : verdict.status === 'pass' ? 'ready' : 'needs_review',
      playable: verdict.playable, productionApproved: false,
      stages: structuredClone(stages), checks: verdict.checks,
      metrics: evaluateAdventure(verdict, { durationMs: performance.now() - startedAt, modelCalls, tokens: missingTokenUsage ? null : tokens, retries, cacheHits }),
      fallbackReasons, ...extra,
    };
  }
}

function qualitySummary(report) {
  return { status: report.status, playable: report.playable, productionApproved: false, featureCoverage: report.metrics.featureCoverage, unknownCount: report.metrics.unknownCount, source: report.mode, notice: '资料与规则校验已执行；现场可达、实地核验及反检索能力尚未认证。' };
}
