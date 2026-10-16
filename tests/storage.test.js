import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DURATIONS, TRANSPORTS } from '../src/data.js';
import { planRoute, createGame, selectStop, availableStops, hint, answer, advance, solveFinale } from '../src/engine.js';
import { STORAGE_KEY, validGame, loadProgress, saveProgress } from '../src/storage.js';

const preferences = { themeId: 'history', duration: 'half', transport: 'walk' };
const newGame = () => createGame(planRoute(preferences));

function memoryStorage(value) {
  let raw = value === undefined ? null : JSON.stringify(value);
  return {
    getItem(key) { assert.equal(key, STORAGE_KEY); return raw; },
    setItem(key, value) { assert.equal(key, STORAGE_KEY); raw = value; },
  };
}

function completedGame(id = 'completed', completedAt = '2026-10-16T14:00:00.000Z') {
  let game = newGame();
  for (let i = 0; i < game.route.stops.length; i++) {
    const stop = availableStops(game).filter((stop) => !game.solved.some((solved) => solved.id === stop.id)).at(-1);
    assert.ok(stop, '仍有待解站时至少有一处开放站');
    game = selectStop(game, stop.id);
    const result = answer(game, stop.answers[0]);
    assert.equal(result.correct, true);
    game = result.game;
  }
  game = advance(game);
  game = solveFinale(game, game.route.finale.answers[0]).game;
  game.route.id = id;
  game.completedAt = completedAt;
  return game;
}

function legacyGame(index = 1, solvedCount = index, completedAt = null) {
  const route = structuredClone(planRoute(preferences));
  delete route.schemaVersion;
  delete route.initialVisibleIds;
  delete route.recommendedStartId;
  for (const stop of route.stops) {
    delete stop.initiallyVisible;
    delete stop.unlockRequires;
    delete stop.lockedLabel;
  }
  return {
    route, index, arrived: false,
    solved: route.stops.slice(0, solvedCount).map((stop) => ({ id: stop.id, answer: stop.answers[0], assisted: true, clue: { ...stop.clue } })),
    hintCounts: { [route.stops[0].id]: 2 }, attempts: 7,
    startedAt: '2026-10-15T03:00:00.000Z', completedAt, finaleHints: 1,
  };
}

test('任意 JSON 类型、字段损坏和无效依赖图均不抛异常', () => {
  const completed = completedGame();
  const values = [null, false, true, 0, 1, '', '存档', [], {}, { route: null }];
  for (const value of values) {
    assert.equal(validGame(value), false);
    for (const field of ['route', 'index', 'arrived', 'solved', 'hintCounts', 'attempts', 'startedAt', 'completedAt', 'finaleHints']) {
      assert.doesNotThrow(() => assert.equal(typeof validGame({ ...completed, [field]: value }), 'boolean'));
    }
    const brokenStop = structuredClone(completed);
    brokenStop.route.stops[0] = value;
    assert.equal(validGame(brokenStop), false);
    const brokenSolved = structuredClone(completed);
    brokenSolved.solved[0] = value;
    assert.equal(validGame(brokenSolved), false);
    for (const graphField of ['initialVisibleIds', 'recommendedStartId']) {
      const brokenGraph = structuredClone(completed);
      brokenGraph.route[graphField] = value;
      assert.doesNotThrow(() => assert.equal(typeof validGame(brokenGraph), 'boolean'));
    }
  }
  assert.equal(validGame({ ...completed, startedAt: { toString: null, valueOf: null } }), false);
  const missingDependency = structuredClone(completed);
  missingDependency.route.stops.at(-1).unlockRequires = ['does-not-exist'];
  assert.equal(validGame(missingDependency), false);
  const futureVersion = structuredClone(completed);
  futureVersion.route.schemaVersion = 99;
  assert.equal(validGame(futureVersion), false);
});

test('任意顺序解答可恢复，未开放当前站和提前终局不可恢复', () => {
  let game = newGame();
  const lastPublic = game.route.initialVisibleIds.at(-1);
  game = selectStop(game, lastPublic);
  assert.equal(validGame(game), true);
  game = answer(game, game.route.stops[game.index].answers[0]).game;
  assert.equal(game.solved[0].id, lastPublic);
  assert.equal(validGame(game), true);
  const loaded = loadProgress(memoryStorage({ version: 2, active: game, history: [] }));
  assert.deepEqual(loaded.data.active, game);
  assert.equal(loaded.warning, '');
  const lockedIndex = game.route.stops.findIndex((stop) => !stop.initiallyVisible);
  assert.equal(validGame({ ...newGame(), index: lockedIndex }), false);
  assert.equal(validGame({ ...newGame(), index: game.route.stops.length }), false);
  assert.equal(validGame({ ...game, solved: [game.solved[0], game.solved[0]] }), false);
});

test('v1 进行中旅程升级保留当前位置、已解答案、提示和时间，免重新签到', () => {
  const old = legacyGame(3, 3);
  old.arrived = true;
  old.hintCounts[old.route.stops[3].id] = 3;
  const storage = memoryStorage({ version: 1, active: old, history: [] });
  const loaded = loadProgress(storage);
  assert.equal(loaded.warning, '');
  assert.equal(loaded.data.version, 2);
  const migrated = loaded.data.active;
  assert.equal(migrated.route.schemaVersion, 2);
  assert.equal(migrated.route.id, old.route.id);
  assert.equal(migrated.index, old.index);
  assert.equal(migrated.arrived, true);
  for (const field of ['solved', 'hintCounts', 'attempts', 'startedAt', 'completedAt', 'finaleHints']) assert.deepEqual(migrated[field], old[field]);
  assert.deepEqual(migrated.route.stops.map((stop) => stop.clue), old.route.stops.map((stop) => stop.clue));
  assert.equal(validGame(migrated), true);
  assert.equal(saveProgress(storage, loaded.data), '');
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).version, 2);
  assert.deepEqual(loadProgress(storage).data.active, migrated);
  const notArrived = loadProgress(memoryStorage({ version: 1, active: legacyGame(1, 1), history: [] }));
  assert.equal(notArrived.data.active.arrived, true);
});

test('v1 已完成活动与历史迁移后保留路线、终局和完整记录，按路线去重', () => {
  const old = legacyGame(4, 4, '2026-10-15T09:00:00.000Z');
  const another = structuredClone(old);
  another.route.id = 'other-legacy-trip';
  const loaded = loadProgress(memoryStorage({ version: 1, active: old, history: [old, another] }));
  assert.equal(loaded.warning, '');
  assert.equal(loaded.data.history.length, 2);
  assert.ok(loaded.data.active.completedAt);
  for (const game of loaded.data.history) {
    assert.equal(game.route.schemaVersion, 2);
    assert.equal(game.index, 4);
    assert.deepEqual(game.solved, old.solved);
    assert.equal(game.completedAt, old.completedAt);
    assert.equal(validGame(game), true);
  }
});

test('损坏活动旅程不会丢弃有效完成记录', () => {
  const completed = completedGame();
  const loaded = loadProgress(memoryStorage({ version: 2, active: { ...newGame(), index: 99 }, history: [completed] }));
  assert.equal(loaded.data.active, null);
  assert.deepEqual(loaded.data.history, [completed]);
  assert.match(loaded.warning, /保留有效/);
});

test('一条损坏历史不影响其他历史与活动旅程，支持新旧混合记录', () => {
  const completed = completedGame();
  const broken = structuredClone(completed);
  broken.solved[0] = null;
  const old = legacyGame(4, 4, '2026-10-15T09:00:00.000Z');
  const active = newGame();
  const loaded = loadProgress(memoryStorage({ version: 2, active, history: [null, broken, completed, old] }));
  assert.deepEqual(loaded.data.active, active);
  assert.deepEqual(loaded.data.history.map((game) => game.route.id), [completed.route.id, old.route.id]);
  assert.ok(loaded.data.history.every((game) => game.route.schemaVersion === 2));
  assert.match(loaded.warning, /保留有效/);
});

test('损坏历史容器仍保留活动旅程，完成活动可恢复为历史', () => {
  const active = newGame();
  const loaded = loadProgress(memoryStorage({ version: 2, active, history: null }));
  assert.deepEqual(loaded.data.active, active);
  assert.deepEqual(loaded.data.history, []);
  assert.ok(loaded.warning);
  const completed = completedGame();
  assert.deepEqual(loadProgress(memoryStorage({ version: 2, active: completed, history: [] })).data.history, [completed]);
});

test('无效 JSON、未知版本和任意存档输入均安全失败', () => {
  const invalidJson = { getItem() { return '{bad-json'; } };
  assert.ok(loadProgress(invalidJson).warning);
  for (const value of [null, false, 1, 'text', [], {}, { version: 99, history: [] }]) {
    assert.doesNotThrow(() => {
      assert.ok(loadProgress(memoryStorage(value)).warning);
      assert.ok(saveProgress(memoryStorage(), value));
    });
  }
});

test('存档读写被拒绝或配额不足时提示，并在内存保留已合并记录', () => {
  const denied = { getItem() { throw new Error('读取被拒绝'); }, setItem() { throw new Error('写入被拒绝'); } };
  const loaded = loadProgress(denied);
  assert.deepEqual(loaded.data, { version: 2, active: null, history: [] });
  assert.ok(loaded.warning);
  const completed = completedGame();
  const data = { version: 2, active: completed, history: [completed] };
  assert.ok(saveProgress(denied, data));
  assert.deepEqual(data.history, [completed]);
  const latest = completedGame('latest', '2026-10-16T15:00:00.000Z');
  const writeDenied = memoryStorage({ version: 2, active: null, history: [latest] });
  writeDenied.setItem = () => { throw new Error('空间不足'); };
  assert.ok(saveProgress(writeDenied, data));
  assert.deepEqual(data.history.map((game) => game.route.id), ['latest', 'completed']);
});

test('同一旅程反复保存与旧标签页保存不会重复或丢失完成记录', () => {
  const storage = memoryStorage({ version: 2, active: newGame(), history: [] });
  const firstTab = loadProgress(storage).data;
  const staleTab = loadProgress(storage).data;
  const first = completedGame('first', '2026-10-16T14:00:00.000Z');
  firstTab.active = first;
  firstTab.history = [first];
  assert.equal(saveProgress(storage, firstTab), '');
  assert.equal(saveProgress(storage, firstTab), '');
  staleTab.active = selectStop(staleTab.active, staleTab.active.route.initialVisibleIds.at(-1));
  assert.equal(saveProgress(storage, staleTab), '');
  assert.deepEqual(staleTab.history, [first]);
  const second = completedGame('second', '2026-10-16T15:00:00.000Z');
  staleTab.active = second;
  staleTab.history = [second, ...staleTab.history];
  assert.equal(saveProgress(storage, staleTab), '');
  assert.equal(saveProgress(storage, firstTab), '');
  assert.deepEqual(firstTab.history.map((game) => game.route.id), ['second', 'first']);
  assert.deepEqual(loadProgress(storage).data.history.map((game) => game.route.id), ['second', 'first']);
});

test('写入损坏活动对象时保留最新有效活动，明确清空则仍可结束探索', () => {
  const active = newGame();
  const completed = completedGame();
  const storage = memoryStorage({ version: 2, active, history: [completed] });
  const data = { version: 2, active: { invalid: true }, history: [] };
  assert.match(saveProgress(storage, data), /保留有效/);
  assert.deepEqual(loadProgress(storage).data.active, active);
  data.active = null;
  assert.equal(saveProgress(storage, data), '');
  assert.equal(loadProgress(storage).data.active, null);
  assert.deepEqual(loadProgress(storage).data.history, [completed]);
});

test('合并历史按时间降序、路线去重并最多保留 50 条', () => {
  const template = completedGame();
  const history = Array.from({ length: 55 }, (_, i) => ({
    ...structuredClone(template), route: { ...structuredClone(template.route), id: `route-${i}` },
    completedAt: new Date(Date.UTC(2026, 9, 16, 0, i)).toISOString(),
  }));
  const data = { version: 2, active: null, history: [...history, history[54]] };
  const storage = memoryStorage();
  assert.equal(saveProgress(storage, data), '');
  assert.equal(data.history.length, 50);
  assert.equal(data.history[0].route.id, 'route-54');
  assert.equal(data.history.at(-1).route.id, 'route-5');
  assert.deepEqual(loadProgress(storage).data.history, data.history);
});

test('24 种路线任意顺序的全部正常操作状态均可保存恢复', () => {
  for (const theme of THEMES) for (const duration of DURATIONS) for (const transport of TRANSPORTS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: transport.id });
    let game = createGame(route);
    const storage = memoryStorage();
    const verify = () => {
      assert.equal(validGame(game), true);
      const data = { version: 2, active: game, history: [] };
      assert.equal(saveProgress(storage, data), '');
      const loaded = loadProgress(storage);
      assert.equal(loaded.warning, '');
      assert.deepEqual(loaded.data.active, game);
      assert.equal(loaded.data.history.length, game.completedAt ? 1 : 0);
    };
    verify();
    for (let i = 0; i < route.stops.length; i++) {
      const stop = availableStops(game).filter((stop) => !game.solved.some((solved) => solved.id === stop.id)).at(-1);
      assert.ok(stop);
      game = selectStop(game, stop.id); verify();
      for (let n = 0; n < 4; n++) { game = hint(game); verify(); }
      game = answer(game, '不存在的答案').game; verify();
      game = answer(game, stop.answers[0]).game; verify();
      game = advance(game); verify();
    }
    for (let i = 0; i < 4; i++) { game = hint(game); verify(); }
    game = solveFinale(game, route.finale.answers[0]).game; verify();
  }
});
