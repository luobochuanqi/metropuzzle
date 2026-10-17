import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpClient } from '../services/mcp.js';
import { groundAdventure, normalizeRankingSignals } from '../agent/grounding.js';
import { planAdventure } from '../src/adventure.js';
import { generateAdventure } from '../agent/pipeline.js';

const schemas = [
  { name: 'query_content', inputSchema: { type: 'object', properties: { query: { type: 'string' }, city: { type: 'string' } }, additionalProperties: false } },
  { name: 'query_rank', inputSchema: { type: 'object', properties: { city: { type: 'string' }, chartType: { enum: ['景点'] }, size: { type: 'integer' } }, required: ['chartType'], additionalProperties: false } },
];
const content = [{ title: '建筑观察', content: '<poi>外白渡桥</poi>固定钢结构', poiList: [{ poiName: '外白渡桥' }], urlInfo: { h5Url: 'https://you.ctrip.com/article/read?articleId=123&tracking=remove' } }];
const rankings = [{ rankingBasicInfo: { title: '必打卡景点榜' }, rankingItemInfo: { itemList: [
  { itemBasicInfo: { rank: '1', businessName: '不存在的新景点', coordinates: { latitude: 0, longitude: 0 } } },
  { itemBasicInfo: { rank: '2', businessName: '外白渡桥', coordinates: { latitude: 0, longitude: 0 } } },
  { itemBasicInfo: { rank: 3, businessName: '江海关大楼' } },
] } }];
function clientFor(data = { query_content: content, query_rank: rankings }, onCall = () => {}) {
  return createMcpClient({ env: { CTRIP_MCP_TOKEN: 'test-only-token', CTRIP_MCP_URL: 'https://mcp.example/test' }, logger: { warn() {} }, fetchImpl: async (_url, request) => {
    const body = JSON.parse(request.body);
    if (body.method === 'tools/list') return Response.json({ jsonrpc: '2.0', id: body.id, result: { tools: schemas } });
    await onCall(body.params);
    return Response.json({ jsonrpc: '2.0', id: body.id, result: { structuredContent: data[body.params.name] } });
  } });
}

test('grounding provider queries actual content and ranking schemas in parallel and reports separate sources', async () => {
  const seen = [];
  const callbacks = [];
  const client = clientFor(undefined, ({ name, arguments: args }) => new Promise((resolve) => {
    seen.push({ name, args }); callbacks.push(resolve);
    if (callbacks.length === 2) callbacks.forEach((done) => done());
  }));
  const external = await client.groundingProvider({ spec: { city: '上海', themeId: 'history' }, candidates: [{ name: '外白渡桥' }] });
  assert.equal(external.contentStatus, 'live');
  assert.equal(external.rankingStatus, 'live');
  assert.deepEqual(seen.find((item) => item.name === 'query_rank').args, { city: '上海', chartType: '景点', size: 3 });
  assert.equal(seen.find((item) => item.name === 'query_content').args.city, '上海');
  assert.equal(external.notes.length, 1);
  assert.equal(external.rankings.length, 3);
  assert.deepEqual(external.sources.map((item) => item.tool), ['query_content', 'query_rank']);
  assert.ok(external.sources.every((item) => Number.isFinite(Date.parse(item.fetchedAt))));
});

test('rank signals can select only an existing public start without changing facts or adding points', async () => {
  const original = planAdventure({ themeId: 'history', duration: 'full' });
  const before = structuredClone(original);
  const external = await clientFor().groundingProvider({ spec: { city: '上海' }, candidates: original.stops });
  const grounded = groundAdventure(original, external);
  assert.equal(grounded.route.recommendedStartId, 'bridge');
  assert.deepEqual(grounded.route.stops.map((stop) => stop.id), original.stops.map((stop) => stop.id));
  for (const stop of grounded.route.stops) {
    const prior = before.stops.find((item) => item.id === stop.id);
    assert.deepEqual(stop.coordinates, prior.coordinates);
    assert.deepEqual(stop.task, prior.task);
    assert.deepEqual(stop.answers, prior.answers);
    assert.deepEqual(stop.unlockRequires, prior.unlockRequires);
  }
  assert.equal(grounded.summary.rankingSignals.some((item) => item.name === '不存在的新景点'), false);
  assert.equal(grounded.summary.rankingSuggestedStartId, 'bridge');
  assert.equal(grounded.summary.candidateCount, 1);
  assert.equal(grounded.route.stops.find((stop) => stop.id === 'bridge').grounding.fieldVerified, false);
  assert.equal(JSON.stringify(grounded).includes('tracking=remove'), false);
  assert.deepEqual(original, before);
});

test('unmatched regions, hidden points, stale results and ambiguous names cannot change recommended start', () => {
  const route = planAdventure({ themeId: 'history', duration: 'full' });
  for (const name of ['外滩', '江海关大楼', '不存在的景点']) {
    const result = groundAdventure(route, { status: 'live', rankingStatus: 'live', rankings: [{ boardTitle: '景点榜', name, rank: 1 }] });
    assert.equal(result.route.recommendedStartId, route.recommendedStartId);
  }
  const stale = groundAdventure(route, { status: 'stale', rankingStatus: 'stale', rankings: [{ boardTitle: '景点榜', name: '外白渡桥', rank: 1 }] });
  assert.equal(stale.summary.rankingSignals.length, 1);
  assert.equal(stale.summary.rankingSuggestedStartId, null);
  assert.deepEqual(normalizeRankingSignals([{ name: '同名建筑', boardTitle: '景点榜', rank: 1 }], [{ id: 'a', name: '同名建筑' }, { id: 'b', name: '同名建筑' }]), []);
});

test('unrecognized payload fields are unsupported rather than being claimed as live ranking evidence', async () => {
  const external = await clientFor({ query_content: content, query_rank: { name: '外白渡桥', rank: 1 } }).groundingProvider({ spec: { city: '上海' } });
  assert.equal(external.status, 'live');
  assert.equal(external.contentStatus, 'live');
  assert.equal(external.rankingStatus, 'unsupported');
  assert.equal(external.rankings.length, 0);
  assert.deepEqual(external.sources.map((item) => item.tool), ['query_content']);
});

test('the seven-stage report retains auditable ranking metadata without promoting it to factual evidence', async () => {
  const provider = clientFor().groundingProvider;
  const result = await generateAdventure({ themeId: 'history', duration: 'full' }, { env: {}, cache: false, groundingProvider: provider });
  assert.equal(result.route.recommendedStartId, 'bridge');
  assert.equal(result.report.grounding.rankingStatus, 'live');
  assert.equal(result.report.grounding.rankingSuggestedStartId, 'bridge');
  assert.equal(result.report.stages.find((stage) => stage.id === 'S3').details.rankingSignals[0].stopId, 'bridge');
  assert.equal(result.report.productionApproved, false);
  assert.equal(result.report.grounding.fieldVerificationStatus, 'not-verified');
});

test('the later AI recommendation takes priority over the ranking fallback start', async () => {
  const result = await generateAdventure({ themeId: 'history', duration: 'full' }, {
    env: { AI_BASE_URL: 'https://ai.example/v1', AI_MODEL: 'test', AI_API_KEY: 'test' }, cache: false,
    groundingProvider: clientFor().groundingProvider,
    narrative: async (route) => ({ ...route, recommendedStartId: 'peace', narrativeSource: 'ai', generationMeta: { modelCalls: 1, tokens: 1 } }),
  });
  assert.equal(result.report.grounding.rankingSuggestedStartId, 'bridge');
  assert.equal(result.route.recommendedStartId, 'peace');
  assert.equal(result.report.mode, 'ai-assisted');
});

test('cache hits retain the original grounding audit metadata and perform no new queries', async () => {
  let calls = 0;
  const provider = async (input) => { calls += 1; return clientFor().groundingProvider(input); };
  const values = new Map(); const cache = { get: (key) => values.get(key), set: (key, value) => values.set(key, value) };
  const options = { env: {}, cache, groundingProvider: provider };
  const first = await generateAdventure({ themeId: 'history', duration: 'full' }, options);
  const second = await generateAdventure({ themeId: 'history', duration: 'full' }, options);
  assert.equal(calls, 1);
  assert.equal(second.report.cacheHit, true);
  assert.deepEqual(second.report.grounding, first.report.grounding);
});
