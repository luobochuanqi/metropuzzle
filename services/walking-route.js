import { setTimeout as wait } from 'node:timers/promises';
import { hash, fail } from './store.js';

const DEFAULT_URL = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot';
const TTL = 24 * 60 * 60 * 1000;
const inShanghai = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= 30.65 && lat <= 31.9 && lng >= 120.8 && lng <= 122.05;

export function walkingPoints(input) {
  if (!Array.isArray(input) || input.length < 2 || input.length > 24) throw fail('步行路线需要 2 至 24 个公开地点。');
  if (input.some(p => !p || !inShanghai(p.lat, p.lng))) throw fail('步行路线仅支持上海范围内的有效坐标。');
  const points = input.map(p => ({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }));
  if (new Set(points.map(p => `${p.lat},${p.lng}`)).size < 2) throw fail('请选择至少两个不同地点。');
  return points;
}

export function parseWalkingRoute(data, count) {
  if (['NoRoute', 'NoSegment'].includes(data?.code)) throw fail('这些地点之间暂未找到可通行的步行路线。', 422);
  const route = data?.routes?.[0], coordinates = route?.geometry?.coordinates;
  const validGeometry = route?.geometry?.type === 'LineString' && Array.isArray(coordinates) && coordinates.length >= 2 && coordinates.length <= 50000 && coordinates.every(p => Array.isArray(p) && p.length === 2 && inShanghai(p[1], p[0]));
  const validSnap = Array.isArray(data?.waypoints) && data.waypoints.length === count && data.waypoints.every(p => Number.isFinite(p.distance) && p.distance >= 0 && p.distance <= 200);
  if (data?.code !== 'Ok' || !validGeometry || !validSnap || !Number.isFinite(route.distance) || route.distance < 0 || route.distance > 100000 || !Number.isFinite(route.duration) || route.duration < 0 || route.duration > 172800) throw fail('步行路线数据不完整，请稍后重试。', 502);
  return { geometry: { type: 'LineString', coordinates }, distanceMeters: route.distance, durationSeconds: route.duration, mode: 'foot', source: 'OSRM / OpenStreetMap', computedAt: new Date().toISOString() };
}

export function createWalkingRouter({ env = {}, fetchImpl = globalThis.fetch, cache, logger = console, timeoutMs = 12000, intervalMs = 1100 } = {}) {
  // 服务端固定使用步行图；不能把汽车路由接口改名为 foot 冒充步行。
  const endpoint = (env.WALKING_ROUTER_URL || DEFAULT_URL).replace(/\/+$/, '');
  const pending = new Map(), failures = new Map();
  let gate = Promise.resolve(), lastStarted = 0;
  return async function walkingRoute(input) {
    const points = walkingPoints(input);
    const key = `walking:v1:${hash(`${endpoint}:${JSON.stringify(points)}`)}`;
    const cached = await cache?.get(key);
    if (cached) return cached;
    if (pending.has(key)) return pending.get(key);
    const previous = failures.get(key);
    if (previous && previous.until > Date.now()) throw previous.error;
    if (pending.size >= 4) throw fail('步行路线服务繁忙，请稍后重试。', 429);
    const job = (async () => {
      // 全局排队保证公共服务每秒最多一次；同一路线合并请求并缓存一天。
      const slot = gate.then(async () => { await wait(Math.max(0, lastStarted + intervalMs - Date.now())); lastStarted = Date.now(); });
      gate = slot.catch(() => {});
      await slot;
      const url = new URL(`${endpoint}/${points.map(p => `${p.lng},${p.lat}`).join(';')}`);
      url.search = new URLSearchParams({ overview: 'full', geometries: 'geojson', steps: 'false', alternatives: 'false', generate_hints: 'false', radiuses: points.map(() => '200').join(';') });
      try {
        const response = await fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': 'Metropuzzle/0.1 (+https://github.com/luobochuanqi/metropuzzle)' }, signal: AbortSignal.timeout(timeoutMs) });
        if (response.status === 429) throw fail('步行路线服务繁忙，请稍后重试。', 429);
        if (!response.ok && response.status !== 400) throw fail('步行路线服务暂不可用，请稍后重试。', 502);
        const text = await response.text();
        if (text.length > 2 * 1024 * 1024) throw fail('步行路线数据过大，请减少地点。', 502);
        const result = parseWalkingRoute(JSON.parse(text), points.length);
        await cache?.set(key, result, TTL);
        failures.delete(key);
        return result;
      } catch (cause) {
        const error = cause.status ? cause : fail('步行路线暂未载入，请稍后重试。', 502);
        logger.warn?.('步行路由请求失败：', error.status);
        failures.set(key, { error, until: Date.now() + 30000 });
        if (failures.size > 100) failures.delete(failures.keys().next().value);
        throw error;
      }
    })();
    pending.set(key, job);
    try { return await job; } finally { pending.delete(key); }
  };
}
