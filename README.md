# PoolnSnooker

Pool and snooker against the computer, in the browser. Play 8-Ball, 9-Ball,
10-Ball, UK 8-Ball, snooker or six-red snooker against eight resident
opponents, in eight venues from an English pub to a Las Vegas casino.

The game is one static Go binary with the whole web client inside. It runs on
its own or as a game in [arcadelauncher](https://github.com/rom/arcadelauncher).

![Title screen](docs/images/title.jpg)

## Features

- **Real billiard physics.** 3-D spin with sliding and rolling, so draw,
  follow, stun and side all work. Ball-to-ball throw, cushions with running
  and check side, rattling pocket jaws, and breaks that scatter the rack.
- **Six rule sets.** 8-Ball, 9-Ball, 10-Ball, UK 8-Ball (pub rules with two
  visits after a foul), snooker and six-red snooker, with fouls, ball in hand,
  re-spotted colours and three-foul rules.
- **A computer opponent that plays the same game.** It uses the same
  physics and rules, looks ahead to plan position, plays safeties and kicks,
  and misses as a human would. Six difficulty levels: Super Easy, Easy,
  Normal, Hard, Super Hard and Insane.
- **Eight venues**, each with its own room, table, cloth, resident opponent
  and music: The Red Lion pub, The Cellar, a downtown pool hall, a tiki beach
  bar, a Mississippi riverboat, a snooker club, Las Vegas and a skyline
  penthouse. You see the players at the table: the shooter leans over the cue
  and the opponent waits at the far end.
- **World tour.** Eight stages, one per venue, with their own rules and race
  lengths. Each one unlocks the next, per difficulty.
- **XP and levels.** XP for every frame, more for frames and matches you win,
  and more on harder levels. Levels come with titles from *Rack Boy* to
  *Grand Master*.
- **Top 10** for each difficulty and overall. The server computes the scores
  from plausibility-checked frame reports, not from numbers the browser sends.
- **Make it yours.** Eight colour themes; cloth colour, rail wood, ball set,
  cue ball, cue and room can each be changed; graphics quality; how much
  aiming guide to show; key bindings; music and sound volumes.
- **English and Swedish.** Follows the browser, or pick a flag in the top right
  corner.
- **High quality graphics.** Per-pixel shaded balls that roll with their real
  spin, varnished rails, lamp light on the cloth, animated rooms (neon, slot
  machines, candles, water), chalk dust, pocket drops and score popups.
- **Music and sound, all synthesised.** Every venue has its own song. The
  sound effects follow the physics: how hard a ball hits decides how it sounds.
- **Every screen and input.** Phones and tablets in portrait or landscape,
  laptops and 4K TVs. Mouse, touch, keyboard and gamepad.
- **Hardened server.** Landlock, seccomp-BPF, capability drop,
  `no_new_privs`, a sandboxed systemd unit, an SELinux module and an AppArmor
  profile, a strict CSP, rate limiting, and TLS with hot reload (self-signed
  or Let's Encrypt).
- **Configurable** with command-line flags, a JSON config file or environment
  variables, including the port.

## Screenshots

**9-Ball in Las Vegas**, with the aiming guide (ghost ball, object ball path and cue ball path):

![9-Ball in Las Vegas](docs/images/nine-ball-vegas.jpg)

**UK 8-Ball in The Red Lion**:

![UK 8-Ball in an English pub](docs/images/uk-eight-ball-pub.jpg)

**Snooker at The Crucible Club**:

![Snooker at the club](docs/images/snooker-club.jpg)

**8-Ball in The Cellar**, with ball in hand:

![8-Ball in the cellar](docs/images/eight-ball-cellar.jpg)

**The eight venues**:

![The eight venues](docs/images/venues.jpg)

**Quick match** setup: rules, venue, opponent, difficulty and race length:

![Quick match](docs/images/quick-match.jpg)

**World tour** and **top 10**:

![World tour](docs/images/world-tour.jpg)

![Top 10](docs/images/top10.jpg)

**Settings**:

![Settings](docs/images/settings.jpg)

**Phone** (portrait, the table turns to fit):

<p>
  <img src="docs/images/phone-title.jpg" alt="Title on a phone" width="260">
  <img src="docs/images/phone-game.jpg" alt="8-Ball on a phone" width="260">
</p>

**Tablet** with the *neon* theme, on the riverboat:

![Tablet](docs/images/tablet-neon.jpg)

**4K TV**, six-red snooker in the penthouse:

![4K TV](docs/images/tv-4k.jpg)

## Quick start

You need Go 1.24 or newer.

```bash
make build
```

```bash
./bin/poolnsnooker
```

Open <http://localhost:8097/>. To use another port:

```bash
./bin/poolnsnooker -port 9000
```

To install it as a hardened systemd service with TLS:

```bash
sudo ./scripts/install.sh
```

See [docs/USAGE.md](docs/USAGE.md) for configuration, certificates, the
arcade launcher and reverse proxies.

## How to play

| | Mouse | Touch | Keyboard (default) | Gamepad |
|---|---|---|---|---|
| Aim | move; wheel for fine aim | drag on the table | ← → or A D; fine: Q E | left stick; LB RB fine |
| Power | pull back | pull back from the cue ball, or the power bar | ↑ ↓ or W S | triggers |
| Shoot | release | let go | Space or Enter | A |
| Spin | the spin ball | the spin ball | I J K L; O centres | right stick; Y centres |
| Ball in hand | move and click | drag and lift | arrows, then Space | left stick, then A |
| Pause | ⏸ | ⏸ | Esc or P | B or Start |

Hold Shift to fast-forward rolling balls. G toggles the aiming guide, H shows
the rules, M toggles the music and F goes full screen.

Rules for each game are under *How to play* in the game. Every key can be
changed in *Settings → Controls*.

## Documentation

- [docs/USAGE.md](docs/USAGE.md): building, configuration, installation,
  TLS certificates, arcade launcher, reverse proxy, HTTP API, troubleshooting.
- [docs/DESIGN.md](docs/DESIGN.md): architecture, trust and scoring, physics,
  rules, the computer player, rendering, audio and input.
- [docs/SECURITY.md](docs/SECURITY.md): threat model and the hardening
  layers.

## Repository layout

```
cmd/poolnsnooker/   main: config, sandbox, server
internal/config/    configuration: defaults, file, environment, flags
internal/game/      catalogue, matches, scoring and XP
internal/server/    HTTP API, static files, TLS, rate limiting
internal/store/     profiles and top 10 lists
internal/sandbox/   Landlock, seccomp, capabilities
web/                the browser game (ES modules, no build step)
web/test/           Node tests and the self-play harness
deploy/             systemd, SELinux, AppArmor, arcade catalogue entry
scripts/            install, uninstall, certificates
configs/            example config file
docs/               documentation and screenshots
```

## License

GNU General Public License v3.0, see [LICENSE](LICENSE). The bundled fonts
(Inter and Playfair Display) are under the SIL Open Font License, see
`web/fonts/`.
