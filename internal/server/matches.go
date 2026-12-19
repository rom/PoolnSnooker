package server

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sync"
	"time"

	"github.com/rom/poolnsnooker/internal/game"
)

// liveMatch is a match with its lock and bookkeeping.
type liveMatch struct {
	mu        sync.Mutex
	m         *game.Match
	owner     string // client address
	lastUsed  time.Time
	submitted bool
}

// matches keeps the running matches in memory.
type matches struct {
	mu    sync.Mutex
	m     map[string]*liveMatch
	max   int
	maxIP int
	ttl   time.Duration
	nowFn func() time.Time
}

func newMatches(max, maxIP int, ttl time.Duration) *matches {
	return &matches{m: map[string]*liveMatch{}, max: max, maxIP: maxIP, ttl: ttl, nowFn: time.Now}
}

var errTooMany = errors.New("too many matches are running, please try again later")

func newID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

func (ms *matches) create(s game.Setup, owner string) (string, *liveMatch, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	ms.sweepLocked()
	per := 0
	var oldest *liveMatch
	var oldestID string
	for id, lm := range ms.m {
		if lm.owner == owner {
			per++
			if oldest == nil || lm.lastUsed.Before(oldest.lastUsed) {
				oldest, oldestID = lm, id
			}
		}
	}
	if per >= ms.maxIP && oldest != nil {
		// a player starting a new match abandons their oldest one
		delete(ms.m, oldestID)
	}
	if len(ms.m) >= ms.max {
		return "", nil, errTooMany
	}
	m, err := game.NewMatch(s, ms.nowFn())
	if err != nil {
		return "", nil, err
	}
	id := newID()
	lm := &liveMatch{m: m, owner: owner, lastUsed: ms.nowFn()}
	ms.m[id] = lm
	return id, lm, nil
}

func (ms *matches) get(id string) *liveMatch {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	lm := ms.m[id]
	if lm != nil {
		lm.lastUsed = ms.nowFn()
	}
	return lm
}

func (ms *matches) drop(id string) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	delete(ms.m, id)
}

// sweep drops idle matches; call periodically.
func (ms *matches) sweep() {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	ms.sweepLocked()
}

func (ms *matches) sweepLocked() {
	now := ms.nowFn()
	for id, lm := range ms.m {
		if now.Sub(lm.lastUsed) > ms.ttl {
			delete(ms.m, id)
		}
	}
}

func (ms *matches) count() int {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	return len(ms.m)
}
