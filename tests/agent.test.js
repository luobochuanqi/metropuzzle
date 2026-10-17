import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoute } from '../src/engine.js';
import { planAdventure } from '../src/adventure.js';
import { generateAdventure, normalizeSpec } from '../agent/pipeline.js';
import { groundAdventure, normalizeContentNotes, sourceUrl } from '../agent/grounding.js';
import { validateAdventure, answerFormatMatches, walkMinutes } from '../agent/validate.js';
import { validateJudgeResponse } from '../agent/evaluate.js';
import { AI_TIMEOUT_MS } from '../src/ai.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk' };
const aiEnv = { AI_BASE_URL: 'https://test.example/v1', AI_MODEL: 'test-model', AI_API_KEY: 'never-expose-this-secret' };
const logger = { warn() {}, error() {} };
function fixture(input = preferences) {
  const route = planRoute(input);
  route.stops = route.stops.map((stop) => ({
    ...stop,
    features: [{ id: `${stop.id}-fixed`, kind: 'text', value: stop.answers[0], onSiteLocator: stop.address, sourceRefs: [`https://evidence.example/${stop.id}`], reviewStatus: 'research_verified', stability: 'fixed' }],
    provenance: [{ url: `https://evidence.example/${stop.id}`, title: '策划库证据' }],
    task: { mode: 'observe', prompt: stop.question, featureRef: `${stop.id}-fixed`, answerSpec: { type: 'exact', answers: stop.answers }, interaction: 'self_only' },
  }));
  return route;
}
function responseFor(body, changes = {}) {
  const input = JSON.parse(JSON.parse(body).messages[1].content);
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
    startStopId: input.initialVisibleIds[0],
    title: '城市的观察档案',
    intro: '这是一段虚构的城市观察故事。你将从公开地点中自由选择自己的路线，收集属于城市的线索。',
    stories: input.stops.map((stop) => ({ id: stop.id, story: '这是一段虚构的观察故事。一份尚未完成的档案等待着你用亲眼所见补全，先仔细观察眼前的固定景观。' })),
    ...changes,
  }) } }], usage: { total_tokens: 42 } }));
}

test('offline pipeline emits seven real stages and records unknown verification honestly', async () => {
  const events = [];
  let providerCalls = 0;
  const result = await generateAdventure(preferences, { routePlanner: fixture, env: {}, cache: false, onStage: (event) => events.push(event), fetchImpl: () => { providerCalls += 1; } });
  assert.equal(result.report.mode, 'curated');
  assert.equal(result.report.status, 'needs_review');
  assert.equal(result.report.playable, true);
  assert.equal(result.report.productionApproved, false);
  assert.equal(result.report.metrics.modelCalls, 0);
  assert.equal(result.report.metrics.tokens, null);
  assert.equal(result.report.metrics.featureCoverage, 1);
  assert.ok(result.report.metrics.unknownCount > 0);
  assert.equal(providerCalls, 0);
  assert.deepEqual(result.report.stages.map((stage) => stage.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
  assert.equal(events.filter((event) => event.status === 'running').length, 7);
  assert.equal(events.filter((event) => event.status === 'complete').length, 7);
  assert.ok(events.every((event) => Number.isFinite(event.durationMs)));
});

test('only the failed narrative stage retries and immutable tasks retain their answers', async () => {
  let calls = 0; let plannerCalls = 0;
  const routePlanner = (input) => { plannerCalls += 1; return fixture(input); };
  const result = await generateAdventure(preferences, { routePlanner, env: aiEnv, logger, cache: false, fetchImpl: async (_url, options) => {
    calls += 1;
    return calls === 1 ? responseFor(options.body, { startStopId: 'made-up-stop' }) : responseFor(options.body);
  } });
  assert.equal(result.report.mode, 'ai-assisted');
  assert.equal(result.report.metrics.modelCalls, 2);
  assert.equal(result.report.metrics.tokens, 84);
  assert.equal(result.report.metrics.retries, 1);
  assert.equal(plannerCalls, 1);
  assert.equal(result.report.stages.find((stage) => stage.id === 'S6').attempts, 2);
  for (const stop of result.route.stops) assert.deepEqual(stop.answers, fixture().stops.find((item) => item.id === stop.id).answers);
  assert.equal(JSON.stringify(result).includes(aiEnv.AI_API_KEY), false);
});

test('human and dynamic dependencies are hard failures rather than a safety disclaimer', async () => {
  for (const question of ['请向路人询问暗号。', '购买一份商品后提交订单号。', '等待19点亮灯后读取颜色。', '请拨打电话领取下一条线索。', '记录当前钟面的时间。', '无需购票，但请向路人询问暗号。', '请掷骰选择本题的随机答案。']) {
    const raw = fixture(); raw.stops[0].question = question; raw.stops[0].task.prompt = question;
    const grounded = groundAdventure(raw).route;
    assert.equal(validateAdventure(grounded).playable, false, question);
  }
  const raw = fixture(); raw.stops[0].task.dependencies = ['landmark', 'npc'];
  assert.equal(validateAdventure(groundAdventure(raw).route).playable, false);
  await assert.rejects(generateAdventure(preferences, { routePlanner: () => raw, env: {}, cache: false }), (error) => error.code === 'QUALITY_REJECTED' && error.report.status === 'rejected');
});

test('untrusted or unmatched evidence cannot become a verified on-site source', () => {
  const route = fixture(); route.stops[0].features = [];
  const grounded = groundAdventure(route, { status: 'live', notes: [{ articleId: 'n1', content: '这里有一块牌子写着秘密答案。', poiList: [{ poiName: route.stops[0].name }], url: 'https://notes.example/1' }] });
  assert.equal(grounded.summary.candidateCount, 1);
  assert.equal(grounded.route.stops[0].grounding.reviewStatus, 'needs-review');
  assert.equal(validateAdventure(grounded.route).playable, false);
  const wrong = fixture(); wrong.stops[0].task.featureRef = 'invented-feature';
  assert.equal(validateAdventure(groundAdventure(wrong).route).playable, false);
});

test('notes are de-duplicated by article and strip markup and session tokens without inventing facts', () => {
  const notes = normalizeContentNotes([
    { articleId: 'same', title: '', content: '<poi data="encoded">外白渡桥</poi>固定钢结构', poiList: [{ poiName: '外白渡桥' }], url: 'https://notes.example/read?articleId=same&articleToken=secret' },
    { articleId: 'same', content: '另一份重复正文' },
    { articleId: 'other', content: '免预约不代表免费。2020年不是明确的建造年份。' },
  ]);
  assert.equal(notes.length, 2);
  assert.equal(notes[0].content, '外白渡桥固定钢结构');
  assert.equal(notes[0].title, '外白渡桥固定钢结构');
  assert.equal(notes[0].url.includes('secret'), false);
  assert.equal(notes[1].reviewStatus, 'needs-review');
  assert.equal('freeEntry' in notes[1], false);
  assert.equal('builtYear' in notes[1], false);
  assert.equal(notes[0].capturedAt, null);
  assert.equal(sourceUrl('javascript:alert(1)'), null);
  const route = fixture();
  route.stops[0].provenance[0].url += '?articleToken=secret';
  const sanitized = groundAdventure(route);
  assert.equal(JSON.stringify(sanitized).includes('articleToken'), false);
});

test('unknown image, field and anti-search checks never count as successful probes', async () => {
  const result = await generateAdventure(preferences, { routePlanner: fixture, env: {}, cache: false, groundingProvider: async () => ({ status: 'unconfigured' }) });
  assert.equal(result.report.grounding.visionStatus, 'unconfigured');
  assert.equal(result.report.grounding.searchProbeStatus, 'unchecked');
  assert.equal(result.report.checks.find((check) => check.ruleId === 'grounding.anti-search').status, 'unknown');
  assert.equal(result.report.metrics.semanticJudge.score, null);
});

test('model failure is bounded and does not populate the successful generation cache', async () => {
  let cacheWrites = 0; let calls = 0;
  const result = await generateAdventure(preferences, { routePlanner: fixture, env: aiEnv, logger, cache: { get() { return null; }, set() { cacheWrites += 1; } }, aiTimeoutMs: 10, fetchImpl: () => { calls += 1; return new Promise(() => {}); } });
  assert.equal(result.report.status, 'fallback');
  assert.equal(result.report.mode, 'curated');
  assert.equal(calls, 2);
  assert.equal(cacheWrites, 0);
});

test('pipeline gives the narrative its full bounded provider budget', async () => {
  for (const [requested, expected] of [[undefined, AI_TIMEOUT_MS], [40, 40], [90000, AI_TIMEOUT_MS]]) {
    let receivedTimeout;
    await generateAdventure(preferences, {
      routePlanner: fixture, env: {}, cache: false, aiTimeoutMs: requested,
      narrative: async (route, options) => { receivedTimeout = options.timeoutMs; return { ...route, narrativeSource: 'curated' }; },
    });
    assert.equal(receivedTimeout, expected);
  }
});

test('changing provider request settings invalidates successful narrative cache', async () => {
  const store = new Map();
  const cache = { get: (key) => store.get(key), set: (key, value) => store.set(key, value) };
  let calls = 0;
  const options = { routePlanner: fixture, cache, logger, fetchImpl: async (_url, request) => { calls += 1; return responseFor(request.body); } };
  for (const extra of [{}, { AI_REASONING_EFFORT: 'none' }, { AI_REASONING_EFFORT: 'none', AI_TOKEN_LIMIT_FIELD: 'max_completion_tokens' }, { AI_STRICT_SCHEMA: 'true' }]) {
    const result = await generateAdventure(preferences, { ...options, env: { ...aiEnv, ...extra } });
    assert.equal(result.report.mode, 'ai-assisted');
    assert.equal(result.report.metrics.modelCalls, 1);
  }
  assert.equal(calls, 4);
});

test('same preferences share in-flight work and later use validated cache with actual cache events', async () => {
  const store = new Map(); const cache = { get: (key) => store.get(key), set: (key, value) => store.set(key, value) };
  let calls = 0;
  const fetchImpl = async (_url, options) => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 10)); return responseFor(options.body); };
  const options = { routePlanner: fixture, env: aiEnv, logger, cache, fetchImpl };
  const [first, second] = await Promise.all([generateAdventure(preferences, options), generateAdventure(preferences, options)]);
  assert.equal(calls, 1);
  assert.equal(second.report.shared, true);
  assert.equal(second.report.runId, first.report.runId);
  const third = await generateAdventure(preferences, options);
  assert.equal(calls, 1);
  assert.equal(third.report.cacheHit, true);
  assert.equal(third.report.metrics.modelCalls, 0);
  assert.equal(third.report.stages.filter((stage) => stage.status === 'cached').length, 4);
  await generateAdventure({ ...preferences, interest: '建筑' }, options);
  assert.equal(calls, 2);
});

test('document counterexamples have correct arithmetic and judged quotes must exist', () => {
  assert.equal([... '金色山峦'].length, 4);
  assert.equal(answerFormatMatches('金色山峦', { kind: 'hanzi', length: 4 }), true);
  assert.equal(answerFormatMatches('金色山峦', { kind: 'hanzi', length: 5 }), false);
  assert.ok(Math.abs(walkMinutes(2250) - 40) < 1e-6);
  assert.ok(walkMinutes(3000) > 53);
  assert.equal(validateJudgeResponse({ score: 4, confidence: 'high', evidence: [{ quote: '不存在的引文', reason: '说明' }] }, { story: '城市的来信' }), false);
  assert.equal(validateJudgeResponse({ score: 4, confidence: 'high', evidence: [{ quote: '城市的来信', reason: '出现共同意象' }] }, { story: '城市的来信正在等待你' }), true);
  assert.throws(() => normalizeSpec({ ...preferences, groupSize: 2 }));
  assert.throws(() => normalizeSpec({ ...preferences, groupSize: 0 }));
  assert.throws(() => normalizeSpec({ ...preferences, city: '杭州' }));
});

test('all current catalog themes and play formats pass the fixed-feature gate and preserve format/scope', async () => {
  for (const themeId of ['history', 'finance', 'red', 'local']) {
    for (const duration of ['half', 'full']) {
      for (const format of ['region_unlock', 'score_rogaine', 'sequential_chain']) {
        const result = await generateAdventure({ themeId, duration, format, scope: 'city' }, { env: {}, cache: false });
        assert.equal(result.route.format, format);
        assert.equal(result.route.scope, 'city');
        assert.equal(result.report.playable, true, `${themeId}/${duration}/${format}`);
        assert.equal(result.report.metrics.featureCoverage, 1);
        assert.equal(result.route.stops.at(-1).requiresFinale, true);
      }
    }
  }
  assert.throws(() => normalizeSpec({ format: 'npc_rally' }));
  assert.equal(normalizeSpec({ format: 'zone_unlock' }).format, 'region_unlock');
});

test('real catalog AI can recommend another public start but cannot rewrite clues or finale', async () => {
  const original = planAdventure({ themeId: 'finance', duration: 'full' });
  const result = await generateAdventure({ themeId: 'finance', duration: 'full' }, { routePlanner: () => original, env: aiEnv, logger, cache: false, fetchImpl: async (_url, options) => responseFor(options.body, { startStopId: original.initialVisibleIds.at(-1) }) });
  assert.equal(result.report.mode, 'ai-assisted');
  assert.equal(result.route.recommendedStartId, original.initialVisibleIds.at(-1));
  assert.deepEqual(result.route.finale, original.finale);
  for (const stop of result.route.stops) {
    const before = original.stops.find((item) => item.id === stop.id);
    assert.deepEqual(stop.task, { ...before.task, interactionPolicy: 'self-only' });
    assert.deepEqual(stop.clue, before.clue);
    assert.deepEqual(stop.unlockRequires, before.unlockRequires);
  }
  const tampered = structuredClone(result.route);
  tampered.finale.answer = '错误地点';
  assert.equal(validateAdventure(tampered, { baseline: result.route }).playable, false);
});

test('cancelled generation returns cancellation instead of a playable fallback', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(generateAdventure(preferences, { routePlanner: fixture, env: {}, cache: false, signal: controller.signal }), (error) => error.name === 'AbortError');
});
