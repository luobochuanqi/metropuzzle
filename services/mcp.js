import { createHash } from 'node:crypto';

export const MCP_TOOLS = new Set(['query_hotel', 'query_ticket', 'query_flight', 'query_flight_calendar_ctrip', 'query_flight_calendar_trip', 'query_train', 'query_tour', 'query_bus', 'car_rental', 'query_content', 'query_rank', 'query_restaurant']);
const DOCUMENTED_SCHEMAS = {
  query_hotel: { type: 'object', properties: { cityName: { type: 'string', minLength: 1 } }, required: ['cityName'], additionalProperties: false },
  query_train: { type: 'object', properties: { fromCity: { type: 'string', minLength: 1 }, toCity: { type: 'string', minLength: 1 }, departDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } }, required: ['fromCity', 'toCity', 'departDate'], additionalProperties: false },
};
const sha = (value) => createHash('sha256').update(value).digest('hex');
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const stamp = () => new Date().toISOString();
export function validateSchema(value, schema = {}) {
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  if (schema.anyOf) return schema.anyOf.some((s) => validateSchema(value, s));
  if (schema.type === 'object') {
    if (!object(value)) return false;
    if ((schema.required || []).some((key) => !Object.hasOwn(value, key))) return false;
    return Object.entries(value).every(([key, val]) => schema.properties?.[key] ? validateSchema(val, schema.properties[key]) : schema.additionalProperties !== false);
  }
  if (schema.type === 'array') return Array.isArray(value) && value.length <= (schema.maxItems ?? 100) && value.every((v) => validateSchema(v, schema.items || {}));
  if (schema.type === 'string') {
    if (typeof value !== 'string' || value.length < (schema.minLength || 0) || value.length > (schema.maxLength ?? 2000)) return false;
    if (schema.pattern) { try { if (schema.pattern.length < 300 && !new RegExp(schema.pattern).test(value)) return false; } catch { return false; } }
  }
  if (['number', 'integer'].includes(schema.type)) return Number.isFinite(value) && (schema.type !== 'integer' || Number.isInteger(value)) && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
  if (schema.type === 'boolean' && typeof value !== 'boolean') return false;
  return true;
}
export function parseMcpResponse(text, contentType = '', requestId) {
  let envelopes = [];
  if (/text\/event-stream/i.test(contentType) || /^event:|^data:/m.test(text)) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
      if (!data || data === '[DONE]') continue;
      try { envelopes.push(JSON.parse(data)); } catch { /* 心跳或非 JSON 消息不作为结果。 */ }
    }
  } else envelopes = [JSON.parse(text)];
  const result = envelopes.findLast((item) => object(item) && (requestId === undefined || item.id === requestId) && ('result' in item || 'error' in item));
  if (!result || result.error || result.result?.isError) throw new Error('MCP_RESULT_ERROR');
  return result.result;
}
export function createMcpClient({ env = process.env, fetchImpl = globalThis.fetch, cache, logger = console, timeoutMs = 8000 } = {}) {
  const token = typeof env.CTRIP_MCP_TOKEN === 'string' ? env.CTRIP_MCP_TOKEN.trim() : '';
  let endpoint;
  try { const url = new URL(env.CTRIP_MCP_URL || 'https://u.ctrip.com/faas/mcp'); if (!url.username && !url.password && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) endpoint = url.href; } catch { /* 配置错误显式降级。 */ }
  const configured = Boolean(token && endpoint);
  const memory = new Map(); const pending = new Map(); let sequence = 0;
  const safeCache = cache || { async get(key) { return memory.get(key); }, async set(key, value, ttl) { memory.set(key, { ...value, expiresAt: new Date(Date.now() + ttl).toISOString() }); } };
  const namespace = sha(`${endpoint || ''}:${token}`).slice(0, 16);
  let catalogue = null;
  async function rpc(method, params, { signal } = {}) {
    const id = ++sequence;
    const controller = new AbortController();
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    let timeout;
    try {
      return await Promise.race([
        (async () => {
          const response = await fetchImpl(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: combined });
          if (!response.ok || Number(response.headers.get('content-length')) > 4 * 1024 * 1024) throw new Error('MCP_HTTP_ERROR');
          const text = await response.text(); if (text.length > 4 * 1024 * 1024) throw new Error('MCP_RESPONSE_TOO_LARGE');
          return parseMcpResponse(text, response.headers.get('content-type') || '', id);
        })(),
        new Promise((_, reject) => { timeout = setTimeout(() => { controller.abort(); reject(new Error('MCP_TIMEOUT')); }, Math.min(12000, Math.max(10, timeoutMs))); }),
      ]);
    } finally { clearTimeout(timeout); }
  }
  async function discover({ signal, force = false } = {}) {
    if (!configured) return { status: 'unconfigured', tools: [], warnings: ['未配置携程 MCP 服务。'] };
    if (catalogue && !force) return catalogue;
    const key = `mcp:${namespace}:tools`;
    const cached = await safeCache.get(key);
    if (!force && cached && Date.parse(cached.expiresAt) > Date.now()) return (catalogue = { ...cached, status: 'cached' });
    try {
      const data = await rpc('tools/list', {}, { signal });
      if (!Array.isArray(data.tools)) throw new Error('MCP_SCHEMA_MISSING');
      const tools = data.tools.filter((t) => MCP_TOOLS.has(t.name) && object(t.inputSchema)).map((t) => ({ name: t.name, inputSchema: t.inputSchema, description: String(t.description || '').slice(0, 600) }));
      catalogue = { status: 'live', tools, fetchedAt: stamp(), expiresAt: new Date(Date.now() + 6 * 3600000).toISOString() };
      await safeCache.set(key, catalogue, 6 * 3600000); return catalogue;
    } catch { logger.warn?.('[MCP] 工具定义暂时不可用。'); return { status: 'error', tools: [], warnings: ['工具定义查询失败，仅可使用文档已核实的酒店和火车参数。'] }; }
  }
  async function call(name, args, { signal, force = false } = {}) {
    const basic = { tool: name, source: 'ctrip', fetchedAt: null, expiresAt: null };
    if (!MCP_TOOLS.has(name)) return { ...basic, status: 'unsupported', warnings: ['该工具不在允许范围内。'] };
    if (!configured) return { ...basic, status: 'unconfigured', warnings: ['未连接携程实时数据。'] };
    const listing = await discover({ signal });
    const schema = listing.tools.find((t) => t.name === name)?.inputSchema || DOCUMENTED_SCHEMAS[name];
    if (!schema) return { ...basic, status: 'unsupported', warnings: ['尚未取得该工具的真实参数定义，不能提交推测参数。'] };
    if (!object(args) || !validateSchema(args, schema)) return { ...basic, status: 'unsupported', warnings: ['请求参数与服务公布的定义不一致。'] };
    const canonical = JSON.stringify(Object.fromEntries(Object.entries(args).sort(([a], [b]) => a.localeCompare(b))));
    const key = `mcp:${namespace}:${name}:${sha(canonical)}`;
    const cached = await safeCache.get(key);
    if (!force && cached && Date.parse(cached.expiresAt) > Date.now()) return { ...cached, status: cached.status === 'empty' ? 'empty' : 'cached' };
    if (pending.has(key)) return pending.get(key);
    const work = (async () => {
      try {
        const result = await rpc('tools/call', { name, arguments: args }, { signal });
        const content = Array.isArray(result.content) ? result.content.filter((item) => item.type === 'text' && typeof item.text === 'string').map((item) => item.text).join('\n') : '';
        const empty = !content.trim() && !result.structuredContent || /^(查询无结果|暂无结果|no results?)\s*$/i.test(content.trim());
        let data = result.structuredContent ?? content;
        if (typeof data === 'string') { try { data = JSON.parse(data); } catch { /* 纯文本保持原状，不臆造响应字段。 */ } }
        const ttl = name === 'car_rental' ? 3600000 : ['query_content', 'query_rank'].includes(name) ? 6 * 3600000 : 10 * 60000;
        const value = { ...basic, status: empty ? 'empty' : 'live', fetchedAt: stamp(), expiresAt: new Date(Date.now() + ttl).toISOString(), data: empty ? null : data };
        await safeCache.set(key, value, ttl); return value;
      } catch {
        logger.warn?.('[MCP] 请求失败，保留探索主流程。');
        return cached ? { ...cached, status: 'stale', warnings: ['缓存已过期，数据可能已变化。'] } : { ...basic, status: 'error', warnings: ['携程数据暂时取不到，请稍后重试。'] };
      }
    })();
    pending.set(key, work); try { return await work; } finally { pending.delete(key); }
  }
  async function groundingProvider({ spec, candidates = [], signal } = {}) {
    if (!configured) return { status: 'unconfigured', contentStatus: 'unconfigured', rankingStatus: 'unconfigured', notes: [], rankings: [], sources: [], warnings: ['未连接外部证据服务，使用本地策划资料。'] };
    const listing = await discover({ signal });
    const contentSchema = listing.tools.find((t) => t.name === 'query_content')?.inputSchema;
    const rankSchema = listing.tools.find((t) => t.name === 'query_rank')?.inputSchema;
    const city = spec?.city || '上海';
    const contentArgs = { query: [spec?.interest || spec?.themeId || '', ...candidates.slice(0, 3).map((s) => s.name)].filter(Boolean).join(' '), city };
    const rankArgs = { city, chartType: '景点', size: 3 };
    const unavailable = { status: 'unsupported', warnings: ['该查询尚无可用的已验证参数组合。'] };
    // 两种证据并行查询；单个服务失效不能抹去另一个已取得的结果。
    const [contentResult, rankResult] = await Promise.all([
      contentSchema?.properties?.query && validateSchema(contentArgs, contentSchema) ? call('query_content', contentArgs, { signal }) : unavailable,
      rankSchema?.properties?.chartType && validateSchema(rankArgs, rankSchema) ? call('query_rank', rankArgs, { signal }) : unavailable,
    ]);
    const notes = [];
    const visit = (value, depth = 0) => {
      if (!value || typeof value !== 'object' || depth > 5 || notes.length >= 30) return;
      if (Array.isArray(value)) { value.slice(0, 60).forEach((item) => visit(item, depth + 1)); return; }
      // 只传响应中实际存在且可识别的笔记对象；不把原始 JSON 冒充文章证据。
      if ((typeof value.content === 'string' || typeof value.text === 'string') && (value.articleId || value.url || value.urlInfo || Array.isArray(value.poiList))) {
        const keys = ['articleId', 'noteId', 'title', 'content', 'text', 'urlInfo', 'url', 'articleUrl', 'poiList', 'shootTime', 'publishTime'];
        notes.push(Object.fromEntries(keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]])));
      } else Object.values(value).slice(0, 60).forEach((item) => visit(item, depth + 1));
    };
    visit(contentResult.data);
    const rankings = [];
    // 使用实测响应的命名层级，不递归猜测任意 name/rank 字段。
    if (Array.isArray(rankResult.data)) for (const board of rankResult.data.slice(0, 10)) {
      const title = board?.rankingBasicInfo?.title;
      const items = board?.rankingItemInfo?.itemList;
      if (typeof title !== 'string' || !Array.isArray(items)) continue;
      for (const item of items.slice(0, 50)) {
        const info = item?.itemBasicInfo;
        const rank = Number(info?.rank);
        if (typeof info?.businessName !== 'string' || !Number.isInteger(rank) || rank < 1 || rank > 10000) continue;
        rankings.push({ boardTitle: title.slice(0, 120), name: info.businessName.slice(0, 120), rank });
      }
    }
    const contentUnsupported = Boolean(contentResult.data) && notes.length === 0;
    const rankUnsupported = Boolean(rankResult.data) && rankings.length === 0;
    const contentStatus = contentUnsupported ? 'unsupported' : contentResult.status;
    const rankingStatus = rankUnsupported ? 'unsupported' : rankResult.status;
    const statuses = [contentStatus, rankingStatus];
    const status = ['live', 'cached', 'stale', 'empty', 'error', 'unsupported', 'unconfigured'].find((item) => statuses.includes(item)) || 'unsupported';
    return {
      status, contentStatus, rankingStatus, notes, rankings,
      sources: [
        ...(notes.length ? [{ provider: 'ctrip', tool: 'query_content', fetchedAt: contentResult.fetchedAt, status: contentStatus }] : []),
        ...(rankings.length ? [{ provider: 'ctrip', tool: 'query_rank', fetchedAt: rankResult.fetchedAt, status: rankingStatus }] : []),
      ],
      warnings: [...(contentResult.warnings || []), ...(rankResult.warnings || []), ...(contentUnsupported ? ['内容响应格式尚未适配，未作为候选证据使用。'] : []), ...(rankUnsupported ? ['榜单响应格式尚未适配，未作为推荐信号使用。'] : [])],
    };
  }
  return { configured, discover, call, groundingProvider };
}
