export const COMMUNITY_RULES = Object.freeze({
  skillSpeedWeight: 10, skillHintPenalty: 2, minimumElapsedMinutes: 1,
  minimumRatings: 10, minimumCompletions: 20,
  levelThresholds: [0, 5, 15, 30, 60, 100, 160, 240, 360],
  formula: '本机参考分 = 10 × 完成点位数 / 用时小时 − 2 × 提示总级数；计时最少按 1 分钟。',
  notice: '本机记录未经到访或反作弊核验，不代表携程平台排名。演示记录单独保留，不计入此榜。',
});
const completed = (session) => Boolean(session?.game?.completedAt);
const dateValue = (value) => { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : 0; };
export function hintsUsed(game) { return Object.values(game?.hintCounts || {}).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0) + (game?.finaleHints || 0); }
export function sessionScore(session) {
  const game = session.game;
  const elapsedHours = Math.max(COMMUNITY_RULES.minimumElapsedMinutes / 60, (dateValue(game.completedAt) - dateValue(game.startedAt)) / 3600000);
  return Math.round((COMMUNITY_RULES.skillSpeedWeight * game.solved.length / elapsedHours - COMMUNITY_RULES.skillHintPenalty * hintsUsed(game)) * 10) / 10;
}
export function routeSummary(route, stats = {}) {
  const publicStops = route.stops.filter((stop) => stop.initiallyVisible).map(({ id, name, address, area, coordinates }) => ({ id, name, address, area, coordinates }));
  return {
    id: route.id, title: route.title, themeId: route.themeId, themeName: route.themeName,
    area: route.area, duration: route.duration, transport: route.transport,
    estimatedMinutes: route.estimatedMinutes, distanceKm: route.distanceKm,
    stopCount: route.stops.length, publicCount: publicStops.length, publicStops,
    origin: route.origin || (route.source === 'ai-assisted' ? 'generated' : 'curated'),
    source: route.source || 'curated', summary: route.subtitle || '', intro: route.intro || '',
    format: route.format || 'region_unlock', scope: route.scope || 'district', scopeNotice:route.scopeNotice || '', selectionNotice:route.selectionNotice || '', quality: route.quality || { status: 'reference', approved: false },
    stats: { completedCount: stats.completedCount ?? null, rating: stats.rating ?? null, completionEligible: stats.completionEligible || false, ratingEligible: stats.ratingEligible || false, minimumCompletions: COMMUNITY_RULES.minimumCompletions, minimumRatings: COMMUNITY_RULES.minimumRatings, source: 'local' },
    rules: '公开地点可自由选择。完成指定任务后解锁隐藏地点；无需定位签到。',
    sourceSummary: route.source === 'ai-assisted' ? 'AI 推荐起点与叙事；地点与题目来自策划库。' : '精选地点与观察题；尚未接入实时现场开放信息。',
  };
}
export function adventureStats(sessions, adventureId) {
  const records = sessions.filter((session) => completed(session) && session.adventureId === adventureId && session.mode === 'onsite');
  const rated = records.filter((session) => Number.isFinite(session.rating));
  const completionEligible = records.length >= COMMUNITY_RULES.minimumCompletions;
  const ratingEligible = rated.length >= COMMUNITY_RULES.minimumRatings;
  return { completedCount: completionEligible ? records.length : null, rating: ratingEligible ? Math.round(rated.reduce((sum, session) => sum + session.rating, 0) / rated.length * 10) / 10 : null, completionEligible, ratingEligible };
}
export function buildBoard(sessions, { type = 'heat', period = 'week', adventureId = '', now = Date.now(), completedPeriod = false } = {}) {
  if (!['heat', 'rating', 'skill'].includes(type) || !['day', 'week', 'month'].includes(period)) throw new RangeError('不支持的榜单类型或周期。');
  if (period === 'day' && type !== 'heat') throw new RangeError('日榜仅提供人气榜。');
  const boundary = boardBoundary(now, period);
  const until = completedPeriod ? boundary : now;
  const since = completedPeriod ? boardBoundary(boundary - 1, period) : boundary;
  const filtered = sessions.filter((session) => {
    const finishedAt = dateValue(session.game?.completedAt);
    return completed(session) && session.mode === 'onsite' && finishedAt >= since && (completedPeriod ? finishedAt < until : finishedAt <= until) && (!adventureId || session.adventureId === adventureId);
  });
  let entries = [];
  if (type === 'skill') {
    if (adventureId) entries = filtered.map((session) => ({ sessionId: session.id, adventureId: session.adventureId, title: session.game.route.title, nickname: '本机探索者', score: sessionScore(session), completedAt: session.game.completedAt, eligible: true, scope: 'personal' }));
  } else {
    const groups = new Map();
    for (const session of filtered) {
      const item = groups.get(session.adventureId) || { adventureId: session.adventureId, title: session.game.route.title, count: 0, ratingCount: 0, weighted: 0, weights: 0 };
      item.count += 1;
      if (Number.isFinite(session.rating)) {
        const averageHints = hintsUsed(session.game) / Math.max(1, session.game.route.stops.length);
        const weight = 1 / (1 + 0.4 * averageHints) * 2 ** (-(now - dateValue(session.game.completedAt)) / (30 * 86400000));
        item.weighted += session.rating * weight; item.weights += weight;
        item.ratingCount += 1;
      }
      groups.set(session.adventureId, item);
    }
    entries = [...groups.values()].filter((item) => type === 'heat' || item.ratingCount >= COMMUNITY_RULES.minimumRatings).map((item) => ({ adventureId: item.adventureId, title: item.title, completedCount: item.count, ratingCount: item.ratingCount, eligible: type === 'heat' ? item.count >= COMMUNITY_RULES.minimumCompletions : true, scope: 'personal', score: type === 'heat' ? item.count : Math.round(item.weighted / item.weights * 100) / 100 }));
  }
  entries.sort((a, b) => b.score - a.score || String(a.adventureId).localeCompare(String(b.adventureId)) || String(a.sessionId || '').localeCompare(String(b.sessionId || '')));
  entries = entries.map((entry, index) => ({ ...entry, rank: entry.eligible ? index + 1 : null, delta: null }));
  return { type, period, adventureId: adventureId || null, source: 'local', view: 'personal', computedAt: new Date(now).toISOString(), periodStart: new Date(since).toISOString(), periodEnd: new Date(until).toISOString(), periodComplete: completedPeriod, entries, qualification: { minimumRatings: COMMUNITY_RULES.minimumRatings, minimumCompletions: COMMUNITY_RULES.minimumCompletions, notice: '口碑不足 10 次评分不入榜；人气不足 20 次完成仅显示个人记录，不分配名次。' }, demoRecordsExcluded: sessions.filter((session) => completed(session) && session.mode !== 'onsite').length, formula: type === 'skill' ? COMMUNITY_RULES.formula : type === 'heat' ? '本周期新增单人完赛次数。' : '完赛评分按提示平均级数加权，时间半衰期 30 天。', notice: type === 'skill' && !adventureId ? '先选择同一条活动，再比较本机完成成绩。' : COMMUNITY_RULES.notice };
}

// 平移四小时后使用 UTC 日历，上海 04:00 恰好成为周期零点。
export function boardBoundary(now = Date.now(), period = 'day') {
  if (!['day', 'week', 'month'].includes(period) || !Number.isFinite(now)) throw new RangeError('不支持的榜单周期或时间。');
  const offset = 4 * 3600000;
  const date = new Date(now + offset);
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  if (period === 'week') return midnight - ((date.getUTCDay() + 6) % 7) * 86400000 - offset;
  if (period === 'month') return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - offset;
  return midnight - offset;
}
export function attachBoardDelta(current, previous) {
  const ranks = new Map((previous?.entries || []).map((entry) => [entry.sessionId || entry.adventureId, entry.rank]));
  return { ...current, entries: current.entries.map((entry) => { const before = ranks.get(entry.sessionId || entry.adventureId); return { ...entry, delta: Number.isInteger(before) && Number.isInteger(entry.rank) ? before - entry.rank : null }; }) };
}
export function buildProfile(sessions) {
  const finished = sessions.filter(completed);
  const nodes = new Map(); const districts = new Set(); const themes = new Set();
  const mapPaths = finished.map((session) => {
    themes.add(session.game.route.themeId);
    const points = session.game.solved.map((solved) => session.game.route.stops.find((stop) => stop.id === solved.id)).filter(Boolean).map((stop) => {
      nodes.set(stop.id, stop); if (stop.district) districts.add(stop.district);
      return { id: stop.id, name: stop.name, coordinates: stop.coordinates, district: stop.district || null };
    });
    return { sessionId: session.id, title: session.game.route.title, completedAt: session.game.completedAt, mode: session.mode, points };
  });
  const points = finished.reduce((sum, session) => sum + session.game.solved.length + (hintsUsed(session.game) === 0 && !session.game.solved.some((s) => s.assisted) && !session.game.finaleAssisted ? 5 : 0), 0);
  const badges = [
    { id: 'first', name: '初探者', description: '完成首次探险。', earned: finished.length > 0 },
    { id: 'independent', name: '独立解谜', description: '一次探索全程未用提示或辅助，仅表示本机解题记录。', earned: finished.some((s) => hintsUsed(s.game) === 0 && !s.game.finaleAssisted && !s.game.solved.some((n) => n.assisted)) },
    { id: 'night', name: '夜行者', description: '完成标注为夜景对比的加分题后通关；当前内容未开放此项。', earned: false, available: false },
    { id: 'hidden', name: '隐藏者', description: '解开隐藏目的地并完成终点任务。', earned: finished.some((s) => s.game.route.finale?.kind === 'location' && s.game.finaleRevealed && s.game.solved.some((n) => n.id === s.game.route.finale.targetStopId)) },
    { id: 'team', name: '组队者', description: '组队功能尚未开放。', earned: false, available: false },
    { id: 'districts', name: '城市漫游家', description: '完成点位覆盖三个有资料标注的行政区。', earned: districts.size >= 3 },
    { id: 'themes', name: '主题收藏家', description: '四大主题各完成一次。', earned: ['history', 'finance', 'red', 'local'].every((id) => themes.has(id)) },
  ];
  return { sessions, mapPaths, badges, points, level: COMMUNITY_RULES.levelThresholds.filter((threshold) => points >= threshold).length,
    stats: { completedCount: finished.length, solvedPointCount: nodes.size, distanceKm: Math.round(finished.reduce((sum, s) => sum + (s.game.route.distanceKm || 0), 0) * 10) / 10, districts: [...districts], demoCount: finished.filter((s) => s.mode !== 'onsite').length },
    source: 'local', notice: '档案为本机解谜记录；地图与距离不代表经核验的实际 GPS 轨迹。', rankRules: COMMUNITY_RULES };
}
