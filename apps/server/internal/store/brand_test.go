package store

import (
	"context"
	"encoding/json"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestBrandMigrationPreservesExistingData(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "brand.db")
	st, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	cases := []struct {
		kind, id, before, after string
	}{
		{"post", "post-ljz-official", `{"author":{"id":"u-official","name":"都市谜境官方","verified":true},"likes":923,"content":"保留正文","extra":{"value":"保留"}}`, `{"author":{"id":"u-official","name":"城境探秘官方","verified":true},"likes":923,"content":"保留正文","extra":{"value":"保留"}}`},
		{"event", "ev-bund-night-cipher", `{"organizer":{"name":"城境探谜官方"},"enrolled":91,"quota":120}`, `{"organizer":{"name":"城境探秘官方"},"enrolled":91,"quota":120}`},
		{"event", "ev-pingjiang-night-special", `{"organizer":{"name":"手动设置的名字"},"enrolled":52}`, `{"organizer":{"name":"手动设置的名字"},"enrolled":52}`},
		{"post", "user-post", `{"author":{"name":"都市谜境官方"},"likes":2}`, `{"author":{"name":"都市谜境官方"},"likes":2}`},
	}
	created := time.Unix(1700000000, 0)
	for _, tc := range cases {
		if err := st.PutDoc(ctx, tc.kind, tc.id, created, json.RawMessage(tc.before)); err != nil {
			t.Fatal(err)
		}
	}
	// 两次重新打开，确认升级和再次启动均不会重置原有数据。
	for pass := 0; pass < 2; pass++ {
		if err := st.Close(); err != nil {
			t.Fatal(err)
		}
		st, err = Open(path)
		if err != nil {
			t.Fatal(err)
		}
		for _, tc := range cases {
			var got, want any
			if err := st.GetDoc(ctx, tc.kind, tc.id, &got); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal([]byte(tc.after), &want); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, want) {
				t.Errorf("pass %d, %s: got %#v, want %#v", pass, tc.id, got, want)
			}
			var timestamp int64
			if err := st.db.QueryRowContext(ctx, `SELECT created_at FROM docs WHERE kind=? AND id=?`, tc.kind, tc.id).Scan(&timestamp); err != nil {
				t.Fatal(err)
			}
			if timestamp != created.Unix() {
				t.Errorf("%s: 创建时间被修改", tc.id)
			}
		}
	}
}
