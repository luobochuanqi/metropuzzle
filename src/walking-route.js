// 选择地点会重绘地图；复用同一请求，避免重复计算或把旧响应画到新地图上。
export function createWalkingRouteLoader({ fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const requests = new Map();
  return function loadWalkingRoute(points, { retry = false } = {}) {
    const body = { points: points.map(p => ({ lat: p.coordinates.lat, lng: p.coordinates.lng })) };
    const key = JSON.stringify(body), existing = requests.get(key);
    if (existing && (existing.pending || (!retry && existing.expires > now()))) return existing.promise;
    const entry = { pending: true, expires: Infinity };
    entry.promise = (async () => {
      try {
        const response = await fetchImpl('/api/walking-route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: key, signal: AbortSignal.timeout(20000) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '步行路线暂未载入');
        if (data.mode !== 'foot' || data.geometry?.type !== 'LineString' || !Array.isArray(data.geometry.coordinates) || data.geometry.coordinates.length < 2) throw new Error('步行路线数据不完整');
        entry.expires = now() + 5 * 60 * 1000;
        return data;
      } catch (error) { entry.expires = now() + 30000; throw error; }
      finally { entry.pending = false; }
    })();
    requests.set(key, entry);
    if (requests.size > 40) requests.delete(requests.keys().next().value);
    return entry.promise;
  };
}

export const loadWalkingRoute = createWalkingRouteLoader();
export function walkingRouteLabel(route) {
  const distance = route.distanceMeters < 1000 ? `${Math.round(route.distanceMeters)} 米` : `${(route.distanceMeters / 1000).toFixed(1)} 公里`;
  return `步行 ${distance} · 约 ${Math.max(1, Math.ceil(route.durationSeconds / 60))} 分钟`;
}
