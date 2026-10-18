// Package store 以 SQLite 存储 JSON 文档：实体结构即 schema，加字段不改表。
package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	_ "modernc.org/sqlite"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

var ErrNotFound = errors.New("not found")

type Store struct {
	db *sql.DB
	mu sync.Mutex // UpdateDoc 读改写串行化：单进程部署，比 SQLite 写锁升级更不容易 BUSY
}

const schema = `
CREATE TABLE IF NOT EXISTS adventures (
  id TEXT PRIMARY KEY, origin TEXT NOT NULL, city TEXT NOT NULL,
  created_at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pois (
  id TEXT PRIMARY KEY, city TEXT NOT NULL, region TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, token TEXT NOT NULL, adventure_id TEXT NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_adv ON sessions(adventure_id, finished);
CREATE TABLE IF NOT EXISTS mcp_cache (
  key TEXT PRIMARY KEY, body BLOB NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS docs (
  kind TEXT NOT NULL, id TEXT NOT NULL, created_at INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY(kind, id));
`

// 品牌更名只修改已知官方种子的旧名称，保留互动计数、内容及手动改名。
const brandMigration = `
UPDATE docs SET data=json_set(data, '$.author.name', '城境探秘官方')
WHERE kind='post' AND id='post-ljz-official'
  AND json_extract(data, '$.author.id')='u-official'
  AND json_extract(data, '$.author.name') IN ('都市谜境官方', '城境探谜官方');
UPDATE docs SET data=json_set(data, '$.organizer.name', '城境探秘官方')
WHERE kind='event' AND id IN ('ev-bund-night-cipher', 'ev-pingjiang-night-special')
  AND json_extract(data, '$.organizer.name') IN ('都市谜境官方', '城境探谜官方');
`

func Open(path string) (*Store, error) {
	// WAL + busy_timeout：单进程多 goroutine 并发读写不互相阻塞
	db, err := sql.Open("sqlite", fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)", path))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	if _, err := db.Exec(schema + brandMigration); err != nil {
		db.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) PutAdventure(ctx context.Context, a *model.Adventure) error {
	b, err := json.Marshal(a)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO adventures(id,origin,city,created_at,data) VALUES(?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET origin=excluded.origin, city=excluded.city, data=excluded.data`,
		a.ID, string(a.Origin), a.City, a.CreatedAt.Unix(), string(b))
	return err
}

func (s *Store) GetAdventure(ctx context.Context, id string) (*model.Adventure, error) {
	var a model.Adventure
	if err := s.getJSON(ctx, `SELECT data FROM adventures WHERE id=?`, &a, id); err != nil {
		return nil, err
	}
	return &a, nil
}

// ListAdventures 按创建时间倒序；origin 为空表示全部。
func (s *Store) ListAdventures(ctx context.Context, origin model.Origin) ([]model.Adventure, error) {
	q, args := `SELECT data FROM adventures ORDER BY created_at DESC`, []any{}
	if origin != "" {
		q, args = `SELECT data FROM adventures WHERE origin=? ORDER BY created_at DESC`, []any{string(origin)}
	}
	return listJSON[model.Adventure](ctx, s.db, q, args...)
}

func (s *Store) PutPOI(ctx context.Context, p *model.POI) error {
	b, err := json.Marshal(p)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO pois(id,city,region,data) VALUES(?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET city=excluded.city, region=excluded.region, data=excluded.data`,
		p.ID, p.City, p.Region, string(b))
	return err
}

func (s *Store) GetPOI(ctx context.Context, id string) (*model.POI, error) {
	var p model.POI
	if err := s.getJSON(ctx, `SELECT data FROM pois WHERE id=?`, &p, id); err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) ListPOIs(ctx context.Context, city string) ([]model.POI, error) {
	return listJSON[model.POI](ctx, s.db, `SELECT data FROM pois WHERE city=? ORDER BY region, id`, city)
}

func (s *Store) PutSession(ctx context.Context, x *model.Session) error {
	b, err := json.Marshal(x)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO sessions(id,token,adventure_id,finished,data) VALUES(?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET finished=excluded.finished, data=excluded.data`,
		x.ID, x.Token, x.AdventureID, boolInt(x.FinishedAt != nil), string(b))
	return err
}

// GetSession 返回会话及其令牌（令牌不进 JSON，单独存列）。
func (s *Store) GetSession(ctx context.Context, id string) (*model.Session, error) {
	var data, token string
	err := s.db.QueryRowContext(ctx, `SELECT data, token FROM sessions WHERE id=?`, id).Scan(&data, &token)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	var x model.Session
	if err := json.Unmarshal([]byte(data), &x); err != nil {
		return nil, err
	}
	x.Token = token
	// 旧数据没有 memories 字段：前端直接 .map，数组必须非 null
	if x.Photos == nil {
		x.Photos = []model.Photo{}
	}
	if x.Memories == nil {
		x.Memories = []model.Photo{}
	}
	return &x, nil
}

// ListFinishedSessions 返回已完赛会话；adventureID 为空表示全部活动。
func (s *Store) ListFinishedSessions(ctx context.Context, adventureID string) ([]model.Session, error) {
	if adventureID == "" {
		return listJSON[model.Session](ctx, s.db, `SELECT data FROM sessions WHERE finished=1`)
	}
	return listJSON[model.Session](ctx, s.db, `SELECT data FROM sessions WHERE finished=1 AND adventure_id=?`, adventureID)
}

func (s *Store) CacheGet(ctx context.Context, key string) ([]byte, bool) {
	var body []byte
	err := s.db.QueryRowContext(ctx, `SELECT body FROM mcp_cache WHERE key=? AND expires_at>?`, key, time.Now().Unix()).Scan(&body)
	return body, err == nil
}

// CacheGetStale 忽略 TTL 取旧值：上游限流/故障时的降级数据。
func (s *Store) CacheGetStale(ctx context.Context, key string) ([]byte, bool) {
	var body []byte
	err := s.db.QueryRowContext(ctx, `SELECT body FROM mcp_cache WHERE key=?`, key).Scan(&body)
	return body, err == nil
}

// ListActiveSessions 返回 since 之后开局且未完赛的会话。
func (s *Store) ListActiveSessions(ctx context.Context, since time.Time) ([]model.Session, error) {
	all, err := listJSON[model.Session](ctx, s.db, `SELECT data FROM sessions WHERE finished=0`)
	if err != nil {
		return nil, err
	}
	out := all[:0]
	for _, x := range all {
		if x.StartedAt.After(since) {
			out = append(out, x)
		}
	}
	return out, nil
}

func (s *Store) CachePut(ctx context.Context, key string, body []byte, ttl time.Duration) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO mcp_cache(key,body,expires_at) VALUES(?,?,?)
		ON CONFLICT(key) DO UPDATE SET body=excluded.body, expires_at=excluded.expires_at`,
		key, body, time.Now().Add(ttl).Unix())
	return err
}

func (s *Store) getJSON(ctx context.Context, q string, dst any, args ...any) error {
	var data string
	err := s.db.QueryRowContext(ctx, q, args...).Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(data), dst)
}

func listJSON[T any](ctx context.Context, db *sql.DB, q string, args ...any) ([]T, error) {
	rows, err := db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []T
	for rows.Next() {
		var data string
		if err := rows.Scan(&data); err != nil {
			return nil, err
		}
		var v T
		if err := json.Unmarshal([]byte(data), &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func (s *Store) ListAllPOIs(ctx context.Context) ([]model.POI, error) {
	return listJSON[model.POI](ctx, s.db, `SELECT data FROM pois ORDER BY city, region, id`)
}

// 通用文档表：帖子、线下活动、报名等新实体共用，一类实体一个 kind，不再逐个建表。

// PutDoc 写入或覆盖文档。
func (s *Store) PutDoc(ctx context.Context, kind, id string, createdAt time.Time, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO docs(kind,id,created_at,data) VALUES(?,?,?,?)
		ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data`, kind, id, createdAt.Unix(), string(b))
	return err
}

// InsertDoc 只在不存在时写入；种子用它保证幂等且不覆盖用户产生的数据。
func (s *Store) InsertDoc(ctx context.Context, kind, id string, createdAt time.Time, v any) (bool, error) {
	b, err := json.Marshal(v)
	if err != nil {
		return false, err
	}
	res, err := s.db.ExecContext(ctx, `INSERT INTO docs(kind,id,created_at,data) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO NOTHING`,
		kind, id, createdAt.Unix(), string(b))
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

func (s *Store) GetDoc(ctx context.Context, kind, id string, dst any) error {
	return s.getJSON(ctx, `SELECT data FROM docs WHERE kind=? AND id=?`, dst, kind, id)
}

// UpdateDoc 读出文档交给 fn 修改后写回；fn 返回错误则不写。
func (s *Store) UpdateDoc(ctx context.Context, kind, id string, dst any, fn func() error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.GetDoc(ctx, kind, id, dst); err != nil {
		return err
	}
	if err := fn(); err != nil {
		return err
	}
	b, err := json.Marshal(dst)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `UPDATE docs SET data=? WHERE kind=? AND id=?`, string(b), kind, id)
	return err
}

// ListDocs 按创建时间倒序列出某类文档。
func ListDocs[T any](ctx context.Context, s *Store, kind string) ([]T, error) {
	return listJSON[T](ctx, s.db, `SELECT data FROM docs WHERE kind=? ORDER BY created_at DESC, id`, kind)
}
