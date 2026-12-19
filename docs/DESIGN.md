# PoolnSnooker – design and architecture

- [1. Overview](#1-overview)
- [2. Repository layout](#2-repository-layout)
- [3. Trust and scoring](#3-trust-and-scoring)
- [4. The server](#4-the-server)
- [5. The client](#5-the-client)
- [6. Physics](#6-physics)
- [7. Rules](#7-rules)
- [8. The computer player](#8-the-computer-player)
- [9. Rendering](#9-rendering)
- [10. Audio](#10-audio)
- [11. Input, settings and themes](#11-input-settings-and-themes)
- [12. Responsive layout](#12-responsive-layout)
- [13. Arcade launcher integration](#13-arcade-launcher-integration)
- [14. Testing](#14-testing)

## 1. Overview

PoolnSnooker is one static Go binary. It serves a browser game and a small
JSON API, and it stores profiles and the top 10 lists in two JSON files.

```
 browser                                         poolnsnooker (Go)
┌────────────────────────────────────┐          ┌──────────────────────────────┐
│ main.js   screens, menus, results  │  HTTPS   │ net/http + TLS (hot reload)  │
│ game.js   game loop, HUD, turns    │ ───────▶ │ security headers, CSP        │
│ physics.js  ball simulation        │  JSON    │ per-IP rate limiter          │
│ rules.js    8/9/10-ball, UK, snooker│         │ matches  (in memory, TTL)    │
│ ai.js       computer player        │ ◀─────── │ game     catalogue, scoring  │
│ render/*    canvas renderer        │          │ store    profiles + top 10   │
│ audio.js    synthesised music, SFX │          │ sandbox  landlock, seccomp,  │
└────────────────────────────────────┘          │          caps, no_new_privs  │
                                                └──────────────────────────────┘
```

The whole game, including the physics and the computer player, runs in the
browser. That keeps it smooth at 60 fps, lets it play offline once loaded,
and keeps the server tiny. The server only does what it must do itself:
it owns the score, the XP and the top 10 lists (see
[Trust and scoring](#3-trust-and-scoring)).

There is no build step on the client. The files under `web/` are plain ES
modules, embedded into the binary with `go:embed`, and the same files are
loaded by the Node tests.

## 2. Repository layout

| Path | Contents |
|---|---|
| `cmd/poolnsnooker` | `main`: flags, config, sandbox, server start-up and shutdown |
| `internal/config` | configuration struct, defaults, JSON file, environment, flags, validation |
| `internal/game` | catalogue (rules, venues, opponents, tour, difficulties), match state and scoring |
| `internal/server` | HTTP handlers, live matches, rate limiter, TLS loading and reload |
| `internal/store` | profiles and top 10 lists, written atomically to one JSON file |
| `internal/sandbox` | Landlock, seccomp-BPF, capability drop, `no_new_privs`, user switch |
| `web/` | the client: `index.html`, `css/`, `js/`, `fonts/`, manifest, favicon |
| `web/js/render` | renderer, rooms, table, ball sprites, players and cue, drawing kit |
| `web/test` | Node tests for physics, rules and catalogue, and a self-play harness |
| `deploy/` | systemd units, SELinux module, AppArmor profile, arcade catalogue entry |
| `scripts/` | install, uninstall, self-signed and Let's Encrypt certificate scripts |
| `configs/` | example configuration file |
| `docs/` | this document, [USAGE.md](USAGE.md) and [SECURITY.md](SECURITY.md) |

## 3. Trust and scoring

The browser runs the game, so the browser can lie. The design keeps lies
cheap and bounded instead of trying to verify every shot.

1. **A match is opened on the server.** `POST /api/matches` validates the
   setup (name, rules, venue, difficulty, race length, tour stage) and
   returns a random match id. A tour stage the player has not unlocked is
   refused with 403. Live matches are kept in memory with a time-to-live
   and a limit per IP address.
2. **Frames are reported one by one.** After every frame the client sends a
   `FrameReport`: the winner, both scores, balls potted, best break, fouls,
   shots, duration and whether it was conceded.
3. **The server checks that the report is plausible.** It refuses (422)
   reports with negative numbers, more pots than the rules have balls, more
   points or a bigger break than the rules allow, a break bigger than the
   pots (pool) or the score (snooker), an implausible number of shots, or a
   won frame without a shot. A frame the player won must also come at least
   `minFrameSeconds` (4 s by default) after the match started or after the
   last frame.
4. **The server computes the score and XP.** The client never sends a score
   or XP; it sends what happened, and `internal/game/match.go` turns that
   into points with the difficulty's multipliers. The client shows the
   server's numbers.
5. **The match ends on the server.** When either side reaches the race
   length the match is closed. The top 10 entry is written from the
   server's own match total by `POST /api/scores`, which only accepts a
   finished match id, once.

### Score

Per frame, with *b* the best break:

| | pool | snooker |
|---|---|---|
| frame won | 100 | 100 |
| per ball / point | 10 per ball potted | 2 per point scored |
| break | 15 × *b* | 3 × *b* |
| special | +150 for a run-out (won, *b* ≥ 8) | +200 for a century |
| fouls | −10 each | −10 each |

The frame score is never negative and is multiplied by the difficulty's
score factor (Super Easy 0.25, Easy 0.5, Normal 1, Hard 1.5, Super Hard
2.25, Insane 3.5). Winning the match adds 250 × race length, plus 100 × the
stage on the world tour, also multiplied by the difficulty.

### XP and levels

Every frame played gives 5 XP. A won frame gives 25 more, and 10 more for a
good break (50+ in snooker, 6+ balls in pool). Winning a match gives
40 × race length, plus 75 × the tour stage. All of it is multiplied by the
difficulty's XP factor (0.5, 0.75, 1, 1.5, 2, 3), so XP goes up for every
frame and match you win, and more on harder levels.

Level *L* starts at 50 · *L* · (*L* − 1) XP: 100 XP for level 2, 300 for
level 3, 600 for level 4 and so on. Each level has a title, from *Rack Boy*
to *Grand Master*.

### The world tour

Eight stages, one per venue, each with its own rules and race length:

| Stage | Venue | Rules | Race to |
|---|---|---|---|
| 1 | The Red Lion (English pub) | UK 8-Ball | 2 |
| 2 | The Cellar | 9-Ball | 2 |
| 3 | Downtown Pool Hall | 8-Ball | 3 |
| 4 | Tiki Beach Bar | 10-Ball | 3 |
| 5 | Mississippi Riverboat | 8-Ball | 3 |
| 6 | The Crucible Club | Six-Red Snooker | 2 |
| 7 | Las Vegas | 9-Ball | 4 |
| 8 | Skyline Penthouse | Snooker | 1 |

Winning a stage unlocks the next one at that difficulty. The progress is
stored on the server with the profile.

### What this does not stop

Someone who scripts the API can still report frames they did not play.
They cannot report more than a perfect frame, faster than the minimum frame
time, or more matches than the rate limit allows, so a forged score looks
like a very good honest one. For a casual game that is the right trade:
the server stays small, and there is nothing to gain beyond a place on a
list. Names are limited to 16 characters (letters, digits, space and
`- _ . '`) and are escaped everywhere they are shown.

## 4. The server

`cmd/poolnsnooker/main.go` reads the configuration in this order, each
step overriding the previous one:

1. built-in defaults,
2. the JSON config file (`-config`; `//` comments are allowed),
3. `POOLNSNOOKER_*` environment variables,
4. command-line flags.

`-print-config` prints the merged result as a config file and
`-check-config` validates it. See [USAGE.md](USAGE.md#3-configuration) for
every option.

After the listeners are open and the data directory is ready, the sandbox
is applied (see [SECURITY.md](SECURITY.md)): the process switches user if
started as root, drops all capabilities, sets `no_new_privs`, restricts the
file system with Landlock to the data and certificate directories, and
installs a seccomp allow-list. From then on the process cannot open other
files, start programs or gain privileges.

The HTTP layer (`internal/server`):

- serves the embedded client with ETags: fonts are cached for a week,
  everything else is revalidated (`no-cache`), and API answers are
  `no-store`;
- adds security headers on every response: a strict CSP
  (`default-src 'self'`, no inline script or style attributes,
  `frame-ancestors` from the config), `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`
  and HSTS on TLS;
- rate-limits each client IP with a token bucket, using
  `X-Forwarded-For` only from configured trusted proxies;
- limits request bodies and times out slow clients;
- reloads the TLS certificate when the files change, so Let's Encrypt
  renewals need no restart; the optional HTTP port redirects to HTTPS and
  answers ACME HTTP-01 challenges from the webroot.

`internal/store` keeps profiles and one top 10 list per difficulty in
memory (the overall list is all of them merged), and writes them to `scores.json`
and `profiles.json` through a
temporary file, `fsync` and `rename`, so a crash never leaves a broken file.

## 5. The client

| Module | Role |
|---|---|
| `main.js` | boot, screens (title, quick match, tour, top 10, help, settings, results), name prompt, music by venue, fullscreen |
| `game.js` | one match: the state machine, turns, shots, HUD, pointer and keyboard aiming, frame reports |
| `physics.js` | tables, the ball simulation, placement checks, cue-ball ray casting |
| `rules.js` | rule sets: racks, legal first balls, shot judgement, scores, re-spots |
| `ai.js` | the computer player |
| `render/*` | the canvas renderer |
| `audio.js` | synthesised music and sound effects |
| `input.js` | keyboard, gamepad and modal navigation |
| `settings.js` | settings in `localStorage`, key bindings |
| `avatars.js` | generated portraits of the player and the opponents |
| `api.js` | the HTTP API |
| `arcade.js` | detection of the arcade launcher and exit |
| `data.js` | client side catalogue: venues, opponents and their personalities, ball sets, cloths, cues |
| `ui.js` | DOM helpers, modals, toasts, segmented controls |

### The match state machine

```
            ┌──────── place ◀─────── (ball in hand)
            ▼            │
 newFrame ─▶ aim ─▶ stroke ─▶ rolling ─▶ resolving ─▶ between ─┐
            ▲                                         │         │
            │      think ─▶ cpuPlace ─▶ cpuAim ─▶ stroke        │
            └──────────────── next turn ◀─────────────┘         │
                                                     frameOver ◀┘
                                                         │
                                                     matchOver
```

- `aim` and `place` take the human's input. `think` runs the computer
  player in time slices, then `cpuPlace` and `cpuAim` animate it moving
  the cue ball and lining up, so the computer's shots look like a person's.
- `stroke` animates the back swing and the push through; the cue hits the
  ball at the end of it, and the physics starts.
- `rolling` steps the simulation with the frame time; collisions become
  sounds, chalk dust and screen effects.
- `resolving` hands the shot log to the rules, shows fouls, pots, scores
  and quips, and decides the next turn.
- At the end of a frame the report goes to the server, and the server's
  XP and score are shown. At the end of the match the results screen counts
  up the score and XP and shows the rank.

The title screen runs the same `Game` in *attract* mode: two computer
players at random venues, without sending anything to the server.

## 6. Physics

`physics.js` is an event-free, sub-stepped simulation in SI units. The
table surface spans x = 0…L, y = 0…W (2.54 × 1.27 m for a 9 ft pool table,
3.569 × 1.778 m for a 12 ft snooker table). Each ball has a position,
velocity **v** and angular velocity **ω** = (ωx, ωy, ωz).

**Cloth.** The slip velocity of the contact point is
**u** = **v** + **ω** × (−R **k**). While |**u**| > 0 the ball *slides*:
kinetic friction μs·m·g opposes **u**. It slows the ball and changes its
spin at the same time. For a solid sphere (I = 2/5·mR²) the slip decays at
7/2·μs·g, so the ball always reaches natural roll after

  t = 2|**u**₀| / (7 μs g).

After that it *rolls*: **v** and **ω** are locked and only rolling
resistance μr slows it. Side spin ωz decays separately by μspin. This is
what makes draw, follow and stun come out of the model without special
cases: a cue ball hit below centre still spins backwards when it reaches
the object ball, keeps that spin after the collision (which takes only
**v**), and the cloth friction then pulls it back.

**Cue strike.** The tip hits at offset (a, b) from the centre (a sideways,
b vertical, up to 0.6 R). The ball gets speed V along the aim and spin
ω = 5·V·b / (2R) of top or back spin and about 0.9 × 5·V·a / (2R) of side
spin, from the angular impulse r × J. Power maps to speed as V = Vmax · p^1.15, with a higher cap for
the break.

**Ball-ball collisions.** Balls of equal mass exchange the normal
component of velocity with restitution e (0.94–0.95). A tangential
friction impulse, limited by μball and the normal impulse, gives *throw*
(the object ball leaves a little off the line of centres on a cut, or
with side spin) and passes a little spin on.

**Cushions** are line segments at the cushion noses; the pocket jaws are
shorter segments angled into the pockets, and every segment end is a
rounded corner. A cushion hit reverses the normal velocity with eCushion,
and friction against the rubber turns side spin into a change of angle
(*running* and *check* side) and kills some top spin. Jaws are softer and
rattle.

**Pockets** are capture circles behind the mouth. A ball whose centre
enters one drops, with a short fall animation in the renderer.

**Stepping.** Each frame is split into sub-steps so no ball moves more
than about R/5 in one step, so fast balls never pass through each other or
through a cushion. The sim records a log of events (ball contacts,
cushions, jaws, pots and the first ball hit) for the rules, the sounds and
the effects. Given the same input it gives the same result, so the
computer player can use the same code to look ahead.

## 7. Rules

Each rule set in `rules.js` provides the rack, which balls are legal to hit
first, and a `judge(state, log)` function that turns a shot log into a
decision: foul or not, points, group assignment, re-spots, who plays next,
where the cue ball may be placed, and whether the frame is over.

| Rules | Table | Summary |
|---|---|---|
| 8-Ball | pool | solids and stripes, open table after the break, call-less, ball in hand anywhere after a foul, the 8 last |
| 9-Ball | pool | lowest ball first, any legal pot continues, the 9 wins (also on the break), three fouls in a row lose |
| 10-Ball | pool | like 9-Ball with ten balls; the 10 on the break is re-spotted |
| UK 8-Ball | pool | reds and yellows, two visits after a foul, potting the opponent's ball is a foul |
| Snooker | snooker | 15 reds, red then colour, colours re-spotted, then colours in order; fouls give at least 4; ball in hand in the D |
| Six-Red Snooker | snooker | the same with six reds |

The frame state is a plain object, so the computer player can copy it and
ask the rules what a simulated shot would mean. Pool racks are shuffled
within the rules' constraints (the 8 in the middle, a solid and a stripe in
the back corners; the 1 at the apex and the 9 or 10 in the middle).

## 8. The computer player

The computer player (`ai.js`) uses the same physics and rules as the game.
It does not cheat: it sees the same table and the same rules, and plays
through the same `shoot` call with an error added.

1. **Candidates.** For every legal ball and every pocket it finds the
   ghost-ball aim, checks that the cue path and the object path are clear,
   and estimates the chance of a pot from the cut angle, the distances and
   the pocket's acceptance window, given its own aim error.
2. **Look-ahead.** The best candidates are played out with the real
   simulation at several speeds and spins. Each outcome is judged by the
   rules (pot, foul, frame over) and by *position*: how good the best next
   shot is from where the cue ball stops.
3. **Safety.** If no pot is likely enough, it simulates shots that hit a
   legal ball and scores them by how hard the table is for the opponent
   afterwards. Kicks off a cushion come out of the same search.
4. **Ball in hand.** It samples places for the cue ball (more on the higher
   levels) and keeps the one with the best shot.
5. **Execution.** The chosen shot is perturbed by the level's Gaussian aim,
   speed and spin errors, and on the easy levels it sometimes blunders.

The search runs in time slices that yield to the browser, so the
animation never stutters while the computer thinks.

| Level | Aim error (°) | Look-ahead | Position play | Safeties | Blunders |
|---|---|---|---|---|---|
| Super Easy | 2.4 | 2 shots, 1 variant | none | none | 25 % |
| Easy | 1.35 | 3 shots, 2 variants | a little | rarely | 10 % |
| Normal | 0.7 | 5 shots, 4 variants | some | sometimes | 3 % |
| Hard | 0.36 | 7 shots, 6 variants | good | often | – |
| Super Hard | 0.17 | 9 shots, 8 variants | very good | often | – |
| Insane | 0.06 | 12 shots, 10 variants | full | always considered | – |

Hard and above also check that a shot still works with a small error
(*robust* samples), so they avoid shots that only go in when perfect.

Each venue has its own opponent with a name, a portrait and a personality
(how much they like risk, safeties and side spin, and what they say).

## 9. Rendering

Everything is drawn on one 2-D canvas from an overhead camera, at the
device pixel ratio (capped by the quality setting).

- **Rooms** (`render/rooms.js`). Each venue paints its room once into an
  off-screen canvas: floor, rugs, furniture, other tables, bars, slot
  machines, palms, patrons. The floor is further from the camera than the
  table, so it is drawn at 0.56 times the table's scale, which gives the
  table a feeling of height. Every frame, `animateRoom` adds what moves:
  flickering candles, neon, slot machine lights, water, people breathing.
- **The table** (`render/table.js`) is painted once per layout: wooden or
  metal rails with varnish, diamonds, leather pockets, cloth with weave
  and lamp light, the baulk line and D or the head string, and a name plate.
  Cloth, rails and room can each follow the venue or be chosen in the
  settings.
- **Balls** (`render/balls.js`) are true spheres drawn per pixel. Each
  pixel's surface normal is rotated into the ball's own frame, whose
  orientation is integrated from the physics' angular velocity, so stripes
  and numbers roll, and spin is visible. Lighting from two lamps, a
  cloth-coloured rim and contact shadows are precomputed per size, and a
  sprite is redrawn only when its ball has turned.
- **Players and cue** (`render/people.js`) are overhead figures in the
  colours of their portraits. The shooter leans over the cue with the
  bridge hand behind the ball and the back arm moving with the stroke; the
  other player waits at the far end of the table with the cue upright.
- **Effects.** Chalk dust at the tip, a flash and ring at hard contacts,
  balls shrinking into the pocket shadow, score popups, banners.
- **The aiming guide** shows a ghost ball, the object ball's path, the cue
  ball's path after contact (bent by draw or follow) and a cross on an
  illegal first ball. How much is shown depends on the difficulty and the
  settings.

On a portrait screen the table turns 90° when that makes it more than 12 %
bigger; pointer input is mapped through the same transform.

## 10. Audio

`audio.js` synthesises everything with WebAudio; the game ships no audio
files.

- **Music.** A look-ahead step sequencer plays small synthesised
  instruments (piano, organ, strings, brass, reeds, plucked strings,
  basses, mallets) and drums rendered once into buffers. Each venue has its
  own song with its own key, tempo, groove and form, and a melody generated
  from the chord changes with a fixed seed, so a song is recognisable each
  time. Songs cross-fade when the venue changes. The mix goes through a
  generated reverb, a compressor and a limiter.
- **Sound effects** are synthesised too and follow the physics: the
  loudness and brightness of a ball click, a cushion thud or a pocket drop
  depend on the impact speed, and they are panned by position on the table.
  There are also the cue strike, chalk, rack, foul and applause.
- The audio starts on the first user gesture, as browsers require.

## 11. Input, settings and themes

Keyboard, mouse, touch and gamepad all work everywhere.

- **Mouse:** move to aim, press and pull back to set power, release to
  shoot; wheel for fine aim.
- **Touch:** drag to aim; drag back from the cue ball to shoot.
- **Keyboard:** every action can be rebound in *Settings → Controls*.
- **Gamepad:** left stick aims (fine with the shoulders), triggers set
  power, right stick sets spin, A shoots, B pauses.

Settings are kept in `localStorage`: name and portrait, key bindings,
theme (eight colour themes for the menus and HUD), cloth colour, rail
wood, ball set, cue ball style, cue, room, quality, aiming guide, aim
speed, reduced motion, large text, music track and volumes.

## 12. Responsive layout

The renderer gets the size of the window and the HUD's insets and fits
the table into what is left. The HUD switches between a landscape layout
(player panels left and right) and a portrait layout (panels on top, a
horizontal power bar at the bottom). Text and controls scale with the
screen, so the game is usable on a phone, a tablet, a laptop and a 4K TV,
where the HUD grows by 1.4× and the canvas is drawn at full resolution.

## 13. Arcade launcher integration

PoolnSnooker works on its own and as a game in
[arcadelauncher](https://github.com/rom/arcadelauncher):

- `deploy/arcade/catalog-entry.json` is the catalogue entry. The launcher
  starts the binary with `-listen`, `-port` and `-data-dir`, checks
  `/healthz`, and maps gamepad buttons to keys.
- When the page is framed, the title screen offers *Back to the arcade*
  and sends the launcher's exit message
  (`{source: 'arcade-bridge', type: 'exit'}`) to the parent. Standalone,
  an *Exit* button appears only when `exitUrl` is configured.
- The game uses the gamepad itself (`nativeGamepad`), and the launcher
  sees the game over when the score is posted to `/api/scores`.
- `frameAncestors` must allow the launcher's origin.

## 14. Testing

- `make test-go` runs the Go tests: config, store, sandbox, server
  handlers and match scoring.
- `make test-js` runs the Node tests: physics (momentum, energy, draw and
  follow, cushions, pockets), rules (fouls, groups, ball in hand, snooker
  scoring and re-spots) and a check that the client and server catalogues
  agree.
- `make selfplay RULES=9ball A=hard B=normal N=20` plays computer against
  computer in Node and prints the results.
