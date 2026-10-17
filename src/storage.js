import { createId } from './identity.js';
import { migrateRoute, isUnlocked } from './engine.js';

// 沿用旧键，让升级后的页面能够找回已有旅程。
export const STORAGE_KEY = 'metropuzzle.explorer.v1';
const empty = () => ({ version: 2, active: null, history: [] });
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const timestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const hintCount = (value) => Number.isInteger(value) && value >= 0 && value <= 4;
const textList = (value, length) => Array.isArray(value) && value.length > 0 &&
  (length === undefined || value.length === length) && value.every(text);
const validClue = (value) => record(value) && text(value.symbol) && text(value.label);

function validRouteContent(route) {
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

function validGameFields(game) {
  if (!record(game) || !validRouteContent(game.route) || !Number.isInteger(game.index) || game.index < 0 ||
      game.index > game.route.stops.length || !Array.isArray(game.solved) ||
      typeof game.arrived !== 'boolean' || !record(game.hintCounts) ||
      !Number.isInteger(game.attempts) || game.attempts < 0 || !hintCount(game.finaleHints) || !timestamp(game.startedAt)) return false;
  const routeIds = new Set(game.route.stops.map((stop) => stop.id));
  const solvedIds = game.solved.map((stop) => stop?.id);
  if (new Set(solvedIds).size !== solvedIds.length || !game.solved.every((stop) => record(stop) && routeIds.has(stop.id) && validClue(stop.clue))) return false;
  if (!Object.entries(game.hintCounts).every(([id, count]) => routeIds.has(id) && hintCount(count))) return false;
  const locationFinale = game.route.finale.kind === 'location';
  const prerequisites = locationFinale ? game.route.finale.prerequisiteIds : game.route.stops.map((stop) => stop.id);
  if (!Array.isArray(prerequisites) || !prerequisites.every((id) => routeIds.has(id))) return false;
  const prerequisiteSolved = prerequisites.every((id) => solvedIds.includes(id));
  if (game.index === game.route.stops.length && !prerequisiteSolved) return false;
  if (locationFinale && game.finaleRevealed === true && !prerequisiteSolved) return false;
  if (game.finaleRevealed !== undefined && typeof game.finaleRevealed !== 'boolean') return false;
  if (game.finaleAssisted !== undefined && typeof game.finaleAssisted !== 'boolean') return false;
  if (game.finaleStage !== undefined && !['locked', 'deduction', 'travel', 'complete'].includes(game.finaleStage)) return false;
  const finishedPosition = locationFinale ? game.route.stops[game.index]?.id === game.route.finale.targetStopId && game.finaleRevealed === true : game.index === game.route.stops.length;
  return game.completedAt === null || game.completedAt === undefined ||
    (finishedPosition && game.solved.length === game.route.stops.length && timestamp(game.completedAt));
}

function validLegacyGame(game) {
  if (!validGameFields(game) || ![undefined, 1].includes(game.route.schemaVersion)) return false;
  if (game.solved.length < game.index || game.solved.length > Math.min(game.index + 1, game.route.stops.length)) return false;
  return game.solved.every((stop, i) => stop.id === game.route.stops[i].id);
}

function restoreGame(game) {
  if (!validGameFields(game)) return null;
  try {
    if (game.route.schemaVersion === 2) {
      const route = migrateRoute(game.route);
      if (game.index < game.route.stops.length && !isUnlocked(game, game.route.stops[game.index].id)) return null;
      return { ...game, route };
    }
    if (!validLegacyGame(game)) return null;
    // 旧线性存档的前缀已解题目满足新隐藏站的依赖，保留当前位置与字卡。
    const migrated = { ...game, route: migrateRoute(game.route), arrived: true };
    return migrated.index === migrated.route.stops.length || isUnlocked(migrated, migrated.route.stops[migrated.index].id) ? migrated : null;
  } catch {
    return null;
  }
}

export function validGame(game) {
  return restoreGame(game) !== null;
}

function mergeHistory(...lists) {
  const games = new Map();
  for (const candidate of lists.filter(Array.isArray).flat()) {
    const game = restoreGame(candidate);
    if (!game?.completedAt) continue;
    const previous = games.get(game.route.id);
    if (!previous || Date.parse(game.completedAt) > Date.parse(previous.completedAt)) games.set(game.route.id, game);
  }
  return [...games.values()].sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, 50);
}

function recover(data) {
  if (!record(data) || ![1, 2].includes(data.version)) throw new Error('探索存档版本不正确');
  const active = restoreGame(data.active);
  const hasInvalidActive = data.active !== null && data.active !== undefined && !active;
  const storedHistory = Array.isArray(data.history) ? data.history : [];
  const validHistory = storedHistory.map(restoreGame).filter((game) => game?.completedAt);
  // 各条独立恢复，活动旅程或某条历史损坏不影响其余完成记录。
  const history = mergeHistory(validHistory, active?.completedAt ? [active] : []);
  const damaged = hasInvalidActive || !Array.isArray(data.history) || validHistory.length !== storedHistory.length;
  return {
    data: { version: 2, active, history },
    warning: damaged ? '部分探索存档无法读取，已保留有效旅程和完成记录。' : '',
  };
}

export function loadProgress(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { data: empty(), warning: '' };
    return recover(JSON.parse(raw));
  } catch (error) {
    console.warn('[MetroPuzzle] 读取本地存档失败：', error?.message ?? error);
    return { data: empty(), warning: '本地存档暂时无法读取。本次仍可探索，请在通关后下载记录。' };
  }
}

export function saveProgress(storage, data) {
  try {
    const recovered = recover(data);
    // 写入前合并其他标签页的成果；配额不足时，内存中仍保留合并后的历史。
    const raw = storage.getItem(STORAGE_KEY);
    let latest = empty();
    if (raw) {
      try { latest = recover(JSON.parse(raw)).data; }
      catch (error) { console.warn('[MetroPuzzle] 旧存档无法合并，将保留本页记录：', error?.message ?? error); }
    }
    const active = recovered.data.active ?? (data.active != null ? latest.active : null);
    data.history = mergeHistory(recovered.data.history, latest.history, active?.completedAt ? [active] : []);
    data.active = active;
    data.version = 2;
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, active, history: data.history }));
    return recovered.warning;
  } catch (error) {
    console.warn('[MetroPuzzle] 保存本地存档失败：', error?.message ?? error);
    return '浏览器未能保存进度，请保持本页开启，并在通关后下载记录。';
  }
}

const EXPLORER_KEY = 'metropuzzle.explorer.identity.v1';
let volatileExplorerId;
export function getExplorerId(storage) {
  try {
    const stored = storage.getItem(EXPLORER_KEY);
    if (typeof stored === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(stored)) return stored;
  } catch { /* 存储被禁用时，本页面仍可使用临时匿名标识。 */ }
  volatileExplorerId ||= createId();
  try { storage.setItem(EXPLORER_KEY, volatileExplorerId); } catch { /* 无账号登录，不把临时标识描述为跨设备身份。 */ }
  return volatileExplorerId;
}
