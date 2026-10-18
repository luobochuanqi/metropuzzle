package npc

import (
	"strings"
	"testing"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
	"github.com/luobochuanqi/metropuzzle/apps/server/internal/play"
)

// 模型上下文只能含玩家已拿到的内容：未解答案、未领提示、未解碎片与地点真名、锁定站、终局口令都不能出现。
func TestContextExcludesSecrets(t *testing.T) {
	node := func(id, ans string) model.Node {
		return model.Node{ID: id, Kind: model.KindCheckpoint, Title: "T-" + id, Story: "S-" + id, Fragment: "F-" + id,
			POI: &model.POI{Name: "POI-" + id},
			Task: &model.Task{Prompt: "P-" + id, Reveal: "R-" + id, Rationale: "WHY-" + id,
				Answer: model.Answer{Type: "text", Value: ans, Accept: []string{ans + "-alt"}},
				Hints:  []string{"H1-" + id, "H2-" + id}}}
	}
	a := &model.Adventure{Worldview: "WORLD",
		Nodes: []model.Node{node("a", "ANS-a"), node("b", "ANS-b"), node("c", "ANS-c")},
		Unlocks: []model.Unlock{{To: "a", Condition: model.OnSolve}, {From: "a", To: "b", Condition: model.OnSolve},
			{From: "b", To: "c", Condition: model.OnSolve}},
		Finale: &model.Finale{Prompt: "FP", Answer: "FINAL-ANS", Reveal: "FINAL-REVEAL"}}
	s := play.NewSession(a, "s", "t", "team", 2, a.CreatedAt)
	if _, err := play.Answer(a, s, "a", "ANS-a", a.CreatedAt); err != nil {
		t.Fatal(err)
	}
	if _, err := play.Hint(a, s, "b"); err != nil {
		t.Fatal(err)
	}
	ctx := Context(a, s, "b")
	for _, want := range []string{"WORLD", "R-a", "POI-a", "F-a", "P-b", "H1-b", "S-b"} {
		if !strings.Contains(ctx, want) {
			t.Errorf("context missing %q", want)
		}
	}
	for _, secret := range []string{"ANS-b", "H2-b", "F-b", "POI-b", "R-b", "WHY-", "T-c", "S-c", "P-c", "ANS-c", "FINAL-ANS", "FINAL-REVEAL", "FP", "H1-a"} {
		if strings.Contains(ctx, secret) {
			t.Errorf("context leaks %q", secret)
		}
	}
}
