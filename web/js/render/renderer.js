// PoolnSnooker – the renderer.
//
// One full-screen canvas. Layers, back to front:
//   room (cached) → room animation → table (cached) → ball shadows →
//   aiming guide → sinking balls → balls → players and cue → effects.
// The table is shown landscape on wide screens and turned 90° on tall
// ones (phones held upright). World coordinates are table metres with
// (0,0) at the top-left of the playing surface; view() converts.

import { TAU, makeCanvas, rgba, hexToRgb, glowSprite, glow, rng, rand } from './kit.js';
import { paintTable } from './table.js';
import { BallPainter, ballLook, rotAxis, matMul } from './balls.js';
import { paintRoom, animateRoom } from './rooms.js';
import { drawCue, drawFigure, aimPose } from './people.js';
import { castCueBall } from '../physics.js';

const QUALITY_DPR = { low: 1, medium: 1.5, high: 2, ultra: 3 };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.painter = new BallPainter();
    this.orient = new Map(); // ball id -> { M, rx, ry, rz, v }
    this.sinking = [];
    this.particles = [];
    this.popups = [];
    this.rings = [];
    this.quality = 'high';
    this.insets = { top: 64, bottom: 28, left: 12, right: 12 };
    this.scene = null;
    this.dirty = true;
  }

  /** scene: { T, rules, venue, style: {cloth, wood, pockets, light, balls, cueBall, cue, uk, snooker}, players: [figure, figure] } */
  setScene(scene) {
    this.scene = scene;
    this.painter.setCloth(scene.style.cloth);
    this.orient.clear();
    this.sinking = [];
    this.particles = [];
    this.popups = [];
    this.looks = new Map();
    this.dirty = true;
  }

  setQuality(q) { this.quality = q; this.dirty = true; }
  setInsets(i) { this.insets = { ...this.insets, ...i }; this.dirty = true; }
  invalidate() { this.dirty = true; }

  /* --------------------------------------------------------- layout */

  layout() {
    const c = this.canvas;
    const W = this.fixed ? this.fixed.W : c.clientWidth || window.innerWidth, H = this.fixed ? this.fixed.H : c.clientHeight || window.innerHeight;
    const dpr = this.fixed ? this.fixed.dpr || 1 : Math.min(window.devicePixelRatio || 1, QUALITY_DPR[this.quality] || 2);
    if (!this.dirty && W === this.W && H === this.H && dpr === this.dpr) return;
    this.W = W; this.H = H; this.dpr = dpr;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    if (!this.scene) return;
    const T = this.scene.T, sp = T.spec;
    const e = sp.rail + sp.cushion;
    const oL = T.L + 2 * e, oW = T.W + 2 * e;
    const ins = this.insets;
    const aw = W - ins.left - ins.right, ah = H - ins.top - ins.bottom;
    // landscape vs turned: pick whichever shows the table bigger
    // leave room around the table for the players and the venue (less on small screens)
    const z = this.zoom || (Math.min(W, H) < 560 ? 0.96 : 0.8);
    const sLand = Math.min(aw / (oL * 1.06), ah / (oW * 1.1)) * z;
    const sPort = Math.min(aw / (oW * 1.1), ah / (oL * 1.06)) * z;
    this.portrait = sPort > sLand * 1.12;
    this.s = this.portrait ? sPort : sLand;
    this.cx = ins.left + aw / 2;
    this.cy = ins.top + ah / 2;
    const hx = (this.portrait ? oW : oL) / 2, hy = (this.portrait ? oL : oW) / 2;
    // the floor is further from the (overhead) camera than the table, so the
    // room is drawn smaller: that also shows more of the venue around it
    const fs = 0.56;
    this.k = { W, H, dpr, s: this.s * fs, cx: this.cx, cy: this.cy, hx: hx / fs, hy: hy / fs };
    this.roomCanvas = paintRoom(this.scene.venue, this.k);
    this.tableImg = paintTable(T, this.scene.style, this.s * dpr);
    this.painter.reset();
    for (const o of this.orient.values()) o.v++;
    this.dirty = false;
  }

  /** World (table metres) → CSS pixels. */
  toScreen(x, y) {
    const T = this.scene.T;
    const dx = x - T.L / 2, dy = y - T.W / 2;
    return this.portrait ? [this.cx - dy * this.s, this.cy + dx * this.s] : [this.cx + dx * this.s, this.cy + dy * this.s];
  }

  /** CSS pixels → world. */
  toWorld(px, py) {
    const T = this.scene.T;
    const u = (px - this.cx) / this.s, v = (py - this.cy) / this.s;
    return this.portrait ? [T.L / 2 + v, T.W / 2 - u] : [T.L / 2 + u, T.W / 2 + v];
  }

  /** Screen direction → world angle (and back). */
  worldAngle(screenAngle) { return this.portrait ? screenAngle - Math.PI / 2 : screenAngle; }
  screenAngle(worldAngle) { return this.portrait ? worldAngle + Math.PI / 2 : worldAngle; }

  /** Set the canvas transform so drawing is in world metres. */
  worldTransform(g) {
    const T = this.scene.T, s = this.s * this.dpr;
    if (this.portrait) {
      // x' = cx − (y − W/2)·s, y' = cy + (x − L/2)·s
      g.setTransform(0, s, -s, 0, (this.cx + (T.W / 2) * this.s) * this.dpr, (this.cy - (T.L / 2) * this.s) * this.dpr);
    } else {
      g.setTransform(s, 0, 0, s, (this.cx - (T.L / 2) * this.s) * this.dpr, (this.cy - (T.W / 2) * this.s) * this.dpr);
    }
  }

  /* --------------------------------------------------------- balls */

  look(id) {
    let l = this.looks.get(id);
    if (l) return l;
    const st = this.scene.style;
    l = ballLook(this.scene.rules.info[id], st.balls, st.cueBall, st.uk, st.snooker);
    this.looks.set(id, l);
    return l;
  }

  /** Follow the balls' rotation (physics angles) into orientation matrices. */
  syncBalls(balls) {
    for (const b of balls) {
      let o = this.orient.get(b.id);
      if (!o) {
        const r = rand(rng(b.id * 7919 + 13));
        // number towards the viewer, turned a little at random
        let M = rotAxis(0, 1, 0, Math.PI / 2 + r.f(-0.35, 0.35));
        M = matMul(rotAxis(0, 0, 1, r.f(0, TAU)), M);
        M = matMul(rotAxis(1, 0, 0, r.f(-0.3, 0.3)), M);
        o = { M, rx: b.rx, ry: b.ry, rz: b.rz, v: 0 };
        this.orient.set(b.id, o);
        continue;
      }
      const dx = b.rx - o.rx, dy = b.ry - o.ry, dz = b.rz - o.rz;
      const ang = Math.hypot(dx, dy, dz);
      if (ang < 0.03) continue;
      // physics is a mirror of the screen frame in z
      let ax = -dx / ang, ay = -dy / ang;
      const az = dz / ang;
      if (this.portrait) { const t = ax; ax = -ay; ay = t; }
      o.M = matMul(rotAxis(ax, ay, az, ang), o.M);
      o.rx = b.rx; o.ry = b.ry; o.rz = b.rz;
      o.v++;
    }
  }

  /** A ball was potted: let it sink into the pocket. */
  potted(ball, pocket) {
    this.sinking.push({ id: ball.id, x: ball.x, y: ball.y, px: pocket.x, py: pocket.y, t: 0 });
    this.rings.push({ x: pocket.x, y: pocket.y, t: 0, color: '#fff4c0' });
  }

  /** Chalk puff when the cue strikes. */
  strike(x, y, angle, power) {
    const r = Math.random;
    for (let i = 0; i < 14 + power * 20; i++) {
      const a = angle + Math.PI + (r() - 0.5) * 1.6, v = 0.05 + r() * 0.25 * (0.4 + power);
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + r() * 0.5, t: 0, size: 0.004 + r() * 0.006, color: '#5aa8ff' });
    }
  }

  /** Small sparkle where two balls hit hard. */
  clack(x, y, speed) {
    if (speed < 1.2) return;
    this.rings.push({ x, y, t: 0, color: '#ffffff', small: true, a: Math.min(1, speed / 6) });
  }

  /** Floating text above a spot on the table. */
  popup(x, y, text, color = '#ffe28a', big = false) {
    this.popups.push({ x, y, text, color, t: 0, big });
  }

  /* --------------------------------------------------------- draw */

  /**
   * view: { t, dt, balls, aim: { angle, power, pull, side, height, show, guide }, place: {x,y,ok} | null,
   *   zone: 'kitchen'|'D'|null, shooter: 0|1, figures: [{f, pose}], highlight: [ids], showPlayers }
   */
  draw(view) {
    this.layout();
    if (!this.scene) return;
    const g = this.g, dpr = this.dpr, T = this.scene.T, R = T.R;
    const t = view.t;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(this.roomCanvas, 0, 0);
    if (this.quality !== 'low' && !view.reduceMotion) animateRoom(this.scene.venue, g, this.k, t);

    // table
    this.worldTransform(g);
    const ti = this.tableImg;
    const s = this.s * dpr;
    g.save();
    g.scale(1 / s, 1 / s);
    g.drawImage(ti.canvas, -ti.ox, -ti.oy);
    g.restore();

    // a soft lamp breathing over the cloth
    if (view.zone) this.drawZone(g, view.zone);

    this.syncBalls(view.balls);

    // shadows
    const lampX = T.L / 2, lampY = T.W / 2;
    g.fillStyle = 'rgba(0,0,0,0.38)';
    for (const b of view.balls) {
      if (!b.on) continue;
      const ox = (b.x - lampX) * 0.012 + R * 0.12, oy = (b.y - lampY) * 0.018 + R * 0.2;
      g.save();
      g.translate(b.x + ox, b.y + oy);
      g.scale(1.05, 0.95);
      g.fillStyle = shadowGrad(g, R);
      g.beginPath(); g.arc(0, 0, R * 1.25, 0, TAU); g.fill();
      g.restore();
    }

    // guide
    if (view.aim && view.aim.show && view.aim.guide) this.drawGuide(g, view);

    // sinking balls
    this.sinking = this.sinking.filter((sk) => sk.t < 0.45);
    for (const sk of this.sinking) {
      sk.t += view.dt;
      const k = Math.min(1, sk.t / 0.45);
      const x = sk.x + (sk.px - sk.x) * Math.min(1, k * 1.6), y = sk.y + (sk.py - sk.y) * Math.min(1, k * 1.6);
      const sc = 1 - k * 0.45;
      this.drawBall(g, sk.id, x, y, sc, 1 - k * k, k * 0.8);
    }

    // balls
    for (const b of view.balls) if (b.on) this.drawBall(g, b.id, b.x, b.y, 1, 1, 0);
    if (view.highlight) {
      const p = 0.5 + 0.5 * Math.sin(t * 5);
      for (const id of view.highlight) {
        const b = view.balls.find((q) => q.id === id && q.on);
        if (!b) continue;
        g.strokeStyle = rgba([255, 240, 160], 0.35 + 0.4 * p);
        g.lineWidth = 0.004;
        g.beginPath(); g.arc(b.x, b.y, R * (1.35 + 0.15 * p), 0, TAU); g.stroke();
      }
    }

    // ball in hand marker
    if (view.place) {
      const { x, y, ok } = view.place;
      const p = 0.5 + 0.5 * Math.sin(t * 6);
      g.strokeStyle = ok ? rgba([140, 255, 170], 0.5 + 0.4 * p) : rgba([255, 90, 90], 0.8);
      g.lineWidth = 0.005;
      g.setLineDash([0.012, 0.01]);
      g.beginPath(); g.arc(x, y, R * 1.7, t % TAU, t % TAU + TAU); g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.font = '0.035px Inter, sans-serif';
    }

    // players and cue
    if (view.figures) {
      for (const fg of view.figures) {
        if (!fg) continue;
        if (view.showPlayers !== false) drawFigure(g, fg.f, fg.pose, fg.alpha ?? 1);
        else if (fg.pose.mode === 'aim' && fg.pose.cue) drawCue(g, fg.pose.cue.tx, fg.pose.cue.ty, fg.pose.cue.angle, fg.pose.cue.style, 1.47, fg.alpha ?? 1, true);
      }
    }
    if (view.cue && view.showPlayers === false) {
      const c = view.cue;
      drawCue(g, c.tx, c.ty, c.angle, c.style, 1.47, c.alpha ?? 1, true);
    }

    this.drawFx(g, view);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
  }

  drawBall(g, id, x, y, scale, alpha, dark) {
    const T = this.scene.T, R = T.R;
    const o = this.orient.get(id);
    const D = 2 * R * this.s * this.dpr;
    if (!o) return;
    const spr = this.painter.sprite(id, this.look(id), D, o.M, o.v);
    const s = this.s * this.dpr;
    g.save();
    g.translate(x, y);
    // undo the table rotation so lighting stays screen-relative
    if (this.portrait) g.rotate(-Math.PI / 2);
    g.globalAlpha = alpha;
    const w = (spr.width / s) * scale;
    g.drawImage(spr, -w / 2, -w / 2, w, w);
    if (dark > 0) {
      g.fillStyle = `rgba(0,0,0,${dark})`;
      g.beginPath(); g.arc(0, 0, R * scale, 0, TAU); g.fill();
    }
    g.restore();
  }

  drawZone(g, zone) {
    const T = this.scene.T;
    g.save();
    g.fillStyle = 'rgba(255,255,220,0.06)';
    g.strokeStyle = 'rgba(255,255,220,0.35)';
    g.lineWidth = 0.004;
    g.setLineDash([0.02, 0.015]);
    if (zone === 'kitchen') {
      g.fillRect(0, 0, T.L / 4, T.W);
      g.strokeRect(0, 0, T.L / 4, T.W);
    } else if (zone === 'D') {
      const k = T.L / 3.569;
      const bx = 0.737 * k, r = 0.292 * k;
      g.beginPath(); g.moveTo(bx, T.W / 2 - r); g.arc(bx, T.W / 2, r, -Math.PI / 2, Math.PI / 2, true); g.closePath();
      g.fill(); g.stroke();
    }
    g.restore();
  }

  drawGuide(g, view) {
    const T = this.scene.T, R = T.R, aim = view.aim, gd = aim.guide;
    const cue = view.balls.find((b) => b.id === 0 && b.on);
    if (!cue) return;
    const hit = castCueBall(T, view.balls, 0, cue.x, cue.y, aim.angle);
    const maxLen = Math.hypot(T.L, T.W) * gd.length;
    const len = Math.min(hit.t, maxLen);
    const dx = Math.cos(aim.angle), dy = Math.sin(aim.angle);
    g.save();
    g.lineCap = 'round';
    const lineCol = view.guideColor || '#ffffff';
    const rgb = hexToRgb(lineCol);
    g.strokeStyle = rgba(rgb, 0.55);
    g.lineWidth = 0.0035;
    g.setLineDash([0.018, 0.012]);
    g.beginPath(); g.moveTo(cue.x + dx * R, cue.y + dy * R); g.lineTo(cue.x + dx * len, cue.y + dy * len); g.stroke();
    g.setLineDash([]);
    if (len < hit.t - 1e-6) { g.restore(); return; }
    if (gd.ghost) {
      g.strokeStyle = rgba(rgb, 0.75);
      g.lineWidth = 0.003;
      g.beginPath(); g.arc(hit.gx, hit.gy, R, 0, TAU); g.stroke();
      g.fillStyle = rgba(rgb, 0.1);
      g.fill();
    }
    if (hit.kind === 'ball') {
      const legal = !view.legal || view.legal.includes(hit.ball.id);
      if (!legal) {
        g.strokeStyle = 'rgba(255,80,80,0.9)'; g.lineWidth = 0.005;
        const c = R * 0.6;
        g.beginPath(); g.moveTo(hit.gx - c, hit.gy - c); g.lineTo(hit.gx + c, hit.gy + c); g.moveTo(hit.gx + c, hit.gy - c); g.lineTo(hit.gx - c, hit.gy + c); g.stroke();
      }
      if (gd.objectPath > 0) {
        const ol = gd.objectPath * 0.9;
        const gr = g.createLinearGradient(hit.ball.x, hit.ball.y, hit.ball.x + hit.nx * ol, hit.ball.y + hit.ny * ol);
        gr.addColorStop(0, rgba(rgb, 0.7)); gr.addColorStop(1, rgba(rgb, 0));
        g.strokeStyle = gr; g.lineWidth = 0.004;
        g.beginPath(); g.moveTo(hit.ball.x, hit.ball.y); g.lineTo(hit.ball.x + hit.nx * ol, hit.ball.y + hit.ny * ol); g.stroke();
      }
      if (gd.cuePath > 0) {
        // the tangent line, bent forwards by follow or back by draw
        const cut = dx * hit.nx + dy * hit.ny; // cos of the cut angle
        let tx = dx - hit.nx * cut, ty = dy - hit.ny * cut;
        const tl = Math.hypot(tx, ty);
        const h = aim.height || 0;
        if (tl > 1e-3) { tx /= tl; ty /= tl; } else { tx = 0; ty = 0; }
        const fw = h * 1.4 * cut; // follow (+) or draw (−) pushes the path along the shot line
        let px = tx * (1 - Math.abs(fw) * 0.5) + dx * fw, py = ty * (1 - Math.abs(fw) * 0.5) + dy * fw;
        const pl = Math.hypot(px, py) || 1; px /= pl; py /= pl;
        const cl = gd.cuePath * 0.8;
        const gr = g.createLinearGradient(hit.gx, hit.gy, hit.gx + px * cl, hit.gy + py * cl);
        gr.addColorStop(0, rgba([170, 220, 255], 0.6)); gr.addColorStop(1, rgba([170, 220, 255], 0));
        g.strokeStyle = gr; g.lineWidth = 0.003;
        g.setLineDash([0.01, 0.008]);
        g.beginPath(); g.moveTo(hit.gx, hit.gy); g.lineTo(hit.gx + px * cl, hit.gy + py * cl); g.stroke();
        g.setLineDash([]);
      }
    } else if (gd.bounce) {
      // reflect off the cushion
      let rx = dx, ry = dy;
      if (hit.gx <= R + 1e-3 || hit.gx >= T.L - R - 1e-3) rx = -rx; else ry = -ry;
      const bl = 0.5;
      g.strokeStyle = rgba(rgb, 0.3); g.lineWidth = 0.003; g.setLineDash([0.012, 0.012]);
      g.beginPath(); g.moveTo(hit.gx, hit.gy); g.lineTo(hit.gx + rx * bl, hit.gy + ry * bl); g.stroke();
      g.setLineDash([]);
    }
    g.restore();
  }

  drawFx(g, view) {
    const dt = view.dt;
    // rings
    this.rings = this.rings.filter((r) => r.t < (r.small ? 0.25 : 0.7));
    for (const r of this.rings) {
      r.t += dt;
      const k = r.t / (r.small ? 0.25 : 0.7);
      const rad = (r.small ? 0.02 : 0.05) + k * (r.small ? 0.04 : 0.12);
      g.strokeStyle = rgba(hexToRgb(r.color), (1 - k) * (r.a ?? 0.8));
      g.lineWidth = r.small ? 0.003 : 0.006 * (1 - k) + 0.001;
      g.beginPath(); g.arc(r.x, r.y, rad, 0, TAU); g.stroke();
      if (!r.small) glow(g, glowSprite(r.color, 0.25), r.x, r.y, 0.1 * (1 - k) + 0.02, 0.5 * (1 - k));
    }
    g.globalAlpha = 1;
    // chalk dust
    this.particles = this.particles.filter((p) => p.t < p.life);
    for (const p of this.particles) {
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.92; p.vy *= 0.92;
      const k = p.t / p.life;
      g.fillStyle = rgba(hexToRgb(p.color), 0.55 * (1 - k));
      g.beginPath(); g.arc(p.x, p.y, p.size * (1 + k * 2), 0, TAU); g.fill();
    }
    // popups in screen space
    this.popups = this.popups.filter((p) => p.t < 1.6);
    if (this.popups.length) {
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      for (const p of this.popups) {
        p.t += dt;
        const [sx, sy] = this.toScreen(p.x, p.y);
        const k = p.t / 1.6;
        const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
        const size = Math.max(14, this.s * (p.big ? 0.09 : 0.06)) * (1 + (1 - Math.min(1, p.t * 6)) * 0.4);
        g.globalAlpha = a;
        g.font = `800 ${size.toFixed(0)}px Inter, system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = Math.max(3, size * 0.14);
        g.strokeStyle = 'rgba(0,0,0,0.7)';
        g.strokeText(p.text, sx, sy - k * size * 1.6);
        g.fillStyle = p.color;
        g.fillText(p.text, sx, sy - k * size * 1.6);
      }
      g.globalAlpha = 1;
    }
  }

  /** Where the idle (waiting) player stands: by the side rail, away from the cue ball. */
  idleSpot(balls, avoidX) {
    const T = this.scene.T, e = T.spec.rail + T.spec.cushion;
    const foot = avoidX < T.L / 2;
    return { x: foot ? T.L + e + 0.2 : -e - 0.2, y: T.W * 0.62, face: foot ? Math.PI : 0, mode: 'idle' };
  }

  aimPose(cx, cy, angle, pull) { return aimPose(cx, cy, angle, this.scene.T.R, pull); }
}

let shadowCache = null, shadowR = 0;
function shadowGrad(g, R) {
  if (shadowCache && shadowR === R) return shadowCache;
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 1.25);
  gr.addColorStop(0, 'rgba(0,0,0,0.5)');
  gr.addColorStop(0.6, 'rgba(0,0,0,0.32)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  shadowCache = gr; shadowR = R;
  return gr;
}
