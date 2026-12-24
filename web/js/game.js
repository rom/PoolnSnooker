// PoolnSnooker – a match in progress.
//
// The Game owns the balls, the rules state and the two players, runs the
// physics in the animation loop and drives the renderer and the HUD. The
// human aims with the mouse (move to aim, press and pull back to shoot),
// touch (drag to aim, pull the power bar), the keyboard or a gamepad. The
// computer thinks in small time slices (ai.js), then walks its cue onto
// the line and strikes. Each finished frame is reported to the server,
// which checks it and awards score and XP; the finished match is
// submitted to the top list.

import { TABLES, buildTable, makeBall, Sim, canPlace } from './physics.js';
import { createRules, newFrameState, CUE, ruleText, ruleEnglish } from './rules.js';
import { AIPlayer } from './ai.js';
import { api, errorText } from './api.js';
import * as settings from './settings.js';
import { isHeld, pad, setHandler } from './input.js';
import { h, toast } from './ui.js';
import { t, N_ } from './i18n.js';
import { showFlags } from './flags.js';
import { GUIDES, OPPONENTS, DIFFICULTIES, venue as venueInfo, WOODS, CLOTHS, BALLSETS, CUES, UK_COLOURS, SNOOKER_BALLS } from './data.js';
import { figureFrom } from './render/people.js';
import { resolveSpec, avatarURL } from './avatars.js';
import { ballLook } from './render/balls.js';

const DEG = Math.PI / 180;
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The table, ball and cue looks from the settings and the venue. */
export function styleFor(venueId, rulesId) {
  const s = settings.get();
  const v = venueInfo(venueId);
  const cl = CLOTHS.find((c) => c.id === s.cloth);
  const cloth = s.cloth === 'custom' ? s.clothCustom : cl && cl.color ? cl.color : v.cloth;
  const wood = WOODS[s.rail] || WOODS[v.wood];
  return {
    cloth, wood, pockets: v.pockets, light: v.light,
    balls: BALLSETS.find((b) => b.id === s.ballSet) || BALLSETS[0],
    cueBall: s.cueBall,
    cue: CUES.find((c) => c.id === s.cue) || CUES[0],
    uk: rulesId === 'uk8ball' ? UK_COLOURS : null,
    snooker: SNOOKER_BALLS,
  };
}

export class Game {
  /**
   * opts: { renderer, audio, hud (element), setup {name, rules, venue, difficulty, raceTo, opponent, tour},
   *   matchId, attract, onEnd(result), onPause(), onQuit() }
   */
  constructor(opts) {
    Object.assign(this, opts);
    const su = this.setup;
    this.rules = createRules(su.rules);
    this.T = buildTable(TABLES[this.rules.def.table]);
    this.spec = this.T.spec;
    this.opp = OPPONENTS[su.opponent] || OPPONENTS.reg;
    this.names = [su.name || t('You'), this.opp.name];
    if (this.attract) this.names = [OPPONENTS[this.attractOther || 'zara'].name, this.opp.name];
    const seed = (Date.now() & 0xffff) ^ 0x5eed;
    this.rng = mulberry(seed);
    this.ais = [
      this.attract ? new AIPlayer('superHard', OPPONENTS[this.attractOther || 'zara'], mulberry(seed + 1)) : null,
      new AIPlayer(this.attract ? 'hard' : su.difficulty, this.opp, mulberry(seed + 2)),
    ];
    const pSpec = resolveSpec(this.attract ? (OPPONENTS[this.attractOther || 'zara'].avatar) : settings.get().avatar || 'player');
    const oSpec = resolveSpec(this.opp.avatar);
    this.figs = [figureFrom(pSpec, '#2b3a55'), figureFrom(oSpec)];
    this.avatars = [avatarURL(this.attract ? OPPONENTS[this.attractOther || 'zara'].avatar : settings.get().avatar || 'player'), avatarURL(this.opp.avatar)];
    this.frames = [0, 0];
    this.frameNo = 0;
    this.breaker = 0;
    this.state = 'idle';
    this.paused = false;
    this.aim = { angle: 0, power: 0.55, side: 0, height: 0, pull: 0 };
    this.guideOn = true;
    this.t = 0;
    this.last = performance.now() / 1000;
    this.timers = [];
    this.held = {};
    this.scoreTotal = 0;
    this.xpTotal = 0;
    this.renderer.setScene({ T: this.T, rules: this.rules, venue: settings.get().room !== 'venue' && !this.attract ? settings.get().room : su.venue, style: styleFor(su.venue, su.rules) });
    this.renderer.setInsets(this.attract ? { top: 10, bottom: 10, left: 10, right: 10 } : this.insets());
    if (!this.attract) this.buildHud();
    this.bindPointer();
  }

  insets() {
    const port = innerHeight > innerWidth * 1.05;
    const big = Math.min(innerWidth, innerHeight) > 900 ? 1.4 : 1;
    return port ? { top: 104 * big, bottom: 78 * big, left: 6, right: 6 } : { top: 84 * big, bottom: 16, left: 92 * big, right: 92 * big };
  }

  /* ================================================================ loop */

  start() {
    this.running = true;
    showFlags(this.attract);
    if (!this.attract) setHandler((a, e) => this.onAction(a, e), false);
    this.newFrame();
    const loop = () => {
      if (!this.running) return;
      const now = performance.now() / 1000;
      const dt = Math.min(0.05, now - this.last);
      this.last = now;
      if (!this.paused) this.update(dt);
      this.draw(this.paused ? 0 : dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.onResize = () => { this.renderer.setInsets(this.attract ? {} : this.insets()); this.renderer.invalidate(); };
    addEventListener('resize', this.onResize);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onResize);
    this.unbindPointer();
    if (this.hudEl) this.hudEl.remove();
    this.timers.forEach(clearTimeout);
  }

  pause(on) {
    this.paused = on;
    showFlags(on);
    if (this.hudEl) this.hudEl.classList.toggle('paused', on);
  }

  later(ms, fn) {
    const id = setTimeout(() => { if (this.running) fn(); }, ms);
    this.timers.push(id);
  }

  /* ================================================================ frames */

  newFrame() {
    this.frameNo++;
    const rng = mulberry(Math.floor(this.rng() * 1e9));
    this.balls = this.rules.rack(this.T, rng).map((b) => makeBall(b.id, b.x, b.y));
    this.st = newFrameState(this.setup.rules, this.breaker);
    this.frameStart = performance.now();
    this.renderer.setScene({ ...this.renderer.scene });
    if (this.audio) this.audio.sfx('rack');
    this.banner(t('Frame {n}', { n: this.frameNo }), 'big', t('{name} to break', { name: this.names[this.breaker] }));
    this.later(this.attract ? 300 : 1100, () => this.beginTurn());
    this.updateHud();
  }

  isAI(p) { return !!this.ais[p]; }

  cue() { return this.balls.find((b) => b.id === CUE); }

  beginTurn() {
    const st = this.st;
    if (st.over) { this.endFrame(); return; }
    const p = st.turn;
    this.aim.side = 0; this.aim.height = 0;
    const cb = this.cue();
    if (st.ballInHand) {
      const zone = st.ballInHand;
      if (!cb.on || !this.rules.inZone(this.T, zone, cb.x, cb.y) || !canPlace(this.T, this.balls, cb.x, cb.y, CUE)) {
        const d = this.rules.defaultSpot(this.T, zone);
        Object.assign(cb, { x: d.x, y: d.y, on: true, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, moving: false });
        if (!canPlace(this.T, this.balls, cb.x, cb.y, CUE)) this.rules.respotAt(this.T, this.balls, cb, d.x, d.y);
      }
    }
    this.aim.angle = this.defaultAngle();
    this.updateHud();
    if (this.isAI(p)) { this.cpuTurn(); return; }
    this.state = st.ballInHand ? 'place' : 'aim';
    this.hint();
  }

  defaultAngle() {
    const cb = this.cue();
    if (this.st.isBreak) {
      // towards the rack
      const tgt = this.balls.filter((b) => b.id !== CUE && b.on).sort((a, b) => a.x - b.x)[0];
      return tgt ? Math.atan2(tgt.y - cb.y, tgt.x - cb.x) : 0;
    }
    const legal = this.rules.legalTargets(this.st, this.balls);
    let best = null, bd = Infinity;
    for (const b of this.balls) {
      if (!b.on || b.id === CUE || !legal.includes(b.id)) continue;
      const d = Math.hypot(b.x - cb.x, b.y - cb.y);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? Math.atan2(best.y - cb.y, best.x - cb.x) : this.aim.angle;
  }

  /* ================================================================ CPU */

  async cpuTurn() {
    const p = this.st.turn;
    this.state = 'think';
    this.thinkStart = this.t;
    this.setThinking(true);
    const ai = this.ais[p];
    const t0 = performance.now();
    let plan;
    try {
      plan = await ai.plan({ T: this.T, balls: this.balls, rules: this.rules, st: this.st });
    } catch (e) {
      console.error(e);
      plan = { angle: this.defaultAngle(), speed: 2, side: 0, height: 0 };
    }
    if (!this.running) return;
    const minThink = this.attract ? 400 : 650 + this.rng() * 700;
    const wait = Math.max(0, minThink - (performance.now() - t0));
    this.later(wait, () => {
      this.setThinking(false);
      this.plan = plan;
      const cb = this.cue();
      if (plan.place) {
        this.placeAnim = { fx: cb.x, fy: cb.y, tx: plan.place.x, ty: plan.place.y, t: 0 };
        this.state = 'cpuPlace';
      } else this.startCpuAim();
    });
  }

  startCpuAim() {
    const plan = this.plan;
    const max = this.st.isBreak ? this.spec.breakSpeed : this.spec.maxSpeed;
    this.cpuAim = { from: this.aim.angle, to: plan.angle, p0: this.aim.power, p1: clamp(plan.speed / max, 0.02, 1), t: 0, dur: 0.55 + Math.min(1, Math.abs(angDiff(this.aim.angle, plan.angle))) * 0.5 };
    this.aim.side = plan.side || 0;
    this.aim.height = plan.height || 0;
    this.state = 'cpuAim';
  }

  /* ================================================================ shooting */

  shoot() {
    if (this.state !== 'aim' && this.state !== 'cpuAim') return;
    if (this.aim.power < 0.015) return;
    this.state = 'stroke';
    this.stroke = { t: 0, pull0: this.aim.pull };
    this.hint('');
  }

  speedFor(power) {
    const max = this.st.isBreak ? this.spec.breakSpeed : this.spec.maxSpeed;
    return Math.max(0.12, max * Math.pow(power, 1.15));
  }

  strike() {
    const a = this.aim;
    const cb = this.cue();
    const speed = this.isAI(this.st.turn) && this.plan ? this.plan.speed : this.speedFor(a.power);
    this.sim = new Sim(this.T, this.balls, { onEvent: (e) => this.onPhysics(e) });
    this.sim.strike(CUE, a.angle, speed, a.side, a.height);
    this.shotPower = speed / this.spec.maxSpeed;
    if (this.audio) this.audio.sfx('cue', { v: clamp(speed / 7, 0.1, 1), pan: this.pan(cb.x, cb.y) });
    this.renderer.strike(cb.x - Math.cos(a.angle) * this.T.R, cb.y - Math.sin(a.angle) * this.T.R, a.angle, clamp(speed / 8, 0, 1));
    this.state = 'rolling';
    this.rollT = 0;
    this.shooterPose = this.figurePose(this.st.turn, 'follow');
    this.plan = this.isAI(this.st.turn) ? this.plan : null;
  }

  pan(x, y) {
    const [sx] = this.renderer.toScreen(x, y);
    return clamp((sx / (this.renderer.W || 1)) * 2 - 1, -0.9, 0.9);
  }

  onPhysics(e) {
    if (!this.audio && e.type !== 'pot') return;
    const pan = this.pan(e.x, e.y);
    if (e.type === 'ball') {
      this.audio && this.audio.sfx('clack', { v: clamp(e.speed / 5, 0.02, 1), pan });
      this.renderer.clack(e.x, e.y, e.speed);
    } else if (e.type === 'cushion') {
      if (e.speed > 0.12) this.audio && this.audio.sfx('cushion', { v: clamp(e.speed / 4, 0.02, 1), pan });
    } else if (e.type === 'jaw') {
      this.audio && this.audio.sfx('jaw', { v: clamp(e.speed / 4, 0.05, 1), pan });
    } else if (e.type === 'pot') {
      const p = this.T.pockets.find((q) => q.id === e.pocket) || { x: e.px, y: e.py };
      const hole = p.hole || p;
      this.renderer.potted({ id: e.a, x: e.x, y: e.y }, hole);
      this.audio && this.audio.sfx('pocket', { v: clamp(e.speed / 3, 0.1, 1), pan });
    }
  }

  resolve() {
    const st = this.st, p = st.turn;
    const log = this.sim.log;
    const before = [...st.scores];
    const runBefore = st.run;
    const out = this.rules.evaluate(st, log, this.balls, this.T);
    this.sim = null;
    const pots = log.potted.filter((x) => x.id !== CUE);
    const snooker = this.rules.kind === 'snooker';
    if (out.foul) {
      this.audio && this.audio.sfx('foul');
      this.banner(t('Foul'), 'foul', ruleText(out.reason));
      if (snooker && out.penalty) {
        const cb = this.cue();
        this.renderer.popup(cb.on ? cb.x : this.T.L / 2, cb.on ? cb.y : this.T.W / 2, t('+{n} to {who}', { n: out.penalty, who: this.short(1 - p) }), '#ff9a8a');
      }
      this.quip(p === 1 ? 'foul' : null);
    } else {
      for (const m of out.messages) this.banner(ruleText(m), 'info');
      if (pots.length) {
        for (const q of pots) {
          const pk = this.T.pockets.find((k) => k.id === q.pocket);
          const info = this.rules.info[q.id] || {};
          const txt = snooker ? `+${info.value || 1}` : info.num ? `${info.num}` : '';
          if (txt && pk && !out.respot.includes(q.id)) this.renderer.popup(pk.x, pk.y, txt, snooker ? '#ffe28a' : '#ffffff');
        }
        if (p === 1) this.quip('pot', 0.3);
        else if (this.isAI(1) && this.rng() < 0.12) this.quip('player', 1);
      } else if (p === 1 && !st.over) this.quip('miss', 0.35);
    }
    // milestones
    if (!out.foul && st.run > runBefore) {
      const step = snooker ? 50 : 5;
      if (Math.floor(st.run / step) > Math.floor(runBefore / step)) {
        this.audio && this.audio.sfx('applause', { amount: Math.min(1, st.run / (snooker ? 100 : 8)) });
        this.banner(snooker ? t('{n} break!', { n: st.run }) : t('{n} in a row!', { n: st.run }), 'gold');
      }
    }
    if (snooker && st.scores[p] > before[p] && !out.foul) this.flashScore(p);
    this.updateHud();
    if (st.over) { this.later(900, () => this.endFrame()); return; }
    this.state = 'between';
    this.later(this.attract ? 250 : 500, () => this.beginTurn());
  }

  short(p) { return p === 0 && !this.attract ? t('you') : this.names[p].split(' ')[0]; }

  /* ================================================================ frame end */

  async endFrame() {
    if (this.state === 'frameOver') return;
    this.state = 'frameOver';
    const st = this.st;
    const w = st.winner ?? (st.scores[0] >= st.scores[1] ? 0 : 1);
    this.frames[w]++;
    const human = !this.attract;
    if (this.audio) this.audio.sfx(human ? (w === 0 ? 'win' : 'lose') : 'applause', { amount: 0.6 });
    this.banner(w === 0 && human ? t('You win the frame!') : t('{name} wins the frame', { name: this.names[w] }), w === 0 && human ? 'win' : 'big', ruleText(st.reason));
    this.quip(w === 1 ? 'win' : 'lose', 0.9);
    this.updateHud();
    const over = this.frames[w] >= this.setup.raceTo;
    let res = null;
    if (human && this.matchId) {
      const report = {
        winner: w, playerScore: st.scores[0], cpuScore: st.scores[1], pots: st.pots[0], bestBreak: st.bestBreak[0],
        fouls: st.fouls[0], shots: st.shots[0], durationMs: Math.round(performance.now() - this.frameStart),
        conceded: !!this.conceded, reason: ruleEnglish(st.reason).slice(0, 60),
      };
      try {
        res = await api.frame(this.matchId, report);
        this.scoreTotal = res.matchScore;
        this.xpTotal += res.xp + (res.bonusXp && res.matchOver ? res.bonusXp : 0);
        this.player = res.player;
        this.later(700, () => {
          this.renderer.popup(this.T.L / 2, this.T.W / 2, `+${res.xp} XP`, '#9fe0ff', true);
          this.audio && this.audio.sfx('xp');
        });
        if (res.levelUp) this.later(1500, () => { this.banner(t('Level {n}!', { n: res.player.level }), 'gold', t(res.player.title)); this.audio && this.audio.sfx('levelup'); });
        this.updateHud();
      } catch (e) {
        toast(errorText(e), 'error', 4000);
      }
    }
    this.conceded = false;
    if (!running(this)) return;
    if (over) {
      this.later(human ? 2600 : 2500, () => this.endMatch(res, w === 0));
    } else {
      this.later(human ? 3000 : 2200, () => { this.breaker = 1 - this.breaker; this.newFrame(); });
    }
  }

  async endMatch(res, won) {
    if (this.attract) { this.frames = [0, 0]; this.frameNo = 0; this.breaker = 1 - this.breaker; this.newFrame(); return; }
    let sub = null;
    if (this.matchId && res && res.matchOver) {
      try { sub = await api.submit(this.matchId, this.setup.name, res.matchScore); } catch (e) { toast(errorText(e), 'error', 4000); }
    }
    this.state = 'matchOver';
    this.onEnd && this.onEnd({ won, frames: [...this.frames], res, sub, xp: this.xpTotal, setup: this.setup, opponent: this.opp });
  }

  concede() {
    if (this.state === 'frameOver' || this.state === 'matchOver') return;
    this.sim = null;
    for (const b of this.balls) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; }
    this.st.over = true;
    this.st.winner = 1;
    this.st.reason = { text: N_('Frame conceded') };
    this.conceded = true;
    this.endFrame();
  }

  /* ================================================================ update */

  update(dt) {
    this.t += dt;
    const st = this.st;
    if (!st) return;
    switch (this.state) {
      case 'aim': this.updateHumanAim(dt); break;
      case 'place': this.updatePlace(dt); break;
      case 'cpuPlace': {
        const a = this.placeAnim; a.t += dt / 0.6;
        const k = ease(Math.min(1, a.t));
        Object.assign(this.cue(), { x: a.fx + (a.tx - a.fx) * k, y: a.fy + (a.ty - a.fy) * k, on: true });
        if (a.t >= 1) this.startCpuAim();
        break;
      }
      case 'cpuAim': {
        const c = this.cpuAim; c.t += dt / c.dur;
        const k = ease(Math.min(1, c.t));
        this.aim.angle = c.from + angDiff(c.from, c.to) * k;
        this.aim.power = c.p0 + (c.p1 - c.p0) * k;
        this.aim.pull = 0.03 + this.aim.power * 0.2;
        if (c.t >= 1.25) { this.aim.angle = c.to; this.shoot(); }
        break;
      }
      case 'think': {
        // look around a little while thinking
        this.aim.angle += Math.sin(this.t * 1.3) * dt * 0.25;
        this.aim.pull = 0.06;
        break;
      }
      case 'stroke': {
        const s = this.stroke; s.t += dt;
        const back = 0.32, fwd = 0.09 + 0.06 * (1 - this.aim.power);
        const top = 0.05 + this.aim.power * 0.26;
        if (s.t < back) this.aim.pull = s.pull0 + (top - s.pull0) * ease(s.t / back);
        else if (s.t < back + fwd) this.aim.pull = top * (1 - (s.t - back) / fwd);
        else { this.aim.pull = -0.03; this.strike(); }
        break;
      }
      case 'rolling': {
        this.rollT += dt;
        const ff = isHeld('speed') || this.attract ? 3 : 1;
        this.sim.step(dt * ff);
        if (this.sim.time > 45) for (const b of this.balls) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; }
        if (!this.sim.moving()) {
          this.settle = (this.settle || 0) + dt;
          if (this.settle > 0.25) { this.settle = 0; this.state = 'resolving'; this.resolve(); }
        }
        break;
      }
      default: break;
    }
  }

  updateHumanAim(dt) {
    const s = settings.get();
    const rate = (key, base) => {
      if (!isHeld(key)) { this.held[key] = 0; return 0; }
      this.held[key] = (this.held[key] || 0) + dt;
      const t = this.held[key];
      return t < 0.15 ? 0 : base * (t < 0.6 ? 1 : 2.5);
    };
    const aimRate = 0.35 * s.aimSpeed;
    this.aim.angle += (rate('right', aimRate) - rate('left', aimRate)) * dt;
    this.aim.angle += (rate('fineRight', 0.03) - rate('fineLeft', 0.03)) * dt;
    this.aim.power = clamp(this.aim.power + (rate('up', 0.5) - rate('down', 0.5)) * dt, 0, 1);
    if (pad.active) {
      this.aim.angle += Math.sign(pad.aim) * Math.pow(Math.abs(pad.aim), 2.2) * 1.4 * s.aimSpeed * dt;
      this.aim.power = clamp(this.aim.power + pad.power * 0.7 * dt, 0, 1);
      if (Math.abs(pad.spinX) > 0.05 || Math.abs(pad.spinY) > 0.05) this.setSpin(pad.spinX * 0.6, pad.spinY * 0.6);
    }
    if (!this.dragging) this.aim.pull = 0.03 + this.aim.power * 0.2;
  }

  updatePlace(dt) {
    const cb = this.cue();
    let dx = 0, dy = 0;
    const v = 0.5 * dt;
    if (isHeld('left')) dx -= v; if (isHeld('right')) dx += v; if (isHeld('up')) dy -= v; if (isHeld('down')) dy += v;
    if (pad.active) { dx += pad.aim * v; }
    if (dx || dy) {
      // keys move the ball in screen directions
      const [wx, wy] = this.screenDelta(dx, dy);
      this.tryPlace(cb.x + wx, cb.y + wy);
    }
  }

  screenDelta(dx, dy) { return this.renderer.portrait ? [dy, -dx] : [dx, dy]; }

  tryPlace(x, y) {
    const cb = this.cue(), T = this.T, R = T.R;
    x = clamp(x, R, T.L - R); y = clamp(y, R, T.W - R);
    const zone = this.st.ballInHand;
    if (zone === 'kitchen') x = Math.min(x, T.L / 4);
    if (zone === 'D') {
      const k = T.L / 3.569, bx = 0.737 * k, r = 0.292 * k - 0.0005;
      x = Math.min(x, bx);
      const d = Math.hypot(x - bx, y - T.W / 2);
      if (d > r) { x = bx + (x - bx) * r / d; y = T.W / 2 + (y - T.W / 2) * r / d; }
    }
    this.placeOk = canPlace(T, this.balls, x, y, CUE) && this.rules.inZone(T, zone, x, y);
    if (this.placeOk) Object.assign(cb, { x, y, on: true });
    this.placeTry = { x, y };
  }

  confirmPlace() {
    const cb = this.cue();
    if (!canPlace(this.T, this.balls, cb.x, cb.y, CUE)) return;
    this.state = 'aim';
    this.aim.angle = this.defaultAngle();
    this.audio && this.audio.sfx('click');
    this.hint();
  }

  setSpin(x, y) {
    const l = Math.hypot(x, y), lim = 0.6;
    if (l > lim) { x *= lim / l; y *= lim / l; }
    this.aim.side = x; this.aim.height = y;
    this.updateSpinWidget();
  }

  /* ================================================================ draw */

  figurePose(p, mode) {
    const cb = this.cue();
    if (mode === 'aim' || mode === 'follow') {
      const pose = this.renderer.aimPose(cb.x, cb.y, this.aim.angle, mode === 'follow' ? 0 : Math.max(0, this.aim.pull));
      const tip = this.T.R + 0.008 + this.aim.pull;
      pose.cue = { tx: cb.x - Math.cos(this.aim.angle) * tip, ty: cb.y - Math.sin(this.aim.angle) * tip, angle: this.aim.angle, style: this.renderer.scene.style.cue };
      if (mode === 'follow') pose.cue = { ...pose.cue, tx: pose.cue.tx + Math.cos(this.aim.angle) * 0.05, ty: pose.cue.ty + Math.sin(this.aim.angle) * 0.05 };
      return pose;
    }
    return this.renderer.idleSpot(this.balls, cb.on ? cb.x : this.T.L / 4);
  }

  draw(dt) {
    if (!this.st) return;
    const st = this.st, p = st.turn;
    const aiming = ['aim', 'cpuAim', 'stroke', 'think', 'place', 'cpuPlace'].includes(this.state);
    const figures = [];
    const other = 1 - p;
    const cb = this.cue();
    if (aiming && cb.on && this.state !== 'place' && this.state !== 'cpuPlace') {
      figures.push({ f: this.figs[p], pose: this.figurePose(p, 'aim') });
    } else if (this.state === 'rolling' && this.rollT < 0.8 && this.shooterPose) {
      figures.push({ f: this.figs[p], pose: this.shooterPose, alpha: 1 - Math.max(0, (this.rollT - 0.5) / 0.3) });
    }
    const avoid = figures.length ? figures[0].pose.x : cb.on ? cb.x : this.T.L / 4;
    const idle = this.renderer.idleSpot(this.balls, avoid);
    figures.push({ f: this.figs[other], pose: { ...idle, breathe: this.t * 0.25 } });
    const s = settings.get();
    const humanAim = !this.attract && p === 0 && (this.state === 'aim' || this.state === 'stroke');
    let guide = null;
    if (humanAim && this.guideOn) {
      guide = s.guide === 'off' ? null : s.guide === 'full' ? GUIDES.superEasy : GUIDES[this.setup.difficulty] || GUIDES.normal;
    }
    const easy = ['superEasy', 'easy'].includes(this.setup.difficulty);
    this.renderer.draw({
      t: this.t, dt, balls: this.balls,
      aim: { angle: this.aim.angle, power: this.aim.power, height: this.aim.height, side: this.aim.side, show: !!guide, guide },
      legal: humanAim ? this.rules.legalTargets(st, this.balls) : null,
      highlight: humanAim && easy && !st.isBreak ? this.rules.legalTargets(st, this.balls) : null,
      place: this.state === 'place' && cb.on ? { x: cb.x, y: cb.y, ok: this.placeOk !== false } : null,
      zone: this.state === 'place' || this.state === 'cpuPlace' ? st.ballInHand : null,
      figures, showPlayers: s.showPlayers, reduceMotion: s.reduceMotion,
    });
    if (this.hudEl) this.updatePower();
  }

  /* ================================================================ input */

  onAction(a) {
    if (a === 'menu') { this.onPause && this.onPause(); return true; }
    if (this.paused) return false;
    const human = this.st && this.st.turn === 0;
    switch (a) {
      case 'guide': this.guideOn = !this.guideOn; toast(this.guideOn ? t('Aiming guide on') : t('Aiming guide off')); return true;
      case 'help': this.onHelp && this.onHelp(); return true;
      case 'music': this.onMusic && this.onMusic(); return true;
      case 'fullscreen': this.onFullscreen && this.onFullscreen(); return true;
      default: break;
    }
    if (!human) return ['left', 'right', 'up', 'down', 'confirm', 'speed'].includes(a);
    if (this.state === 'place') {
      if (a === 'confirm') { this.confirmPlace(); return true; }
      if (['left', 'right', 'up', 'down'].includes(a)) {
        const [wx, wy] = this.screenDelta(a === 'left' ? -0.004 : a === 'right' ? 0.004 : 0, a === 'up' ? -0.004 : a === 'down' ? 0.004 : 0);
        const cb = this.cue(); this.tryPlace(cb.x + wx, cb.y + wy);
        return true;
      }
      return false;
    }
    if (this.state !== 'aim') return ['left', 'right', 'up', 'down', 'confirm'].includes(a);
    const step = { left: -0.25 * DEG, right: 0.25 * DEG, fineLeft: -0.02 * DEG, fineRight: 0.02 * DEG }[a];
    if (step) { this.aim.angle += step; return true; }
    if (a === 'up') { this.aim.power = clamp(this.aim.power + 0.02, 0, 1); return true; }
    if (a === 'down') { this.aim.power = clamp(this.aim.power - 0.02, 0, 1); return true; }
    if (a === 'confirm') { this.shoot(); return true; }
    const sp = 0.1;
    if (a === 'spinUp') { this.setSpin(this.aim.side, this.aim.height + sp); return true; }
    if (a === 'spinDown') { this.setSpin(this.aim.side, this.aim.height - sp); return true; }
    if (a === 'spinLeft') { this.setSpin(this.aim.side - sp, this.aim.height); return true; }
    if (a === 'spinRight') { this.setSpin(this.aim.side + sp, this.aim.height); return true; }
    if (a === 'spinReset') { this.setSpin(0, 0); return true; }
    if (a === 'speed') return true;
    return false;
  }

  bindPointer() {
    const c = this.renderer.canvas;
    const world = (e) => {
      const r = c.getBoundingClientRect();
      return this.renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
    };
    this.ptr = {
      move: (e) => {
        if (this.attract || this.paused || !this.st || this.st.turn !== 0) return;
        const [x, y] = world(e);
        if (this.state === 'place' && (e.pointerType === 'mouse' || this.dragPlace)) { this.tryPlace(x, y); return; }
        if (this.state !== 'aim') return;
        const cb = this.cue();
        if (this.dragging) {
          const d = this.dragging;
          if (d.mode === 'pull') {
            const dx = Math.cos(this.aim.angle), dy = Math.sin(this.aim.angle);
            const pull = (d.x - x) * dx + (d.y - y) * dy; // metres pulled back
            this.aim.power = clamp(pull / 0.45, 0, 1);
            this.aim.pull = 0.03 + this.aim.power * 0.2;
          } else {
            // touch: drag to aim, finer when far from the cue ball
            this.aim.angle = Math.atan2(y - cb.y, x - cb.x);
          }
          return;
        }
        if (e.pointerType === 'mouse') this.aim.angle = Math.atan2(y - cb.y, x - cb.x);
      },
      down: (e) => {
        if (this.attract || this.paused || !this.st || this.st.turn !== 0) return;
        const [x, y] = world(e);
        const cb = this.cue();
        const nearCue = cb.on && Math.hypot(x - cb.x, y - cb.y) < Math.max(this.T.R * 3, 30 / this.renderer.s);
        if (this.state === 'place') {
          if (e.pointerType !== 'mouse') { this.dragPlace = true; this.tryPlace(x, y); c.setPointerCapture(e.pointerId); return; }
          this.tryPlace(x, y);
          if (this.placeOk !== false) this.confirmPlace();
          return;
        }
        if (this.state !== 'aim') return;
        if (this.st.ballInHand && nearCue && e.pointerType === 'mouse' && e.button === 0 && e.shiftKey) { this.state = 'place'; return; }
        c.setPointerCapture(e.pointerId);
        if (e.pointerType === 'mouse' || nearCue) {
          this.dragging = { mode: 'pull', x, y, p0: this.aim.power };
          this.aim.power = 0;
        } else {
          this.dragging = { mode: 'aim' };
          this.aim.angle = Math.atan2(y - cb.y, x - cb.x);
        }
      },
      up: (e) => {
        if (this.dragPlace) { this.dragPlace = false; if (this.placeOk !== false) this.confirmPlace(); return; }
        const d = this.dragging;
        this.dragging = null;
        if (!d || this.state !== 'aim') return;
        if (d.mode === 'pull') {
          if (this.aim.power > 0.03) this.shoot();
          else this.aim.power = d.p0;
        }
      },
      wheel: (e) => {
        if (this.state !== 'aim' || this.st.turn !== 0) return;
        e.preventDefault();
        this.aim.angle += Math.sign(e.deltaY) * (e.shiftKey ? 0.5 : 0.05) * DEG;
      },
    };
    c.addEventListener('pointermove', this.ptr.move);
    c.addEventListener('pointerdown', this.ptr.down);
    c.addEventListener('pointerup', this.ptr.up);
    c.addEventListener('pointercancel', this.ptr.up);
    c.addEventListener('wheel', this.ptr.wheel, { passive: false });
  }

  unbindPointer() {
    const c = this.renderer.canvas;
    if (!this.ptr) return;
    c.removeEventListener('pointermove', this.ptr.move);
    c.removeEventListener('pointerdown', this.ptr.down);
    c.removeEventListener('pointerup', this.ptr.up);
    c.removeEventListener('pointercancel', this.ptr.up);
    c.removeEventListener('wheel', this.ptr.wheel);
  }

  /* ================================================================ HUD */

  buildHud() {
    const panel = (i) => h('div', { class: `pp pp${i}` },
      h('img', { class: 'pp-av', src: this.avatars[i], alt: '' }),
      h('div', { class: 'pp-info' },
        h('div', { class: 'pp-name' }, this.names[i]),
        h('div', { class: 'pp-sub' }),
        h('div', { class: 'pp-tray' })),
      h('div', { class: 'pp-score' }, h('div', { class: 'pp-frames' }, '0'), h('div', { class: 'pp-pts' })));
    this.el = {};
    const power = h('div', { class: 'power' },
      h('div', { class: 'power-track' }, h('div', { class: 'power-fill' }), h('div', { class: 'power-cue' })),
      h('div', { class: 'power-label' }));
    const spin = h('div', { class: 'spin' }, h('div', { class: 'spin-ball' }, h('div', { class: 'spin-dot' })), h('div', { class: 'spin-label' }));
    this.hudEl = h('div', { class: 'hud' },
      h('div', { class: 'hud-top' }, panel(0),
        h('div', { class: 'hud-mid' }, h('div', { class: 'hud-rules' }), h('div', { class: 'hud-status' }), h('div', { class: 'hud-think' }, h('i'), h('i'), h('i'))),
        panel(1)),
      h('button', { class: 'hud-pause', onClick: () => this.onPause && this.onPause() }, h('span'), h('span')),
      h('div', { class: 'banners' }),
      h('div', { class: 'quip', role: 'status' }),
      power, spin,
      h('div', { class: 'hud-hint' }));
    this.hud.append(this.hudEl);
    const q = (s) => this.hudEl.querySelector(s);
    this.el = { banners: q('.banners'), quip: q('.quip'), status: q('.hud-status'), rules: q('.hud-rules'), hint: q('.hud-hint'),
      pfill: q('.power-fill'), pcue: q('.power-cue'), power, spinDot: q('.spin-dot'), spin, think: q('.hud-think'),
      pp: [q('.pp0'), q('.pp1')] };
    this.labelHud();
    // power bar: drag down, release to shoot
    const track = q('.power-track');
    const setFrom = (e) => {
      const r = track.getBoundingClientRect();
      const vertical = r.height >= r.width;
      const f = vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
      this.aim.power = clamp(f, 0, 1);
    };
    track.addEventListener('pointerdown', (e) => {
      if (this.state !== 'aim' || this.st.turn !== 0) return;
      track.setPointerCapture(e.pointerId);
      this.powerDrag = true; setFrom(e);
    });
    track.addEventListener('pointermove', (e) => { if (this.powerDrag) setFrom(e); });
    const end = () => { if (this.powerDrag) { this.powerDrag = false; if (this.aim.power > 0.03) this.shoot(); } };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', () => { this.powerDrag = false; });
    // spin widget
    const ball = q('.spin-ball');
    const spinFrom = (e) => {
      const r = ball.getBoundingClientRect();
      this.setSpin(((e.clientX - r.left) / r.width - 0.5) * 2, -((e.clientY - r.top) / r.height - 0.5) * 2);
    };
    ball.addEventListener('pointerdown', (e) => { if (this.st.turn !== 0) return; ball.setPointerCapture(e.pointerId); this.spinDrag = true; spinFrom(e); });
    ball.addEventListener('pointermove', (e) => { if (this.spinDrag) spinFrom(e); });
    ball.addEventListener('pointerup', () => { this.spinDrag = false; });
    ball.addEventListener('dblclick', () => this.setSpin(0, 0));
    this.updateSpinWidget();
  }

  /** The fixed texts of the HUD. */
  labelHud() {
    const q = (s) => this.hudEl.querySelector(s);
    q('.pp1 .pp-sub').textContent = t(DIFFICULTIES.find((d) => d.id === this.setup.difficulty)?.name || '');
    q('.power').title = t('Pull down and release to shoot');
    q('.power-label').textContent = t('Power');
    q('.spin').title = t('Where the cue tip hits the cue ball');
    q('.spin-label').textContent = t('Spin');
    q('.hud-pause').setAttribute('aria-label', t('Pause'));
  }

  /** Shows the HUD in the new language. */
  langChanged() {
    if (!this.hudEl) return;
    this.labelHud();
    this.updateHud();
    if (this.el.hint.classList.contains('in')) this.hint();
  }

  updateSpinWidget() {
    if (!this.el || !this.el.spinDot) return;
    this.el.spinDot.style.left = `${50 + this.aim.side * 50}%`;
    this.el.spinDot.style.top = `${50 - this.aim.height * 50}%`;
  }

  updatePower() {
    const pw = this.state === 'rolling' ? 0 : this.aim.power;
    this.el.pfill.style.setProperty('--p', pw.toFixed(3));
    this.el.power.classList.toggle('on', this.st.turn === 0 && this.state === 'aim');
    this.el.spin.classList.toggle('on', this.st.turn === 0 && this.state === 'aim');
  }

  setThinking(on) { if (this.el && this.el.think) this.el.think.classList.toggle('on', on); }

  updateHud() {
    if (!this.hudEl || !this.st) return;
    const st = this.st, r = this.rules, snooker = r.kind === 'snooker';
    this.el.rules.textContent = `${t(r.def.name)} · ${t('Frame {n}', { n: this.frameNo })} · ${t('Race to {n}', { n: this.setup.raceTo })}`;
    const stat = [];
    if (st.isBreak) stat.push(t('Break'));
    const s = r.status(st, st.turn);
    if (s) stat.push(ruleText(s));
    if (st.ballInHand && !st.isBreak) stat.push(t('Ball in hand'));
    if (snooker && st.run > 0) stat.push(t('Break {n}', { n: st.run }));
    if (!snooker && st.run > 1) stat.push(t('Run {n}', { n: st.run }));
    this.el.status.textContent = `${st.turn === 0 ? t('Your shot') : t('{name} to play', { name: this.names[st.turn].split(' ')[0] })}${stat.length ? ' · ' + stat.join(' · ') : ''}`;
    for (let i = 0; i < 2; i++) {
      const pp = this.el.pp[i];
      pp.classList.toggle('active', st.turn === i && !st.over);
      pp.querySelector('.pp-frames').textContent = String(this.frames[i]);
      pp.querySelector('.pp-pts').textContent = snooker ? String(st.scores[i]) : '';
      const sub = pp.querySelector('.pp-sub');
      if (i === 0 && this.player) sub.textContent = `${t('Lv {n}', { n: this.player.level })} · ${t(this.player.title)}`;
      this.fillTray(pp.querySelector('.pp-tray'), i);
    }
  }

  fillTray(el, p) {
    const st = this.st, r = this.rules;
    const style = this.renderer.scene.style;
    const icons = [];
    const ballIcon = (id, dim) => {
      const look = ballLook(r.info[id], style.balls, style.cueBall, style.uk, style.snooker);
      const i = h('span', { class: `tb ${dim ? 'dim' : ''} ${look.stripe ? 'stripe' : ''}` });
      i.style.setProperty('--c', look.base);
      if (look.number) i.textContent = look.number;
      return i;
    };
    const on = new Set(this.balls.filter((b) => b.on).map((b) => b.id));
    if (r.kind === 'snooker') {
      if (st.turn === p && !st.over) {
        const label = st.ballOn === 'colour' ? N_('any colour') : r.info[r.legalTargets(st, this.balls)[0]]?.name || '';
        el.replaceChildren(h('span', { class: 'tray-txt' }, t('On: {ball}', { ball: t(label) })));
      } else el.replaceChildren();
      return;
    }
    if (this.setup.rules === '9ball' || this.setup.rules === '10ball') {
      if (p === st.turn) for (const b of [...on].filter((x) => x !== CUE).sort((a, b) => a - b).slice(0, 6)) icons.push(ballIcon(b, false));
      el.replaceChildren(...icons);
      return;
    }
    const g = st.groups[p];
    if (!g) { el.replaceChildren(h('span', { class: 'tray-txt' }, st.isBreak ? '' : t('Open table'))); return; }
    for (const [idS, info] of Object.entries(r.info)) {
      const id = Number(idS);
      if (info.group === g) icons.push(ballIcon(id, !on.has(id)));
    }
    el.replaceChildren(...icons);
  }

  flashScore(p) {
    if (!this.hudEl) return;
    const el = this.el.pp[p].querySelector('.pp-pts');
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }

  banner(text, kind = 'info', sub = '') {
    if (!this.el || !this.el.banners) return;
    const b = h('div', { class: `banner banner-${kind}` }, h('div', { class: 'banner-text' }, text), sub ? h('div', { class: 'banner-sub' }, sub) : null);
    this.el.banners.append(b);
    while (this.el.banners.children.length > 3) this.el.banners.firstChild.remove();
    requestAnimationFrame(() => b.classList.add('in'));
    setTimeout(() => { b.classList.remove('in'); b.classList.add('out'); setTimeout(() => b.remove(), 500); }, kind === 'big' || kind === 'win' ? 2400 : 1700);
  }

  quip(kind, chance = 0.5) {
    if (!kind || !this.el || !settings.get().quips) return;
    if (this.rng() > chance * (0.5 + this.opp.flair)) return;
    const list = this.opp.quips && this.opp.quips[kind];
    if (!list || !list.length) return;
    const q = this.el.quip;
    q.textContent = t(list[Math.floor(this.rng() * list.length)]);
    q.classList.remove('in'); void q.offsetWidth; q.classList.add('in');
    clearTimeout(this.quipT);
    this.quipT = setTimeout(() => q.classList.remove('in'), 2600);
  }

  hint(text) {
    if (!this.el || !this.el.hint) return;
    if (text === undefined) {
      const touch = matchMedia('(pointer: coarse)').matches;
      if (this.state === 'place') text = touch ? t('Ball in hand: drag the cue ball, lift to place') : t('Ball in hand: move the cue ball and click to place');
      else text = touch ? t('Drag on the table to aim · pull the power bar down and let go to shoot') : t('Move to aim · press, pull back and release to shoot · wheel for fine aim');
    }
    this.el.hint.textContent = text;
    this.el.hint.classList.toggle('in', !!text);
    clearTimeout(this.hintT);
    if (text) this.hintT = setTimeout(() => this.el.hint.classList.remove('in'), 6000);
  }
}

function running(g) { return g.running; }
