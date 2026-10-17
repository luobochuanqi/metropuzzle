package play

import (
	"slices"
	"testing"
	"time"

	"github.com/luobochuanqi/metropuzzle/apps/server/internal/model"
)

func TestMatchTextNormalizes(t *testing.T) {
	ans := model.Answer{Type: "text", Value: "SHANGHAI", Accept: []string{"上海"}}
	for _, in := range []string{"shanghai", "Ｓｈａｎｇｈａｉ！", " shang hai ", "上海"} {
		if !MatchText(ans, in) {
			t.Errorf("%q should match", in)
		}
	}
	for _, in := range []string{"", "  ", "shanghai1", "!!!"} {
		if MatchText(ans, in) {
			t.Errorf("%q should not match", in)
		}
	}
}

// 区域解锁：A/B 共解 4 题开启 X1，X1 答对开启终点；未达门槛时 X1 必须保持锁定。
func TestRegionUnlockFlow(t *testing.T) {
	ids := []string{"a1", "a2", "a3", "b1", "b2", "b3", "x1", "x2"}
	a := &model.Adventure{Finale: &model.Finale{Answer: "城会记得你吗"}}
	for _, id := range ids {
		a.Nodes = append(a.Nodes, model.Node{ID: id, Kind: model.KindCheckpoint, Points: 10,
			Task: &model.Task{Answer: model.Answer{Type: "text", Value: id}, Hints: []string{"1", "2", "3", "4"}}})
	}
	a.Nodes[7].Kind = model.KindFinal
	for _, id := range ids[:6] {
		a.Unlocks = append(a.Unlocks, model.Unlock{To: id, Condition: model.OnSolve})
	}
	a.Unlocks = append(a.Unlocks,
		model.Unlock{To: "x1", Condition: model.OnAnyKOf, K: 4, Of: ids[:6]},
		model.Unlock{From: "x1", To: "x2", Condition: model.OnSolve})

	now := time.Now()
	s := NewSession(a, "s", "t", "队", 2, now)
	if len(s.Unlocked) != 6 || slices.Contains(s.Unlocked, "x1") {
		t.Fatalf("start unlocked = %v", s.Unlocked)
	}
	if _, err := Answer(a, s, "x1", "x1", now); err != ErrNodeLocked {
		t.Fatalf("x1 should be locked, got %v", err)
	}
	for i, id := range []string{"a1", "a2", "b1"} {
		r, err := Answer(a, s, id, id, now)
		if err != nil || !r.Correct {
			t.Fatalf("answer %s: %v %+v", id, err, r)
		}
		if slices.Contains(s.Unlocked, "x1") {
			t.Fatalf("x1 opened after only %d solves", i+1)
		}
	}
	r, _ := Answer(a, s, "b2", "b2", now)
	if !slices.Equal(r.NewlyUnlocked, []string{"x1"}) {
		t.Fatalf("4th solve should open x1, got %v", r.NewlyUnlocked)
	}
	if _, err := Hint(a, s, "x1"); err != nil {
		t.Fatal(err)
	}
	Answer(a, s, "x1", "X1", now)
	if s.Score != 4*10+NodeScore(&a.Nodes[6], 1) {
		t.Fatalf("score with one hint = %d", s.Score)
	}
	if !slices.Contains(s.Unlocked, "x2") {
		t.Fatal("x2 should open after x1")
	}
	if _, err := Finale(a, s, "城会记得你吗", now); err == nil {
		t.Fatal("finale must require all nodes solved")
	}
	for _, id := range []string{"a3", "b3"} {
		Answer(a, s, id, id, now)
	}
	// 终点节点的谜题就是终局口令：不能走普通答题，且不应阻塞终局
	if _, err := Answer(a, s, "x2", "x2", now); err != ErrUseFinale {
		t.Fatalf("final node via answer: %v", err)
	}
	fr, err := Finale(a, s, "城会 记得你吗？", now)
	if err != nil || !fr.Correct || s.FinishedAt == nil || !slices.Contains(s.Solved, "x2") {
		t.Fatalf("finale: %v %+v solved=%v", err, fr, s.Solved)
	}
}
