import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as engine from './src/engine.js';
import { getOfficialAdventures, planAdventure } from './src/adventure.js';
import { validGame, loadProgress, STORAGE_KEY } from './src/storage.js';
import { buildBoard, buildProfile, routeSummary, adventureStats, boardBoundary, attachBoardDelta } from './src/community.js';
import { createStore, hash, fail } from './services/store.js';
import { createMcpClient } from './services/mcp.js';
import { createWalkingRouter } from './services/walking-route.js';
import { getServiceModules } from './services/catalog.js';
import { randomUUID } from 'node:crypto';
import { addAiNarrative, getAiConfig, AI_TIMEOUT_MS } from './src/ai.js';

const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const BODY_LIMIT = 16 * 1024;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function readBody(request, limit = BODY_LIMIT) {
  if (Number(request.headers['content-length']) > limit) {
    request.resume();
    return Promise.reject(requestError('请求内容过长，请缩短兴趣描述。', 413));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    request.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        settled = true;
        chunks.length = 0;
        reject(requestError('请求内容过长，请缩短兴趣描述。', 413));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(requestError('请求内容不是有效的 JSON。'));
      }
    });
    request.on('error', () => {
      if (settled) return;
      settled = true;
      reject(requestError('请求被中断。'));
    });
  });
}

function validatePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw requestError('请选择有效的探索偏好。');
  if (typeof value.themeId !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(value.themeId)) throw requestError('请选择有效的探索主题。');
  if (!['half', 'full'].includes(value.duration)) throw requestError('探索时长仅支持半日或全天。');
  if (!['walk', 'bike', 'metro'].includes(value.transport)) throw requestError('请选择步行、骑行或地铁。');
  if (value.interest !== undefined && (typeof value.interest !== 'string' || value.interest.length > 120)) throw requestError('兴趣描述最多 120 个字符。');
  if (value.format !== undefined && !['region_unlock', 'zone_unlock', 'score_rogaine', 'sequential_chain'].includes(value.format)) throw requestError('请选择有效的探索玩法。');
  if (value.scope !== undefined && !['district', 'city'].includes(value.scope)) throw requestError('当前仅支持上海单区或市内探索。');
  if (value.city !== undefined && value.city !== '上海') throw requestError('当前仅开放上海。');
  if (value.groupSize !== undefined && value.groupSize !== 1) throw requestError('当前仅开放单人探索。');
  return {
    themeId: value.themeId,
    duration: value.duration,
    transport: value.transport,
    interest: (value.interest || '').trim(),
    ...(value.format === undefined ? {} : { format: value.format === 'zone_unlock' ? 'region_unlock' : value.format }),
    ...(value.scope === undefined ? {} : { scope: value.scope }),
    ...(value.city === undefined ? {} : { city: value.city }),
    ...(value.groupSize === undefined ? {} : { groupSize: value.groupSize }),
  };
}

function allowedStaticPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.split('?')[0]);
  } catch {
    return null;
  }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some((part) => part === '.' || part === '..')) return null;
  if (pathname === '/sw.js') return 'sw.js';
  if (pathname === '/' || pathname === '/index.html' || /^\/a\/[a-zA-Z0-9-]+$/.test(pathname)) return 'index.html';
  if (!/^\/(src|public)\/[a-zA-Z0-9_./-]+$/.test(pathname)) return null;
  if (pathname.split('/').some((part) => part.startsWith('.')) || pathname === '/src/ai.js') return null;
  const extension = path.extname(pathname);
  if (pathname.startsWith('/src/') && !['.js', '.css', '.svg'].includes(extension)) return null;
  if (!MIME_TYPES[extension] || extension === '.html') return null;
  return pathname.slice(1);
}

export function createServer({
  env = process.env,
  fetchImpl = globalThis.fetch,
  routePlanner = engine.planRoute,
  root = PROJECT_ROOT,
  logger = console,
  aiTimeoutMs = AI_TIMEOUT_MS,
  dbPath = env.METROPUZZLE_DB_PATH || path.join(PROJECT_ROOT, '.local', 'metropuzzle.sqlite'),
  store: providedStore,
  adventureGenerator,
  mcpClient,
} = {}) {
  const store = providedStore || createStore(dbPath);
  const mcp = mcpClient || createMcpClient({ env, fetchImpl, cache: store.cache, logger });
  const walkingRoute = createWalkingRouter({ env, fetchImpl, cache: store.cache, logger });
  const official = getOfficialAdventures();
  for (const route of official) store.putAdventure(route);
  const server = http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; worker-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const pathname = (request.url || '/').split('?')[0];
    try {
      if (pathname === '/api/config') {
        if (request.method !== 'GET') {
          response.setHeader('Allow', 'GET');
          return sendJson(response, 405, { error: '此接口仅支持 GET。' });
        }
        return sendJson(response, 200, { aiEnabled: Boolean(getAiConfig(env)), startPolicy: 'theme', mcpEnabled: mcp.configured, persistence: 'local-sqlite', accountMode: 'anonymous-local', teamsEnabled: false });
      }
      if (pathname === '/api/routes') {
        if (request.method !== 'POST') {
          response.setHeader('Allow', 'POST');
          return sendJson(response, 405, { error: '此接口仅支持 POST。' });
        }
        if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          request.resume();
          return sendJson(response, 415, { error: '请使用 application/json 提交探索偏好。' });
        }
        const preferences = validatePreferences(await readBody(request));
        let route;
        try {
          route = routePlanner(preferences);
        } catch (error) {
          if (error instanceof TypeError || error instanceof RangeError || error?.code === 'INVALID_PREFERENCES') throw requestError('探索偏好不受支持，请重新选择。');
          throw error;
        }
        const result = await addAiNarrative(route, { env, fetchImpl, timeoutMs: aiTimeoutMs, logger });
        return sendJson(response, 200, result);
      }

      const url = new URL(request.url || '/', 'http://localhost');
      const privateOwner = () => {
        const token = request.headers['x-explorer-id'];
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) throw fail('需要本机匿名探索标识。', 401);
        return store.visitor(token);
      };
      const optionalOwner = () => request.headers['x-explorer-id'] ? privateOwner() : null;
      const method = (expected) => { if (request.method !== expected) { response.setHeader('Allow', expected); throw fail(`此接口仅支持 ${expected}。`, 405); } };
      const body = async (limit = 64 * 1024) => {
        if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') { request.resume(); throw fail('请使用 application/json。', 415); }
        const value = await readBody(request, limit);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('请求内容应为 JSON 对象。');
        return value;
      };
      const getAdventure = (id, owner) => { const route = store.adventure(id, owner); if (!route) throw fail('活动不存在或不可访问。', 404); return route; };
      const getSession = (id, owner) => { const session = store.session(id, owner); if (!session) throw fail('探索记录不存在或不可访问。', 404); return session; };
      if (pathname === '/api/walking-route') {
        method('POST');
        const input = await body(8 * 1024);
        // 只接收已展示的坐标，不按活动 ID 查询或返回任何隐藏地点。
        return sendJson(response, 200, await walkingRoute(input.points));
      }
      if (pathname === '/api/shelf') {
        method('GET'); const owner = optionalOwner(); const sessions = owner ? store.sessions(owner) : [];
        const items = store.publicAdventures().map((route) => ({ ...routeSummary(route, adventureStats(sessions, route.id)), sessionState: sessions.find((s) => s.adventureId === route.id && !s.game.completedAt) || null }));
        // 货架续玩只传状态标识，不把整个会话或隐藏题目放入公共卡片。
        for (const item of items) if (item.sessionState) item.sessionState = { id: item.sessionState.id, completedCount: item.sessionState.game.solved.length, updatedAt: item.sessionState.updatedAt };
        return sendJson(response, 200, { items, source: 'local', computedAt: new Date().toISOString() });
      }
      if (pathname === '/api/adventures/generate') {
        method('POST'); const owner = privateOwner(); const preferences = validatePreferences(await body(BODY_LIMIT));
        const controller = new AbortController();
        response.on('close', () => { if (!response.writableEnded) controller.abort(); });
        response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
        const emit = (event, value) => { if (!response.destroyed) response.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`); };
        try {
          const generate = adventureGenerator || (await import('./agent/pipeline.js')).generateAdventure;
          const { route, report } = await generate(preferences, { routePlanner: planAdventure, env, fetchImpl, logger, aiTimeoutMs, signal: controller.signal, onStage: (stage) => emit('stage', stage), cache: store.cache, groundingProvider: mcp.groundingProvider });
          if (controller.signal.aborted) return;
          const adventure = { ...route, id: `generated-${randomUUID()}`, origin: 'generated' };
          store.putAdventure(adventure, owner);
          const runId = store.putRun(owner, report);
          emit('result', { adventure, report, runId }); response.end();
        } catch (error) {
          logger.warn?.('[server] 生成未完成。', error?.name || 'Error');
          const runId = error.report ? store.putRun(owner, error.report) : null;
          emit('error', { error: '生成未能完成，可以返回货架选择精选探索。', code: error.code || 'GENERATION_FAILED', runId }); response.end();
        }
        return;
      }
      const adventureMatch = pathname.match(/^\/api\/adventures\/([^/]+)(\/services)?$/);
      if (adventureMatch) {
        method('GET'); const owner = optionalOwner(); let route = getAdventure(decodeURIComponent(adventureMatch[1]), owner);
        if (!adventureMatch[2]) return sendJson(response, 200, { adventure: routeSummary(route, adventureStats(owner ? store.sessions(owner) : [], route.id)) });
        const selectedSession = url.searchParams.get('sessionId');
        const session = selectedSession ? getSession(selectedSession, privateOwner()) : null;
        if (session && session.adventureId !== route.id) throw fail('活动与会话不匹配。');
        if (session) route = session.game.route;
        const params = Object.fromEntries(url.searchParams);
        for (const key of ['nodeId', 'nextNodeId']) {
          if (!params[key]) continue;
          const point = route.stops.find((s) => s.id === params[key]);
          if (!point || !(session ? engine.isUnlocked(session.game, point.id) : point.initiallyVisible)) throw fail('地点尚未开放。', 403);
        }
        if (params.date && !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) throw fail('日期格式应为 YYYY-MM-DD。');
        params.refresh = params.refresh === 'true';
        return sendJson(response, 200, await getServiceModules(route, params, mcp));
      }
      if (pathname === '/api/sessions') {
        method('POST'); const owner = privateOwner(); const input = await body();
        if ((typeof input.adventureId !== 'string' && typeof input.shareSlug !== 'string') || !['onsite', 'demo'].includes(input.mode || 'onsite')) throw fail('请选择有效活动与体验模式。');
        let route;
        if (input.shareSlug) {
          const shared = store.shared(input.shareSlug);
          if (!shared?.adventureSnapshot) throw fail('分享活动不存在或不支持重新体验。', 404);
          const id = `shared-${hash(`${owner}:${input.shareSlug}`).slice(0, 32)}`;
          route = store.adventure(id, owner) || { ...shared.adventureSnapshot, id, origin: 'shared' };
          store.putAdventure(route, owner);
        } else route = getAdventure(input.adventureId, owner);
        const session = store.createSession(owner, route.id, { ...engine.createGame(route), mode: input.mode || 'onsite' }, input.mode || 'onsite');
        return sendJson(response, 201, { session });
      }
      if (pathname === '/api/sessions/import') {
        method('POST'); const owner = privateOwner(); const input = await body(2 * 1024 * 1024);
        if (!Array.isArray(input.games) || input.games.length > 50) throw fail('每次可导入最多 50 条旧记录。');
        const imported = []; let skipped = 0;
        for (const game of input.games) {
          if (!validGame(game)) { skipped += 1; continue; }
          const restored = loadProgress({ getItem: (key) => key === STORAGE_KEY ? JSON.stringify({ version: 2, active: game, history: [] }) : null }).data.active;
          if (!restored) { skipped += 1; continue; }
          const legacyKey = `${game.route.id}:${game.startedAt}`;
          const adventureId = `legacy-${hash(`${owner}:${legacyKey}`).slice(0, 32)}`;
          const route = { ...restored.route, id: adventureId, origin: 'imported' };
          store.putAdventure(route, owner);
          // 保留老路线 ID 在游戏快照中，避免升级破坏用户原记录。
          imported.push(store.createSession(owner, adventureId, restored, 'demo', legacyKey));
        }
        return sendJson(response, 200, { sessions: imported, imported: imported.length, skipped, notice: '旧记录按未核验的本机演示记录导入，不计入现场模式榜单。' });
      }
      const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)(?:\/(answer|hint|finish|proof|select|rating|rank))?$/);
      if (sessionMatch) {
        const owner = privateOwner(); const id = sessionMatch[1]; const action = sessionMatch[2];
        const current = getSession(id, owner);
        if (!action) { method('GET'); return sendJson(response, 200, { session: current }); }
        if (action === 'rank') {
          method('GET'); const board = buildBoard(store.sessions(owner), { type: 'skill', period: 'month', adventureId: current.adventureId });
          const at = board.entries.findIndex((entry) => entry.sessionId === id);
          return sendJson(response, 200, { source: 'local', eligible: at >= 0, rank: at >= 0 ? at + 1 : null, entry: board.entries[at] || null, previous: board.entries[at - 1] || null, next: at >= 0 ? board.entries[at + 1] || null : null, notice: at < 0 ? '未完成、演示模式或超出当前周期的记录不计入本机现场模式榜。' : board.notice });
        }
        method('POST'); const input = await body();
        if (input.opId !== undefined && (typeof input.opId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.opId))) throw fail('操作标识不正确。');
        if (input.version !== undefined && (!Number.isInteger(input.version) || input.version < 1)) throw fail('会话版本不正确。');
        if (input.answer !== undefined && (typeof input.answer !== 'string' || input.answer.length > 160)) throw fail('答案应为 160 字以内的文字。');
        const fingerprint = hash(JSON.stringify({ action, nodeId: input.nodeId || null, answer: input.answer ?? null, assisted: input.assisted === true, score: input.score ?? null, kind: input.kind ?? null, confirmed: input.confirmed ?? null, photoId: input.photoId ?? null }));
        const outcome = store.transaction(() => {
          const session = getSession(id, owner);
          if (input.opId) {
            const previous = store.operation(id, input.opId);
            if (previous) { if (previous.fingerprint !== fingerprint) throw fail('同一操作标识不能提交不同内容。', 409); return { ...previous.result, session }; }
          }
          if (input.version !== undefined && input.version !== session.version) throw fail('旅程已有新进度，请同步后重试。', 409, { session });
          let game = session.game; let result = {};
          if (action === 'rating') {
            if (!game.completedAt) throw fail('完成探索后才能评分。', 409);
            if (!Number.isInteger(input.score) || input.score < 1 || input.score > 5) throw fail('评分应为 1 至 5 星。');
            store.rating(id, owner, input.score); result = { correct: true, message: '评分已保存。' };
          } else {
            if (input.nodeId !== undefined) {
              if (typeof input.nodeId !== 'string' || !engine.isUnlocked(game, input.nodeId)) throw fail('地点尚未开放或不存在。', 403);
              game = engine.selectStop(game, input.nodeId);
            }
            if (action === 'select') { if (!input.nodeId) throw fail('请选择地点。'); result = { game }; }
            if (action === 'answer') result = engine.answer(game, input.answer || '');
            if (action === 'hint') result = { game: engine.hint(game), message: '提示已展开。' };
            if (action === 'proof') {
              if (!engine.completeTask) throw fail('当前任务不支持照片自报。', 422);
              if (input.photoId !== undefined && (typeof input.photoId !== 'string' || input.photoId.length > 160)) throw fail('照片引用不正确。');
              result = engine.completeTask(game, { kind: input.kind, confirmed: input.confirmed === true, photoId: input.photoId });
            }
            if (action === 'finish') {
              if (input.assisted === true) result = { game: engine.finishAssisted ? engine.finishAssisted(game) : game, message: '已使用终局辅助，请继续完成终点任务。' };
              else if (typeof input.answer === 'string') result = engine.solveFinale(game, input.answer);
              else result = { game: engine.beginFinale ? engine.beginFinale(game) : engine.advance(game), message: '已检查终局解锁条件。' };
            }
            game = result.game || game;
          }
          const updated = store.updateSession(id, owner, game);
          const responseValue = { session: updated, ...Object.fromEntries(Object.entries(result).filter(([key]) => key !== 'game')) };
          if (input.opId) store.putOperation(id, input.opId, fingerprint, responseValue);
          return responseValue;
        });
        return sendJson(response, 200, outcome);
      }
      if (pathname === '/api/me') { method('GET'); const owner = privateOwner(); return sendJson(response, 200, buildProfile(store.sessions(owner))); }
      if (pathname === '/api/board') {
        method('GET'); const owner = optionalOwner();
        try {
          const options = { type: url.searchParams.get('type') || 'heat', period: url.searchParams.get('period') || 'week', adventureId: url.searchParams.get('adventure') || '' };
          const view = url.searchParams.get('view') || 'snapshot';
          if (!['snapshot', 'personal'].includes(view)) throw fail('请选择每日快照或个人实时视图。');
          const sessions = owner ? store.sessions(owner) : [];
          if (view === 'personal') return sendJson(response, 200, buildBoard(sessions, options));
          const boundary = boardBoundary(Date.now(), options.period);
          const snapshotOwner = `${owner || 'anonymous-public'}:calendar-v1`;
          const snapshot = (at) => {
            const stored = store.boardSnapshot(snapshotOwner, options.type, options.period, options.adventureId, at);
            if (stored) return stored;
            const known = sessions.map((session) => ({ ...session, rating: session.ratedAt && Date.parse(session.ratedAt) < at ? session.rating : null }));
            const schedule = { day: '每日 04:00', week: '周一 04:00', month: '每月 1 日 04:00' }[options.period];
            const payload = { ...buildBoard(known, { ...options, now: at, completedPeriod: true }), view: 'snapshot', snapshotAt: new Date(at).toISOString(), computedAt: new Date().toISOString(), snapshotPolicy: `Asia/Shanghai ${schedule}；首次读取时汇总上一完整周期并冻结。` };
            return store.putBoardSnapshot(snapshotOwner, options.type, options.period, options.adventureId, at, payload);
          };
          return sendJson(response, 200, attachBoardDelta(snapshot(boundary), snapshot(boardBoundary(boundary - 1, options.period))));
        }
        catch (error) { if (error instanceof RangeError) throw fail(error.message); throw error; }
      }
      if (pathname === '/api/events') {
        method('POST'); const owner = privateOwner(); const input = await body();
        const allowed = new Set(['shelf_view', 'card_open', 'card_cta', 'time_slice_change', 'generate_entry_click', 'service_module_view', 'service_compare', 'service_handoff', 'service_return', 'service_handoff_abort', 'source_tag_stale', 'share_created']);
        if (!allowed.has(input.name)) throw fail('不支持的事件。');
        const payload = input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload) ? input.payload : {};
        const safe = Object.fromEntries(Object.entries(payload).filter(([k, v]) => ['adventureId', 'nodeId', 'kind', 'mode', 'sort', 'triggerReason', 'dwellMs'].includes(k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 300) : v]));
        const id = store.event(owner, input.name, safe, typeof input.opId === 'string' ? input.opId.slice(0, 128) : undefined);
        return sendJson(response, 201, { id, recorded: true });
      }
      const runMatch = pathname.match(/^\/api\/agent\/runs\/([^/]+)$/);
      if (runMatch) { method('GET'); const report = store.run(runMatch[1], privateOwner()); if (!report) throw fail('运行报告不存在或不可访问。', 404); return sendJson(response, 200, { report }); }
      if (pathname === '/api/share') {
        method('POST'); const owner = privateOwner(); const input = await body(); const session = getSession(input.sessionId, owner);
        if (!session.game.completedAt) throw fail('请完成探索后再创建存根分享。', 409);
        const adventureSnapshot = { ...session.game.route, id: session.adventureId };
        const payload = { adventure: routeSummary(adventureSnapshot), source: 'local-share', notice: '仅展示活动公开信息，不含个人照片、隐藏地点和解答。可凭此分享开始自己的探索。' };
        const slug = store.share(owner, { public: payload, adventureSnapshot }); return sendJson(response, 201, { slug, url: `/a/${slug}`, data: payload });
      }
      const shareMatch = pathname.match(/^\/api\/share\/([^/]+)$/);
      if (shareMatch) { method('GET'); const shared = store.shared(shareMatch[1]); if (!shared) throw fail('分享记录不存在。', 404); return sendJson(response, 200, shared.public || shared); }

      if (pathname.startsWith('/api/')) return sendJson(response, 404, { error: '接口不存在。' });
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.setHeader('Allow', 'GET, HEAD');
        return sendJson(response, 405, { error: '此资源仅支持 GET。' });
      }
      const relativePath = allowedStaticPath(request.url || '/');
      if (!relativePath) return sendJson(response, 404, { error: '未找到页面或资源。' });
      // 只公开界面资源，并校验真实路径以阻止符号链接越过项目目录。
      const [filePath, realRoot] = await Promise.all([realpath(path.join(root, relativePath)), realpath(root)]);
      if (!filePath.startsWith(`${realRoot}${path.sep}`)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      if (!allowedStaticPath(`/${path.relative(realRoot, filePath).split(path.sep).join('/')}`)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      const data = await readFile(filePath);
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': 'no-cache',
      });
      return response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return sendJson(response, 404, { error: '未找到页面或资源。' });
      if (error.status) return sendJson(response, error.status, { error: error.message, ...(error.session ? { session: error.session } : {}) });
      logger.error?.('[server] 请求处理失败。', error?.code || error?.name || 'UnknownError');
      return sendJson(response, 500, { error: '暂时无法完成请求，请稍后重试。' });
    }
  });
  server.store = store;
  server.once('close', () => { if (!providedStore) store.close(); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT 必须是 1 至 65535 的整数。');
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.on('error', (error) => {
      console.error('城境探谜启动失败：', error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请设置其他 PORT。` : error.code);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      const displayHost = host.includes(':') ? `[${host}]` : host;
      console.log(`城境探谜 · Local: http://${displayHost}:${port}`);
      console.log(getAiConfig() ? '模式：AI 选择起点 · 精选谜题' : '模式：按主题选择示范起点 · 精选路线与剧情（无需 API 密钥）');
    });
  }
}
