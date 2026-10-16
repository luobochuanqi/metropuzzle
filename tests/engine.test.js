import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DURATIONS, TRANSPORTS, STOPS } from '../src/data.js';
import { planRoute, reorderRoute, createGame, arrive, hint, answer, advance, solveFinale, normalizeAnswer } from '../src/engine.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk' };

function finishStops(route, useHints = false) {
  let game = createGame(route);
  for (const stop of route.stops) {
    game = arrive(game);
    if (useHints) game = hint(game);
    const result = answer(game, stop.answers[0]);
    assert.equal(result.correct, true);
    game = advance(result.game);
  }
  return game;
}

test('全部 24 种配置生成完整、无重复且可通关的路线', () => {
  assert.ok(Object.keys(STOPS).length >= 8);
  for (const theme of THEMES) for (const duration of DURATIONS) for (const transport of TRANSPORTS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: transport.id });
    const count = duration.id === 'half' ? 4 : 6;
    assert.equal(route.stops.length, count);
    assert.equal(new Set(route.stops.map((stop) => stop.id)).size, count);
    assert.equal(route.source, 'curated');
    assert.ok(route.estimatedMinutes >= (duration.id === 'half' ? 150 : 345));
    assert.ok(route.estimatedMinutes <= (duration.id === 'half' ? 240 : 480));
    assert.ok(route.distanceKm > 0 && route.distanceKm < 15);
    for (const stop of route.stops) {
      assert.equal(stop.hints.length, 3);
      assert.ok(stop.story.length > 20);
      assert.ok(stop.description && stop.question && stop.explanation);
      assert.ok(stop.coordinates.lat > 31 && stop.coordinates.lat < 32);
      assert.ok(stop.coordinates.lng > 121 && stop.coordinates.lng < 122);
    }
    const game = finishStops(route);
    assert.equal(game.completedAt, null);
    assert.equal(game.index, count);
    const finalAnswer = game.solved.map((item) => item.clue.symbol).join('');
    assert.equal(finalAnswer, route.finale.answer);
    const result = solveFinale(game, finalAnswer);
    assert.equal(result.correct, true);
    assert.ok(Number.isFinite(Date.parse(result.game.completedAt)));
    assert.equal(result.game.attempts, count + 1);
    assert.equal(result.game.solved.length, count);
  }
});

test('主题、交通与支持的兴趣偏好会影响路线或估算', () => {
  const route = planRoute(preferences);
  const red = planRoute({ ...preferences, themeId: 'red' });
  assert.notEqual(route.stops[0].id, red.stops[0].id);
  assert.notEqual(route.intro, red.intro);
  const bike = planRoute({ ...preferences, transport: 'bike' });
  assert.ok(bike.estimatedMinutes < route.estimatedMinutes);
  const metro = planRoute({ ...preferences, transport: 'metro' });
  assert.equal(metro.stops[0].id, 'peace');
  const interest = planRoute({ ...preferences, interest: '想看银行建筑' });
  assert.equal(interest.stops[0].id, 'hsbc');
  assert.equal(interest.themeId, 'history');
});

test('每站剧情独立，不泄露标准答案或其他点位，重排后仍跟随原点位', () => {
  for (const theme of THEMES) {
    const route = planRoute({ ...preferences, themeId: theme.id, duration: 'full' });
    assert.equal(new Set(route.stops.map((stop) => stop.story)).size, route.stops.length);
    for (const stop of route.stops) {
      assert.equal(stop.story.includes('【虚构剧情】'), false);
      assert.equal(stop.story.includes(stop.answers[0]), false);
      for (const other of route.stops.filter((item) => item.id !== stop.id)) assert.equal(stop.story.includes(other.name), false);
      const reordered = reorderRoute(route, stop.id);
      assert.equal(reordered.stops[0].story, stop.story);
    }
  }
  const bankPreference = planRoute({ ...preferences, interest: '银行建筑' });
  assert.ok(bankPreference.stops.every((stop) => stop.story?.length > 20));
  const architecturePreference = planRoute({ ...preferences, themeId: 'local', interest: '历史建筑' });
  assert.ok(architecturePreference.stops.every((stop) => stop.story?.length > 20));
});

test('严格验证输入枚举、兴趣类型与路线完整性', () => {
  assert.throws(() => planRoute(), /主题/);
  assert.throws(() => planRoute({ ...preferences, themeId: 'unknown' }), RangeError);
  assert.throws(() => planRoute({ ...preferences, duration: 'week' }), RangeError);
  assert.throws(() => planRoute({ ...preferences, transport: 'car' }), RangeError);
  assert.throws(() => planRoute({ ...preferences, interest: {} }), TypeError);
  assert.throws(() => planRoute({ ...preferences, interest: '字'.repeat(121) }), TypeError);
  const route = planRoute(preferences);
  assert.throws(() => createGame({ ...route, stops: [route.stops[0]] }), /点位数量/);
  assert.throws(() => createGame({ ...route, stops: route.stops.map(() => route.stops[0]) }), /重复/);
  assert.throws(() => createGame({ ...route, finale: null }), /终局/);
});

test('到达前无法作答、看提示、跳站或提前完成终局', () => {
  const game = createGame(planRoute(preferences));
  const snapshot = structuredClone(game);
  assert.equal(answer(game, game.route.stops[0].answers[0]).correct, false);
  assert.equal(answer(game, '').correct, false);
  assert.strictEqual(hint(game), game);
  assert.strictEqual(advance(game), game);
  assert.equal(solveFinale(game, game.route.finale.answer).correct, false);
  assert.deepEqual(game, snapshot);
  const arrived = arrive(game);
  assert.strictEqual(arrive(arrived), arrived);
  assert.strictEqual(advance(arrived), arrived);
});

test('空答案不计尝试，错答案不解锁，正确回答不可重复计入', () => {
  const game = arrive(createGame(planRoute(preferences)));
  assert.equal(answer(game, ' ，。 ').game.attempts, 0);
  const wrong = answer(game, '不存在的答案');
  assert.equal(wrong.correct, false);
  assert.equal(wrong.game.attempts, 1);
  assert.equal(wrong.game.solved.length, 0);
  assert.strictEqual(advance(wrong.game), wrong.game);
  const correct = answer(wrong.game, game.route.stops[0].answers[0]);
  assert.equal(correct.correct, true);
  assert.equal(correct.game.solved.length, 1);
  assert.equal(correct.game.solved[0].assisted, false);
  assert.strictEqual(answer(correct.game, '其他答案').game, correct.game);
  assert.strictEqual(hint(correct.game), correct.game);
  const next = advance(correct.game);
  assert.equal(next.index, 1);
  assert.equal(next.arrived, false);
  assert.equal(next.completedAt, null);
});

test('提示逐级释放且四次封顶，提示辅助会写入通关记录', () => {
  let game = arrive(createGame(planRoute(preferences)));
  const before = structuredClone(game);
  for (let i = 0; i < 6; i += 1) game = hint(game);
  assert.equal(game.hintCounts[game.route.stops[0].id], 4);
  assert.deepEqual(before.hintCounts, {});
  assert.equal(game.solved.length, 0);
  assert.strictEqual(hint(game), game);
  const result = answer(game, game.route.stops[0].answers[0]);
  assert.equal(result.game.solved[0].assisted, true);
});

test('全角、大小写、中文标点与空白正常归一化，但不接受包含式猜测', () => {
  assert.equal(normalizeAnswer('  ＡＢＣ，１２３！ '), 'abc123');
  assert.equal(normalizeAnswer('「城 市」有信。'), '城市有信');
  assert.equal(normalizeAnswer(null), '');
  let game = arrive(createGame(planRoute({ ...preferences, themeId: 'red' })));
  assert.equal(answer(game, '石材或者玻璃').correct, false);
  assert.equal(answer(game, '【石材】！').correct, true);
});

test('终局要求实际收齐每站线索，提示和成功完成均幂等', () => {
  const route = planRoute(preferences);
  let game = finishStops(route, true);
  const missingStop = { ...game, solved: [...game.solved.slice(1), game.solved[1]] };
  assert.equal(solveFinale(missingStop, route.finale.answer).correct, false);
  assert.strictEqual(hint(missingStop), missingStop);
  assert.equal(answer(game, '答案').correct, false);
  assert.equal(solveFinale(game, '错误终局').correct, false);
  for (let i = 0; i < 5; i += 1) game = hint(game);
  assert.equal(game.finaleHints, 4);
  assert.equal(game.completedAt, null);
  const complete = solveFinale(game, '城 市，有 信！');
  assert.equal(complete.correct, true);
  assert.strictEqual(solveFinale(complete.game, route.finale.answer).game, complete.game);
  assert.strictEqual(hint(complete.game), complete.game);
  assert.strictEqual(advance(complete.game), complete.game);
  assert.strictEqual(arrive(complete.game), complete.game);
});

test('AI 选择任意候选起点后仍有完整线索、合理估算且不改写原路线', () => {
  for (const theme of THEMES) for (const duration of DURATIONS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: 'walk' });
    const original = structuredClone(route);
    for (const stop of route.stops) {
      const reordered = reorderRoute(route, stop.id);
      assert.equal(reordered.stops[0].id, stop.id);
      assert.equal(reordered.stops.length, route.stops.length);
      assert.equal(new Set(reordered.stops.map((s) => s.id)).size, route.stops.length);
      assert.equal(reordered.stops.map((s) => s.clue.symbol).join(''), reordered.finale.answer);
      assert.ok(reordered.estimatedMinutes > 0 && reordered.distanceKm > 0);
      assert.equal(solveFinale(finishStops(reordered), reordered.finale.answer).correct, true);
    }
    assert.deepEqual(route, original);
    assert.throws(() => reorderRoute(route, 'arbitrary-location'), /起点/);
  }
});

test('游戏状态与数据模板彼此隔离', () => {
  const route = planRoute(preferences);
  const original = structuredClone(route);
  const game = createGame(route);
  game.route.stops[0].answers.push('私有测试答案');
  assert.deepEqual(route, original);
  const another = planRoute(preferences);
  assert.equal(another.stops[0].answers.includes('私有测试答案'), false);
});
