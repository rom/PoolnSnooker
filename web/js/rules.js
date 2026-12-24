// PoolnSnooker – rule sets.
//
// A rule set racks the balls, says which balls may be hit first, and
// judges a shot from the physics shot log (first contact, pots, cushions):
// foul or not, who plays next, where the cue ball may be placed, points,
// group assignment, re-spots and the end of the frame.
//
// The frame state is a plain object (see newFrameState) so the computer
// player can copy it and ask "what would happen if…".

import { canPlace } from './physics.js';
import { t, N_ } from './i18n.js';

export const CUE = 0;

export const RULESETS = [
  { id: '8ball', name: N_('8-Ball'), table: 'pool', kind: 'pool', short: N_('Solids and stripes, then the black 8'),
    help: [N_('Break, then pot a ball to claim solids (1–7) or stripes (9–15).'), N_('Hit one of your own balls first, and pot one or send a ball to a cushion, or it is a foul.'), N_('After a foul your opponent has the cue ball in hand anywhere.'), N_('Clear your group, then pot the 8 to win. Pot the 8 early, or scratch on it, and you lose the frame.')] },
  { id: '9ball', name: N_('9-Ball'), table: 'pool', kind: 'pool', short: N_('Lowest ball first, sink the 9 to win'),
    help: [N_('Always hit the lowest numbered ball first.'), N_('Any ball you pot after a legal hit keeps you at the table, combinations included.'), N_('Pot the 9 with a legal shot – even on the break – to win.'), N_('Fouls give your opponent ball in hand. Three fouls in a row lose the frame.')] },
  { id: '10ball', name: N_('10-Ball'), table: 'pool', kind: 'pool', short: N_('Rotation with ten balls, the 10 wins'),
    help: [N_('Like 9-Ball with ten balls: hit the lowest ball first.'), N_('The 10 potted on the break is re-spotted.'), N_('Pot the 10 with a legal shot to win the frame.'), N_('Fouls give ball in hand; three in a row lose.')] },
  { id: 'uk8ball', name: N_('UK 8-Ball'), table: 'pool', kind: 'pool', short: N_('Reds and yellows, two shots after a foul'),
    help: [N_('Pub rules: seven reds, seven yellows and the black.'), N_('The first ball potted after the break decides your colour.'), N_('A foul gives your opponent two visits. Potting your opponent\'s ball is a foul too.'), N_('Pot the black after clearing your colour. Black too early is a lost frame.')] },
  { id: 'snooker', name: N_('Snooker'), table: 'snooker', kind: 'snooker', short: N_('15 reds and six colours on a 12 ft table'),
    help: [N_('Pot a red (1 point), then a colour of your choice: yellow 2, green 3, brown 4, blue 5, pink 6, black 7.'), N_('Colours come back to their spots while reds remain.'), N_('With the reds gone, pot the colours in order: yellow to black.'), N_('Fouls give your opponent at least 4 points. Cue ball in the pocket: ball in hand in the D.')] },
  { id: 'snooker6', name: N_('Six-Red Snooker'), table: 'snooker', kind: 'snooker', short: N_('The quick snooker: six reds'),
    help: [N_('Snooker with six reds instead of fifteen: same scoring, half the time.'), N_('Highest possible break: 75.')] },
];

/**
 * What a judged shot says: { text, ...params }, plain data so the state can
 * be copied. ruleText() is for the player, ruleEnglish() for the server.
 */
const msg = (text, params) => ({ text, ...params });
export function ruleText(m) {
  if (!m) return '';
  const params = {};
  for (const [k, v] of Object.entries(m)) if (k !== 'text') params[k] = typeof v === 'string' ? t(v) : v;
  return t(m.text, params);
}
export const ruleEnglish = (m) => (m ? m.text.replace(/\{(\w+)\}/g, (_, k) => m[k]) : '');

export function ruleset(id) { return RULESETS.find((r) => r.id === id) || RULESETS[0]; }

/* ------------------------------------------------------------------ balls */

export const SNOOKER_COLOURS = [
  { value: 2, name: N_('yellow'), the: N_('the yellow') }, { value: 3, name: N_('green'), the: N_('the green') }, { value: 4, name: N_('brown'), the: N_('the brown') },
  { value: 5, name: N_('blue'), the: N_('the blue') }, { value: 6, name: N_('pink'), the: N_('the pink') }, { value: 7, name: N_('black'), the: N_('the black') },
];

/** Positions of the snooker spots on a table. */
export function snookerSpots(T) {
  const k = T.L / 3.569; // spots scale with the table
  const baulk = 0.737 * k, dR = 0.292 * k;
  return {
    baulk, dR,
    2: { x: baulk, y: T.W / 2 - dR }, 3: { x: baulk, y: T.W / 2 + dR }, 4: { x: baulk, y: T.W / 2 },
    5: { x: T.L / 2, y: T.W / 2 }, 6: { x: T.L * 0.75, y: T.W / 2 }, 7: { x: T.L - 0.324 * k, y: T.W / 2 },
  };
}

function shuffled(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Positions of a triangle/diamond rack: rows of the given sizes, apex at (x, y). */
function rackSlots(T, apexX, rows, rng) {
  const R = T.R, gap = 0.00035;
  const dx = Math.sqrt(3) * (R + gap), out = [];
  rows.forEach((n, r) => {
    for (let i = 0; i < n; i++) {
      const j = () => (rng() - 0.5) * 0.0003;
      out.push({ x: apexX + r * dx + j(), y: T.W / 2 + (i - (n - 1) / 2) * 2 * (R + gap) + j(), row: r, idx: i, n });
    }
  });
  return out;
}

/* ------------------------------------------------------------ frame state */

export function newFrameState(rulesId, breaker = 0) {
  const r = ruleset(rulesId);
  return {
    rules: r.id, kind: r.kind, turn: breaker, breaker, isBreak: true,
    ballInHand: r.kind === 'snooker' ? 'D' : 'kitchen',
    groups: [null, null], scores: [0, 0], pots: [0, 0], fouls: [0, 0], shots: [0, 0], foulStreak: [0, 0],
    run: 0, bestBreak: [0, 0], visits: 1, ballOn: r.kind === 'snooker' ? 'red' : null,
    over: false, winner: null, reason: '', potted: [[], []], lastFoul: null, shotNo: 0,
  };
}

export function cloneState(s) {
  return JSON.parse(JSON.stringify(s));
}

/* ----------------------------------------------------------- base helper */

class BaseRules {
  constructor(def) { this.def = def; this.info = {}; }
  get id() { return this.def.id; }
  get kind() { return this.def.kind; }

  /** Logical description of ball id. */
  ball(id) { return this.info[id]; }

  onTable(balls) { return balls.filter((b) => b.on && b.id !== CUE); }

  /** Re-spot ball id at (x, y) or the nearest free point along the long axis. */
  respotAt(T, balls, b, x, y, dir = 1) {
    for (let k = 0; k < 400; k++) {
      for (const s of k === 0 ? [0] : [k, -k]) {
        const px = x + s * dir * T.R * 0.25;
        if (px < T.R || px > T.L - T.R) continue;
        if (canPlace(T, balls, px, y, b.id)) {
          Object.assign(b, { x: px, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false });
          return;
        }
      }
    }
  }

  /** Where the cue ball may be placed with ball in hand. */
  inZone(T, zone, x, y) {
    const R = T.R;
    if (x < R || y < R || x > T.L - R || y > T.W - R) return false;
    if (zone === 'kitchen') return x <= T.L / 4;
    if (zone === 'D') {
      const sp = snookerSpots(T);
      return x <= sp.baulk && Math.hypot(x - sp.baulk, y - T.W / 2) <= sp.dR;
    }
    return true;
  }

  /** A default cue ball position for a zone. */
  defaultSpot(T, zone) {
    if (zone === 'D') { const sp = snookerSpots(T); return { x: sp.baulk - sp.dR * 0.3, y: T.W / 2 + sp.dR * 0.55 }; }
    if (zone === 'kitchen') return { x: T.L / 4 - T.R * 4, y: T.W / 2 + 0.08 };
    return { x: T.L / 4, y: T.W / 2 };
  }

  // common bookkeeping before the rules decide
  begin(st, log) {
    const p = st.turn;
    st.shots[p]++;
    st.shotNo++;
    return { p, o: 1 - p, pots: log.potted.map((x) => x.id).filter((id) => id !== CUE),
      cuePotted: log.potted.some((x) => x.id === CUE), first: log.firstContact };
  }

  // turn bookkeeping after the decision
  finish(st, p, out) {
    if (out.foul) {
      st.fouls[p]++;
      st.foulStreak[p]++;
      st.lastFoul = out.reason;
    } else {
      st.foulStreak[p] = 0;
      st.lastFoul = null;
    }
    st.isBreak = false;
    if (!out.continue && !st.over) {
      st.turn = 1 - p;
      st.run = 0;
    }
    return out;
  }
}

/* ------------------------------------------------------------- pool games */

const POOL_COLOURS = ['#f8f4e8', '#f2c21b', '#1f4fc0', '#d42a1e', '#5b2c8f', '#f07a1a', '#12804a', '#7a1f1f', '#151515'];

class EightBall extends BaseRules {
  constructor(def, uk = false) {
    super(def);
    this.uk = uk;
    this.info[CUE] = { kind: 'cue', label: 'cue' };
    if (uk) {
      for (let i = 1; i <= 15; i++) {
        if (i === 8) this.info[i] = { kind: 'eight', num: 8, group: 'eight', label: 'black' };
        else this.info[i] = { kind: i < 8 ? 'red' : 'yellow', group: i < 8 ? 'red' : 'yellow', label: i < 8 ? 'red' : 'yellow' };
      }
    } else {
      for (let i = 1; i <= 15; i++) {
        this.info[i] = { kind: i === 8 ? 'eight' : i < 8 ? 'solid' : 'stripe', num: i, group: i === 8 ? 'eight' : i < 8 ? 'solid' : 'stripe', label: String(i) };
      }
    }
    this.groupNames = uk ? { red: N_('Reds'), yellow: N_('Yellows') } : { solid: N_('Solids'), stripe: N_('Stripes') };
    this.eightName = uk ? N_('Black') : N_('8-ball');
  }

  rack(T, rng) {
    const slots = rackSlots(T, T.L * 0.75, [1, 2, 3, 4, 5], rng);
    const g1 = this.uk ? 'red' : 'solid';
    const A = [1, 2, 3, 4, 5, 6, 7], B = [9, 10, 11, 12, 13, 14, 15];
    const ids = new Array(15);
    ids[4] = 8; // centre of the third row
    // back corners: one of each group
    const swap = rng() < 0.5;
    ids[10] = swap ? A[0] : B[0];
    ids[14] = swap ? B[0] : A[0];
    const rest = shuffled([...A.slice(1), ...B.slice(1)], rng);
    for (let i = 0; i < 15; i++) if (ids[i] === undefined) ids[i] = rest.pop();
    void g1;
    const balls = slots.map((s, i) => ({ id: ids[i], x: s.x, y: s.y }));
    balls.unshift({ id: CUE, x: T.L * 0.2, y: T.W / 2 });
    return balls;
  }

  groupOf(id) { return this.info[id] ? this.info[id].group : null; }

  /** Balls that may legally be hit first. */
  legalTargets(st, balls) {
    const on = this.onTable(balls);
    if (st.isBreak) return on.map((b) => b.id);
    const g = st.groups[st.turn];
    if (!g) return on.filter((b) => b.id !== 8).map((b) => b.id);
    const mine = on.filter((b) => this.groupOf(b.id) === g);
    return mine.length ? mine.map((b) => b.id) : on.filter((b) => b.id === 8).map((b) => b.id);
  }

  /** Balls the player wants to pot next (same as legal targets here). */
  potTargets(st, balls) { return this.legalTargets(st, balls); }

  status(st, p) {
    const g = st.groups[p];
    if (!g) return st.isBreak ? null : msg(N_('Open table'));
    return msg(this.groupNames[g]);
  }

  evaluate(st, log, balls, T) {
    const { p, o, pots, cuePotted, first } = this.begin(st, log);
    const myGroup = st.groups[p];
    const onNow = this.onTable(balls);
    const leftBefore = myGroup ? onNow.filter((b) => this.groupOf(b.id) === myGroup).length + pots.filter((id) => this.groupOf(id) === myGroup).length : 99;
    const out = { foul: false, reason: '', continue: false, messages: [], respot: [] };
    const foul = (r) => { if (!out.foul) { out.foul = true; out.reason = r; } };
    const eight = pots.includes(8);

    if (cuePotted) foul(msg(st.isBreak ? N_('Scratch on the break') : N_('Scratch: cue ball potted')));
    if (first === null) foul(msg(N_('No ball hit')));
    else if (!st.isBreak) {
      if (!myGroup) { if (first === 8) foul(msg(this.uk ? N_('Hit the black first') : N_('Hit the 8 first'))); }
      else if (leftBefore > 0) { if (this.groupOf(first) !== myGroup) foul(msg(N_('Hit the wrong ball first'))); }
      else if (first !== 8) foul(msg(this.uk ? N_('Must hit the black first') : N_('Must hit the 8 first')));
    }
    if (!out.foul && !st.isBreak && pots.length === 0 && !log.cushionAfterContact) foul(msg(N_('No cushion after contact')));
    if (this.uk && myGroup && !out.foul) {
      const theirs = pots.find((id) => this.groupOf(id) !== myGroup && id !== 8);
      if (theirs !== undefined && leftBefore > 0) foul(msg(N_('Potted the opponent\'s ball')));
    }

    if (eight) {
      if (st.isBreak) {
        const b = balls.find((x) => x.id === 8);
        this.respotAt(T, balls, b, T.L * 0.75, T.W / 2);
        out.respot.push(8);
        out.messages.push(msg(N_('{ball} on the break: re-spotted'), { ball: this.eightName }));
      } else {
        st.over = true;
        if (out.foul || !myGroup || leftBefore > 0) {
          st.winner = o;
          st.reason = msg(out.foul ? N_('{ball} potted with a foul') : N_('{ball} potted too early'), { ball: this.eightName });
        } else {
          st.winner = p;
          st.reason = msg(N_('{ball} potted'), { ball: this.eightName });
        }
      }
    }

    // group assignment on an open table
    if (!st.over && !out.foul && !st.isBreak && !myGroup) {
      const fp = pots.find((id) => id !== 8);
      if (fp !== undefined) {
        const g = this.groupOf(fp);
        st.groups[p] = g;
        st.groups[o] = Object.keys(this.groupNames).find((x) => x !== g);
        out.messages.push(msg(this.groupNames[g]));
        out.assigned = g;
      }
    }

    // scoring and continuation
    const legal = pots.filter((id) => id !== 8 && (st.isBreak || !st.groups[p] || this.groupOf(id) === st.groups[p]));
    for (const id of pots) {
      if (id === 8) continue;
      const owner = st.groups[0] && this.groupOf(id) === st.groups[1] ? 1 : st.groups[0] && this.groupOf(id) === st.groups[0] ? 0 : p;
      st.potted[owner].push(id);
    }
    if (!out.foul) {
      st.pots[p] += legal.length;
      st.scores[p] += legal.length;
      st.run += legal.length;
      st.bestBreak[p] = Math.max(st.bestBreak[p], st.run);
    }
    if (eight && st.over && st.winner === p) { st.pots[p]++; st.scores[p]++; st.run++; st.bestBreak[p] = Math.max(st.bestBreak[p], st.run); }
    out.continue = !st.over && !out.foul && (st.isBreak ? pots.some((id) => id !== 8) : legal.length > 0);

    // ball in hand / visits
    st.ballInHand = null;
    if (out.foul && !st.over) {
      if (this.uk) {
        st.visits = 2;
        st.ballInHand = cuePotted ? 'kitchen' : null;
        out.messages.push(msg(N_('Two visits')));
      } else {
        st.ballInHand = cuePotted && st.isBreak ? 'kitchen' : 'anywhere';
      }
    } else if (this.uk && !out.continue && !st.over && st.visits > 1) {
      // the second of two visits
      st.visits--;
      out.continue = true;
      out.messages.push(msg(N_('Second visit')));
    } else if (!out.continue) {
      st.visits = 1;
    }
    return this.finish(st, p, out);
  }
}

class Rotation extends BaseRules {
  constructor(def, top) {
    super(def);
    this.top = top; // 9 or 10
    this.info[CUE] = { kind: 'cue', label: 'cue' };
    for (let i = 1; i <= top; i++) this.info[i] = { kind: i > 8 ? 'stripe' : i === 8 ? 'eight' : 'solid', num: i, label: String(i) };
  }

  rack(T, rng) {
    const rows = this.top === 9 ? [1, 2, 3, 2, 1] : [1, 2, 3, 4];
    const slots = rackSlots(T, T.L * 0.75, rows, rng);
    const ids = new Array(slots.length);
    ids[0] = 1;
    ids[4] = this.top; // centre of the third row
    const rest = shuffled(Array.from({ length: this.top - 2 }, (_, i) => i + 2), rng);
    for (let i = 0; i < slots.length; i++) if (ids[i] === undefined) ids[i] = rest.pop();
    const balls = slots.map((s, i) => ({ id: ids[i], x: s.x, y: s.y }));
    balls.unshift({ id: CUE, x: T.L * 0.2, y: T.W / 2 + 0.1 });
    return balls;
  }

  lowest(balls) {
    let m = Infinity;
    for (const b of balls) if (b.on && b.id !== CUE) m = Math.min(m, b.id);
    return m;
  }

  legalTargets(st, balls) { const l = this.lowest(balls); return l === Infinity ? [] : [l]; }

  /** Any ball may be potted after hitting the lowest first. */
  potTargets(st, balls) { return this.onTable(balls).map((b) => b.id); }

  status() { return null; }

  evaluate(st, log, balls, T) {
    const { p, o, pots, cuePotted, first } = this.begin(st, log);
    const lowestBefore = Math.min(this.lowest(balls), ...(pots.length ? pots : [Infinity]));
    const out = { foul: false, reason: '', continue: false, messages: [], respot: [] };
    const foul = (r) => { if (!out.foul) { out.foul = true; out.reason = r; } };
    if (cuePotted) foul(msg(N_('Scratch: cue ball potted')));
    if (first === null) foul(msg(N_('No ball hit')));
    else if (first !== lowestBefore) foul(msg(N_('Hit the {a} before the {b}'), { a: first, b: lowestBefore }));
    if (!out.foul && !st.isBreak && pots.length === 0 && !log.cushionAfterContact) foul(msg(N_('No cushion after contact')));

    const topDown = pots.includes(this.top);
    if (topDown && (out.foul || (this.top === 10 && st.isBreak))) {
      const b = balls.find((x) => x.id === this.top);
      this.respotAt(T, balls, b, T.L * 0.75, T.W / 2);
      out.respot.push(this.top);
      out.messages.push(msg(N_('The {n} is re-spotted'), { n: this.top }));
    } else if (topDown) {
      st.over = true; st.winner = p; st.reason = msg(N_('{n}-ball potted'), { n: this.top });
    }
    const counted = pots.filter((id) => !out.respot.includes(id));
    for (const id of counted) st.potted[p].push(id);
    if (!out.foul) {
      st.pots[p] += counted.length;
      st.scores[p] += counted.length;
      st.run += counted.length;
      st.bestBreak[p] = Math.max(st.bestBreak[p], st.run);
    }
    out.continue = !st.over && !out.foul && pots.length > 0;
    st.ballInHand = out.foul && !st.over ? 'anywhere' : null;
    if (out.foul && st.foulStreak[p] >= 2 && !st.over) {
      st.over = true; st.winner = o; st.reason = msg(N_('Three fouls in a row'));
    }
    return this.finish(st, p, out);
  }
}

/* ---------------------------------------------------------------- snooker */

const RED_BASE = 100; // red ids are 100.. so colours keep their values as ids 2..7

class Snooker extends BaseRules {
  constructor(def, reds) {
    super(def);
    this.reds = reds;
    this.info[CUE] = { kind: 'cue', label: 'cue', value: 0 };
    for (const c of SNOOKER_COLOURS) this.info[c.value] = { kind: 'colour', value: c.value, name: c.name, the: c.the, label: c.name };
    for (let i = 0; i < reds; i++) this.info[RED_BASE + i] = { kind: 'red', value: 1, name: N_('red'), the: N_('a red'), label: 'red' };
  }

  isRed(id) { return id >= RED_BASE; }
  val(id) { return this.info[id] ? this.info[id].value : 0; }

  rack(T, rng) {
    const sp = snookerSpots(T);
    const rows = this.reds === 15 ? [1, 2, 3, 4, 5] : this.reds === 10 ? [1, 2, 3, 4] : [1, 2, 3];
    const slots = rackSlots(T, sp[6].x + 2 * T.R + 0.002, rows, rng);
    const balls = [{ id: CUE, x: sp.baulk - sp.dR * 0.35, y: T.W / 2 + sp.dR * 0.6 }];
    for (const c of SNOOKER_COLOURS) balls.push({ id: c.value, x: sp[c.value].x, y: sp[c.value].y });
    slots.forEach((s, i) => balls.push({ id: RED_BASE + i, x: s.x, y: s.y }));
    return balls;
  }

  redsOn(balls) { return balls.filter((b) => b.on && this.isRed(b.id)).length; }
  lowestColour(balls) {
    let m = Infinity;
    for (const b of balls) if (b.on && !this.isRed(b.id) && b.id !== CUE) m = Math.min(m, b.id);
    return m === Infinity ? null : m;
  }

  /** Points still on the table for the player to play for. */
  remaining(st, balls) {
    const reds = this.redsOn(balls);
    let pts = reds * 8 + (st.ballOn === 'colour' ? 7 : 0);
    if (reds > 0 || st.ballOn === 'red' || st.ballOn === 'colour') return pts + 27;
    for (const b of balls) if (b.on && !this.isRed(b.id) && b.id !== CUE && b.id >= st.ballOn) pts += b.id;
    return pts;
  }

  legalTargets(st, balls) {
    const on = this.onTable(balls);
    if (st.ballOn === 'red') return on.filter((b) => this.isRed(b.id)).map((b) => b.id);
    if (st.ballOn === 'colour') return on.filter((b) => !this.isRed(b.id)).map((b) => b.id);
    return on.filter((b) => b.id === st.ballOn).map((b) => b.id);
  }

  potTargets(st, balls) { return this.legalTargets(st, balls); }

  status(st, p) {
    if (st.turn !== p) return null;
    if (st.ballOn === 'red') return msg(N_('On: {ball}'), { ball: 'red' });
    if (st.ballOn === 'colour') return msg(N_('On: {ball}'), { ball: N_('a colour') });
    const c = SNOOKER_COLOURS.find((x) => x.value === st.ballOn);
    return c ? msg(N_('On: {ball}'), { ball: c.name }) : null;
  }

  respotColour(T, balls, id) {
    const sp = snookerSpots(T);
    const b = balls.find((x) => x.id === id);
    const order = [id, 7, 6, 5, 4, 3, 2];
    for (const v of order) {
      if (canPlace(T, balls, sp[v].x, sp[v].y, id)) {
        Object.assign(b, { x: sp[v].x, y: sp[v].y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false });
        return;
      }
    }
    this.respotAt(T, balls, b, sp[id].x, sp[id].y, 1);
  }

  evaluate(st, log, balls, T) {
    const { p, o, pots, cuePotted, first } = this.begin(st, log);
    const out = { foul: false, reason: '', continue: false, messages: [], respot: [], points: 0, penalty: 0 };
    let pen = 4;
    const foul = (r, v = 4) => { pen = Math.max(pen, v); if (!out.foul) { out.foul = true; out.reason = r; } };
    const nm = (id) => this.info[id].the;
    const on = st.ballOn;
    let nominated = null;

    if (cuePotted) foul(msg(N_('In-off: cue ball potted')));
    if (first === null) foul(msg(N_('Missed all balls')), typeof on === 'number' ? on : 4);
    if (on === 'red') {
      if (first !== null && !this.isRed(first)) foul(msg(N_('Hit {a} instead of {b}'), { a: nm(first), b: 'a red' }), this.val(first));
      for (const id of pots) if (!this.isRed(id)) foul(msg(N_('Potted {a}'), { a: nm(id) }), this.val(id));
      if (!out.foul) out.points = pots.length;
    } else if (on === 'colour') {
      if (first !== null && this.isRed(first)) foul(msg(N_('Hit {a} instead of {b}'), { a: nm(first), b: 'a colour' }), 7);
      else nominated = first;
      const cols = pots.filter((id) => !this.isRed(id));
      for (const id of pots) if (this.isRed(id)) foul(msg(N_('Potted {a}'), { a: nm(id) }), 4);
      if (cols.length > 1) foul(msg(N_('Potted two colours')), Math.max(...cols.map((id) => this.val(id))));
      if (cols.length === 1 && nominated !== null && cols[0] !== nominated) foul(msg(N_('Potted {a} after hitting {b}'), { a: nm(cols[0]), b: nm(nominated) }), Math.max(this.val(cols[0]), this.val(nominated)));
      if (nominated !== null) pen = Math.max(pen, out.foul ? this.val(nominated) : 0);
      if (!out.foul && cols.length === 1) out.points = this.val(cols[0]);
    } else {
      if (first !== null && first !== on) foul(msg(N_('Hit {a} instead of {b}'), { a: nm(first), b: nm(on) }), Math.max(on, this.val(first)));
      for (const id of pots) if (id !== on) foul(msg(N_('Potted {a}'), { a: nm(id) }), Math.max(on, this.val(id)));
      if (!out.foul && pots.includes(on)) out.points = on;
    }
    if (out.foul) pen = Math.max(pen, typeof on === 'number' ? on : 4, ...pots.map((id) => this.val(id)));

    // re-spot colours
    for (const id of pots) {
      if (this.isRed(id)) { st.potted[p].push(id); continue; }
      const stays = !out.foul && typeof on === 'number' && id === on;
      if (stays) { st.potted[p].push(id); continue; }
      this.respotColour(T, balls, id);
      out.respot.push(id);
    }

    if (out.foul) {
      out.penalty = pen;
      st.scores[o] += pen;
      out.messages.push(msg(N_('Foul: {n} points'), { n: pen }));
    } else {
      st.scores[p] += out.points;
      st.pots[p] += pots.length;
      st.run += out.points;
      st.bestBreak[p] = Math.max(st.bestBreak[p], st.run);
    }
    const redsNow = this.redsOn(balls);
    out.continue = !out.foul && out.points > 0;

    // the next ball on
    if (out.continue) {
      if (on === 'red') st.ballOn = 'colour';
      else if (on === 'colour') st.ballOn = redsNow > 0 ? 'red' : this.lowestColour(balls);
      else st.ballOn = this.lowestColour(balls);
    } else {
      st.ballOn = redsNow > 0 ? 'red' : (on === 'red' || on === 'colour') ? this.lowestColour(balls) : (this.lowestColour(balls) ?? on);
    }

    // end of the frame
    let tie = false;
    if (this.onTable(balls).length === 0 || st.ballOn === null) {
      if (st.scores[0] === st.scores[1]) {
        // scores level: the black is re-spotted and played from the D
        tie = true;
        this.respotColour(T, balls, 7);
        st.potted[p] = st.potted[p].filter((x) => x !== 7);
        st.ballOn = 7;
        out.respot.push(7);
        out.messages.push(msg(N_('Scores level: re-spotted black')));
        out.continue = false;
      } else {
        st.over = true;
        st.winner = st.scores[0] > st.scores[1] ? 0 : 1;
        st.reason = msg(N_('Table cleared'));
      }
    }
    st.ballInHand = !st.over && (cuePotted || tie) ? 'D' : null;
    return this.finish(st, p, out);
  }

  /** True when the player can no longer win without snookers. */
  needsSnookers(st, balls, p) {
    return st.scores[1 - p] - st.scores[p] > this.remaining(st, balls);
  }
}

/** Create the rules object for an id. */
export function createRules(id) {
  const def = ruleset(id);
  switch (def.id) {
    case '9ball': return new Rotation(def, 9);
    case '10ball': return new Rotation(def, 10);
    case 'uk8ball': return new EightBall(def, true);
    case 'snooker': return new Snooker(def, 15);
    case 'snooker6': return new Snooker(def, 6);
    default: return new EightBall(def, false);
  }
}

export { POOL_COLOURS, RED_BASE };
