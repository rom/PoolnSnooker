package game

import (
	"errors"
	"fmt"
	"math"
	"time"
)

// FrameReport is what the client sends when a frame ends. "Player" is
// the human, "CPU" the computer opponent.
type FrameReport struct {
	Winner      int    `json:"winner"`      // 0 = player, 1 = computer
	PlayerScore int    `json:"playerScore"` // snooker points, or balls potted (pool)
	CPUScore    int    `json:"cpuScore"`
	Pots        int    `json:"pots"`      // object balls the player potted legally
	BestBreak   int    `json:"bestBreak"` // player's best break (snooker points, pool balls in one visit)
	Fouls       int    `json:"fouls"`     // player's fouls
	Shots       int    `json:"shots"`     // player's shots
	DurationMs  int64  `json:"durationMs"`
	Conceded    bool   `json:"conceded"` // the loser conceded
	Reason      string `json:"reason"`   // short text, e.g. "8-ball potted"
}

// Frame is a validated, scored report.
type Frame struct {
	FrameReport
	Score int64 `json:"score"` // points this frame added to the match score
	XP    int64 `json:"xp"`    // XP this frame earned
}

// Match is one match in progress.
type Match struct {
	Setup     Setup     `json:"setup"`
	Frames    []Frame   `json:"frames"`
	Started   time.Time `json:"started"`
	LastFrame time.Time `json:"lastFrame"`
	Won       int       `json:"won"`  // frames won by the player
	Lost      int       `json:"lost"` // frames won by the computer
	Over      bool      `json:"over"`
	Quit      bool      `json:"quit"`
	BonusXP   int64     `json:"bonusXp"` // match and tour bonus, once over
	rules     RuleSet
	diff      Difficulty
}

// NewMatch starts a match. The setup must be valid.
func NewMatch(s Setup, now time.Time) (*Match, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	r, _ := FindRules(s.Rules)
	d, _ := FindDifficulty(s.Difficulty)
	return &Match{Setup: s, Started: now, LastFrame: now, rules: r, diff: d}, nil
}

// Errors returned by AddFrame.
var (
	ErrOver        = errors.New("the match is already over")
	ErrImplausible = errors.New("this frame report is not plausible")
)

// AddFrame validates and scores a frame report. minFrame is the shortest
// time (server clock) in which the player can win a frame.
func (m *Match) AddFrame(r FrameReport, now time.Time, minFrame time.Duration) (Frame, error) {
	if m.Over {
		return Frame{}, ErrOver
	}
	if err := m.check(r, now, minFrame); err != nil {
		return Frame{}, fmt.Errorf("%w: %v", ErrImplausible, err)
	}
	f := Frame{FrameReport: r}
	f.Score, f.XP = m.frameValue(r)
	m.Frames = append(m.Frames, f)
	m.LastFrame = now
	if r.Winner == 0 {
		m.Won++
	} else {
		m.Lost++
	}
	if m.Won >= m.Setup.RaceTo || m.Lost >= m.Setup.RaceTo {
		m.Over = true
		m.BonusXP = m.matchBonusXP()
	}
	return f, nil
}

func (m *Match) check(r FrameReport, now time.Time, minFrame time.Duration) error {
	ru := m.rules
	switch {
	case r.Winner != 0 && r.Winner != 1:
		return errors.New("winner must be 0 or 1")
	case r.PlayerScore < 0 || r.CPUScore < 0 || r.Pots < 0 || r.BestBreak < 0 || r.Fouls < 0 || r.Shots < 0 || r.DurationMs < 0:
		return errors.New("negative numbers")
	case r.Pots > ru.MaxPots:
		return fmt.Errorf("more than %d balls potted", ru.MaxPots)
	case r.PlayerScore > ru.MaxPoints || r.CPUScore > ru.MaxPoints:
		return fmt.Errorf("more than %d points", ru.MaxPoints)
	case r.BestBreak > ru.MaxBreak:
		return fmt.Errorf("break above %d", ru.MaxBreak)
	case r.Shots > 2000 || r.Fouls > 500:
		return errors.New("too many shots")
	case len(r.Reason) > 80:
		return errors.New("reason too long")
	}
	if ru.Kind == "pool" && r.BestBreak > r.Pots {
		return errors.New("break larger than the balls potted")
	}
	if ru.Kind == "snooker" && r.BestBreak > r.PlayerScore {
		return errors.New("break larger than the score")
	}
	if r.Winner == 0 && !r.Conceded {
		// a won frame needs at least one shot, and some time for the balls to roll
		if r.Shots < 1 {
			return errors.New("a frame cannot be won without a shot")
		}
		if now.Sub(m.LastFrame) < minFrame {
			return fmt.Errorf("frame won in %s (minimum %s)", now.Sub(m.LastFrame).Round(time.Second), minFrame)
		}
	}
	return nil
}

// frameValue computes the score and XP of a frame.
func (m *Match) frameValue(r FrameReport) (score, xp int64) {
	snooker := m.rules.Kind == "snooker"
	var raw float64
	if r.Winner == 0 {
		raw = 100
	}
	if snooker {
		raw += float64(r.PlayerScore)*2 + float64(r.BestBreak)*3
		if r.BestBreak >= 100 {
			raw += 200 // a century
		}
	} else {
		raw += float64(r.Pots)*10 + float64(r.BestBreak)*15
		if r.Winner == 0 && r.BestBreak >= 8 {
			raw += 150 // break and run / run-out
		}
	}
	raw -= float64(r.Fouls) * 10
	if raw < 0 {
		raw = 0
	}
	score = int64(math.Round(raw * m.diff.Score))

	x := 5.0 // for playing
	if r.Winner == 0 {
		x += 25
		if snooker && r.BestBreak >= 50 || !snooker && r.BestBreak >= 6 {
			x += 10
		}
	}
	xp = int64(math.Round(x * m.diff.XP))
	return score, xp
}

func (m *Match) matchBonusXP() int64 {
	if m.Won < m.Setup.RaceTo {
		return 0
	}
	x := 40.0 * float64(m.Setup.RaceTo)
	if m.Setup.Tour > 0 {
		x += 75 * float64(m.Setup.Tour)
	}
	return int64(math.Round(x * m.diff.XP))
}

// Score is the match score for the top list: the frames' scores plus a
// bonus for winning the match (bigger for longer matches and later tour
// levels).
func (m *Match) Score() int64 {
	var s int64
	for _, f := range m.Frames {
		s += f.Score
	}
	if m.Over && m.Won >= m.Setup.RaceTo {
		b := 250.0 * float64(m.Setup.RaceTo)
		if m.Setup.Tour > 0 {
			b += 100 * float64(m.Setup.Tour)
		}
		s += int64(math.Round(b * m.diff.Score))
	}
	return s
}

// PlayerWon reports whether the player won the (finished) match.
func (m *Match) PlayerWon() bool { return m.Over && m.Won >= m.Setup.RaceTo }

// BestBreak is the player's best break of the match.
func (m *Match) BestBreak() int {
	b := 0
	for _, f := range m.Frames {
		b = max(b, f.BestBreak)
	}
	return b
}

// Pots is the number of balls the player potted in the match.
func (m *Match) Pots() int {
	n := 0
	for _, f := range m.Frames {
		n += f.Pots
	}
	return n
}
