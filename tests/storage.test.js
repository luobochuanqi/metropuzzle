import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, DURATIONS, TRANSPORTS } from '../src/data.js';
import { planRoute, createGame, arrive, hint, answer, advance, solveFinale } from '../src/engine.js';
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
  while (game.index < game.route.stops.length) {
    game = arrive(game);
    game = answer(game, game.route.stops[game.index].answers[0]).game;
    game = advance(game);
  }
  game = solveFinale(game, game.route.finale.answer).game;
  game.route.id = id;
  game.completedAt = completedAt;
  return game;
}

test('校验任意 JSON 类型与局部损坏字段时只返回布尔值', () => {
  const completed = completedGame();
  const values = [null, false, true, 0, 1, '', '存档', [], {}, { route: null }];
  for (const value of values) {
    assert.equal(validGame(value), false);
    for (const field of ['route', 'index', 'arrived', 'solved', 'hintCounts', 'attempts', 'startedAt', 'completedAt', 'finaleHints']) {
      assert.doesNotThrow(() => {
        assert.equal(typeof validGame({ ...completed, [field]: value }), 'boolean');
      });
    }
  }
  for (const value of values) {
    const brokenStop = structuredClone(completed);
    brokenStop.route.stops[0] = value;
    assert.equal(validGame(brokenStop), false);
    const brokenSolved = structuredClone(completed);
    brokenSolved.solved[0] = value;
    assert.equal(validGame(brokenSolved), false);
  }
  assert.equal(validGame({ ...completed, startedAt: { toString: null, valueOf: null } }), false);
});

test('损坏活动旅程不会丢弃有效完成记录', () => {
  const completed = completedGame();
  const data = { version: 1, active: { ...newGame(), index: 99 }, history: [completed] };
  const loaded = loadProgress(memoryStorage(data));
  assert.equal(loaded.data.active, null);
  assert.deepEqual(loaded.data.history, [completed]);
  assert.match(loaded.warning, /保留有效/);
});

test('含 null solved 的损坏历史只过滤本条并保留活动旅程', () => {
  const completed = completedGame();
  const broken = structuredClone(completed);
  broken.solved[0] = null;
  const active = newGame();
  const loaded = loadProgress(memoryStorage({ version: 1, active, history: [null, broken, completed] }));
  assert.deepEqual(loaded.data.active, active);
  assert.deepEqual(loaded.data.history, [completed]);
  assert.match(loaded.warning, /保留有效/);
});

test('损坏历史容器不会丢弃有效活动旅程，已完成活动旅程可恢复为历史', () => {
  const active = newGame();
  const loaded = loadProgress(memoryStorage({ version: 1, active, history: null }));
  assert.deepEqual(loaded.data.active, active);
  assert.deepEqual(loaded.data.history, []);
  assert.ok(loaded.warning);
  const completed = completedGame();
  assert.deepEqual(loadProgress(memoryStorage({ version: 1, active: completed, history: [] })).data.history, [completed]);
});

test('存档读写被拒绝时返回明确提示并保留当前内存记录', () => {
  const denied = { getItem() { throw new Error('读取被拒绝'); }, setItem() { throw new Error('写入被拒绝'); } };
  const loaded = loadProgress(denied);
  assert.deepEqual(loaded.data, { version: 1, active: null, history: [] });
  assert.ok(loaded.warning);
  const completed = completedGame();
  const data = { version: 1, active: completed, history: [completed] };
  assert.ok(saveProgress(denied, data));
  assert.deepEqual(data.history, [completed]);
  const latest = completedGame('latest', '2026-10-16T15:00:00.000Z');
  const writeDenied = memoryStorage({ version: 1, active: null, history: [latest] });
  writeDenied.setItem = () => { throw new Error('空间不足'); };
  assert.ok(saveProgress(writeDenied, data));
  assert.deepEqual(data.history.map((game) => game.route.id), ['latest', 'completed']);
});

test('同一旅程反复保存与旧标签页保存不会重复或丢失完成记录', () => {
  const storage = memoryStorage({ version: 1, active: newGame(), history: [] });
  const firstTab = loadProgress(storage).data;
  const staleTab = loadProgress(storage).data;
  const first = completedGame('first', '2026-10-16T14:00:00.000Z');
  firstTab.active = first;
  firstTab.history = [first];
  assert.equal(saveProgress(storage, firstTab), '');
  assert.equal(saveProgress(storage, firstTab), '');
  staleTab.active = arrive(staleTab.active);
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

test('合并历史按完成时间降序、按路线去重并最多保留 50 条', () => {
  const template = completedGame();
  const history = Array.from({ length: 55 }, (_, i) => ({
    ...structuredClone(template),
    route: { ...structuredClone(template.route), id: `route-${i}` },
    completedAt: new Date(Date.UTC(2026, 9, 16, 0, i)).toISOString(),
  }));
  const data = { version: 1, active: null, history: [...history, history[54]] };
  const storage = memoryStorage();
  assert.equal(saveProgress(storage, data), '');
  assert.equal(data.history.length, 50);
  assert.equal(data.history[0].route.id, 'route-54');
  assert.equal(data.history.at(-1).route.id, 'route-5');
  assert.deepEqual(loadProgress(storage).data.history, data.history);
});

test('24 种路线的全部正常操作状态均可保存与恢复', () => {
  for (const theme of THEMES) for (const duration of DURATIONS) for (const transport of TRANSPORTS) {
    const route = planRoute({ themeId: theme.id, duration: duration.id, transport: transport.id });
    let game = createGame(route);
    const storage = memoryStorage();
    const verify = () => {
      assert.equal(validGame(game), true);
      const data = { version: 1, active: game, history: [] };
      assert.equal(saveProgress(storage, data), '');
      const loaded = loadProgress(storage);
      assert.equal(loaded.warning, '');
      assert.deepEqual(loaded.data.active, game);
      assert.equal(loaded.data.history.length, game.completedAt ? 1 : 0);
    };
    verify();
    while (game.index < route.stops.length) {
      game = arrive(game); verify();
      for (let i = 0; i < 4; i++) { game = hint(game); verify(); }
      game = answer(game, '不存在的答案').game; verify();
      game = answer(game, game.route.stops[game.index].answers[0]).game; verify();
      game = advance(game); verify();
    }
    for (let i = 0; i < 4; i++) { game = hint(game); verify(); }
    game = solveFinale(game, route.finale.answer).game; verify();
  }
});
