import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createMcpClient, parseMcpResponse, validateSchema } from '../services/mcp.js';
import { serviceTriggers, serviceItems, getServiceModules } from '../services/catalog.js';
import { createStore } from '../services/store.js';
const env = { CTRIP_MCP_URL: 'https://u.ctrip.com/faas/mcp', CTRIP_MCP_TOKEN: 'test-only-credential' };
const logger = { warn() {} };
function response(id, result, sse = false) { return new Response(sse ? `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n` : JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': sse ? 'text/event-stream' : 'application/json' } }); }
const schema = { type: 'object', properties: { cityName: { type: 'string' } }, required: ['cityName'], additionalProperties: false };
test('未配置与工具不在白名单时不访问远程服务', async () => {
  const client = createMcpClient({ env: {}, fetchImpl() { assert.fail('不应请求'); }, logger });
  assert.equal((await client.call('query_hotel', { cityName: '上海' })).status, 'unconfigured');
  assert.equal((await client.call('execute_shell', {})).status, 'unsupported');
});
test('真实工具定义校验、JSON/SSE解析、缓存与并发请求合并', async () => {
  let calls = 0; let headers;
  const client = createMcpClient({ env, logger, fetchImpl: async (_url, options) => {
    headers = options.headers; const request = JSON.parse(options.body);
    if (request.method === 'tools/list') return response(request.id, { tools: [{ name: 'query_ticket', inputSchema: schema }] });
    calls += 1; await new Promise((r) => setTimeout(r, 10));
    return response(request.id, { content: [{ type: 'text', text: JSON.stringify([{ name: '外观体验', h5Url: 'https://m.ctrip.com/example' }]) }] }, true);
  } });
  const invalid = await client.call('query_ticket', { invented: '上海' }); assert.equal(invalid.status, 'unsupported');
  const results = await Promise.all([client.call('query_ticket', { cityName: '上海' }), client.call('query_ticket', { cityName: '上海' })]);
  assert.equal(calls, 1); assert.equal(results[0].status, 'live'); assert.deepEqual(results[0].data, results[1].data);
  assert.equal((await client.call('query_ticket', { cityName: '上海' })).status, 'cached'); assert.equal(calls, 1);
  assert.equal(headers.Authorization, `Bearer ${env.CTRIP_MCP_TOKEN}`);
  assert.ok(!JSON.stringify(results).includes(env.CTRIP_MCP_TOKEN));
});
test('未知schema不猜参数，文档核实的hotel/train仍有明确回退', async () => {
  const methods = [];
  const client = createMcpClient({ env, logger, fetchImpl: async (_url, options) => { const req = JSON.parse(options.body); methods.push(req.method); if (req.method === 'tools/list') return response(req.id, { tools: [] }); return response(req.id, { content: [{ type: 'text', text: '查询无结果' }] }); } });
  assert.equal((await client.call('car_rental', { city: '上海' })).status, 'unsupported');
  assert.equal((await client.call('query_train', { fromCity: '上海', toCity: '苏州', departDate: '2026-10-20' })).status, 'empty');
  assert.equal(methods.filter((m) => m === 'tools/call').length, 1);
});
test('超时中断与过期缓存回退，不输出供应方错误或凭证', async () => {
  const cache = new Map(); let failing = false; let signal;
  const client = createMcpClient({ env, logger, timeoutMs: 15, cache: { async get(k) { return cache.get(k); }, async set(k, v) { cache.set(k, { ...v, expiresAt: '2000-01-01T00:00:00Z' }); } }, fetchImpl: async (_url, options) => {
    const req = JSON.parse(options.body); if (req.method === 'tools/list') return response(req.id, { tools: [{ name: 'query_hotel', inputSchema: schema }] });
    if (failing) { signal = options.signal; return new Promise(() => {}); }
    return response(req.id, { content: [{ type: 'text', text: '[{"name":"已缓存酒店"}]' }] });
  } });
  assert.equal((await client.call('query_hotel', { cityName: '上海' })).status, 'live'); failing = true;
  const stale = await client.call('query_hotel', { cityName: '上海' }); assert.equal(stale.status, 'stale'); assert.equal(signal.aborted, true);
  assert.ok(!JSON.stringify(stale).includes(env.CTRIP_MCP_TOKEN));
});
test('拒绝错误MCP信封、错误工具结果与不匹配的消息id', () => {
  assert.throws(() => parseMcpResponse('{"id":1,"error":{"message":"secret"}}', '', 1));
  assert.throws(() => parseMcpResponse('{"id":2,"result":{}}', '', 1));
  assert.throws(() => parseMcpResponse('{"id":1,"result":{"isError":true}}', '', 1));
  assert.equal(validateSchema({ cityName: 10 }, schema), false);
});
test('服务触发依赖上下文；骑行不等于汽车租赁，无真实数据时无价格库存', async () => {
  const route = { city: '上海', transport: 'bike', estimatedMinutes: 180, stops: [{ id: 'a', name: '公开点', initiallyVisible: true, coordinates: { lat: 31.2, lng: 121.4 }, hasTicket: true }, { id: 'b', coordinates: { lat: 31.201, lng: 121.401 } }] };
  assert.ok(!serviceTriggers(route, { nodeId: 'a', nextNodeId: 'b' }).some((t) => t.kind === 'car'));
  const result = await getServiceModules(route, { nodeId: 'a' }, createMcpClient({ env: {}, logger }));
  assert.equal(result.modules[0].status, 'unconfigured'); assert.deepEqual(result.modules[0].items, []);
  const rows = serviceItems([{ name: '车型', dailyPrice: 0, h5Url: 'javascript:alert(1)' }, { name: '有效条目', h5Url: 'https://m.ctrip.com/a' }], 'car_rental');
  assert.equal(rows[0].price, null); assert.equal(rows[0].bookingUrl, null); assert.equal(rows[1].bookingUrl, 'https://m.ctrip.com/a');
});
test('SQLite重启后保存活动会话评分事件缓存，用户隔离与事务回滚有效', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'metropuzzle-db-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'data.sqlite'); let store = createStore(filename);
  const owner = store.visitor('owner-a'); const other = store.visitor('owner-b');
  store.putAdventure({ id: 'adventure-a', title: '公开活动' });
  const s = store.createSession(owner, 'adventure-a', { startedAt: '2026-10-17', completedAt: '2026-10-17' });
  store.rating(s.id, owner, 5); store.event(owner, 'shelf_view', {}); await store.cache.set('one', { data: 'cached' }, 60000);
  const expiresAt = Date.now() + 60000; await store.cache.set('agent', { expiresAt, route: {} }, 60000);
  assert.throws(() => store.transaction(() => { store.event(owner, 'card_open', {}); throw new Error('rollback'); })); store.close();
  store = createStore(filename); t.after(() => store.close());
  assert.equal(store.session(s.id, owner).rating, 5); assert.equal(store.session(s.id, other), null);
  assert.equal(store.events(owner).length, 1); assert.equal((await store.cache.get('one')).data, 'cached');
  assert.equal((await store.cache.get('agent')).expiresAt, expiresAt);
});

test('补给只展示具有实际坐标且在300米内的条目，酒店按已知距离排序', () => {
  const point = { coordinates: { lat: 31.2, lng: 121.4 } };
  const data = [{ name: '远处', latitude: 31.3, longitude: 121.4 }, { name: '无坐标' }, { name: '附近', latitude: 31.2001, longitude: 121.4 }];
  assert.deepEqual(serviceItems(data, 'query_restaurant', point).map((item) => item.title), ['附近']);
  assert.deepEqual(serviceItems(data, 'query_hotel', point).map((item) => item.title), ['附近', '远处', '无坐标']);
});

test('旅游内容只传结构化候选证据，未知返回体不冒充live证据', async () => {
  let payload = { title: '未知响应', value: 42 };
  const client = createMcpClient({ env, logger, fetchImpl: async (_url, options) => {
    const req = JSON.parse(options.body);
    if (req.method === 'tools/list') return response(req.id, { tools: [{ name: 'query_content', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }] });
    return response(req.id, { content: [{ type: 'text', text: JSON.stringify(payload) }] });
  } });
  const unknown = await client.groundingProvider({ spec: { interest: '未知' } });
  assert.equal(unknown.status, 'unsupported'); assert.deepEqual(unknown.notes, []);
  payload = { notes: [{ articleId: 'example', title: '文章标题', content: '固定地标描述', poiList: [{ name: '公开点' }], url: 'https://example.org/article' }] };
  const known = await client.groundingProvider({ spec: { interest: '地标' } });
  assert.equal(known.status, 'live'); assert.equal(known.notes[0].articleId, 'example'); assert.equal(typeof known.notes[0], 'object');
});
