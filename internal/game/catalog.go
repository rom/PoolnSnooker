// Package game holds the catalogue of rule sets, venues, difficulties and
// opponents that the server knows about, the plausibility checks for frame
// reports, and the score and XP formulas.
//
// The game itself (physics, rules, computer player) runs in the browser.
// The server never sees a shot, so it cannot prove that a frame was played
// honestly. It can, however, refuse reports that no real frame could
// produce (too many balls, impossible breaks, frames won faster than the
// balls can roll) and it computes every score and every XP point itself
// from validated reports. See docs/DESIGN.md, "Trust model".
package game

import (
	"fmt"
	"strings"
)

// RuleSet describes one game type.
type RuleSet struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Kind  string `json:"kind"` // pool or snooker
	Short string `json:"short"`
	// MaxPots is the most object balls one player can pot in a frame
	// (balls that are re-spotted can be potted again, hence the slack).
	MaxPots int `json:"maxPots"`
	// MaxPoints is the most points one player can score in a frame
	// (snooker: a maximum break plus generous foul points; pool: balls).
	MaxPoints int `json:"maxPoints"`
	// MaxBreak is the highest possible break (snooker points, pool balls
	// in one visit).
	MaxBreak int `json:"maxBreak"`
}

// Rules lists the supported games, in menu order.
var Rules = []RuleSet{
	{ID: "8ball", Name: "8-Ball", Kind: "pool", Short: "Solids and stripes, then the black 8", MaxPots: 15, MaxPoints: 15, MaxBreak: 15},
	{ID: "9ball", Name: "9-Ball", Kind: "pool", Short: "Lowest ball first, sink the 9 to win", MaxPots: 20, MaxPoints: 20, MaxBreak: 20},
	{ID: "10ball", Name: "10-Ball", Kind: "pool", Short: "Rotation with ten balls, the 10 wins", MaxPots: 22, MaxPoints: 22, MaxBreak: 22},
	{ID: "uk8ball", Name: "UK 8-Ball", Kind: "pool", Short: "Reds and yellows, two shots after a foul", MaxPots: 15, MaxPoints: 15, MaxBreak: 15},
	{ID: "snooker", Name: "Snooker", Kind: "snooker", Short: "15 reds and six colours on a 12 ft table", MaxPots: 60, MaxPoints: 260, MaxBreak: 155},
	{ID: "snooker6", Name: "Six-Red Snooker", Kind: "snooker", Short: "The quick snooker: six reds", MaxPots: 30, MaxPoints: 150, MaxBreak: 83},
}

// Venue is a room the game can be played in. Each venue has its own
// music, decor and resident opponent; the client draws it.
type Venue struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Opponent string `json:"opponent"`
}

// Venues lists the rooms, in tour order.
var Venues = []Venue{
	{ID: "pub", Name: "The Red Lion (English pub)", Opponent: "reg"},
	{ID: "cellar", Name: "The Cellar", Opponent: "vik"},
	{ID: "poolhall", Name: "Downtown Pool Hall", Opponent: "zara"},
	{ID: "beach", Name: "Tiki Beach Bar", Opponent: "ollie"},
	{ID: "riverboat", Name: "Mississippi Riverboat", Opponent: "doc"},
	{ID: "club", Name: "The Crucible Club", Opponent: "duke"},
	{ID: "vegas", Name: "Las Vegas", Opponent: "lou"},
	{ID: "penthouse", Name: "Skyline Penthouse", Opponent: "ice"},
}

// Opponents are the computer players' ids (portraits and names live in
// the client).
var Opponents = []string{"reg", "vik", "zara", "ollie", "doc", "duke", "lou", "ice",
	"rouge", "tony", "jake", "rose", "mei", "sal", "hank", "nina"}

// TourStage is one level of the tour: a venue with its rules and length.
type TourStage struct {
	Level  int    `json:"level"`
	Venue  string `json:"venue"`
	Rules  string `json:"rules"`
	RaceTo int    `json:"raceTo"`
}

// Tour is the career: win a match at each venue to unlock the next.
var Tour = []TourStage{
	{1, "pub", "uk8ball", 2},
	{2, "cellar", "9ball", 2},
	{3, "poolhall", "8ball", 3},
	{4, "beach", "10ball", 3},
	{5, "riverboat", "8ball", 3},
	{6, "club", "snooker6", 2},
	{7, "vegas", "9ball", 4},
	{8, "penthouse", "snooker", 1},
}

// Difficulty is one of the six skill levels.
type Difficulty struct {
	ID    string  `json:"id"`
	Name  string  `json:"name"`
	Score float64 `json:"scoreMult"`
	XP    float64 `json:"xpMult"`
}

// Difficulties, from easiest to hardest.
var Difficulties = []Difficulty{
	{ID: "superEasy", Name: "Super Easy", Score: 0.25, XP: 0.5},
	{ID: "easy", Name: "Easy", Score: 0.5, XP: 0.75},
	{ID: "normal", Name: "Normal", Score: 1, XP: 1},
	{ID: "hard", Name: "Hard", Score: 1.5, XP: 1.5},
	{ID: "superHard", Name: "Super Hard", Score: 2.25, XP: 2},
	{ID: "insane", Name: "Insane", Score: 3.5, XP: 3},
}

// FindRules returns a rule set by id.
func FindRules(id string) (RuleSet, error) {
	for _, r := range Rules {
		if r.ID == id {
			return r, nil
		}
	}
	return RuleSet{}, fmt.Errorf("unknown rules %q", id)
}

// FindDifficulty returns a difficulty by id.
func FindDifficulty(id string) (Difficulty, error) {
	for _, d := range Difficulties {
		if d.ID == id {
			return d, nil
		}
	}
	return Difficulty{}, fmt.Errorf("unknown difficulty %q", id)
}

// FindVenue returns a venue by id.
func FindVenue(id string) (Venue, error) {
	for _, v := range Venues {
		if v.ID == id {
			return v, nil
		}
	}
	return Venue{}, fmt.Errorf("unknown venue %q", id)
}

// ValidOpponent reports whether id is a known computer player.
func ValidOpponent(id string) bool {
	for _, o := range Opponents {
		if o == id {
			return true
		}
	}
	return false
}

// IDs returns the ids of a catalogue, for error messages and /api/info.
func IDs[T any](list []T, id func(T) string) []string {
	out := make([]string, len(list))
	for i, x := range list {
		out[i] = id(x)
	}
	return out
}

// Setup is what a player chooses before a match.
type Setup struct {
	Name       string `json:"name"`
	Rules      string `json:"rules"`
	Venue      string `json:"venue"`
	Difficulty string `json:"difficulty"`
	RaceTo     int    `json:"raceTo"`
	Opponent   string `json:"opponent"`
	Tour       int    `json:"tour"` // 0 = quick match, else the tour level
}

// Validate checks a setup. A tour match must match its stage exactly.
func (s *Setup) Validate() error {
	if _, err := FindRules(s.Rules); err != nil {
		return err
	}
	if _, err := FindVenue(s.Venue); err != nil {
		return err
	}
	if _, err := FindDifficulty(s.Difficulty); err != nil {
		return err
	}
	if s.RaceTo < 1 || s.RaceTo > 9 {
		return fmt.Errorf("raceTo must be 1-9")
	}
	if !ValidOpponent(s.Opponent) {
		return fmt.Errorf("unknown opponent %q (known: %s)", s.Opponent, strings.Join(Opponents, ", "))
	}
	if s.Tour != 0 {
		if s.Tour < 1 || s.Tour > len(Tour) {
			return fmt.Errorf("tour level must be 1-%d", len(Tour))
		}
		st := Tour[s.Tour-1]
		if st.Venue != s.Venue || st.Rules != s.Rules || st.RaceTo != s.RaceTo {
			return fmt.Errorf("tour level %d is %s at %s, race to %d", st.Level, st.Rules, st.Venue, st.RaceTo)
		}
	}
	return nil
}
