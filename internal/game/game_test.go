package game

import (
	"errors"
	"testing"
	"time"
)

func setup() Setup {
	return Setup{Name: "Ada", Rules: "8ball", Venue: "pub", Difficulty: "normal", RaceTo: 2, Opponent: "reg"}
}

func TestSetupValidate(t *testing.T) {
	ok := setup()
	if err := ok.Validate(); err != nil {
		t.Fatal(err)
	}
	bad := []func(*Setup){
		func(s *Setup) { s.Rules = "croquet" },
		func(s *Setup) { s.Venue = "moon" },
		func(s *Setup) { s.Difficulty = "godlike" },
		func(s *Setup) { s.RaceTo = 0 },
		func(s *Setup) { s.RaceTo = 10 },
		func(s *Setup) { s.Opponent = "nobody" },
		func(s *Setup) { s.Tour = 9 },
		func(s *Setup) { s.Tour = 1 }, // stage 1 is UK 8-ball, race to 2
	}
	for i, f := range bad {
		s := setup()
		f(&s)
		if err := s.Validate(); err == nil {
			t.Errorf("case %d accepted: %+v", i, s)
		}
	}
	s := setup()
	s.Tour, s.Rules = 1, "uk8ball"
	if err := s.Validate(); err != nil {
		t.Errorf("tour stage 1: %v", err)
	}
}

func TestMatchFlowAndScore(t *testing.T) {
	t0 := time.Now()
	m, err := NewMatch(setup(), t0)
	if err != nil {
		t.Fatal(err)
	}
	win := FrameReport{Winner: 0, PlayerScore: 8, CPUScore: 3, Pots: 7, BestBreak: 4, Shots: 12, DurationMs: 300000}
	lose := FrameReport{Winner: 1, PlayerScore: 2, CPUScore: 8, Pots: 2, BestBreak: 2, Shots: 5}
	f, err := m.AddFrame(win, t0.Add(5*time.Minute), 4*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if f.Score != 100+70+60 || f.XP != 30 {
		t.Errorf("frame value score %d xp %d", f.Score, f.XP)
	}
	if _, err := m.AddFrame(lose, t0.Add(9*time.Minute), 4*time.Second); err != nil {
		t.Fatal(err)
	}
	if m.Over {
		t.Fatal("over after 1-1 in a race to 2")
	}
	if _, err := m.AddFrame(win, t0.Add(15*time.Minute), 4*time.Second); err != nil {
		t.Fatal(err)
	}
	if !m.Over || !m.PlayerWon() {
		t.Fatal("match should be won 2-1")
	}
	if m.BonusXP != 80 {
		t.Errorf("bonus xp %d", m.BonusXP)
	}
	want := int64(230 + 50 + 230 + 500)
	if m.Score() != want {
		t.Errorf("score %d, want %d", m.Score(), want)
	}
	if _, err := m.AddFrame(win, t0.Add(20*time.Minute), 0); !errors.Is(err, ErrOver) {
		t.Errorf("frame after the end: %v", err)
	}
}

func TestImplausibleReports(t *testing.T) {
	t0 := time.Now()
	cases := []FrameReport{
		{Winner: 2, Shots: 1},
		{Winner: 0, Pots: 16, Shots: 9},
		{Winner: 0, Pots: 3, BestBreak: 5, Shots: 9},
		{Winner: 0, Pots: 3, Shots: 0},
		{Winner: 0, Pots: -1, Shots: 4},
	}
	for i, r := range cases {
		m, _ := NewMatch(setup(), t0)
		if _, err := m.AddFrame(r, t0.Add(time.Minute), time.Second); !errors.Is(err, ErrImplausible) {
			t.Errorf("case %d: %v", i, err)
		}
	}
	m, _ := NewMatch(setup(), t0)
	if _, err := m.AddFrame(FrameReport{Winner: 0, Pots: 7, Shots: 3}, t0.Add(2*time.Second), 4*time.Second); !errors.Is(err, ErrImplausible) {
		t.Errorf("a frame won in 2 s was accepted: %v", err)
	}
	// losing quickly is always possible (e.g. potting the 8 on the second shot)
	if _, err := m.AddFrame(FrameReport{Winner: 1, Shots: 1}, t0.Add(2*time.Second), 4*time.Second); err != nil {
		t.Errorf("quick loss rejected: %v", err)
	}
	sn := setup()
	sn.Rules = "snooker"
	ms, _ := NewMatch(sn, t0)
	if _, err := ms.AddFrame(FrameReport{Winner: 0, PlayerScore: 147, BestBreak: 147, Pots: 36, Shots: 40}, t0.Add(10*time.Minute), time.Second); err != nil {
		t.Errorf("maximum break rejected: %v", err)
	}
	ms2, _ := NewMatch(sn, t0)
	if _, err := ms2.AddFrame(FrameReport{Winner: 0, PlayerScore: 100, BestBreak: 160, Pots: 36, Shots: 40}, t0.Add(10*time.Minute), time.Second); err == nil {
		t.Error("a 160 break was accepted")
	}
}

func TestDifficultyScaling(t *testing.T) {
	t0 := time.Now()
	r := FrameReport{Winner: 0, Pots: 7, BestBreak: 3, Shots: 10}
	var last int64 = -1
	for _, d := range Difficulties {
		s := setup()
		s.Difficulty = d.ID
		m, _ := NewMatch(s, t0)
		f, err := m.AddFrame(r, t0.Add(time.Minute), 0)
		if err != nil {
			t.Fatal(err)
		}
		if f.Score <= last {
			t.Errorf("%s scores %d, not more than the easier level (%d)", d.ID, f.Score, last)
		}
		last = f.Score
	}
}

func TestTourConsistent(t *testing.T) {
	if len(Tour) != len(Venues) {
		t.Fatal("one tour stage per venue")
	}
	for i, st := range Tour {
		if st.Level != i+1 || st.Venue != Venues[i].ID {
			t.Errorf("stage %d: %+v", i, st)
		}
		if _, err := FindRules(st.Rules); err != nil {
			t.Error(err)
		}
		if !ValidOpponent(Venues[i].Opponent) {
			t.Errorf("venue %s: unknown resident %s", Venues[i].ID, Venues[i].Opponent)
		}
	}
}
