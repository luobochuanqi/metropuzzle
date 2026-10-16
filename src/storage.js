export const STORAGE_KEY = 'metropuzzle.explorer.v1';
const empty = () => ({ version: 1, active: null, history: [] });
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const timestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const hintCount = (value) => Number.isInteger(value) && value >= 0 && value <= 4;
const textList = (value, length) => Array.isArray(value) && value.length > 0 &&
  (length === undefined || value.length === length) && value.every(text);
const validClue = (value) => record(value) && text(value.symbol) && text(value.label);

function validRoute(route) {
  return record(route) && text(route.id) && text(route.title) &&
    text(route.themeId) && Number.isFinite(route.distanceKm) && route.distanceKm >= 0 &&
    Number.isFinite(route.estimatedMinutes) && route.estimatedMinutes >= 0 &&
    Array.isArray(route.stops) && route.stops.length >= 1 && route.stops.length <= 12 &&
    new Set(route.stops.map((stop) => stop?.id)).size === route.stops.length &&
    route.stops.every((stop) => record(stop) && text(stop.id) && text(stop.name) &&
      text(stop.question) && textList(stop.answers) && textList(stop.hints, 3) && validClue(stop.clue) &&
      Number.isFinite(stop.coordinates?.lat) && Number.isFinite(stop.coordinates?.lng)) &&
    record(route.finale) && text(route.finale.question) && text(route.finale.ending) &&
    textList(route.finale.answers) && textList(route.finale.hints, 3);
}

export function validGame(game) {
  if (!record(game) || !validRoute(game.route) || !Number.isInteger(game.index) || game.index < 0 ||
      game.index > game.route.stops.length || !Array.isArray(game.solved) ||
      typeof game.arrived !== 'boolean' || !record(game.hintCounts) ||
      !Number.isInteger(game.attempts) || game.attempts < 0 || !hintCount(game.finaleHints) || !timestamp(game.startedAt)) return false;
  const solvedIds = game.solved.map((stop) => stop?.id);
  if (new Set(solvedIds).size !== solvedIds.length || game.solved.length < game.index || game.solved.length > Math.min(game.index + 1, game.route.stops.length)) return false;
  if (!game.solved.every((stop, i) => record(stop) && stop.id === game.route.stops[i].id && validClue(stop.clue))) return false;
  if (!Object.values(game.hintCounts).every(hintCount)) return false;
  return game.completedAt === null || game.completedAt === undefined ||
    (game.index === game.route.stops.length && game.solved.length === game.route.stops.length && timestamp(game.completedAt));
}

function mergeHistory(...lists) {
  const games = new Map();
  for (const game of lists.flat()) {
    if (!validGame(game) || !game.completedAt) continue;
    const previous = games.get(game.route.id);
    if (!previous || Date.parse(game.completedAt) > Date.parse(previous.completedAt)) games.set(game.route.id, game);
  }
  return [...games.values()].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, 50);
}

function recover(data) {
  if (!record(data) || data.version !== 1) throw new Error('探索存档版本不正确');
  const active = validGame(data.active) ? data.active : null;
  const hasInvalidActive = data.active !== null && data.active !== undefined && !active;
  const storedHistory = Array.isArray(data.history) ? data.history : [];
  const validHistory = storedHistory.filter((game) => validGame(game) && game.completedAt);
  // 活动旅程和每条已完成记录独立恢复，不让一处损坏拖累其余记录。
  const history = mergeHistory(validHistory, active?.completedAt ? [active] : []);
  const damaged = hasInvalidActive || !Array.isArray(data.history) || validHistory.length !== storedHistory.length;
  return {
    data: { version: 1, active, history },
    warning: damaged ? '部分探索存档无法读取，已保留有效旅程和完成记录。' : '',
  };
}

export function loadProgress(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { data: empty(), warning: '' };
    return recover(JSON.parse(raw));
  } catch (error) {
    console.warn('[MetroPuzzle] 读取本地存档失败：', error.message);
    return { data: empty(), warning: '本地存档暂时无法读取。本次仍可探索，请在通关后下载记录。' };
  }
}

export function saveProgress(storage, data) {
  try {
    // 每次写入前合并最新完成记录，避免旧标签页覆盖其他标签页的成果。
    const raw = storage.getItem(STORAGE_KEY);
    let latest = empty();
    if (raw) {
      try { latest = recover(JSON.parse(raw)).data; }
      catch (error) { console.warn('[MetroPuzzle] 旧存档无法合并，将保留本页记录：', error.message); }
    }
    data.history = mergeHistory(data.history, latest.history, data.active?.completedAt ? [data.active] : []);
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...data, version: 1, history: data.history }));
    return '';
  } catch (error) {
    console.warn('[MetroPuzzle] 保存本地存档失败：', error.message);
    return '浏览器未能保存进度，请保持本页开启，并在通关后下载记录。';
  }
}
