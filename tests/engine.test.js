import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DURATIONS, TRANSPORTS, STOPS } from '../src/data.js';
import { planRoute, reorderRoute, migrateRoute, createGame, isUnlocked, availableStops, selectStop, arrive, hint, answer, advance, solveFinale, normalizeAnswer } from '../src/engine.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk' };
function solveStop(game, id, useHints = false) {
  const selected = selectStop(game, id);
  assert.equal(selected.route.stops[selected.index].id, id);
  const result = answer(useHints ? hint(selected) : selected, selected.route.stops[selected.index].answers[0]);
  assert.equal(result.correct, true);
  return result;
}
function finishStops(route, useHints = false) {
  let game = createGame(route);
  // 故意逆序探索，确保通关不依赖固定的线性顺序。
  while (game.solved.length < route.stops.length) {
    const next = availableStops(game).findLast((stop) => !game.solved.some((item) => item.id === stop.id));
    assert.ok(next, '总有一个未完成的可探索地点');
    game = solveStop(game, next.id, useHints).game;
  }
  return advance(game);
}

test('全部 24 种配置包含公开与隐藏地点，逆序探索仍可完整通关', () => {
  assert.ok(Object.keys(STOPS).length >= 8);
  for (const theme of THEMES) for (const duration of DURATIONS) for (const transport of TRANSPORTS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: transport.id });
    const count = duration.id === 'half' ? 4 : 6;
    const publicCount = duration.id === 'half' ? 3 : 4;
    assert.equal(route.schemaVersion, 2);
    assert.equal(route.stops.length, count);
    assert.equal(new Set(route.stops.map((stop) => stop.id)).size, count);
    assert.equal(route.source, 'curated');
    assert.ok(route.estimatedMinutes >= (duration.id === 'half' ? 150 : 345));
    assert.ok(route.estimatedMinutes <= (duration.id === 'half' ? 240 : 480));
    assert.ok(route.distanceKm > 0 && route.distanceKm < 15);
    assert.deepEqual(route.initialVisibleIds, route.stops.slice(0, publicCount).map((stop) => stop.id));
    assert.equal(route.recommendedStartId, route.stops[0].id);
    for (const [index, stop] of route.stops.entries()) {
      assert.equal(stop.hints.length, 3);
      assert.ok(stop.story.length > 20);
      assert.ok(stop.description && stop.question && stop.explanation);
      assert.ok(stop.coordinates.lat > 31 && stop.coordinates.lat < 32);
      assert.ok(stop.coordinates.lng > 121 && stop.coordinates.lng < 122);
      assert.equal(stop.initiallyVisible, index < publicCount);
      if (stop.initiallyVisible) assert.deepEqual(stop.unlockRequires, []);
      else {
        const branch = index - publicCount;
        assert.deepEqual(stop.unlockRequires, route.stops.slice(branch * 2, branch * 2 + 2).map((item) => item.id));
        assert.equal(stop.lockedLabel, `隐藏地点 ${branch === 0 ? 'A' : 'B'}`);
      }
    }
    const game = finishStops(route);
    assert.equal(game.completedAt, null);
    assert.equal(game.index, count);
    const finalAnswer = route.stops.map((stop) => game.solved.find((item) => item.id === stop.id).clue.symbol).join('');
    assert.equal(finalAnswer, route.finale.answer);
    assert.notEqual(game.solved.map((item) => item.clue.symbol).join(''), finalAnswer);
    const result = solveFinale(game, finalAnswer);
    assert.equal(result.correct, true);
    assert.ok(Number.isFinite(Date.parse(result.game.completedAt)));
    assert.equal(result.game.attempts, count + 1);
    assert.equal(result.game.solved.length, count);
  }
});

test('主题、交通与支持的兴趣偏好影响推荐起点或估算', () => {
  const route = planRoute(preferences);
  const red = planRoute({ ...preferences, themeId: 'red' });
  assert.notEqual(route.recommendedStartId, red.recommendedStartId);
  assert.notEqual(route.intro, red.intro);
  assert.ok(planRoute({ ...preferences, transport: 'bike' }).estimatedMinutes < route.estimatedMinutes);
  const metro = planRoute({ ...preferences, transport: 'metro' });
  assert.equal(metro.recommendedStartId, 'peace');
  assert.deepEqual(metro.stops.filter((stop) => !stop.initiallyVisible).map((stop) => stop.id), ['customs']);
  const interest = planRoute({ ...preferences, interest: '想看银行建筑' });
  assert.equal(interest.recommendedStartId, 'hsbc');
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
      if (stop.initiallyVisible) assert.equal(reorderRoute(route, stop.id).stops[0].story, stop.story);
    }
  }
  assert.ok(planRoute({ ...preferences, interest: '银行建筑' }).stops.every((stop) => stop.story?.length > 20));
  assert.ok(planRoute({ ...preferences, themeId: 'local', interest: '历史建筑' }).stops.every((stop) => stop.story?.length > 20));
});

test('严格验证输入枚举、兴趣类型与路线完整性', () => {
  assert.throws(() => planRoute(), /主题/);
  for (const [key, value] of [['themeId', 'unknown'], ['duration', 'week'], ['transport', 'car']]) assert.throws(() => planRoute({ ...preferences, [key]: value }), RangeError);
  assert.throws(() => planRoute({ ...preferences, interest: {} }), TypeError);
  assert.throws(() => planRoute({ ...preferences, interest: '字'.repeat(121) }), TypeError);
  const route = planRoute(preferences);
  assert.throws(() => createGame({ ...route, stops: [route.stops[0]] }), /点位数量/);
  assert.throws(() => createGame({ ...route, stops: route.stops.map(() => route.stops[0]) }), /重复/);
  assert.throws(() => createGame({ ...route, finale: null }), /终局/);
  assert.throws(() => createGame({ ...route, schemaVersion: 99 }), /版本/);
});

test('公开点可自由切换并直接答题，无需先完成推荐起点', () => {
  const game = createGame(planRoute(preferences));
  const snapshot = structuredClone(game);
  assert.equal(game.arrived, true);
  assert.equal(availableStops(game).length, 3);
  const selected = selectStop(game, game.route.stops[2].id);
  assert.equal(selected.index, 2);
  assert.equal(selected.arrived, true);
  const result = answer(selected, selected.route.stops[2].answers[0]);
  assert.equal(result.correct, true);
  assert.deepEqual(result.game.solved.map((stop) => stop.id), [game.route.stops[2].id]);
  assert.equal(advance(result.game).index, 0);
  assert.strictEqual(selectStop(game, 'missing'), game);
  assert.strictEqual(arrive(game), game);
  assert.deepEqual(game, snapshot);
});

test('半日隐藏点仅依赖指定两处线索，其他公开点仍必须完成才能通关', () => {
  let game = createGame(planRoute(preferences));
  const [first, second, third, hidden] = game.route.stops;
  game = solveStop(game, third.id).game;
  let result = solveStop(game, second.id);
  assert.deepEqual(result.unlockedIds, []);
  assert.equal(isUnlocked(result.game, hidden.id), false);
  result = solveStop(result.game, first.id);
  assert.deepEqual(result.unlockedIds, [hidden.id]);
  assert.equal(isUnlocked(result.game, hidden.id), true);
  assert.equal(availableStops(result.game).length, 4);
  assert.strictEqual(answer(result.game, first.answers[0]).game, result.game);
  assert.deepEqual(answer(result.game, first.answers[0]).unlockedIds, []);
  game = createGame(planRoute(preferences));
  game = solveStop(game, second.id).game;
  game = solveStop(game, first.id).game;
  assert.equal(isUnlocked(game, hidden.id), true);
  game = solveStop(game, hidden.id).game;
  assert.equal(solveFinale({ ...game, index: 4 }, game.route.finale.answer).correct, false);
  assert.equal(advance(game).index, 2);
});

test('全天两条解锁支线相互独立，可先探索隐藏地点 B', () => {
  let game = createGame(planRoute({ ...preferences, duration: 'full' }));
  const [first, second, third, fourth, hiddenA, hiddenB] = game.route.stops;
  game = solveStop(game, fourth.id).game;
  const unlockB = solveStop(game, third.id);
  assert.deepEqual(unlockB.unlockedIds, [hiddenB.id]);
  assert.equal(isUnlocked(unlockB.game, hiddenA.id), false);
  game = solveStop(unlockB.game, hiddenB.id).game;
  game = solveStop(game, second.id).game;
  assert.equal(isUnlocked(game, hiddenA.id), false);
  const unlockA = solveStop(game, first.id);
  assert.deepEqual(unlockA.unlockedIds, [hiddenA.id]);
  game = advance(solveStop(unlockA.game, hiddenA.id).game);
  assert.equal(solveFinale(game, game.route.finale.answer).correct, true);
});

test('未解锁点不能选择、作答或看提示，伪造当前索引也不能越过依赖', () => {
  const game = createGame(planRoute(preferences));
  const hidden = game.route.stops.at(-1);
  assert.strictEqual(selectStop(game, hidden.id), game);
  assert.equal(isUnlocked(game, 'missing'), false);
  const forced = { ...game, index: 3, arrived: true };
  assert.equal(answer(forced, hidden.answers[0]).correct, false);
  assert.equal(answer(forced, hidden.answers[0]).game.attempts, 0);
  assert.deepEqual(answer(forced, hidden.answers[0]).unlockedIds, []);
  assert.strictEqual(hint(forced), forced);
  assert.strictEqual(advance(forced), forced);
  assert.strictEqual(arrive(forced), forced);
  assert.equal(solveFinale({ ...game, index: 4 }, game.route.finale.answer).correct, false);
});

test('空答案不计尝试，错答案不解锁，正确回答不可重复计入', () => {
  const game = createGame(planRoute(preferences));
  assert.equal(answer(game, ' ，。 ').game.attempts, 0);
  const wrong = answer(game, '不存在的答案');
  assert.equal(wrong.correct, false);
  assert.equal(wrong.game.attempts, 1);
  assert.equal(wrong.game.solved.length, 0);
  assert.deepEqual(wrong.unlockedIds, []);
  assert.strictEqual(advance(wrong.game), wrong.game);
  const correct = answer(wrong.game, game.route.stops[0].answers[0]);
  assert.equal(correct.game.solved.length, 1);
  assert.equal(correct.game.solved[0].assisted, false);
  assert.strictEqual(answer(correct.game, '其他答案').game, correct.game);
  assert.strictEqual(hint(correct.game), correct.game);
  assert.equal(advance(correct.game).arrived, true);
});

test('提示逐级释放、四次封顶，各公开点的提示互不影响', () => {
  let game = createGame(planRoute(preferences));
  const before = structuredClone(game);
  for (let i = 0; i < 6; i += 1) game = hint(game);
  assert.equal(game.hintCounts[game.route.stops[0].id], 4);
  assert.deepEqual(before.hintCounts, {});
  assert.strictEqual(hint(game), game);
  const other = hint(selectStop(game, game.route.stops[1].id));
  assert.equal(other.hintCounts[game.route.stops[1].id], 1);
  assert.equal(other.hintCounts[game.route.stops[0].id], 4);
  assert.equal(answer(game, game.route.stops[0].answers[0]).game.solved[0].assisted, true);
});

test('全角、大小写、中文标点与空白正常归一化，但不接受包含式猜测', () => {
  assert.equal(normalizeAnswer('  ＡＢＣ，１２３！ '), 'abc123');
  assert.equal(normalizeAnswer('「城 市」有信。'), '城市有信');
  assert.equal(normalizeAnswer(null), '');
  const game = createGame(planRoute({ ...preferences, themeId: 'red' }));
  assert.equal(answer(game, '石材或者玻璃').correct, false);
  assert.equal(answer(game, '【石材】！').correct, true);
});

test('终局要求完成所有点位，拼字按编号而非探索顺序，通关幂等', () => {
  const route = planRoute(preferences);
  let game = finishStops(route, true);
  const missing = { ...game, solved: [...game.solved.slice(1), game.solved[1]] };
  assert.equal(solveFinale(missing, route.finale.answer).correct, false);
  assert.strictEqual(hint(missing), missing);
  assert.equal(answer(game, '答案').correct, false);
  assert.equal(solveFinale(game, game.solved.map((stop) => stop.clue.symbol).join('')).correct, false);
  for (let i = 0; i < 5; i += 1) game = hint(game);
  assert.equal(game.finaleHints, 4);
  const complete = solveFinale(game, '城 市，有 信！');
  assert.equal(complete.correct, true);
  assert.strictEqual(solveFinale(complete.game, route.finale.answer).game, complete.game);
  for (const operation of [hint, advance, arrive]) assert.strictEqual(operation(complete.game), complete.game);
});

test('AI 只能推荐公开起点，重排保留隐藏角色与具体依赖且不改原路线', () => {
  for (const theme of THEMES) for (const duration of DURATIONS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: 'walk' });
    const original = structuredClone(route);
    for (const stop of route.stops) {
      if (!stop.initiallyVisible) { assert.throws(() => reorderRoute(route, stop.id), /初始公开/); continue; }
      const reordered = reorderRoute(route, stop.id);
      assert.equal(reordered.stops[0].id, stop.id);
      assert.equal(reordered.recommendedStartId, stop.id);
      assert.deepEqual(new Set(reordered.initialVisibleIds), new Set(route.initialVisibleIds));
      for (const hidden of route.stops.filter((item) => !item.initiallyVisible)) {
        const updated = reordered.stops.find((item) => item.id === hidden.id);
        assert.equal(updated.initiallyVisible, false);
        assert.deepEqual(updated.unlockRequires, hidden.unlockRequires);
        assert.equal(updated.lockedLabel, hidden.lockedLabel);
      }
      assert.equal(reordered.stops.map((item) => item.clue.symbol).join(''), reordered.finale.answer);
      assert.ok(reordered.estimatedMinutes > 0 && reordered.distanceKm > 0);
      assert.equal(solveFinale(finishStops(reordered), reordered.finale.answer).correct, true);
    }
    assert.deepEqual(route, original);
    assert.throws(() => reorderRoute(route, 'arbitrary-location'), /起点/);
  }
});

test('路线图拒绝无效引用、自引用、循环、空依赖隐藏点与错误推荐点', () => {
  const base = planRoute({ ...preferences, duration: 'full' });
  function changed(mutate) { const route = structuredClone(base); mutate(route); return route; }
  assert.throws(() => createGame(changed((r) => { r.stops[4].unlockRequires = ['missing']; })), /依赖/);
  assert.throws(() => createGame(changed((r) => { r.stops[4].unlockRequires = [r.stops[4].id]; })), /依赖/);
  assert.throws(() => createGame(changed((r) => { r.stops[4].unlockRequires = [r.stops[5].id]; r.stops[5].unlockRequires = [r.stops[4].id]; })), /循环/);
  assert.throws(() => createGame(changed((r) => { r.stops[4].unlockRequires = []; })), /隐藏/);
  assert.throws(() => createGame(changed((r) => { r.stops[0].unlockRequires = [r.stops[1].id]; })), /公开/);
  assert.throws(() => createGame(changed((r) => { r.stops[4].unlockRequires = [r.stops[0].id, r.stops[0].id]; })), /依赖/);
  assert.throws(() => createGame(changed((r) => { r.recommendedStartId = r.stops[4].id; })), /推荐起点/);
  assert.throws(() => createGame(changed((r) => { r.initialVisibleIds = [r.stops[0].id]; })), /公开/);
  assert.throws(() => createGame(changed((r) => { r.stops[4].lockedLabel = ''; })), /显示名称/);
});

test('旧路线迁移保持顺序、故事与字卡，旧线性进度仍可访问当前点', () => {
  for (const duration of DURATIONS) {
    const legacy = planRoute({ ...preferences, duration: duration.id });
    delete legacy.schemaVersion; delete legacy.initialVisibleIds; delete legacy.recommendedStartId;
    for (const stop of legacy.stops) { delete stop.initiallyVisible; delete stop.unlockRequires; delete stop.lockedLabel; }
    const snapshot = structuredClone(legacy);
    const migrated = migrateRoute(legacy);
    const content = (route) => route.stops.map(({ id, clue, story }) => ({ id, clue, story }));
    assert.deepEqual(content(migrated), content(legacy));
    assert.equal(migrated.id, legacy.id);
    assert.equal(createGame(legacy).route.schemaVersion, 2);
    for (let index = 0; index < legacy.stops.length; index += 1) {
      const game = { ...createGame(migrated), index, solved: migrated.stops.slice(0, index).map((stop) => ({ id: stop.id, clue: stop.clue })) };
      assert.equal(isUnlocked(game, game.route.stops[index].id), true);
    }
    assert.deepEqual(legacy, snapshot);
    assert.deepEqual(migrateRoute(migrated), migrated);
  }
});

test('游戏状态、生成路线与数据模板彼此隔离', () => {
  const route = planRoute(preferences);
  const original = structuredClone(route);
  const game = createGame(route);
  game.route.stops[0].answers.push('私有测试答案');
  game.route.stops[3].unlockRequires.push('私有依赖');
  assert.deepEqual(route, original);
  assert.equal(planRoute(preferences).stops[0].answers.includes('私有测试答案'), false);
});
