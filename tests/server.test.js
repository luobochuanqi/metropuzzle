import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createServer } from '../server.mjs';
import { addAiNarrative } from '../src/ai.js';
import { planRoute } from '../src/engine.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk', interest: '建筑' };
const aiEnv = { AI_BASE_URL: 'https://provider.example/v1', AI_MODEL: 'narrative-model', AI_API_KEY: 'test-server-only-secret' };
const logger = { warn() {}, error() {} };
const route = {
  id: 'test-route',
  title: '江岸的来信',
  themeName: '历史人文',
  interest: '建筑',
  source: 'curated',
  intro: '这是一段虚构的城市探案故事。请跟随信件寻找沿途留下的线索。',
  stops: [
    { id: 'first', name: '第一站', story: '第一站的故事', coordinates: { lat: 31.2, lng: 121.4 }, question: '现场谜题', answers: ['原答案'], hints: ['原提示'], clue: { symbol: '城' } },
    { id: 'second', name: '第二站', story: '第二站的故事', coordinates: { lat: 31.21, lng: 121.41 }, question: '另一个谜题', answers: ['另一个答案'], hints: ['另一个提示'], clue: { symbol: '市' } },
  ],
  finale: { answer: '城市', explanation: '原终局解释' },
};

const narrative = {
  startStopId: 'second',
  title: '来自城市的密信',
  intro: '这是一段虚构的探案故事。一封没有署名的来信，邀请你仔细观察这座城市。',
  stories: [
    { id: 'first', story: '信件上的笔迹在这里变得清晰。请仔细观察眼前的场景，寻找属于你的答案。' },
    { id: 'second', story: '城市的记忆藏在日常的细节中。你打开信封，开始寻找这个地点留给你的提示。' },
  ],
};

function providerResponse(value) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }), { headers: { 'Content-Type': 'application/json' } });
}

async function startServer(t, options = {}) {
  const server = createServer({ env: {}, logger, routePlanner: () => structuredClone(route), ...options });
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
  assert.deepEqual(body, { aiEnabled: true, startPolicy: 'theme' });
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

test('AI selects only a candidate start and preserves verified content during narrative replacement', async () => {
  let received;
  let reorderId;
  const result = await addAiNarrative(route, {
    env: aiEnv,
    logger,
    fetchImpl: async (url, options) => { received = { url, options }; return providerResponse(narrative); },
    routeReorder: (input, id) => { reorderId = id; return { ...input, stops: [...input.stops].reverse() }; },
  });
  assert.equal(received.url, 'https://provider.example/v1/chat/completions');
  assert.equal(received.options.headers.Authorization, `Bearer ${aiEnv.AI_API_KEY}`);
  assert.equal(reorderId, 'second');
  assert.equal(result.stops[0].id, 'second');
  assert.equal(result.source, 'ai-assisted');
  assert.equal(result.narrativeSource, 'ai');
  assert.equal(result.title, narrative.title);
  assert.deepEqual(result.stops[0].answers, route.stops[1].answers);
  assert.deepEqual(result.stops[0].coordinates, route.stops[1].coordinates);
  assert.deepEqual(result.finale, route.finale);
  assert.equal(route.stops[0].story, '第一站的故事');
});

test('AI invalid schema, unknown start, duplicate stops and HTTP failures retain the curated route', async () => {
  const providers = [
    async () => providerResponse({ ...narrative, startStopId: 'invented-location' }),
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

test('AI reveals no future stop in the title or intro and no other stop in individual stories', async () => {
  const leaks = [
    { ...narrative, title: '前往第一站的城市来信' },
    { ...narrative, intro: `${narrative.intro}接下来我们将前往第一站。` },
    { ...narrative, stories: narrative.stories.map((story, index) => index === 0 ? { ...story, story: `${story.story}然后前往第二站。` } : story) },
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

test('AI name screening covers known short names and bracketed names without forbidding its own stop', async () => {
  for (const [id, name, leakedName] of [
    ['peace', '和平饭店北楼', '和平饭店'],
    ['garden', '云端花园（南门）', '云端花园'],
  ]) {
    const candidates = { ...route, stops: [{ ...route.stops[0], id, name }, route.stops[1]] };
    const output = {
      ...narrative,
      intro: `${narrative.intro}你会在${leakedName}找到下一段故事。`,
      stories: [{ ...narrative.stories[0], id }, narrative.stories[1]],
    };
    const result = await addAiNarrative(candidates, { env: aiEnv, logger, fetchImpl: async () => providerResponse(output) });
    assert.equal(result.narrativeSource, 'curated', leakedName);
  }
  const safe = {
    ...narrative,
    title: '第二站的城市来信',
    intro: `${narrative.intro}第二站是你的起点。`,
    stories: narrative.stories.map((story, index) => ({ ...story, story: `${route.stops[index].name}的信封已经打开。${story.story}` })),
  };
  const result = await addAiNarrative(route, {
    env: aiEnv,
    logger,
    fetchImpl: async () => providerResponse(safe),
    routeReorder: (input) => ({ ...input, stops: [...input.stops].reverse() }),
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

test('routes API integrates AI start selection with the real engine and reassigns finale clues', async (t) => {
  const planned = planRoute(preferences);
  const aiNarrative = {
    ...narrative,
    startStopId: planned.stops.at(-1).id,
    stories: planned.stops.map((stop) => ({ id: stop.id, story: '【虚构剧情】一封来自城市的信件在这里等待着你。请认真观察眼前的建筑，继续收集线索。' })),
  };
  const base = await startServer(t, {
    routePlanner: () => structuredClone(planned),
    env: aiEnv,
    fetchImpl: async () => providerResponse(aiNarrative),
  });
  const response = await post(base, preferences);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.source, 'ai-assisted');
  assert.equal(body.stops[0].id, aiNarrative.startStopId);
  assert.equal(body.stops.map((stop) => stop.clue.symbol).join(''), body.finale.answer);
  assert.ok(Number.isFinite(body.estimatedMinutes));
  assert.ok(Number.isFinite(body.distanceKm));
  for (const stop of body.stops) {
    const original = planned.stops.find((candidate) => candidate.id === stop.id);
    assert.deepEqual(stop.answers, original.answers);
    assert.deepEqual(stop.coordinates, original.coordinates);
    assert.equal(stop.question, original.question);
  }
});
