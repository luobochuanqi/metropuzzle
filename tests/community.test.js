import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, buildProfile, routeSummary, COMMUNITY_RULES, adventureStats, boardBoundary, attachBoardDelta } from '../src/community.js';
import { planRoute, createGame, isUnlocked, selectStop, answer, beginFinale, solveFinale } from '../src/engine.js';
import { planAdventure } from '../src/adventure.js';
import { saveProgress, loadProgress } from '../src/storage.js';
const now = Date.parse('2026-10-17T12:00:00Z');
function session(id, overrides = {}) {
  const route = planRoute({ themeId: 'history', duration: 'half', transport: 'walk' });
  const game = { ...createGame(route), startedAt: '2026-10-17T09:00:00Z', completedAt: '2026-10-17T11:00:00Z', solved: route.stops.map((s) => ({ id: s.id, clue: s.clue, assisted: false })) };
  return { id, adventureId: 'stable-history', mode: 'onsite', rating: 4, game, ...overrides };
}
test('榜单只计已完成现场模式，演示记录与未来时间不进入统计', () => {
  const first = session('first'); const second = session('second', { mode: 'demo' }); const pending = session('pending'); pending.game.completedAt = null;
  const future = session('future'); future.game.completedAt = '2026-10-18T11:00:00Z';
  const board = buildBoard([first, second, pending, future], { now, type: 'heat', period: 'day' });
  assert.equal(board.entries.length, 1); assert.equal(board.entries[0].score, 1); assert.equal(board.demoRecordsExcluded, 1); assert.equal(board.source, 'local');
});
test('口碑只用一次性评分，疾风只能同活动比较，周期非法显式报错', () => {
  const a = session('a'); const b = session('b', { adventureId: 'other', rating: 5 });
  assert.deepEqual(buildBoard([a, b], { now, type: 'skill' }).entries, []);
  const result = buildBoard([a, b], { now, type: 'skill', adventureId: 'stable-history' });
  assert.equal(result.entries.length, 1); assert.equal(result.entries[0].sessionId, 'a');
  assert.deepEqual(buildBoard([a], { now, type: 'rating' }).entries, []);
  assert.equal(buildBoard(Array.from({ length: 10 }, (_, i) => session(`rating-${i}`)), { now, type: 'rating' }).entries[0].score, 4);
  assert.throws(() => buildBoard([a], { type: 'rating', period: 'day' }), RangeError);
  assert.throws(() => buildBoard([a], { type: 'unknown' }), RangeError);
});

test('口碑10评分与货架20完成门槛、上海04:00边界和排名升降', () => {
  const records = Array.from({ length: 20 }, (_, i) => session(`threshold-${i}`));
  assert.equal(adventureStats(records.slice(0, 9), 'stable-history').rating, null);
  assert.equal(adventureStats(records.slice(0, 10), 'stable-history').rating, 4);
  assert.equal(adventureStats(records.slice(0, 19), 'stable-history').completedCount, null);
  assert.equal(adventureStats(records, 'stable-history').completedCount, 20);
  assert.equal(buildBoard([records[0]], { now, type: 'heat' }).entries[0].rank, null);
  assert.equal(buildBoard(records, { now, type: 'heat' }).entries[0].rank, 1);
  assert.equal(new Date(boardBoundary(Date.parse('2026-10-17T03:59:00+08:00'))).toISOString(), '2026-10-15T20:00:00.000Z');
  assert.equal(new Date(boardBoundary(Date.parse('2026-10-17T04:00:00+08:00'))).toISOString(), '2026-10-16T20:00:00.000Z');
  assert.equal(attachBoardDelta({ entries: [{ adventureId: 'a', rank: 1 }] }, { entries: [{ adventureId: 'a', rank: 3 }] }).entries[0].delta, 2);
});
test('档案按真实已解点聚合，夜行与组队徽章不凭空授予，未标行政区不推测', () => {
  const s = session('first'); const profile = buildProfile([s]);
  assert.equal(profile.stats.completedCount, 1); assert.equal(profile.mapPaths[0].points.length, s.game.solved.length);
  assert.equal(profile.badges.find((b) => b.id === 'first').earned, true);
  assert.equal(profile.badges.find((b) => b.id === 'night').earned, false);
  assert.equal(profile.badges.find((b) => b.id === 'team').earned, false);
  assert.equal(profile.points, s.game.solved.length + 5);
  assert.equal(profile.level, COMMUNITY_RULES.levelThresholds.filter((n) => n <= profile.points).length);
  const assisted = session('assisted'); assisted.game.solved[0].assisted = true;
  assert.equal(buildProfile([assisted]).badges.find((b) => b.id === 'independent').earned, false);
});

test('日周月边界以上海04:00计算，跨年和闰年月份不按固定30天推算', () => {
  const at = (iso, period) => new Date(boardBoundary(Date.parse(iso), period)).toISOString();
  assert.equal(at('2026-10-19T03:59:59.999+08:00', 'week'), '2026-10-11T20:00:00.000Z');
  assert.equal(at('2026-10-19T04:00:00+08:00', 'week'), '2026-10-18T20:00:00.000Z');
  assert.equal(at('2026-11-01T03:59:59.999+08:00', 'month'), '2026-09-30T20:00:00.000Z');
  assert.equal(at('2026-11-01T04:00:00+08:00', 'month'), '2026-10-31T20:00:00.000Z');
  assert.equal(at('2027-01-01T03:59:59.999+08:00', 'month'), '2026-11-30T20:00:00.000Z');
  const march = boardBoundary(Date.parse('2024-03-01T04:00:00+08:00'), 'month');
  const february = boardBoundary(march - 1, 'month');
  assert.equal(new Date(february).toISOString(), '2024-01-31T20:00:00.000Z');
  assert.equal((march - february) / 86400000, 29);
});

test('快照统计完整上一周期且截止时刻不重复计数，实时榜只包含当前自然周期', () => {
  for (const [period, end] of [['week', '2026-10-19T04:00:00+08:00'], ['month', '2024-03-01T04:00:00+08:00']]) {
    const boundary = Date.parse(end); const start = boardBoundary(boundary - 1, period);
    const records = [start - 1, start, boundary - 1, boundary, boundary + 1].map((time, index) => {
      const record = session(`boundary-${index}`); record.game.completedAt = new Date(time).toISOString(); return record;
    });
    const snapshot = buildBoard(records, { type: 'heat', period, now: boundary, completedPeriod: true });
    assert.equal(snapshot.entries[0].score, 2);
    assert.equal(Date.parse(snapshot.periodStart), start);
    assert.equal(Date.parse(snapshot.periodEnd), boundary);
    const current = buildBoard(records, { type: 'heat', period, now: boundary + 2 });
    assert.equal(current.entries[0].score, 2);
    assert.equal(Date.parse(current.periodStart), boundary);
    assert.equal(current.periodComplete, false);
  }
});
test('公共活动摘要不含隐藏点坐标、题目、答案或私人记录', () => {
  const route = session('summary').game.route; const summary = routeSummary(route);
  assert.equal(summary.publicStops.length, route.initialVisibleIds.length);
  assert.ok(!('stops' in summary)); assert.ok(!('finale' in summary));
  for (const stop of summary.publicStops) { assert.ok(!('answers' in stop)); assert.ok(!('question' in stop)); }
  for (const hidden of route.stops.filter((s) => !s.initiallyVisible)) assert.ok(!JSON.stringify(summary.publicStops).includes(hidden.name));
});

test('浏览器存档恢复新终局的推导、前往与终点完成阶段', () => {
  const memory = new Map(); const storage = { getItem: (key) => memory.get(key), setItem: (key, value) => memory.set(key, value) };
  let game = createGame(planAdventure({ themeId: 'history', duration: 'half', transport: 'walk' }));
  const roundTrip = () => {
    const data = { version: 2, active: game, history: [] };
    assert.equal(saveProgress(storage, data), ''); const recovered = loadProgress(storage);
    assert.equal(recovered.warning, ''); assert.deepEqual(recovered.data.active, game);
  };
  while (game.solved.length < game.route.stops.length - 1) {
    const next = game.route.stops.find((stop) => isUnlocked(game, stop.id) && !game.solved.some((solved) => solved.id === stop.id));
    assert.ok(next); game = answer(selectStop(game, next.id), next.answers[0]).game;
  }
  game = beginFinale(game); roundTrip(); assert.equal(game.index, game.route.stops.length);
  game = solveFinale(game, game.route.finale.answers[0]).game; roundTrip(); assert.equal(game.completedAt, null);
  game = answer(game, game.route.stops[game.index].answers[0]).game; roundTrip(); assert.ok(game.completedAt);
});
