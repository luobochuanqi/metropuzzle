import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { refreshRouteLocations, refreshGameLocations } from '../src/locations.js';

export const hash = (value) => createHash('sha256').update(String(value)).digest('hex');
export const fail = (message, status = 400, details = {}) => Object.assign(new Error(message), { status, ...details });
const parse = (value) => JSON.parse(value);
export function createStore(filename = ':memory:') {
  if (filename !== ':memory:') mkdirSync(path.dirname(path.resolve(filename)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS adventures (id TEXT PRIMARY KEY, owner TEXT, route TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, owner TEXT NOT NULL, adventure_id TEXT NOT NULL, mode TEXT NOT NULL, version INTEGER NOT NULL, game TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, legacy_key TEXT, UNIQUE(owner,legacy_key));
    CREATE TABLE IF NOT EXISTS ratings (session_id TEXT PRIMARY KEY, owner TEXT NOT NULL, score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5), created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS operations (session_id TEXT NOT NULL, op_id TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(session_id,op_id));
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS shares (slug TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, report TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS board_snapshots (owner TEXT NOT NULL, type TEXT NOT NULL, period TEXT NOT NULL, adventure_id TEXT NOT NULL, boundary INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(owner,type,period,adventure_id,boundary));
    CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
  `);
  const statement = (sql) => db.prepare(sql);
  const sessionFrom = (row) => row ? { id: row.id, adventureId: row.adventure_id, mode: row.mode, version: row.version, game: refreshGameLocations(parse(row.game)), createdAt: row.created_at, updatedAt: row.updated_at, rating: row.rating ?? null, ratedAt: row.rated_at ?? null, imported: Boolean(row.legacy_key) } : null;
  function transaction(fn) { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } }
  const store = {
    close: () => db.close(), transaction,
    visitor(token) { const owner = hash(token); statement('INSERT OR IGNORE INTO visitors VALUES (?,?)').run(owner, new Date().toISOString()); return owner; },
    putAdventure(route, owner = null) {
      const row = statement('SELECT owner FROM adventures WHERE id=?').get(route.id);
      if (row && row.owner !== owner) throw fail('活动标识不可覆盖。', 409);
      statement('INSERT INTO adventures VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET route=excluded.route').run(route.id, owner, JSON.stringify(route), new Date().toISOString());
      return route;
    },
    adventure(id, owner) { const row = statement('SELECT * FROM adventures WHERE id=? AND (owner IS NULL OR owner=?)').get(id, owner || ''); return row ? refreshRouteLocations(parse(row.route)) : null; },
    publicAdventures() { return statement('SELECT route FROM adventures WHERE owner IS NULL ORDER BY rowid').all().map((r) => refreshRouteLocations(parse(r.route))); },
    createSession(owner, adventureId, game, mode = 'onsite', legacyKey = null) {
      if (legacyKey) { const existing = statement('SELECT s.*,r.score AS rating,r.created_at AS rated_at FROM sessions s LEFT JOIN ratings r ON r.session_id=s.id WHERE s.owner=? AND s.legacy_key=?').get(owner, legacyKey); if (existing) return sessionFrom(existing); }
      const id = randomUUID(); const now = new Date().toISOString();
      statement('INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?)').run(id, owner, adventureId, mode, 1, JSON.stringify(game), now, now, legacyKey);
      return store.session(id, owner);
    },
    session(id, owner) { return sessionFrom(statement('SELECT s.*,r.score AS rating,r.created_at AS rated_at FROM sessions s LEFT JOIN ratings r ON r.session_id=s.id WHERE s.id=? AND s.owner=?').get(id, owner)); },
    sessions(owner) { return statement('SELECT s.*,r.score AS rating,r.created_at AS rated_at FROM sessions s LEFT JOIN ratings r ON r.session_id=s.id WHERE s.owner=? ORDER BY s.updated_at DESC').all(owner).map(sessionFrom); },
    updateSession(id, owner, game) { statement('UPDATE sessions SET game=?,version=version+1,updated_at=? WHERE id=? AND owner=?').run(JSON.stringify(game), new Date().toISOString(), id, owner); return store.session(id, owner); },
    rating(id, owner, score) {
      const existing = statement('SELECT score FROM ratings WHERE session_id=? AND owner=?').get(id, owner);
      if (existing) { if (existing.score === score) return; throw fail('评分已提交，不能修改。', 409); }
      statement('INSERT INTO ratings VALUES (?,?,?,?)').run(id, owner, score, new Date().toISOString());
    },
    operation(id, opId) { const row = statement('SELECT * FROM operations WHERE session_id=? AND op_id=?').get(id, opId); return row ? { fingerprint: row.fingerprint, result: parse(row.result) } : null; },
    putOperation(id, opId, fingerprint, result) { statement('INSERT INTO operations VALUES (?,?,?,?)').run(id, opId, fingerprint, JSON.stringify(result)); },
    event(owner, name, payload, id = randomUUID()) { statement('INSERT OR IGNORE INTO events VALUES (?,?,?,?,?)').run(hash(`${owner}:${id}`), owner, name, JSON.stringify(payload), new Date().toISOString()); return id; },
    events(owner) { return statement('SELECT name,payload,created_at FROM events WHERE owner=? ORDER BY created_at').all(owner).map((r) => ({ name: r.name, payload: parse(r.payload), createdAt: r.created_at })); },
    cache: {
      async get(key) {
        const row = statement('SELECT value,expires_at FROM cache WHERE key=?').get(key);
        if (!row) return null;
        const value = parse(row.value);
        // Agent 使用毫秒时间戳，MCP 使用 ISO 时间；保留调用方的协议。
        return { ...value, expiresAt: value.expiresAt ?? new Date(row.expires_at).toISOString() };
      },
      async set(key, value, ttlMs) { statement('INSERT INTO cache VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at').run(key, JSON.stringify(value), Date.now() + ttlMs); },
    },
    share(owner, payload) { const slug = randomUUID(); statement('INSERT INTO shares VALUES (?,?,?,?)').run(slug, owner, JSON.stringify(payload), new Date().toISOString()); return slug; },
    shared(slug) { const row = statement('SELECT payload FROM shares WHERE slug=?').get(slug); return row ? parse(row.payload) : null; },
    putRun(owner, report, id = randomUUID()) { statement('INSERT INTO runs VALUES (?,?,?,?)').run(id, owner, JSON.stringify(report), new Date().toISOString()); return id; },
    run(id, owner) { const row = statement('SELECT report FROM runs WHERE id=? AND owner=?').get(id, owner); return row ? parse(row.report) : null; },
    boardSnapshot(owner, type, period, adventureId, boundary) { const row = statement('SELECT payload FROM board_snapshots WHERE owner=? AND type=? AND period=? AND adventure_id=? AND boundary=?').get(owner, type, period, adventureId, boundary); return row ? parse(row.payload) : null; },
    putBoardSnapshot(owner, type, period, adventureId, boundary, payload) { statement('INSERT OR IGNORE INTO board_snapshots VALUES (?,?,?,?,?,?)').run(owner, type, period, adventureId, boundary, JSON.stringify(payload)); return store.boardSnapshot(owner, type, period, adventureId, boundary); },
  };
  return store;
}
