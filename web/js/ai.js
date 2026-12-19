// PoolnSnooker – the computer player.
//
// 1. Candidate pots: for every ball the rules allow and every pocket, the
//    ghost-ball method gives the aim; clear paths, the cut angle and the
//    pocket's acceptance angle give an estimate of how likely the pot is
//    with this player's aiming error.
// 2. Look-ahead: the best candidates are played out with the real physics
//    engine (several speeds and spins) and judged with the real rules:
//    did the ball drop, was it a foul, where did the cue ball stop and how
//    good is the next shot from there (position play)?
// 3. Safeties: when no pot is likely enough, shots that hit a legal ball
//    are simulated and scored by how hard they leave the table for the
//    opponent. Kicks off the cushions fall out of the same search.
// 4. Execution: the chosen shot is perturbed with the difficulty's aim,
//    speed and spin errors.
//
// The search yields to the browser regularly so the animation stays smooth.

import { Sim, cloneBalls, segDist, canPlace } from './physics.js';
import { cloneState, CUE } from './rules.js';

export const LEVELS = {
  superEasy: { aimErr: 2.4, powErr: 0.22, spinErr: 0.3, topK: 2, variants: 1, safety: 0, position: 0, bihSamples: 6, think: 1.1, blunder: 0.25, robust: 0, spin: false },
  easy: { aimErr: 1.35, powErr: 0.14, spinErr: 0.2, topK: 3, variants: 2, safety: 0.1, position: 0.1, bihSamples: 14, think: 1.0, blunder: 0.1, robust: 0, spin: false },
  normal: { aimErr: 0.7, powErr: 0.08, spinErr: 0.12, topK: 5, variants: 4, safety: 0.25, position: 0.35, bihSamples: 30, think: 0.9, blunder: 0.03, robust: 0, spin: true },
  hard: { aimErr: 0.36, powErr: 0.05, spinErr: 0.07, topK: 7, variants: 6, safety: 0.4, position: 0.6, bihSamples: 60, think: 0.8, blunder: 0, robust: 2, spin: true },
  superHard: { aimErr: 0.17, powErr: 0.03, spinErr: 0.04, topK: 9, variants: 8, safety: 0.5, position: 0.85, bihSamples: 100, think: 0.7, blunder: 0, robust: 3, spin: true },
  insane: { aimErr: 0.06, powErr: 0.015, spinErr: 0.02, topK: 12, variants: 10, safety: 0.6, position: 1, bihSamples: 160, think: 0.6, blunder: 0, robust: 4, spin: true },
};

const DEG = Math.PI / 180;
const hyp = Math.hypot;

/** Gaussian random number (Box-Muller). */
function gauss(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function erf(x) {
  // Abramowitz–Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}

/** Is the straight path from (ax,ay) to (bx,by) clear of balls (except `skip`)? */
function clear(balls, ax, ay, bx, by, R, skip) {
  for (const b of balls) {
    if (!b.on || skip.includes(b.id)) continue;
    if (segDist(b.x, b.y, ax, ay, bx, by) < 2 * R - 1e-4) return false;
  }
  return true;
}

/**
 * Geometric evaluation of potting `target` into `pocket` from cue position
 * (cx, cy). Returns null if impossible, else aim angle, cut, distances, the
 * aim tolerance and a suggested speed.
 */
export function potGeometry(T, balls, cx, cy, target, pocket) {
  const R = T.R, s = T.spec;
  const ax = pocket.ax, ay = pocket.ay;
  const ox = ax - target.x, oy = ay - target.y;
  const dObj = hyp(ox, oy);
  if (dObj < 1e-6) return null;
  const dxo = ox / dObj, dyo = oy / dObj;
  // approach into the pocket: compare with the pocket's inward normal
  const approach = -(dxo * pocket.nx + dyo * pocket.ny);
  const minApproach = pocket.kind === 'side' ? 0.42 : 0.2;
  if (approach < minApproach) return null;
  const gx = target.x - dxo * 2 * R, gy = target.y - dyo * 2 * R;
  if (gx < R * 0.9 || gy < R * 0.9 || gx > T.L - R * 0.9 || gy > T.W - R * 0.9) return null;
  const cxg = gx - cx, cyg = gy - cy;
  const dCue = hyp(cxg, cyg);
  if (dCue < 1e-6) return null;
  const dxc = cxg / dCue, dyc = cyg / dCue;
  const cosCut = dxc * dxo + dyc * dyo;
  if (cosCut < Math.cos(82 * DEG)) return null;
  if (!clear(balls, cx, cy, gx, gy, R, [CUE, target.id])) return null;
  if (!clear(balls, target.x, target.y, ax, ay, R, [CUE, target.id])) return null;
  // acceptance: the pocket's effective half width as seen along the path
  const eff = Math.max(0.004, (pocket.width / 2 - R * 0.85) * (pocket.kind === 'side' ? approach * approach : 0.55 + 0.45 * approach));
  const tolObj = Math.atan2(eff, dObj + 0.02);
  const tolCue = (tolObj * 2 * R * Math.max(0.12, cosCut)) / Math.max(dCue, 2 * R);
  // speed so the object ball arrives at ~0.35 m/s (rolling resistance, sliding loss and margin)
  const ar = s.muRoll * 9.81;
  const vo = Math.sqrt(0.35 * 0.35 + 2 * ar * (dObj + 0.05) * 3.2) / (5 / 7);
  const vc = vo / (((1 + s.eBall) / 2) * Math.max(0.15, cosCut));
  const speed = Math.min(s.maxSpeed, Math.max(0.55, Math.sqrt(vc * vc + 2 * ar * 2.5 * dCue)));
  return { angle: Math.atan2(cyg, cxg), cut: Math.acos(Math.min(1, cosCut)), cosCut, dCue, dObj, tolCue, speed, gx, gy, target: target.id, pocket: pocket.id };
}

/** Probability of potting with aim noise sigma (radians), from the tolerance. */
function pFrom(geo, sigma) {
  if (!geo) return 0;
  return Math.max(0, erf(geo.tolCue / (Math.max(sigma, 1e-4) * Math.SQRT2)));
}

/** All direct pots for a cue position, best first. */
export function potCandidates(T, balls, rules, st, cx, cy, sigma) {
  const legal = new Set(rules.legalTargets(st, balls));
  const out = [];
  for (const b of balls) {
    if (!b.on || !legal.has(b.id)) continue;
    for (const p of T.pockets) {
      const g = potGeometry(T, balls, cx, cy, b, p);
      if (!g) continue;
      g.p = pFrom(g, sigma);
      g.value = ballValue(rules, st, b.id);
      out.push(g);
    }
  }
  out.sort((a, b) => b.p * (1 + b.value * 0.04) - a.p * (1 + a.value * 0.04));
  return out;
}

function ballValue(rules, st, id) {
  if (rules.kind === 'snooker') return rules.val(id);
  if ((rules.id === '9ball' && id === 9) || (rules.id === '10ball' && id === 10)) return 20;
  return 1;
}

/** Best pot probability from a cue position (for position play and leaves). */
function bestShotFrom(T, balls, rules, st, cx, cy, sigma) {
  const c = potCandidates(T, balls, rules, st, cx, cy, sigma);
  if (!c.length) return 0;
  return c[0].p;
}

const yieldFrame = () => new Promise((r) => (typeof requestAnimationFrame !== 'undefined' && typeof document !== 'undefined' && !document.hidden ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

export class AIPlayer {
  /**
   * @param {string} level difficulty id
   * @param {object} [persona] { aggression 0..1, flair 0..1 }
   * @param {() => number} [rng]
   */
  constructor(level, persona = {}, rng = Math.random) {
    this.levelId = level;
    this.L = LEVELS[level] || LEVELS.normal;
    this.persona = { aggression: 0.5, flair: 0.5, ...persona };
    this.rng = rng;
    this.budgetMs = 7; // per frame
  }

  get sigma() { return this.L.aimErr * DEG; }

  /**
   * Plan a shot. ctx: { T, balls, rules, st, me }.
   * Returns { place?, angle, speed, side, height, kind, note }.
   */
  async plan(ctx) {
    const { T, rules, st } = ctx;
    const balls = cloneBalls(ctx.balls);
    let place = null;
    if (st.ballInHand) {
      place = await this.placeCueBall(T, balls, rules, st);
      const cb = balls.find((b) => b.id === CUE);
      Object.assign(cb, { x: place.x, y: place.y, on: true, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 });
    }
    let shot;
    if (st.isBreak) shot = this.breakShot(T, balls, rules, st);
    else shot = await this.search(T, balls, rules, st);
    return this.execute({ ...shot, place });
  }

  /** Add the human-like errors. */
  execute(shot) {
    const L = this.L, r = this.rng;
    const out = { ...shot };
    let aimErr = L.aimErr * DEG * gauss(r);
    if (L.blunder && r() < L.blunder) aimErr += (r() - 0.5) * 6 * DEG;
    out.angle += aimErr;
    out.speed = Math.max(0.3, out.speed * (1 + L.powErr * gauss(r)));
    out.side = (out.side || 0) + L.spinErr * gauss(r);
    out.height = (out.height || 0) + L.spinErr * gauss(r);
    return out;
  }

  breakShot(T, balls, rules) {
    const cue = balls.find((b) => b.id === CUE);
    const s = T.spec;
    if (rules.kind === 'snooker') {
      // clip the side of the pack thinly and come back up the table
      const reds = balls.filter((b) => b.on && rules.isRed(b.id));
      const back = reds.reduce((m, b) => (b.y > m.y || (b.y === m.y && b.x > m.x) ? m : b), reds[0]);
      const corner = reds.reduce((m, b) => (b.x > m.x - 0.01 && b.y > m.y ? b : m), reds[0]);
      void back;
      const tx = corner.x, ty = corner.y + 2 * T.R * 0.93;
      return { angle: Math.atan2(ty - cue.y, tx - cue.x), speed: s.maxSpeed * 0.62, side: -0.35, height: 0.05, kind: 'break', note: 'Break-off' };
    }
    const apex = balls.filter((b) => b.on && b.id !== CUE).reduce((m, b) => (b.x < m.x ? b : m));
    const power = { superEasy: 0.75, easy: 0.82, normal: 0.9, hard: 0.95, superHard: 0.98, insane: 1 }[this.levelId] || 0.9;
    return { angle: Math.atan2(apex.y - cue.y, apex.x - cue.x), speed: s.breakSpeed * power, side: 0, height: -0.12, kind: 'break', note: 'Break' };
  }

  async placeCueBall(T, balls, rules, st) {
    const zone = st.ballInHand;
    const sigma = this.sigma;
    let best = null, bestScore = -Infinity;
    const tryAt = (x, y) => {
      if (!rules.inZone(T, zone, x, y) || !canPlace(T, balls, x, y, CUE)) return;
      if (st.isBreak) return;
      const c = potCandidates(T, balls, rules, st, x, y, sigma);
      let sc = c.length ? c[0].p * (1 + c[0].value * 0.05) - c[0].cut * 0.05 - c[0].dCue * 0.02 : -1;
      sc += this.rng() * 0.04;
      if (sc > bestScore) { bestScore = sc; best = { x, y }; }
    };
    if (st.isBreak) {
      const d = rules.defaultSpot(T, zone);
      const jitter = this.L.position > 0.5 ? 0 : (this.rng() - 0.5) * 0.15;
      return { x: d.x, y: Math.max(T.R * 2, Math.min(T.W - T.R * 2, (rules.kind === 'snooker' ? d.y : T.W / 2 + jitter))) };
    }
    // straight-in positions behind each legal ball, then random samples
    const legal = new Set(rules.legalTargets(st, balls));
    for (const b of balls) {
      if (!b.on || !legal.has(b.id)) continue;
      for (const p of T.pockets) {
        const dx = b.x - p.ax, dy = b.y - p.ay, d = hyp(dx, dy);
        for (const k of [0.18, 0.3, 0.45]) tryAt(b.x + (dx / d) * (2 * T.R + k), b.y + (dy / d) * (2 * T.R + k));
      }
    }
    const n = this.L.bihSamples;
    let t0 = performance.now();
    for (let i = 0; i < n; i++) {
      tryAt(T.R + this.rng() * (T.L - 2 * T.R), T.R + this.rng() * (T.W - 2 * T.R));
      if (performance.now() - t0 > this.budgetMs) { await yieldFrame(); t0 = performance.now(); }
    }
    if (!best) {
      const d = rules.defaultSpot(T, zone);
      for (let k = 0; k < 200 && !best; k++) {
        const x = d.x + (this.rng() - 0.5) * 0.3, y = d.y + (this.rng() - 0.5) * 0.3;
        if (rules.inZone(T, zone, x, y) && canPlace(T, balls, x, y, CUE)) best = { x, y };
      }
      best = best || d;
    }
    // weaker players place less precisely
    if (this.L.position < 0.3) {
      const j = (1 - this.L.position) * 0.06;
      for (let k = 0; k < 10; k++) {
        const x = best.x + (this.rng() - 0.5) * j, y = best.y + (this.rng() - 0.5) * j;
        if (rules.inZone(T, zone, x, y) && canPlace(T, balls, x, y, CUE)) { best = { x, y }; break; }
      }
    }
    return best;
  }

  /** Simulate one shot on copies; return {score, ...}. */
  simulate(T, balls, rules, st, shot) {
    const sb = cloneBalls(balls);
    const sim = new Sim(T, sb, { trackRotation: false });
    sim.strike(CUE, shot.angle, shot.speed, shot.side || 0, shot.height || 0);
    const log = sim.run(25, 1 / 100);
    const s2 = cloneState(st);
    const me = st.turn;
    const out = rules.evaluate(s2, log, sb, T);
    const cue = sb.find((b) => b.id === CUE);
    let score;
    if (s2.over) score = s2.winner === me ? 1000 : -1000;
    else if (out.foul) score = -120 - (s2.ballInHand === 'anywhere' ? 60 : 0);
    else if (out.continue) {
      const pots = log.potted.filter((p) => p.id !== CUE).map((p) => p.id);
      const value = pots.reduce((a, id) => a + ballValue(rules, st, id), 0);
      let next = 0;
      if (cue.on) next = bestShotFrom(T, sb, rules, s2, cue.x, cue.y, this.sigma);
      score = 100 + value * 8 + this.L.position * next * 90;
    } else {
      // turn passes: how good is the table for the opponent?
      let opp = 0;
      if (cue.on) opp = bestShotFrom(T, sb, rules, s2, cue.x, cue.y, LEVELS.hard.aimErr * DEG);
      score = -opp * 70 - 10;
    }
    return { score, log, state: s2, foul: out.foul, cont: out.continue };
  }

  async search(T, balls, rules, st) {
    const L = this.L, rng = this.rng;
    const cue = balls.find((b) => b.id === CUE);
    const cands = potCandidates(T, balls, rules, st, cue.x, cue.y, this.sigma);
    let t0 = performance.now();
    const tick = async () => { if (performance.now() - t0 > this.budgetMs) { await yieldFrame(); t0 = performance.now(); } };

    // weakest players: pick among the easiest few without looking ahead
    if (L.variants <= 1) {
      if (cands.length && rng() < 0.85) {
        const c = cands[Math.floor(rng() * Math.min(L.topK, cands.length))];
        return { angle: c.angle, speed: c.speed * (1 + rng() * 0.3), side: 0, height: 0.1, kind: 'pot', target: c.target, pocket: c.pocket };
      }
      return this.fallback(T, balls, rules, st, cue);
    }

    let best = null;
    const consider = (shot, res) => {
      if (!best || res.score > best.res.score) best = { shot, res };
    };
    const top = cands.slice(0, L.topK);
    const speeds = [1, 0.8, 1.3, 1.7, 0.65, 2.1];
    const spins = L.spin ? [[0, 0.15], [0, -0.35], [0, 0.45], [0.3, 0.1], [-0.3, 0.1], [0, -0.55]] : [[0, 0.1]];
    for (const c of top) {
      for (let v = 0; v < L.variants; v++) {
        const sp = spins[v % spins.length], mult = speeds[Math.floor(v / spins.length + v) % speeds.length];
        const shot = { angle: c.angle, speed: Math.min(T.spec.maxSpeed, c.speed * mult), side: sp[0], height: sp[1], kind: 'pot', target: c.target, pocket: c.pocket };
        let res = this.simulate(T, balls, rules, st, shot);
        // robustness: replay with the player's typical aiming error
        if (L.robust && res.score > 0) {
          let sum = res.score;
          for (let k = 0; k < L.robust; k++) {
            const d = this.sigma * (k % 2 ? 1 : -1) * (1 + Math.floor(k / 2) * 0.6);
            sum += this.simulate(T, balls, rules, st, { ...shot, angle: shot.angle + d }).score;
          }
          res = { ...res, score: sum / (L.robust + 1) };
        } else {
          res = { ...res, score: res.score * (0.35 + 0.65 * c.p) };
        }
        consider(shot, res);
        await tick();
      }
    }

    // safety / escape search when the best pot is not good enough
    const threshold = 40 + (1 - this.persona.aggression) * 40;
    if (L.safety > 0 && (!best || best.res.score < threshold)) {
      const legal = rules.legalTargets(st, balls).map((id) => balls.find((b) => b.id === id)).filter(Boolean);
      const n = Math.round(10 + L.safety * 60);
      for (let i = 0; i < n && legal.length; i++) {
        const tb = legal[Math.floor(rng() * legal.length)];
        let angle;
        if (i % 3 === 2) angle = rng() * Math.PI * 2; // kicks and banks
        else {
          const off = (rng() * 2 - 1) * 2 * T.R * 0.95;
          const dx = tb.x - cue.x, dy = tb.y - cue.y, d = hyp(dx, dy);
          angle = Math.atan2(dy, dx) + Math.asin(Math.max(-0.99, Math.min(0.99, off / Math.max(d, 2 * T.R))));
        }
        const shot = { angle, speed: 0.7 + rng() * 2.4, side: 0, height: (rng() - 0.6) * 0.5, kind: 'safety' };
        const res = this.simulate(T, balls, rules, st, shot);
        if (!res.foul && !res.cont) res.score += 25 * L.safety;
        consider(shot, res);
        await tick();
      }
    }
    if (!best || best.res.score < -110) {
      const fb = this.fallback(T, balls, rules, st, cue);
      if (!best) return fb;
      const r = this.simulate(T, balls, rules, st, fb);
      if (r.score > best.res.score) return fb;
    }
    return best.shot;
  }

  /** Hit a legal ball full in the face at a sensible speed. */
  fallback(T, balls, rules, st, cue) {
    const legal = rules.legalTargets(st, balls).map((id) => balls.find((b) => b.id === id)).filter(Boolean);
    if (!legal.length) return { angle: this.rng() * Math.PI * 2, speed: 2, side: 0, height: 0, kind: 'safety' };
    let tb = legal[0], bd = Infinity;
    for (const b of legal) {
      const ok = clear(balls, cue.x, cue.y, b.x, b.y, T.R, [CUE, b.id]);
      const d = hyp(b.x - cue.x, b.y - cue.y) + (ok ? 0 : 5);
      if (d < bd) { bd = d; tb = b; }
    }
    return { angle: Math.atan2(tb.y - cue.y, tb.x - cue.x), speed: Math.min(T.spec.maxSpeed, 1.6 + bd * 0.8), side: 0, height: 0, kind: 'safety' };
  }
}
