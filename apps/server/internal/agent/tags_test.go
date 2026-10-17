package agent

import (
	"slices"
	"strings"
	"testing"
)

// 标签被选中后会拼成 theme 交给 S0：每个标签都必须真正命中词库，而不是退回切词。
func TestThemeTagsHitLexicon(t *testing.T) {
	keys := map[string]bool{}
	for _, tag := range ThemeTags {
		if keys[tag.Key] {
			t.Errorf("duplicate tag key %s", tag.Key)
		}
		keys[tag.Key] = true
		kws, _ := expandTheme(tag.Label)
		hit := false
		for _, entry := range themeLexicon {
			triggered := slices.ContainsFunc(entry.Triggers, func(tr string) bool {
				return strings.Contains(strings.ToLower(tag.Label), strings.ToLower(tr))
			})
			if triggered && slices.Contains(kws, entry.Keywords[0]) {
				hit = true
				break
			}
		}
		if !hit {
			t.Errorf("tag %q does not hit themeLexicon via expandTheme (keywords %v)", tag.Label, kws)
		}
	}
	if n := len(ThemeTags); n < 24 || n > 36 {
		t.Errorf("tag pool size %d, want 24–36", n)
	}
}
