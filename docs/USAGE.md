# PoolnSnooker – installation and usage

- [1. Quick start](#1-quick-start)
- [2. Building](#2-building)
- [3. Configuration](#3-configuration)
- [4. Installing as a hardened service](#4-installing-as-a-hardened-service)
- [5. TLS certificates](#5-tls-certificates)
- [6. Running inside the arcade launcher](#6-running-inside-the-arcade-launcher)
- [7. Behind a reverse proxy](#7-behind-a-reverse-proxy)
- [8. Playing](#8-playing)
- [9. HTTP API](#9-http-api)
- [10. Troubleshooting](#10-troubleshooting)

## 1. Quick start

You need Go 1.24 or newer.

```bash
make build
```

```bash
./bin/poolnsnooker
```

Open <http://localhost:8097/>. Scores and profiles are written to `./data`.

To use another port:

```bash
./bin/poolnsnooker -port 9000
```

## 2. Building

| Command | What it does |
|---------|--------------|
| `make build` | static binary `bin/poolnsnooker` (`CGO_ENABLED=0`, `-trimpath`, version from `git describe`) |
| `make test` | all Go tests and, with Node.js 18+, the client tests (physics, rules, catalogue) |
| `make test-js` | only the client tests (`node --test web/test/*.test.mjs`) |
| `make selfplay RULES=snooker A=hard B=normal N=3` | the computer playing itself, frame by frame (Node.js) |
| `make vet` | `go vet` |
| `make run` | build and run on `127.0.0.1:8097` with `./data` |
| `make dev` | as `run`, but serves the client from `web/` on disk so edits need only a browser reload |
| `make release` | static Linux binaries for amd64 and arm64 in `dist/` |
| `make install` | build and run `scripts/install.sh` with sudo |
| `make selinux` | compile the SELinux module |

The binary embeds the complete web client and has no runtime dependencies. It
runs on any Linux. The sandbox is Linux-only; on other systems it reports
itself as unavailable and the game runs normally.

## 3. Configuration

Every setting can be given in four ways. Later sources override earlier ones:

1. built-in defaults;
2. a JSON file passed with `-config FILE`;
3. environment variables `POOLNSNOOKER_<NAME>`;
4. command-line flags.

Useful helpers:

```bash
./bin/poolnsnooker -print-config            # effective configuration as JSON
```

```bash
./bin/poolnsnooker -config my.json -check-config   # validate and exit
```

```bash
./bin/poolnsnooker -version
```

The JSON file uses the camelCase names below. It may contain `//` comment
lines, and unknown keys are rejected so typos do not go unnoticed.
`configs/poolnsnooker.json` is a complete example.

### Network and files

| JSON | Flag | Default | Meaning |
|------|------|---------|---------|
| `listen` | `-listen` | `0.0.0.0` | address to listen on (`127.0.0.1` local only, `::` all IPv4 and IPv6) |
| `port` | `-port` | `8097` | TCP port |
| `dataDir` | `-data-dir` | `data` | directory for `scores.json` and `profiles.json` |
| `staticDir` | `-static-dir` | (embedded) | serve the client from a directory (development) |
| `tlsCert`, `tlsKey` | `-tls-cert`, `-tls-key` | | PEM certificate (full chain) and key; both enable HTTPS |
| `httpRedirectPort` | `-http-redirect-port` | `0` | with TLS: plain HTTP port that redirects to HTTPS and answers ACME challenges |
| `acmeWebroot` | `-acme-webroot` | | directory served at `/.well-known/acme-challenge/` on the redirect port |
| `trustedProxies` | `-trusted-proxies` | | CIDRs whose `X-Forwarded-For` is believed (for rate limits) |
| `frameAncestors` | `-frame-ancestors` | `'self'` | origins allowed to frame the game |
| `exitUrl` | `-exit-url` | | target of an *Exit* button when not inside the arcade (empty = no button) |
| `title` | `-title` | `PoolnSnooker` | browser tab title |
| `logLevel` | `-log-level` | `info` | `debug`, `info`, `warn`, `error` |
| `logFormat` | `-log-format` | `text` | `text` or `json` |

### Limits

| JSON | Flag | Default | Meaning |
|------|------|---------|---------|
| `maxMatches` | `-max-matches` | `1000` | matches kept in memory |
| `maxMatchesPerIp` | `-max-matches-per-ip` | `8` | live matches per client address (the oldest is dropped) |
| `matchTtl` | `-match-ttl` | `3h` | idle matches are dropped after this long |
| `minFrameSeconds` | `-min-frame-seconds` | `4` | a frame the player won faster than this (server clock) is rejected as implausible |
| `rateLimit` | `-rate-limit` | `20` | API requests per second per client address (burst 4×) |
| `maxScores` | `-max-scores` | `100` | score entries kept per difficulty |
| `topN` | `-top-n` | `10` | entries shown in a top list |
| `maxProfiles` | `-max-profiles` | `5000` | player profiles (XP, tour progress) kept |

### Game defaults

These preselect the quick match screen and the theme of new players; players can change them.

| JSON | Flag | Default | Values |
|------|------|---------|--------|
| `defaultRules` | `-default-rules` | `8ball` | `8ball`, `9ball`, `10ball`, `uk8ball`, `snooker`, `snooker6` |
| `defaultVenue` | `-default-venue` | `pub` | `pub`, `cellar`, `poolhall`, `beach`, `riverboat`, `club`, `vegas`, `penthouse` |
| `defaultDifficulty` | `-default-difficulty` | `normal` | `superEasy`, `easy`, `normal`, `hard`, `superHard`, `insane` |
| `defaultRaceTo` | `-default-race-to` | `3` | frames needed to win a match, 1–9 |
| `defaultTheme` | `-default-theme` | `classic` | `classic`, `neon`, `gold`, `ice`, `crimson`, `emerald`, `paper`, `contrast` |

### Sandbox

| JSON | Flag | Default | Meaning |
|------|------|---------|---------|
| `sandbox` | `-sandbox` | `true` | master switch |
| `sandboxStrict` | `-sandbox-strict` | `false` | refuse to start if any mechanism cannot be applied |
| `landlock` | `-landlock` | `true` | file system and network restrictions |
| `seccomp` | `-seccomp` | `true` | system call filter |
| `dropCaps` | `-drop-caps` | `true` | drop all capabilities after binding |
| `noNewPrivs` | `-no-new-privs` | `true` | `PR_SET_NO_NEW_PRIVS` |
| `user`, `group` | `-user`, `-group` | | when started as root: switch to this account after binding |

Durations accept Go syntax (`90s`, `30m`, `2h`). Environment variables use
upper snake case, for example `POOLNSNOOKER_PORT=9000` or
`POOLNSNOOKER_DEFAULT_DIFFICULTY=hard`.

Example configuration:

```jsonc
{
  // a public server with TLS on the standard ports
  "listen": "::",
  "port": 443,
  "httpRedirectPort": 80,
  "tlsCert": "/etc/poolnsnooker/tls/cert.pem",
  "tlsKey": "/etc/poolnsnooker/tls/key.pem",
  "acmeWebroot": "/var/lib/poolnsnooker/acme",
  "dataDir": "/var/lib/poolnsnooker",
  "defaultVenue": "vegas",
  "defaultRules": "9ball",
  "defaultDifficulty": "hard"
}
```

**Signals:**

- `SIGHUP` reloads the TLS certificate and key.
- `SIGINT` and `SIGTERM` shut down gracefully: open requests finish, and the
  scores are already on disk.

## 4. Installing as a hardened service

On a systemd-based Linux:

```bash
make build
```

```bash
sudo scripts/install.sh
```

The installer:

- creates the system user `poolnsnooker`;
- installs `/usr/local/bin/poolnsnooker`;
- creates `/etc/poolnsnooker/config.json` from `configs/poolnsnooker.json`;
- sets up `/var/lib/poolnsnooker` for the data;
- installs and starts `poolnsnooker.service`;
- loads the SELinux module or the AppArmor profile, whichever the system uses.

Running it again upgrades the installation and keeps your configuration and
data. `--dry-run` shows what it would do, and `--help` lists the options.

```bash
systemctl status poolnsnooker
```

```bash
journalctl -u poolnsnooker -f
```

The first log lines report the sandbox, for example
`sandbox: user=unchanged no_new_privs=on caps=dropped landlock=abi6 seccomp=on`.

To change the port, edit `/etc/poolnsnooker/config.json` and restart the
service. For ports below 1024 the unit already grants
`CAP_NET_BIND_SERVICE` only for binding; the capability is dropped right
after. If SELinux is enforcing, label the new port as well:

```bash
sudo deploy/selinux/build.sh -p 9000
```

Remove the service (add `--purge` to delete the configuration and scores too):

```bash
sudo scripts/uninstall.sh
```

[SECURITY.md](SECURITY.md) explains every hardening measure and how to verify
it, for example with `systemd-analyze security poolnsnooker`.

## 5. TLS certificates

### Self-signed (LAN, testing)

```bash
sudo scripts/gen-selfsigned.sh -n pool.lan,192.168.1.20
```

This writes `/etc/poolnsnooker/tls/cert.pem` and `key.pem` (as a normal user
`./tls/`). Point `tlsCert` and `tlsKey` at them and restart. Browsers warn
until you accept the certificate or import `cert.pem` into the trust store.

### Let's Encrypt

The server must be reachable from the internet on port 80 for the http-01
challenge.

1. Start once with a self-signed certificate (as above), with
   `"port": 443, "httpRedirectPort": 80, "acmeWebroot": "/var/lib/poolnsnooker/acme"`.
2. Request the real certificate:

   ```bash
   sudo scripts/letsencrypt.sh -d pool.example.com -m you@example.com
   ```

The script uses the running server's webroot, installs the certificate and
reloads the server. It also installs a certbot deploy hook, so renewals are
copied and reloaded automatically. `poolnsnooker-certs-reload.path` reloads
the server whenever the certificate files change, and the server watches
their modification time as well.

Use `--staging` while testing. If you cannot use the webroot,
`--standalone` lets certbot bind port 80 itself, but the server must not be
using that port at the time.

## 6. Running inside the arcade launcher

PoolnSnooker is ready for the
[arcade launcher](https://github.com/rom/arcadelauncher):

1. Build and copy the binary into the launcher's games directory, or let the
   launcher build it from the `source` section of the catalog entry.
2. Add the entry from `deploy/arcade/catalog-entry.json` to the `games` list of
   the launcher's `arcade.json`.
3. Copy `deploy/arcade/poolnsnooker.jpg` to the launcher's
   `web/img/covers/`.

The launcher then:

- starts the game on a loopback port and passes
  `-listen {address} -port {port} -data-dir {data}`;
- checks `/healthz`;
- shows the top scores from `/api/scores?difficulty=all`;
- frames the game in its own origin.

Inside the launcher:

- The title and pause menus show **Back to the arcade**.
- Holding **Esc** (or the launcher's gamepad exit combination) returns to the
  launcher at any time.
- A finished match is posted to `/api/scores`, which the launcher uses to
  notice the game over and to refresh its high score list.
- Gamepads are read by the game itself (`nativeGamepad: true`).

Run it with `-frame-ancestors` set to the launcher's origin so the browser
allows the frame, for example
`-frame-ancestors "'self' https://arcade.example.com"`.

Started on its own (no launcher), the same binary behaves as a normal web
game. Set `-exit-url` if you want an *Exit* button that leads somewhere.

## 7. Behind a reverse proxy

The client uses only relative URLs, so it works under any path prefix, for
example nginx with `location /pool/ { proxy_pass http://127.0.0.1:8097/; }`.
Set `-trusted-proxies 127.0.0.1/32,::1/128` so the rate limiter sees the real
client addresses from `X-Forwarded-For`. If another site frames the game, add
its origin to `-frame-ancestors`.

## 8. Playing

1. **Your name.** The first time you play, choose a name. It keeps your XP,
   your level and your World Tour progress on the server and goes on the
   top 10.
2. **Quick match.** Pick the game (8-Ball, 9-Ball, 10-Ball, UK 8-Ball,
   Snooker or Six-Red Snooker), the venue, the opponent (each venue has a
   resident, but anybody can play anywhere), the difficulty and the race
   length (first to 1–9 frames).
3. **World tour.** Eight stops, from the pub to the penthouse, each with
   its own game and race length. Win a stop to unlock the next. Each
   difficulty has its own tour, and tour wins pay bonus XP.
4. **At the table.** You break the first frame, then the break alternates.
   The HUD shows both players, the frames won, your group or the ball on
   and, in snooker, the scores and the current break. The guide shows the
   cue ball's path, the ghost ball and, on the easier levels, the object
   ball's path and where the cue ball goes after contact.
5. **After the match.** The results show the match score, the XP earned,
   your level and your place on the top 10.

### Controls

| | Mouse | Touch | Keyboard (default) | Gamepad |
|-|-------|-------|--------------------|---------|
| Aim | move the mouse | drag on the table | ← → (or A D) | left stick, d-pad |
| Fine aim | wheel | drag far from the cue ball | Q E (or , .) | LB / RB |
| Power and shot | press, pull back, release | pull the power bar and let go, or pull back from the cue ball | ↑ ↓ power, Space shoots | triggers set the power, A shoots |
| Spin | click the cue ball widget | tap the cue ball widget | I J K L, O centres | right stick, Y centres |
| Ball in hand | move and click | drag and lift | arrows move, Space places | stick moves, A places |
| Fast forward | | | hold Shift | |
| Guide on/off, help | | | G, H | X, Select |
| Pause | | ❚❚ button | Esc or P | Start, B |

Every key can be rebound in **Settings → Controls**.

### Settings

- **Player:** name and portrait; your statistics.
- **Table & room:** cloth colour (or any custom colour), rails (eight
  woods, white lacquer or carbon), ball set, cue ball (plain, spotted to
  show the spin, or with a logo), cue, and the room (play any venue's room
  with any table).
- **Display:** theme (eight colour themes), graphics quality (Low to Ultra
  for 4K screens), aiming guide (by difficulty, full or off), aiming speed,
  showing the players at the table, opponent chat, large text and reduced
  motion.
- **Sound:** music and effects volumes, mute, and the music (each venue has
  its own tune; any tune can be chosen for all).
- **Controls:** rebind every action.

Settings are stored in your browser.

## 9. HTTP API

JSON over HTTP; POST bodies must be `application/json` and come from the same
origin. All responses carry strict security headers.

| Method and path | Purpose |
|-----------------|---------|
| `GET /healthz` | liveness (`ok`) |
| `GET /api/info` | version, rules, venues, opponents, difficulties, tour, defaults |
| `GET /api/scores?difficulty=all\|<id>` | `{entries:[{name, score, date, difficulty, rules, venue, opponent, result, frames, bestBreak, tour, level}]}` |
| `POST /api/scores` | `{match, name}`: submit a finished match once; returns its rank. The arcade launcher watches this path. |
| `GET /api/profile?name=` | XP, level, title, statistics and tour progress of a player |
| `POST /api/matches` | start a match: `{name, rules, venue, difficulty, raceTo, opponent, tour}`; returns `{id, player}` |
| `POST /api/matches/{id}/frames` | report a finished frame: `{winner, playerScore, cpuScore, pots, bestBreak, fouls, shots, durationMs, conceded, reason}`; returns the frame and match score, XP, level-up and the match state |
| `POST /api/matches/{id}/quit` | leave a match |

[DESIGN.md](DESIGN.md#3-trust-and-scoring) describes how frame reports are checked and scored.

## 10. Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| `bind: permission denied` on port 80/443 | run through the systemd unit (it grants `CAP_NET_BIND_SERVICE`), or use a port ≥ 1024 |
| the log says `landlock=off` | kernel older than 5.13 or Landlock not enabled (`lsm=` boot parameter), or a binary built with cgo (use `make build`); the game still runs |
| `-sandbox-strict` refuses to start | one mechanism is unavailable; the log names it |
| no sound | browsers allow audio only after the first click or key press; check the M key and the volumes in Settings |
| the game stutters on an old device | Settings → Display → graphics quality *Low* or *Medium*, and turn off *Show the players* |
| `429 Too Many Requests` | many players behind one address: raise `-rate-limit`, or set `-trusted-proxies` for your proxy |
| a frame is "rejected as implausible" | the report broke a limit (see [SECURITY.md](SECURITY.md#the-trust-model)); a clock jump can trigger the minimum frame time, `-min-frame-seconds 0` turns it off |
| scores not saved | the data directory must be writable by the service user; see the log |
| the game is blank inside another site's frame | add that site's origin to `-frame-ancestors` |
