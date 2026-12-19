// PoolnSnooker – billiard physics.
//
// Units are metres, seconds and radians. The table's playing surface (the
// cloth inside the cushion noses) spans x = 0..L, y = 0..W.
//
// Every ball has a position, a velocity and a 3-D angular velocity w
// (wx, wy around the horizontal axes, wz around the vertical axis). The
// cloth contact decides between two motion states, which is what makes draw,
// follow and stun shots work without special cases:
//
//   sliding  the contact point slips over the cloth. Kinetic friction
//            (muSlide) decelerates the slip at 7/2·mu·g until the ball rolls.
//   rolling  v and w are locked (v = w × R·k); a small rolling resistance
//            (muRoll) slows the ball.
//
// Side spin (wz) decays on its own (muSpin) and acts at the cushions and,
// a little, between balls (throw). Collisions between balls are impulses
// along the line of centres with restitution, plus a friction impulse that
// "throws" cut shots and transfers a little spin. Cushions are segments
// whose ends are rounded (the pocket jaws); a ball that reaches a pocket's
// capture circle drops.
//
// The integrator sub-steps so no ball moves more than ~R/5 per step. The
// same code drives the game and the computer player's look-ahead
// simulations; it is deterministic for the same inputs.

export const G = 9.81;

/** Table specifications. */
export const TABLES = {
  pool: {
    id: 'pool', kind: 'pool', name: '9 ft pool table',
    L: 2.54, W: 1.27, R: 0.028575,
    cornerMouth: 0.118, sideMouth: 0.134, jaw: 0.055, sideJaw: 0.05,
    cornerCapture: 0.06, sideCapture: 0.05,
    rail: 0.115, cushion: 0.048,
    eBall: 0.95, eCushion: 0.78, eJaw: 0.55,
    muSlide: 0.2, muRoll: 0.011, muSpin: 0.022, muCushion: 0.18, muBall: 0.055,
    maxSpeed: 8.2, breakSpeed: 10.5,
  },
  snooker: {
    id: 'snooker', kind: 'snooker', name: '12 ft snooker table',
    L: 3.569, W: 1.778, R: 0.026225,
    cornerMouth: 0.092, sideMouth: 0.108, jaw: 0.05, sideJaw: 0.045,
    cornerCapture: 0.05, sideCapture: 0.042,
    rail: 0.13, cushion: 0.045,
    eBall: 0.94, eCushion: 0.72, eJaw: 0.5,
    muSlide: 0.2, muRoll: 0.010, muSpin: 0.022, muCushion: 0.18, muBall: 0.05,
    maxSpeed: 7.6, breakSpeed: 8.6,
  },
};

const hyp = Math.hypot;

/**
 * Build the cushion segments and pockets for a table spec.
 * Pockets are numbered 0..5: top-left, top-middle, top-right,
 * bottom-left, bottom-middle, bottom-right (y = 0 is the "top" rail).
 */
export function buildTable(spec) {
  const { L, W } = spec;
  const cc = spec.cornerMouth / Math.SQRT2; // cushion ends this far from each corner
  const sm = spec.sideMouth / 2;
  const j = spec.jaw, sj = spec.sideJaw;
  const segs = [];
  const seg = (ax, ay, bx, by, jaw = false) => segs.push({ ax, ay, bx, by, jaw });

  // long rails, y = 0 (top) and y = W (bottom), split by the side pockets
  for (const [y, out] of [[0, -1], [W, 1]]) {
    seg(cc, y, L / 2 - sm, y);
    seg(L / 2 + sm, y, L - cc, y);
    // corner jaws: from the cushion end, outwards and towards the corner
    seg(cc, y, cc - j * 0.55, y + out * j, true);
    seg(L - cc, y, L - cc + j * 0.55, y + out * j, true);
    // side pocket jaws, converging slightly
    seg(L / 2 - sm, y, L / 2 - sm + sj * 0.22, y + out * sj, true);
    seg(L / 2 + sm, y, L / 2 + sm - sj * 0.22, y + out * sj, true);
  }
  // short rails, x = 0 (left) and x = L (right)
  for (const [x, out] of [[0, -1], [L, 1]]) {
    seg(x, cc, x, W - cc);
    seg(x, cc, x + out * j, cc - j * 0.55, true);
    seg(x, W - cc, x + out * j, W - cc + j * 0.55, true);
  }
  for (const s of segs) {
    const dx = s.bx - s.ax, dy = s.by - s.ay, len = hyp(dx, dy);
    s.dx = dx / len; s.dy = dy / len; s.len = len;
  }

  const co = spec.cornerCapture * 0.35; // capture centre lies a little outside the corner
  const sideOff = spec.sideCapture * 0.62;
  const pockets = [
    { id: 0, kind: 'corner', x: -co, y: -co, r: spec.cornerCapture, mx: cc / 2, my: cc / 2 },
    { id: 1, kind: 'side', x: L / 2, y: -sideOff, r: spec.sideCapture, mx: L / 2, my: 0 },
    { id: 2, kind: 'corner', x: L + co, y: -co, r: spec.cornerCapture, mx: L - cc / 2, my: cc / 2 },
    { id: 3, kind: 'corner', x: -co, y: W + co, r: spec.cornerCapture, mx: cc / 2, my: W - cc / 2 },
    { id: 4, kind: 'side', x: L / 2, y: W + sideOff, r: spec.sideCapture, mx: L / 2, my: W },
    { id: 5, kind: 'corner', x: L + co, y: W + co, r: spec.cornerCapture, mx: L - cc / 2, my: W - cc / 2 },
  ];
  // aim points used by the computer player and the guide: just inside the
  // mouth, on the line into the pocket
  for (const p of pockets) {
    if (p.kind === 'corner') {
      p.ax = p.x + (p.mx - p.x) * 0.25; p.ay = p.y + (p.my - p.y) * 0.25;
      p.nx = Math.sign(L / 2 - p.x) / Math.SQRT2; p.ny = Math.sign(W / 2 - p.y) / Math.SQRT2; // into the table
      p.width = spec.cornerMouth;
    } else {
      p.ax = p.x; p.ay = p.y < 0 ? 0.004 : W - 0.004;
      p.nx = 0; p.ny = p.y < 0 ? 1 : -1;
      p.width = spec.sideMouth;
    }
  }
  return { spec, L, W, R: spec.R, segs, pockets };
}

/** A ball. `id` is unique per rack; everything else is physics state. */
export function makeBall(id, x, y) {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false, rx: 0, ry: 0, rz: 0 };
}

const STOP_V = 0.004; // m/s
const STOP_W = 0.15; // rad/s
const CONTACT_SLOP = 0.001; // m, see substep()

/**
 * The simulation. `table` from buildTable, `balls` from makeBall.
 * Call strike() then step(dt) until !moving(). Events and the shot log
 * describe what happened (first contact, pots, cushions) for the rules.
 */
export class Sim {
  constructor(table, balls, opts = {}) {
    this.t = table;
    this.balls = balls;
    this.trackRotation = opts.trackRotation !== false; // renderer needs the roll angles
    this.events = [];
    this.onEvent = opts.onEvent || null;
    this.time = 0;
    this.resetLog();
  }

  resetLog() {
    this.log = { cue: null, firstContact: null, potted: [], cushionAfterContact: false, cushionBalls: new Set(),
      ballsHit: new Set(), cueCushionsBeforeContact: 0, contacts: [] };
  }

  ball(id) { return this.balls.find((b) => b.id === id); }

  /**
   * Strike ball `id`. angle: direction (radians), speed m/s, side/height:
   * tip offset as a fraction of the radius (-0.6..0.6; + = right / top).
   */
  strike(id, angle, speed, side = 0, height = 0) {
    const b = this.ball(id);
    if (!b) return;
    this.resetLog();
    this.log.cue = id;
    const R = this.t.R;
    // keep the tip inside the miscue limit
    const off = hyp(side, height), lim = 0.62;
    if (off > lim) { side *= lim / off; height *= lim / off; }
    // squirt: the cue ball leaves slightly away from the side spin
    const a = angle - side * 0.022;
    const dx = Math.cos(a), dy = Math.sin(a);
    b.vx = dx * speed; b.vy = dy * speed;
    // a tip hit at height h·R spins the ball at 5·v·h/(2R); h = 0.4 is a natural roll
    const wTop = (5 * speed * height) / (2 * R);
    b.wx = -dy * wTop; b.wy = dx * wTop;
    b.wz = (-5 * speed * side) / (2 * R) * 0.9;
    b.moving = true;
  }

  moving() {
    for (const b of this.balls) if (b.on && b.moving) return true;
    return false;
  }

  maxSpeed() {
    let m = 0;
    for (const b of this.balls) if (b.on && b.moving) m = Math.max(m, hyp(b.vx, b.vy));
    return m;
  }

  /** Advance by dt seconds (any size; sub-steps internally). */
  step(dt) {
    const R = this.t.R;
    const vmax = this.maxSpeed();
    if (vmax === 0 && !this.moving()) return;
    const n = Math.min(400, Math.max(1, Math.ceil((vmax * dt) / (R * 0.2))));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.substep(h);
      if (!this.moving()) break;
    }
  }

  emit(e) {
    e.t = this.time;
    this.events.push(e);
    if (this.onEvent) this.onEvent(e);
  }

  substep(h) {
    const T = this.t, s = T.spec, R = T.R, balls = this.balls;
    this.time += h;
    // 1. cloth friction and integration
    for (const b of balls) {
      if (!b.on || !b.moving) continue;
      this.cloth(b, h, s, R);
      b.x += b.vx * h; b.y += b.vy * h;
      if (this.trackRotation) { b.rx += b.wx * h; b.ry += b.wy * h; b.rz += b.wz * h; }
    }
    // 2. ball-ball collisions. Balls closer than CONTACT_SLOP count as
    // touching when they approach each other, and the pass repeats until no
    // pair approaches: an impact then travels through a cluster of touching
    // balls within one step, as it does in a real rack, instead of
    // chaining one pair per step like a Newton's cradle.
    const n = balls.length, D = 2 * R + CONTACT_SLOP, D2 = D * D;
    for (let it = 0; it < 6; it++) {
      let hit = false;
      for (let i = 0; i < n; i++) {
        const a = balls[i];
        if (!a.on) continue;
        for (let j = i + 1; j < n; j++) {
          const b = balls[j];
          if (!b.on || (!a.moving && !b.moving)) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= D2 || d2 === 0) continue;
          if (this.collide(a, b, dx, dy, Math.sqrt(d2), s, R)) hit = true;
        }
      }
      if (!hit) break;
    }
    // 3. cushions, jaws and pockets
    for (const b of balls) {
      if (!b.on || !b.moving) continue;
      this.cushions(b, s, R);
      this.pockets(b);
    }
  }

  cloth(b, h, s, R) {
    // contact point velocity u = v + w × (−R·k) = (vx − R·wy, vy + R·wx)
    const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
    const u = hyp(ux, uy);
    if (u > 1e-4) {
      // sliding: kinetic friction F = −μmg·û. Δv = −μg·û·h and, with the
      // torque r × F for r = (0,0,−R), Δw = 5μg/(2R)·(−ûy, ûx)·h, so the
      // slip shrinks at 3.5·μg per second.
      if (3.5 * s.muSlide * G * h >= u) {
        b.vx -= ux / 3.5; b.vy -= uy / 3.5; // slip ends within this step
        b.wx = -b.vy / R; b.wy = b.vx / R;
      } else {
        const fx = -ux / u, fy = -uy / u;
        const dv = s.muSlide * G * h, dw = (5 * s.muSlide * G * h) / (2 * R);
        b.vx += fx * dv; b.vy += fy * dv;
        b.wx += fy * dw; b.wy -= fx * dw;
      }
    } else {
      // rolling: resistance slows the ball, the spin follows
      const v = hyp(b.vx, b.vy);
      if (v > 0) {
        const nv = Math.max(0, v - s.muRoll * G * h);
        b.vx *= nv / v; b.vy *= nv / v;
      }
      b.wx = -b.vy / R; b.wy = b.vx / R;
    }
    // side spin decays on its own
    if (b.wz !== 0) {
      const dz = ((5 * s.muSpin * G) / (2 * R)) * h;
      b.wz = Math.abs(b.wz) <= dz ? 0 : b.wz - Math.sign(b.wz) * dz;
    }
    if (hyp(b.vx, b.vy) < STOP_V && hyp(b.wx, b.wy) * R < STOP_V && Math.abs(b.wz) < STOP_W) {
      b.vx = b.vy = b.wx = b.wy = b.wz = 0;
      b.moving = false;
    }
  }

  collide(a, b, dx, dy, d, s, R) {
    const nx = dx / d, ny = dy / d;
    // separate the overlap
    const vrel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    // Overlapping balls are pushed apart. Approaching balls within the
    // contact slop are put exactly into contact, so they pass the impulse on.
    const pen = 2 * R - d;
    if (pen < 0 && vrel <= 0) return false;
    a.x -= nx * pen * 0.5; a.y -= ny * pen * 0.5;
    b.x += nx * pen * 0.5; b.y += ny * pen * 0.5;
    if (vrel <= 0) return false;
    const jn = ((1 + s.eBall) / 2) * vrel;
    a.vx -= jn * nx; a.vy -= jn * ny;
    b.vx += jn * nx; b.vy += jn * ny;
    // friction between the balls: throw and a little spin transfer
    const tx = -ny, ty = nx;
    const slip = (a.vx - b.vx) * tx + (a.vy - b.vy) * ty + R * (a.wz + b.wz);
    let jt = -slip / 7;
    const lim = s.muBall * jn;
    if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
    a.vx += jt * tx; a.vy += jt * ty;
    b.vx -= jt * tx; b.vy -= jt * ty;
    a.wz += (2.5 * jt) / R; b.wz += (2.5 * jt) / R;
    a.moving = b.moving = true;
    const L = this.log;
    if (L.cue !== null) {
      const cueInvolved = a.id === L.cue ? b.id : b.id === L.cue ? a.id : null;
      if (cueInvolved !== null && L.firstContact === null) L.firstContact = cueInvolved;
      if (L.firstContact !== null) { L.ballsHit.add(a.id); L.ballsHit.add(b.id); }
      L.contacts.push([a.id, b.id]);
    }
    if (vrel > 0.03) this.emit({ type: 'ball', a: a.id, b: b.id, speed: vrel, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    return true;
  }

  cushions(b, s, R) {
    for (const g of this.t.segs) {
      // closest point on the segment
      let t = (b.x - g.ax) * g.dx + (b.y - g.ay) * g.dy;
      t = t < 0 ? 0 : t > g.len ? g.len : t;
      const qx = g.ax + g.dx * t, qy = g.ay + g.dy * t;
      const ex = b.x - qx, ey = b.y - qy;
      const d2 = ex * ex + ey * ey;
      if (d2 >= R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = ex / d, ny = ey / d;
      b.x += nx * (R - d); b.y += ny * (R - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) continue;
      const e = g.jaw ? s.eJaw : s.eCushion;
      // normal: bounce with restitution
      b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
      // tangential friction against the rubber: side spin bends the rebound
      const tx = -ny, ty = nx;
      const vt = b.vx * tx + b.vy * ty;
      const slip = vt - R * b.wz;
      let dvt = -slip / 3.5;
      const lim = s.muCushion * (1 + e) * -vn;
      if (dvt > lim) dvt = lim; else if (dvt < -lim) dvt = -lim;
      b.vx += dvt * tx; b.vy += dvt * ty;
      b.wz -= (2.5 * dvt) / R;
      // the cushion nose sits above the centre: it kills most of the roll
      // into the cushion and a little of the rest
      const wn = b.wx * -ny + b.wy * nx; // spin component that rolls the ball towards the cushion
      b.wx -= -ny * wn * 0.8; b.wy -= nx * wn * 0.8;
      const L = this.log;
      if (L.cue !== null) {
        if (L.firstContact !== null) { L.cushionAfterContact = true; L.cushionBalls.add(b.id); }
        else if (b.id === L.cue) L.cueCushionsBeforeContact++;
      }
      this.emit({ type: g.jaw ? 'jaw' : 'cushion', a: b.id, speed: -vn, x: b.x, y: b.y });
    }
  }

  pockets(b) {
    const T = this.t;
    for (const p of T.pockets) {
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) return this.pot(b, p);
    }
    // safety net: a ball outside the cushions anywhere is potted in the nearest pocket
    const m = T.R * 2.5;
    if (b.x < -m || b.y < -m || b.x > T.L + m || b.y > T.W + m) {
      let best = T.pockets[0], bd = Infinity;
      for (const p of T.pockets) { const d = hyp(b.x - p.x, b.y - p.y); if (d < bd) { bd = d; best = p; } }
      this.pot(b, best);
    }
  }

  pot(b, p) {
    const speed = hyp(b.vx, b.vy);
    b.on = false; b.moving = false;
    b.potVx = b.vx; b.potVy = b.vy;
    b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    this.log.potted.push({ id: b.id, pocket: p.id });
    this.emit({ type: 'pot', a: b.id, pocket: p.id, speed, x: b.x, y: b.y, px: p.x, py: p.y });
  }

  /**
   * Run until everything stops or maxTime passes (used by the AI).
   * Returns the shot log.
   */
  run(maxTime = 20, dt = 1 / 120) {
    let t = 0;
    while (this.moving() && t < maxTime) { this.step(dt); t += dt; }
    if (t >= maxTime) for (const b of this.balls) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; b.moving = false; }
    return this.log;
  }
}

/** Deep copy of ball states (positions only matter for a resting table). */
export function cloneBalls(balls) {
  return balls.map((b) => ({ ...b }));
}

/** True when a ball of radius R can be placed at (x, y) without overlapping. */
export function canPlace(table, balls, x, y, ignoreId = null) {
  const R = table.R;
  if (x < R || y < R || x > table.L - R || y > table.W - R) return false;
  for (const b of balls) {
    if (!b.on || b.id === ignoreId) continue;
    if (hyp(b.x - x, b.y - y) < 2 * R + 1e-4) return false;
  }
  return true;
}

/** Distance from point (px,py) to segment (ax,ay)-(bx,by). */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hyp(px - (ax + dx * t), py - (ay + dy * t));
}

/**
 * Cast the cue ball from (x,y) along angle and find what it hits first:
 * a ball (with the ghost-ball position) or a cushion. Used by the aiming
 * guide.
 */
export function castCueBall(table, balls, cueId, x, y, angle) {
  const R = table.R, dx = Math.cos(angle), dy = Math.sin(angle);
  let best = Infinity, hit = null;
  for (const b of balls) {
    if (!b.on || b.id === cueId) continue;
    // solve |p + t·d − c| = 2R
    const ox = x - b.x, oy = y - b.y;
    const bq = ox * dx + oy * dy, c = ox * ox + oy * oy - 4 * R * R;
    const disc = bq * bq - c;
    if (disc < 0) continue;
    const t = -bq - Math.sqrt(disc);
    if (t > 1e-6 && t < best) { best = t; hit = b; }
  }
  // cushions (as lines at distance R from the noses)
  let wall = Infinity;
  if (dx > 0) wall = Math.min(wall, (table.L - R - x) / dx); else if (dx < 0) wall = Math.min(wall, (R - x) / dx);
  if (dy > 0) wall = Math.min(wall, (table.W - R - y) / dy); else if (dy < 0) wall = Math.min(wall, (R - y) / dy);
  if (hit && best <= wall) {
    const gx = x + dx * best, gy = y + dy * best;
    const nx = (hit.x - gx) / (2 * R), ny = (hit.y - gy) / (2 * R);
    return { kind: 'ball', ball: hit, t: best, gx, gy, nx, ny };
  }
  return { kind: 'cushion', t: wall, gx: x + dx * wall, gy: y + dy * wall };
}
