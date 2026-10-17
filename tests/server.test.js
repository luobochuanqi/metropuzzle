import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createServer } from '../server.mjs';
import { addAiNarrative } from '../src/ai.js';
import { planRoute, createGame, selectStop, answer, isUnlocked } from '../src/engine.js';
import { createStore } from '../services/store.js';
import { boardBoundary } from '../src/community.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk', interest: '建筑' };
const aiEnv = { AI_BASE_URL: 'https://provider.example/v1', AI_MODEL: 'narrative-model', AI_API_KEY: 'test-server-only-secret' };
const logger = { warn() {}, error() {} };
const route = {
  id: 'test-route',
  schemaVersion: 2,
  themeId: 'history',
  duration: 'half',
  transport: 'walk',
  title: '江岸的来信',
  themeName: '历史人文',
  interest: '建筑',
  source: 'curated',
  intro: '这是一段虚构的城市探案故事。请跟随信件寻找沿途留下的线索。',
  initialVisibleIds: ['first', 'second', 'third'],
  recommendedStartId: 'first',
  stops: [
    { id: 'first', name: '第一站', story: '第一站的故事', description: '第一站的已核实描述', initiallyVisible: true, unlockRequires: [], lockedLabel: '', coordinates: { lat: 31.2, lng: 121.4 }, question: '现场谜题', answers: ['原答案'], hints: ['原提示', '原提示二', '原提示三'], clue: { symbol: '城' } },
    { id: 'second', name: '第二站', story: '第二站的故事', description: '第二站的已核实描述', initiallyVisible: true, unlockRequires: [], lockedLabel: '', coordinates: { lat: 31.21, lng: 121.41 }, question: '另一个谜题', answers: ['另一个答案'], hints: ['另一个提示', '另一个提示二', '另一个提示三'], clue: { symbol: '市' } },
    { id: 'third', name: '第三站', story: '第三站的故事', initiallyVisible: true, unlockRequires: [], lockedLabel: '', coordinates: { lat: 31.22, lng: 121.42 }, question: '第三个谜题', answers: ['第三个答案'], hints: ['提示一', '提示二', '提示三'], clue: { symbol: '有' } },
    { id: 'hidden', name: '隐藏花园', address: '黄浦区测试路 888 号', story: '隐藏点的故事', initiallyVisible: false, unlockRequires: ['second'], lockedLabel: '隐藏点 A', coordinates: { lat: 31.2345, lng: 121.4567 }, question: '隐藏谜题', answers: ['隐藏答案'], hints: ['隐藏提示一', '隐藏提示二', '隐藏提示三'], clue: { symbol: '信' } },
  ],
  finale: { answer: '城市有信', answers: ['城市有信'], hints: ['终局提示一', '终局提示二', '终局提示三'], explanation: '原终局解释' },
};

const narrative = {
  startStopId: 'second',
  title: '来自城市的密信',
  intro: '这是一段虚构的探案故事。一封没有署名的来信，邀请你仔细观察这座城市。',
  stories: [
    { id: 'first', story: '信件上的笔迹在这里变得清晰。请仔细观察眼前的场景，寻找属于你的答案。' },
    { id: 'second', story: '城市的记忆藏在日常的细节中。你打开信封，开始寻找这个地点留给你的提示。' },
    { id: 'third', story: '一张未完成的手记停在这里。认真观察眼前的细节，给这段城市故事补上一笔。' },
    { id: 'hidden', story: '散落的线索把你引到了这里。打开新的信封，寻找城市在这一处留下的答案。' },
  ],
};

function providerResponse(value) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }), { headers: { 'Content-Type': 'application/json' } });
}

async function startServer(t, options = {}) {
  const server = createServer({ env: {}, logger, dbPath: ':memory:', routePlanner: () => structuredClone(route), ...options });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function post(base, body, headers = { 'Content-Type': 'application/json' }) {
  return fetch(`${base}/api/routes`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

test('config exposes capability and theme start policy, never server credentials', async (t) => {
  const base = await startServer(t, { env: aiEnv });
  const response = await fetch(`${base}/api/config`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const body = await response.json();
  assert.equal(body.aiEnabled, true);
  assert.equal(body.startPolicy, 'theme');
  assert.equal(body.accountMode, 'anonymous-local');
  assert.equal(body.teamsEnabled, false);
  assert.ok(!JSON.stringify(body).includes(aiEnv.AI_API_KEY));
});

test('missing AI settings returns a playable curated route without calling a provider', async (t) => {
  let called = false;
  const base = await startServer(t, { env: { AI_API_KEY: 'incomplete' }, fetchImpl: () => { called = true; throw new Error('must not call'); } });
  const config = await (await fetch(`${base}/api/config`)).json();
  assert.equal(config.aiEnabled, false);
  const response = await post(base, preferences);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.source, 'curated');
  assert.equal(body.narrativeSource, 'curated');
  assert.deepEqual(body.stops, route.stops);
  assert.match(body.generationNotice, /示范起点/);
  assert.equal(called, false);
});

test('API rejects invalid JSON, input types, options, content type and excessive input', async (t) => {
  const base = await startServer(t);
  for (const body of ['{', 'null', '[]', '{}', { ...preferences, themeId: '../bad' }, { ...preferences, duration: 'week' }, { ...preferences, transport: 'plane' }, { ...preferences, interest: 7 }, { ...preferences, interest: '字'.repeat(121) }]) {
    assert.equal((await post(base, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await post(base, preferences, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post(base, { ...preferences, interest: 'x'.repeat(17 * 1024) })).status, 413);
  assert.equal((await fetch(`${base}/api/routes`)).status, 405);
  assert.equal((await fetch(`${base}/api/config`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/api/unknown`)).status, 404);
});

test('unsupported theme errors are client errors, not server failures', async (t) => {
  const base = await startServer(t, { routePlanner() { throw new RangeError('unknown theme'); } });
  assert.equal((await post(base, { ...preferences, themeId: 'unknown' })).status, 400);
});

test('static serving allows public UI files and rejects secrets, traversal and escaped symlinks', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'metropuzzle-server-'));
  const root = path.join(directory, 'site');
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'public'), { recursive: true });
  await writeFile(path.join(root, 'index.html'), '<h1>城境探谜</h1>');
  await writeFile(path.join(root, 'src', 'app.js'), 'export const ready = true;');
  await writeFile(path.join(root, '.env'), 'SECRET=never-public');
  await writeFile(path.join(root, 'src', 'ai.js'), 'server-only');
  await writeFile(path.join(directory, 'private.js'), 'private content');
  await symlink(path.join(directory, 'private.js'), path.join(root, 'public', 'escape.js'));
  await symlink(path.join(root, '.env'), path.join(root, 'public', 'hidden.js'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const base = await startServer(t, { root });
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('Content-Type'), /text\/html/);
  assert.equal(home.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(home.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  const javascript = await fetch(`${base}/src/app.js`);
  assert.equal(javascript.status, 200);
  assert.match(javascript.headers.get('Content-Type'), /javascript/);
  const head = await fetch(base, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const resource of ['/.env', '/.git/config', '/docs/README.md', '/server.mjs', '/src/ai.js', '/public/escape.js', '/public/hidden.js', '/src/%2eenv', '/public/%2e%2e%2f.env']) {
    assert.equal((await fetch(`${base}${resource}`)).status, 404, resource);
  }
  const status = await new Promise((resolve, reject) => {
    http.get(`${base}/src/app.js`, { path: '/src/../index.html' }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 404);
});

test('AI selects a public start and preserves verified content without exposing answers to the provider', async () => {
  let received;
  let reorderId;
  const result = await addAiNarrative(route, {
    env: aiEnv,
    logger,
    fetchImpl: async (url, options) => { received = { url, options }; return providerResponse(narrative); },
    routeReorder: (input, id) => { reorderId = id; return { ...input, stops: [input.stops[1], input.stops[0], ...input.stops.slice(2)] }; },
  });
  assert.equal(received.url, 'https://provider.example/v1/chat/completions');
  assert.equal(received.options.headers.Authorization, `Bearer ${aiEnv.AI_API_KEY}`);
  assert.equal(reorderId, 'second');
  assert.equal(result.stops[0].id, 'second');
  assert.equal(result.source, 'ai-assisted');
  assert.equal(result.narrativeSource, 'ai');
  assert.equal(result.title, narrative.title);
  const messages = JSON.parse(received.options.body).messages;
  const candidates = JSON.parse(messages[1].content);
  assert.deepEqual(candidates.initialVisibleIds, route.initialVisibleIds);
  assert.equal(candidates.stops.find((stop) => stop.id === 'hidden').visibility, 'hidden');
  assert.equal(candidates.stops.find((stop) => stop.id === 'first').visibility, 'public');
  assert.equal(candidates.stops[0].description, route.stops[0].description);
  for (const candidate of candidates.stops) {
    for (const omitted of ['coordinates', 'address', 'answers', 'question', 'hints']) assert.equal(omitted in candidate, false);
  }
  assert.deepEqual(result.stops[0].answers, route.stops[1].answers);
  assert.deepEqual(result.stops[0].coordinates, route.stops[1].coordinates);
  assert.deepEqual(result.finale, route.finale);
  assert.equal(route.stops[0].story, '第一站的故事');
});

test('AI invalid schema, unknown or hidden start, duplicate stops and HTTP failures retain the curated route', async () => {
  const providers = [
    async () => providerResponse({ ...narrative, startStopId: 'invented-location' }),
    async () => providerResponse({ ...narrative, startStopId: 'hidden' }),
    async () => providerResponse({ ...narrative, title: '' }),
    async () => providerResponse({ ...narrative, stories: [narrative.stories[0], narrative.stories[0]] }),
    async () => new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] })),
    async () => new Response('provider error', { status: 503 }),
    async () => new Response('x'.repeat(49 * 1024)),
  ];
  for (const fetchImpl of providers) {
    const result = await addAiNarrative(route, { env: aiEnv, logger, fetchImpl });
    assert.equal(result.narrativeSource, 'curated');
    assert.equal(result.title, route.title);
    assert.deepEqual(result.stops, route.stops);
    assert.match(result.generationNotice, /暂不可用/);
  }
});

test('AI rejects hidden names, addresses and coordinates before the location is unlocked', async () => {
  const leaks = [
    { ...narrative, title: '前往隐藏花园的城市来信' },
    { ...narrative, intro: `${narrative.intro}接下来我们将前往隐藏花园。` },
    { ...narrative, intro: `${narrative.intro}信封上的地址是黄浦区测试路888号。` },
    { ...narrative, intro: `${narrative.intro}目标坐标是 31.2345, 121.4567。` },
    { ...narrative, stories: narrative.stories.map((story, index) => index === 0 ? { ...story, story: `${story.story}然后前往隐藏花园。` } : story) },
  ];
  for (const output of leaks) {
    let reordered = false;
    const result = await addAiNarrative(route, {
      env: aiEnv,
      logger,
      fetchImpl: async () => providerResponse(output),
      routeReorder: (input) => { reordered = true; return input; },
    });
    assert.equal(result.narrativeSource, 'curated');
    assert.equal(result.title, route.title);
    assert.equal(result.intro, route.intro);
    assert.deepEqual(result.stops, route.stops);
    assert.equal(reordered, false);
  }
});

test('AI name screening covers hidden aliases while allowing all public names and each stop itself', async () => {
  for (const [id, name, leakedName] of [
    ['peace', '和平饭店北楼', '和平饭店'],
    ['garden', '云端花园（南门）', '云端花园'],
  ]) {
    const candidates = { ...route, stops: [...route.stops.slice(0, 3), { ...route.stops[3], id, name }] };
    const output = {
      ...narrative,
      intro: `${narrative.intro}你会在${leakedName}找到下一段故事。`,
      stories: [...narrative.stories.slice(0, 3), { ...narrative.stories[3], id }],
    };
    const result = await addAiNarrative(candidates, { env: aiEnv, logger, fetchImpl: async () => providerResponse(output) });
    assert.equal(result.narrativeSource, 'curated', leakedName);
  }
  const safe = {
    ...narrative,
    title: '第一站与第三站的城市来信',
    intro: `${narrative.intro}第一站、第二站与第三站都可以自由前往。`,
    stories: narrative.stories.map((story, index) => ({ ...story, story: `${route.stops[index].name}的信封已经打开。第一站、第二站与第三站都留下了线索。${story.story}` })),
  };
  const result = await addAiNarrative(route, {
    env: aiEnv,
    logger,
    fetchImpl: async () => providerResponse(safe),
    routeReorder: (input) => input,
  });
  assert.equal(result.narrativeSource, 'ai');
  assert.equal(result.title, safe.title);
});

test('AI timeout aborts the request and returns the curated route even if the provider does not settle', async () => {
  let signal;
  const startedAt = Date.now();
  const result = await addAiNarrative(route, {
    env: aiEnv,
    logger,
    timeoutMs: 15,
    fetchImpl: (_url, options) => { signal = options.signal; return new Promise(() => {}); },
  });
  assert.ok(Date.now() - startedAt < 1000);
  assert.equal(signal.aborted, true);
  assert.equal(result.narrativeSource, 'curated');
  assert.match(result.generationNotice, /暂不可用/);
});

test('routes API preserves the public and hidden graph when AI recommends a different public start', async (t) => {
  for (const duration of ['half', 'full']) {
    const settings = { ...preferences, duration };
    const planned = planRoute(settings);
    const aiNarrative = {
      ...narrative,
      startStopId: planned.initialVisibleIds.at(-1),
      initialVisibleIds: planned.stops.map((stop) => stop.id),
      stories: planned.stops.map((stop) => ({
        id: stop.id,
        story: '【虚构剧情】一封来自城市的信件在这里等待着你。请认真观察眼前的建筑，继续收集线索。',
        name: '编造的新地点',
        coordinates: { lat: 0, lng: 0 },
        question: '编造的新问题',
        answers: ['编造的新答案'],
        initiallyVisible: true,
        unlockRequires: [],
      })),
    };
    const base = await startServer(t, {
      routePlanner: () => structuredClone(planned),
      env: aiEnv,
      fetchImpl: async () => providerResponse(aiNarrative),
    });
    const response = await post(base, settings);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.source, 'ai-assisted');
    assert.equal(body.schemaVersion, 2);
    assert.equal(body.recommendedStartId, aiNarrative.startStopId);
    assert.equal(body.stops[0].id, aiNarrative.startStopId);
    assert.equal(body.initialVisibleIds.length, duration === 'half' ? 3 : 4);
    assert.deepEqual(new Set(body.initialVisibleIds), new Set(planned.initialVisibleIds));
    assert.equal(body.stops.map((stop) => stop.clue.symbol).join(''), body.finale.answer);
    assert.ok(Number.isFinite(body.estimatedMinutes));
    assert.ok(Number.isFinite(body.distanceKm));
    for (const stop of body.stops) {
      const original = planned.stops.find((candidate) => candidate.id === stop.id);
      for (const key of ['answers', 'coordinates', 'question', 'name', 'address', 'hints', 'initiallyVisible', 'unlockRequires']) assert.deepEqual(stop[key], original[key]);
    }
    let game = createGame(body);
    const hidden = body.stops.find((stop) => !stop.initiallyVisible);
    const unrelated = body.stops.find((stop) => stop.initiallyVisible && !hidden.unlockRequires.includes(stop.id));
    assert.equal(isUnlocked(game, hidden.id), false);
    game = answer(selectStop(game, unrelated.id), unrelated.answers[0]).game;
    assert.equal(isUnlocked(game, hidden.id), false, 'an unrelated answer must not unlock the hidden stop');
    for (const id of hidden.unlockRequires) {
      const required = body.stops.find((stop) => stop.id === id);
      game = answer(selectStop(game, id), required.answers[0]).game;
    }
    assert.equal(isUnlocked(game, hidden.id), true, 'the specified answers unlock the hidden stop');
  }
});

test('AI cannot name a different hidden location even inside a hidden-location story', async () => {
  const planned = planRoute({ ...preferences, duration: 'full' });
  const hidden = planned.stops.filter((stop) => !stop.initiallyVisible);
  const output = {
    ...narrative,
    startStopId: planned.initialVisibleIds[0],
    stories: planned.stops.map((stop) => ({
      id: stop.id,
      story: `【虚构剧情】一封来自城市的信件在这里等待着你。${stop.id === hidden[0].id ? `另一封信藏在${hidden[1].name}。` : '请认真观察眼前的建筑，继续收集线索。'}`,
    })),
  };
  const result = await addAiNarrative(planned, { env: aiEnv, logger, fetchImpl: async () => providerResponse(output) });
  assert.equal(result.narrativeSource, 'curated');
  assert.deepEqual(result.stops, planned.stops);
});

test('routes API falls back when AI chooses a hidden start instead of revealing it', async (t) => {
  const planned = planRoute(preferences);
  const hidden = planned.stops.find((stop) => !stop.initiallyVisible);
  const output = {
    ...narrative,
    startStopId: hidden.id,
    stories: planned.stops.map((stop) => ({ id: stop.id, story: '【虚构剧情】一封来自城市的信件在这里等待着你。请认真观察眼前的建筑，继续收集线索。' })),
  };
  const base = await startServer(t, { routePlanner: () => structuredClone(planned), env: aiEnv, fetchImpl: async () => providerResponse(output) });
  const body = await (await post(base, preferences)).json();
  assert.equal(body.source, 'curated');
  assert.equal(body.narrativeSource, 'curated');
  assert.equal(body.recommendedStartId, planned.recommendedStartId);
  assert.deepEqual(body.stops, planned.stops);
});

const explorerA = 'explorer-a-0123456789';
const explorerB = 'explorer-b-0123456789';
async function api(base, pathname, value, explorer = explorerA) {
  const headers = { 'X-Explorer-Id': explorer };
  if (value !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${pathname}`, { method: value === undefined ? 'GET' : 'POST', headers, ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
  return { status: response.status, body: await response.json() };
}
async function startAdventure(base, mode = 'onsite') {
  const shelf = await api(base, '/api/shelf');
  const adventureId = shelf.body.items[0].id;
  const result = await api(base, '/api/sessions', { adventureId, mode });
  assert.equal(result.status, 201);
  return result.body.session;
}
async function completeViaApi(base, session) {
  for (let i = 0; i < 20 && !session.game.completedAt; i++) {
    const next = session.game.route.stops.find((s) => isUnlocked(session.game, s.id) && !session.game.solved.some((n) => n.id === s.id));
    if (next) {
      const result = await api(base, `/api/sessions/${session.id}/answer`, { nodeId: next.id, answer: next.answers[0], opId: `answer-${i}` });
      assert.equal(result.status, 200); assert.equal(result.body.correct, true); session = result.body.session;
    } else {
      session = (await api(base, `/api/sessions/${session.id}/finish`, { opId: `begin-${i}` })).body.session;
      const result = await api(base, `/api/sessions/${session.id}/finish`, { answer: session.game.route.finale.answers[0], opId: `finale-${i}` });
      assert.equal(result.status, 200); assert.equal(result.body.correct, true); session = result.body.session;
    }
  }
  assert.ok(session.game.completedAt); return session;
}

test('匿名隔离：未提供标识不能改进度，其他用户不能读取或写入会话', async (t) => {
  const base = await startServer(t);
  assert.equal((await fetch(`${base}/api/me`)).status, 401);
  const session = await startAdventure(base);
  for (const path of [`/api/sessions/${session.id}`, `/api/sessions/${session.id}/rank`]) assert.equal((await api(base, path, undefined, explorerB)).status, 404);
  assert.equal((await api(base, `/api/sessions/${session.id}/hint`, {}, explorerB)).status, 404);
  assert.equal((await api(base, '/api/me', undefined, explorerB)).body.sessions.length, 0);
});

test('服务器验答、特定隐藏点权限、版本冲突及操作幂等', async (t) => {
  const base = await startServer(t); const session = await startAdventure(base);
  const hidden = session.game.route.stops.find((s) => !s.initiallyVisible);
  assert.equal((await api(base, `/api/sessions/${session.id}/select`, { nodeId: hidden.id })).status, 403);
  const stop = session.game.route.stops.find((s) => s.initiallyVisible);
  const body = { nodeId: stop.id, answer: stop.answers[0], opId: 'solve-first', version: session.version };
  const first = await api(base, `/api/sessions/${session.id}/answer`, body);
  assert.equal(first.body.correct, true); assert.equal(first.body.session.game.solved.length, 1);
  const repeated = await api(base, `/api/sessions/${session.id}/answer`, body);
  assert.equal(repeated.body.session.version, first.body.session.version);
  assert.equal(repeated.body.session.game.attempts, first.body.session.game.attempts);
  assert.equal((await api(base, `/api/sessions/${session.id}/answer`, { ...body, answer: 'changed' })).status, 409);
  const stale = await api(base, `/api/sessions/${session.id}/hint`, { nodeId: stop.id, version: session.version });
  assert.equal(stale.status, 409); assert.equal(stale.body.session.version, first.body.session.version);
  assert.equal((await api(base, `/api/sessions/${session.id}/rating`, { score: 5 })).status, 409);
});

test('完整终局、一次评分、本机榜与档案持久化，演示记录不混入现场榜', async (t) => {
  const base = await startServer(t);
  const finished = await completeViaApi(base, await startAdventure(base));
  assert.equal((await api(base, `/api/sessions/${finished.id}/rating`, { score: 4, opId: 'rating-1' })).status, 200);
  assert.equal((await api(base, `/api/sessions/${finished.id}/rating`, { score: 1 })).status, 409);
  const me = (await api(base, '/api/me')).body;
  assert.equal(me.stats.completedCount, 1); assert.equal(me.sessions[0].rating, 4);
  const heat = (await api(base, '/api/board?type=heat&period=day&view=personal')).body;
  assert.equal(heat.entries[0].score, 1); assert.equal(heat.source, 'local');
  assert.equal((await api(base, `/api/sessions/${finished.id}/rank`)).body.rank, 1);
  const demo = await completeViaApi(base, await startAdventure(base, 'demo'));
  assert.equal((await api(base, `/api/sessions/${demo.id}/rank`)).body.eligible, false);
  assert.equal((await api(base, '/api/board?type=heat&period=day&view=personal')).body.entries[0].score, 1);
});

test('公开货架、活动和分享不泄露隐藏题目、答案、照片或其他人的会话', async (t) => {
  const base = await startServer(t); const current = await startAdventure(base);
  const hidden = current.game.route.stops.filter((s) => !s.initiallyVisible);
  const shelfText = JSON.stringify((await api(base, '/api/shelf')).body);
  const detail = (await api(base, `/api/adventures/${current.adventureId}`)).body;
  for (const point of hidden) { assert.ok(!shelfText.includes(point.name)); assert.ok(!JSON.stringify(detail).includes(point.name)); }
  const finished = await completeViaApi(base, current);
  const share = await api(base, '/api/share', { sessionId: finished.id }); assert.equal(share.status, 201);
  const shared = (await api(base, `/api/share/${share.body.slug}`, undefined, explorerB)).body;
  assert.ok(!('session' in shared)); assert.ok(!('photos' in shared));
  for (const point of hidden) assert.ok(!JSON.stringify(shared).includes(point.name));
  assert.equal((await fetch(`${base}/a/${share.body.slug}`)).status, 200);
});

test('旧浏览器记录导入去重、保留内容，并隔离为未核验记录', async (t) => {
  const base = await startServer(t); const old = createGame(planRoute(preferences));
  const first = await api(base, '/api/sessions/import', { games: [old, null] });
  assert.equal(first.status, 200); assert.equal(first.body.imported, 1); assert.equal(first.body.skipped, 1);
  const again = await api(base, '/api/sessions/import', { games: [old] });
  assert.equal(again.body.sessions[0].id, first.body.sessions[0].id);
  assert.equal(again.body.sessions[0].game.route.id, old.route.id);
  assert.equal(again.body.sessions[0].game.startedAt, old.startedAt);
  assert.equal(again.body.sessions[0].mode, 'demo');
});

test('SSE生成只发送真实阶段，活动和审计报告私有；失败报告可复核', async (t) => {
  const base = await startServer(t, { aiTimeoutMs: 12345, adventureGenerator: async (preferences, options) => {
    assert.equal(options.aiTimeoutMs, 12345);
    options.onStage({ id: 'S1', status: 'running' });
    options.onStage({ id: 'S1', status: 'complete' });
    return { route: planRoute(preferences), report: { status: 'complete', stages: ['S1'] } };
  } });
  const response = await fetch(`${base}/api/adventures/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Explorer-Id': explorerA }, body: JSON.stringify(preferences) });
  const text = await response.text(); assert.match(response.headers.get('Content-Type'), /event-stream/); assert.match(text, /event: stage/);
  const result = JSON.parse(text.split('event: result\ndata: ')[1].split('\n')[0]);
  assert.equal((await api(base, `/api/agent/runs/${result.runId}`)).status, 200);
  assert.equal((await api(base, `/api/agent/runs/${result.runId}`, undefined, explorerB)).status, 404);
  assert.equal((await api(base, `/api/adventures/${result.adventure.id}`, undefined, explorerB)).status, 404);
  assert.equal((await api(base, '/api/sessions', { adventureId: result.adventure.id, mode: 'demo' })).status, 201);
});

test('服务未配置诚实降级，事件只接受真实交互类型，服务端模块与数据库不公开', async (t) => {
  const base = await startServer(t); const current = await startAdventure(base);
  const result = await api(base, `/api/adventures/${current.adventureId}/services`);
  assert.equal(result.status, 200); assert.equal(result.body.configured, false);
  assert.equal((await api(base, '/api/events', { name: 'payment_success', payload: {} })).status, 400);
  assert.equal((await api(base, '/api/events', { name: 'service_handoff', payload: { kind: 'ticket', secret: 'not-stored' } })).status, 201);
  for (const pathname of ['/agent/pipeline.js', '/services/store.js', '/services/mcp.js', '/tests/server.test.js', '/.local/metropuzzle.sqlite', '/.env.example', '/public/../services/store.js']) assert.equal((await fetch(`${base}${pathname}`)).status, 404, pathname);
});

test('真实Agent与SQLite缓存串联，玩法偏好保留且重复生成复用校验结果', async (t) => {
  const base = await startServer(t, { fetchImpl() { assert.fail('未配置模型和MCP时不可访问外网'); } });
  const input = { ...preferences, format: 'score_rogaine', scope: 'district', groupSize: 1, city: '上海' };
  async function generate() {
    const response = await fetch(`${base}/api/adventures/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Explorer-Id': explorerA }, body: JSON.stringify(input) });
    const text = await response.text(); assert.ok(!text.includes('event: error'), text);
    return JSON.parse(text.split('event: result\ndata: ')[1].split('\n')[0]);
  }
  const first = await generate(); const second = await generate();
  assert.equal(first.adventure.format, input.format); assert.equal(first.adventure.scope, input.scope);
  assert.equal(first.report.playable, true); assert.equal(first.report.productionApproved, false);
  assert.equal(second.report.cacheHit, true); assert.notEqual(first.adventure.id, second.adventure.id);
  assert.ok(second.report.stages.some((stage) => stage.status === 'cached'));
  assert.equal((await api(base, '/api/adventures/generate', { ...input, groupSize: 4 })).status, 400);
});

test('生成质量拒绝保留私有审计报告，不发布失败活动或供应商错误', async (t) => {
  const base = await startServer(t, { adventureGenerator: async () => { throw Object.assign(new Error('private provider detail'), { code: 'QUALITY_REJECTED', report: { status: 'rejected', playable: false } }); } });
  const response = await fetch(`${base}/api/adventures/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Explorer-Id': explorerA }, body: JSON.stringify(preferences) });
  const text = await response.text(); assert.ok(!text.includes('private provider detail')); assert.ok(!text.includes('event: result'));
  const error = JSON.parse(text.split('event: error\ndata: ')[1].split('\n')[0]);
  assert.equal(error.code, 'QUALITY_REJECTED'); assert.ok(error.runId);
  assert.equal((await api(base, `/api/agent/runs/${error.runId}`)).body.report.playable, false);
  assert.equal((await api(base, `/api/agent/runs/${error.runId}`, undefined, explorerB)).status, 404);
});

test('分享私有生成路线只按slug授权副本开局，原活动与其他私人数据仍隔离', async (t) => {
  const store = createStore(); const base = await startServer(t, { store }); t.after(() => store.close());
  const owner = store.visitor(explorerA); const privateRoute = planRoute(preferences); privateRoute.id = 'generated-private-test';
  store.putAdventure(privateRoute, owner);
  let original = (await api(base, '/api/sessions', { adventureId: privateRoute.id })).body.session;
  original = await completeViaApi(base, original);
  const shared = (await api(base, '/api/share', { sessionId: original.id })).body;
  assert.equal((await api(base, '/api/sessions', { adventureId: privateRoute.id }, explorerB)).status, 404);
  const publicData = (await api(base, `/api/share/${shared.slug}`, undefined, explorerB)).body;
  assert.ok(!JSON.stringify(publicData).includes(privateRoute.stops.find((s) => !s.initiallyVisible).name));
  assert.ok(!('adventureSnapshot' in publicData));
  store.putAdventure({ ...privateRoute, title: '原活动后来改名' }, owner);
  const clone = await api(base, '/api/sessions', { shareSlug: shared.slug, mode: 'demo' }, explorerB);
  assert.equal(clone.status, 201); assert.notEqual(clone.body.session.adventureId, privateRoute.id);
  assert.equal(clone.body.session.game.route.title, privateRoute.title);
  assert.equal(clone.body.session.game.solved.length, 0);
  assert.equal((await api(base, `/api/sessions/${clone.body.session.id}`, undefined, explorerA)).status, 404);
  assert.equal((await api(base, '/api/sessions', { shareSlug: 'missing', mode: 'demo' }, explorerB)).status, 404);
});

test('周一04:00快照冻结并可重启恢复，当前周个人视图独立且匿名身份隔离', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'metropuzzle-snapshots-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'snapshots.sqlite'); let store = createStore(filename);
  const base = await startServer(t, { store }); const owner = store.visitor(explorerA); const boundary = boardBoundary(Date.now(), 'week');
  const official = store.publicAdventures()[0];
  const fixture = (finishedAt = boundary - 3600000) => ({ ...createGame(official), startedAt: new Date(finishedAt - 2 * 3600000).toISOString(), completedAt: new Date(finishedAt).toISOString(), solved: official.stops.map((s) => ({ id: s.id, clue: s.clue })) });
  for (let i = 0; i < 20; i++) store.createSession(owner, official.id, fixture());
  const snapshot = (await api(base, '/api/board?type=heat&period=week')).body;
  assert.equal(snapshot.view, 'snapshot'); assert.equal(snapshot.entries[0].score, 20); assert.equal(snapshot.entries[0].rank, 1); assert.equal(Date.parse(snapshot.snapshotAt), boundary);
  store.createSession(owner, official.id, fixture());
  assert.deepEqual((await api(base, '/api/board?type=heat&period=week')).body, snapshot);
  store.createSession(owner, official.id, fixture(boundary));
  assert.equal((await api(base, '/api/board?type=heat&period=week&view=personal')).body.entries[0].score, 1);
  assert.match(snapshot.snapshotPolicy, /周一 04:00/);
  assert.equal(snapshot.periodStart, new Date(boardBoundary(boundary - 1, 'week')).toISOString());
  assert.equal(snapshot.periodEnd, snapshot.snapshotAt);
  assert.deepEqual((await api(base, '/api/board?type=heat&period=week', undefined, explorerB)).body.entries, []);
  store.close(); store = createStore(filename); const restarted = await startServer(t, { store }); t.after(() => store.close());
  assert.deepEqual((await api(restarted, '/api/board?type=heat&period=week')).body, snapshot);
});

test('日周月快照使用各自边界和完整上一周期，当前周期边界记录不重复计数', async (t) => {
  const base = await startServer(t);
  for (const period of ['day', 'week', 'month']) {
    const snapshot = (await api(base, `/api/board?type=heat&period=${period}`)).body;
    const boundary = boardBoundary(Date.now(), period);
    assert.equal(snapshot.snapshotAt, new Date(boundary).toISOString());
    assert.equal(snapshot.periodStart, new Date(boardBoundary(boundary - 1, period)).toISOString());
    assert.equal(snapshot.periodEnd, new Date(boundary).toISOString());
    assert.equal(snapshot.periodComplete, true);
    const current = (await api(base, `/api/board?type=heat&period=${period}&view=personal`)).body;
    assert.equal(current.periodStart, snapshot.periodEnd);
    assert.equal(current.periodComplete, false);
  }
});
