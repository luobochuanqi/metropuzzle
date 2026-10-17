import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_TIMEOUT_MS, addAiNarrative, getAiConfig } from '../src/ai.js';
import { planRoute } from '../src/engine.js';

const env = { AI_BASE_URL: 'https://provider.example/v1', AI_MODEL: 'test-model', AI_API_KEY: 'test-private-provider-key' };
const route = planRoute({ themeId: 'history', duration: 'full', transport: 'walk' });
const narrative = {
  startStopId: route.initialVisibleIds[0],
  title: '城市观察档案',
  intro: '这是一段虚构的城市观察故事。一份未完成的档案，等待你用亲眼所见的细节补全。',
  stories: route.stops.map(({ id }) => ({ id, story: '【虚构剧情】信封里留下了一张空白的记录卡。你将用眼前固定景观中的细节，补全这段城市记忆。' })),
};
const quiet = { warn() {} };
const textResponse = (content) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }));
function response(finishReason = 'stop') {
  return new Response(JSON.stringify({ choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(narrative) } }], usage: { total_tokens: 123 } }));
}

test('兼容接口的完整 JSON 代码块可解析，额外文字和非法地点仍被拒绝', async () => {
  const json = JSON.stringify(narrative);
  for (const content of [`\`\`\`json\n${json}\n\`\`\``, `\`\`\`\n${json}\n\`\`\``]) {
    const result = await addAiNarrative(route, { env, logger: quiet, fetchImpl: async () => textResponse(content) });
    assert.equal(result.narrativeSource, 'ai');
  }
  for (const content of [`说明\n\`\`\`json\n${json}\n\`\`\``, `\`\`\`json\n${json}\n\`\`\`\n额外说明`, `\`\`\`js\n${json}\n\`\`\``, `\`\`\`json\n${json}\n\`\`\`\n\`\`\`json\n{}\n\`\`\``]) {
    const result = await addAiNarrative(route, { env, logger: quiet, fetchImpl: async () => textResponse(content) });
    assert.equal(result.generationMeta.failureCode, 'invalid_json');
    assert.equal(result.narrativeSource, 'curated');
  }
  const invalid = JSON.stringify({ ...narrative, startStopId: 'unknown-hidden-place' });
  const rejected = await addAiNarrative(route, { env, logger: quiet, fetchImpl: async () => textResponse(`\`\`\`json\n${invalid}\n\`\`\``) });
  assert.equal(rejected.generationMeta.failureCode, 'constraint');
  assert.equal(rejected.narrativeSource, 'curated');
});

test('AI configuration validates provider options and includes them in the cache fingerprint input', () => {
  const defaults = getAiConfig(env);
  assert.equal(defaults.endpoint, 'https://provider.example/v1/chat/completions');
  assert.equal(defaults.tokenLimitField, 'max_tokens');
  assert.equal(defaults.reasoningEffort, null);
  assert.equal(defaults.strictSchema, false);
  assert.equal(getAiConfig({ ...env, AI_BASE_URL: 'https://provider.example/v1/chat/completions/' }).endpoint, defaults.endpoint);
  for (const effort of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
    const config = getAiConfig({ ...env, AI_REASONING_EFFORT: ` ${effort} ` });
    assert.equal(config.reasoningEffort, effort);
    assert.notEqual(JSON.stringify(config), JSON.stringify(defaults));
  }
  for (const changes of [{ AI_TOKEN_LIMIT_FIELD: 'max_completion_tokens' }, { AI_STRICT_SCHEMA: 'true' }]) {
    assert.notEqual(JSON.stringify(getAiConfig({ ...env, ...changes })), JSON.stringify(defaults));
  }
  for (const changes of [{ AI_REASONING_EFFORT: 'unknown' }, { AI_TOKEN_LIMIT_FIELD: 'invented_tokens' }, { AI_STRICT_SCHEMA: 'yes' }]) {
    assert.equal(getAiConfig({ ...env, ...changes }), null);
  }
});

test('default requests retain standard Chat Completions fields and explicitly request lowercase json', async () => {
  let request;
  const result = await addAiNarrative(route, { env, logger: quiet, fetchImpl: async (url, options) => { request = { url, options }; return response(); } });
  assert.equal(result.narrativeSource, 'ai');
  assert.equal(request.options.redirect, 'error');
  assert.equal(request.options.headers.Authorization, `Bearer ${env.AI_API_KEY}`);
  const body = JSON.parse(request.options.body);
  assert.equal(body.temperature, 0.7);
  assert.equal(body.max_tokens, 1800);
  assert.equal('max_completion_tokens' in body, false);
  assert.equal('reasoning_effort' in body, false);
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.ok(body.messages.every(({ content }) => content.includes('json')));
  assert.match(body.messages[0].content, /序章目标80至120字，每站剧情目标60至100字/);
  const input = JSON.parse(body.messages[1].content);
  assert.equal(input.outputFormat, 'json');
  assert.deepEqual(input.initialVisibleIds, route.initialVisibleIds);
  assert.equal(JSON.stringify(input).includes(env.AI_API_KEY), false);
});

test('provider completion-token and reasoning options are sent without conflicting parameters', async () => {
  for (const effort of ['none', 'medium']) {
    let body;
    const result = await addAiNarrative(route, {
      env: { ...env, AI_REASONING_EFFORT: effort, AI_TOKEN_LIMIT_FIELD: 'max_completion_tokens', AI_STRICT_SCHEMA: 'true' },
      logger: quiet,
      fetchImpl: async (_url, options) => { body = JSON.parse(options.body); return response(); },
    });
    assert.equal(result.narrativeSource, 'ai');
    assert.equal(body.max_completion_tokens, 1800);
    assert.equal('max_tokens' in body, false);
    assert.equal(body.reasoning_effort, effort);
    assert.equal('temperature' in body, effort === 'none');
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.response_format.json_schema.strict, true);
  }
});

test('strict narrative schema includes every public and hidden stop while task answers stay server-side', async () => {
  const fixture = structuredClone(route);
  for (const stop of fixture.stops) {
    stop.question = 'PRIVATE_QUESTION_NOT_FOR_PROVIDER';
    stop.answers = ['PRIVATE_ANSWER_NOT_FOR_PROVIDER'];
    stop.hints = ['PRIVATE_HINT_NOT_FOR_PROVIDER'];
  }
  let body;
  const result = await addAiNarrative(fixture, {
    env: { ...env, AI_STRICT_SCHEMA: 'true' }, logger: quiet,
    routeReorder: (input) => input,
    fetchImpl: async (_url, options) => { body = JSON.parse(options.body); return response(); },
  });
  assert.equal(result.narrativeSource, 'ai');
  const schema = body.response_format.json_schema.schema;
  const ids = fixture.stops.map(({ id }) => id);
  assert.deepEqual(schema.properties.startStopId.enum, fixture.initialVisibleIds);
  assert.equal(schema.properties.stories.minItems, ids.length);
  assert.equal(schema.properties.stories.maxItems, ids.length);
  assert.deepEqual(schema.properties.stories.items.properties.id.enum, ids);
  const input = JSON.parse(body.messages[1].content);
  assert.deepEqual(input.expectedStoryIds, ids);
  assert.ok(input.stops.some(({ visibility }) => visibility === 'hidden'));
  assert.ok(input.expectedStoryIds.length > input.initialVisibleIds.length);
  for (const stop of input.stops) {
    for (const field of ['question', 'answers', 'hints', 'task']) assert.equal(field in stop, false);
  }
  assert.equal(JSON.stringify(body).includes('PRIVATE_'), false);
  assert.match(body.messages[0].content, /不能因 hidden 而遗漏/);
  assert.match(body.messages[0].content, /禁止猜测、复述或改写任务指令与谜底/);
  assert.deepEqual(result.stops.map(({ answers }) => answers), fixture.stops.map(({ answers }) => answers));
});

test('truncated and filtered completions cannot pass by containing otherwise valid narrative JSON', async () => {
  for (const [finishReason, failureCode] of [['length', 'truncated'], ['content_filter', 'content_filter']]) {
    const result = await addAiNarrative(route, { env, logger: quiet, fetchImpl: async () => response(finishReason) });
    assert.equal(result.narrativeSource, 'curated');
    assert.equal(result.generationMeta.failureCode, failureCode);
    assert.equal(result.generationMeta.tokens, 123);
    assert.equal(result.generationMeta.modelCalls, 1);
    assert.deepEqual(result.stops, route.stops);
  }
});

test('diagnostics expose only allowlisted failure categories and numeric HTTP status', async () => {
  const cases = [
    { code: 'http', status: 401, fetchImpl: async () => new Response(`private upstream body ${env.AI_API_KEY}`, { status: 401 }) },
    { code: 'network', fetchImpl: async () => { throw Object.assign(new Error(env.AI_API_KEY), { code: env.AI_API_KEY, httpStatus: env.AI_API_KEY }); } },
    { code: 'invalid_json', fetchImpl: async () => new Response(env.AI_API_KEY) },
    { code: 'invalid_response', fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: null } }] })) },
    { code: 'constraint', fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ...narrative, startStopId: 'unknown' }) } }] })) },
  ];
  for (const entry of cases) {
    const logs = [];
    const result = await addAiNarrative(route, { env, logger: { warn(...args) { logs.push(args); } }, fetchImpl: entry.fetchImpl });
    assert.equal(result.narrativeSource, 'curated');
    assert.equal(result.generationMeta.failureCode, entry.code);
    assert.equal(result.generationMeta.httpStatus, entry.status);
    assert.equal(JSON.stringify({ result, logs }).includes(env.AI_API_KEY), false);
    assert.equal(JSON.stringify({ result, logs }).includes('private upstream body'), false);
  }
});

test('AI deadline aborts a stalled provider and reports a safe timeout category', async () => {
  assert.equal(AI_TIMEOUT_MS, 25_000);
  let signal;
  const startedAt = Date.now();
  const result = await addAiNarrative(route, {
    env, logger: quiet, timeoutMs: 10,
    fetchImpl: async (_url, options) => { signal = options.signal; return new Promise(() => {}); },
  });
  assert.ok(Date.now() - startedAt < 1000);
  assert.equal(signal.aborted, true);
  assert.equal(result.generationMeta.failureCode, 'timeout');
  assert.equal(result.narrativeSource, 'curated');
});

test('invalid optional configuration never sends credentials or calls the provider', async () => {
  let called = false;
  const result = await addAiNarrative(route, {
    env: { ...env, AI_TOKEN_LIMIT_FIELD: 'unsupported' }, logger: quiet,
    fetchImpl: async () => { called = true; return response(); },
  });
  assert.equal(called, false);
  assert.equal(result.generationMeta.outcome, 'unconfigured');
  assert.equal(result.generationMeta.modelCalls, 0);
});
