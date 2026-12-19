// PoolnSnooker – the rooms around the table, seen from above.
//
// Each venue paints a static layer once per size (floor, rugs, furniture,
// patrons, walls, lighting) and draws a few animated things every frame
// (flames, neon, water, smoke, twinkling lights). Positions are in metres
// from the table's centre in screen orientation (x right, y down), so the
// same room works around a landscape or a rotated (portrait) table, and a
// wider screen simply shows more of it.

import { TAU, rng, rand, makeCanvas, lgrad, rgrad, rgba, hexToRgb, mix, shade, glowSprite, glow, cloudCanvas, grain, roundRect } from './kit.js';
import { drawFigure } from './people.js';

/* ------------------------------------------------------------- helpers */

function ctxFor(k) {
  // metres -> pixels around the table centre
  const P = (x, y) => [k.cx + x * k.s, k.cy + y * k.s];
  return { P, s: k.s, hx: k.hx, hy: k.hy };
}

/** Apply the room transform: subsequent drawing is in metres from the table centre. */
function metres(g, k) {
  g.setTransform(k.s * k.dpr, 0, 0, k.s * k.dpr, k.cx * k.dpr, k.cy * k.dpr);
}

/** Visible area in metres. */
function view(k) {
  return { x0: -k.cx / k.s, y0: -k.cy / k.s, x1: (k.W - k.cx) / k.s, y1: (k.H - k.cy) / k.s };
}

function planks(g, k, { base, dark, light, w = 0.16, len = 1.8, vertical = false, gap = '#00000055', seed = 3 }) {
  const v = view(k), r = rand(rng(seed));
  const [a0, a1, b0, b1] = vertical ? [v.y0, v.y1, v.x0, v.x1] : [v.x0, v.x1, v.y0, v.y1];
  for (let b = Math.floor(b0 / w) * w; b < b1; b += w) {
    let a = a0 - r.f(0, len);
    while (a < a1) {
      const l = len * r.f(0.5, 1.2);
      const c = mix(base, r.chance(0.5) ? dark : light, r.f(0, 0.35));
      g.fillStyle = vertical ? lgrad(g, b, 0, b + w, 0, [[0, shade(c, 0.05)], [1, shade(c, -0.08)]]) : lgrad(g, 0, b, 0, b + w, [[0, shade(c, 0.05)], [1, shade(c, -0.08)]]);
      if (vertical) g.fillRect(b, a, w, l); else g.fillRect(a, b, l, w);
      // grain
      g.strokeStyle = rgba(hexToRgb(dark), 0.18);
      g.lineWidth = 0.003;
      for (let i = 0; i < 4; i++) {
        const o = r.f(0.1, 0.9) * w;
        g.beginPath();
        if (vertical) { g.moveTo(b + o, a); g.bezierCurveTo(b + o + r.f(-0.01, 0.01), a + l / 3, b + o + r.f(-0.01, 0.01), a + l * 0.66, b + o, a + l); }
        else { g.moveTo(a, b + o); g.bezierCurveTo(a + l / 3, b + o + r.f(-0.01, 0.01), a + l * 0.66, b + o + r.f(-0.01, 0.01), a + l, b + o); }
        g.stroke();
      }
      g.fillStyle = gap;
      if (vertical) { g.fillRect(b, a, 0.004, l); g.fillRect(b, a, w, 0.004); } else { g.fillRect(a, b, l, 0.004); g.fillRect(a, b, 0.004, w); }
      a += l;
    }
  }
}

function tiles(g, k, { c1, c2, size = 0.3, grout = '#00000040', gloss = 0.12, seed = 5, marble = false }) {
  const v = view(k), r = rand(rng(seed));
  for (let y = Math.floor(v.y0 / size) * size; y < v.y1; y += size) {
    for (let x = Math.floor(v.x0 / size) * size; x < v.x1; x += size) {
      const alt = (Math.round(x / size) + Math.round(y / size)) % 2 === 0;
      const c = alt ? c1 : c2;
      g.fillStyle = lgrad(g, x, y, x + size, y + size, [[0, shade(c, 0.05 + r.f(-0.03, 0.03))], [1, shade(c, -0.06)]]);
      g.fillRect(x, y, size, size);
      if (marble) {
        g.strokeStyle = rgba(hexToRgb(shade(c, -0.25)), 0.35);
        g.lineWidth = 0.004;
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          let px = x + r.f(0, size), py = y;
          g.moveTo(px, py);
          for (let j = 0; j < 6; j++) { px += r.f(-0.05, 0.05); py += size / 6; g.lineTo(px, py); }
          g.stroke();
        }
      }
      g.fillStyle = grout;
      g.fillRect(x, y, size, 0.006);
      g.fillRect(x, y, 0.006, size);
    }
  }
  if (gloss) {
    g.fillStyle = lgrad(g, v.x0, v.y0, v.x1, v.y1, [[0, `rgba(255,255,255,${gloss})`], [0.5, 'rgba(255,255,255,0)'], [1, `rgba(255,255,255,${gloss * 0.5})`]]);
    g.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  }
}

function fillView(g, k, style) {
  const v = view(k);
  g.fillStyle = style;
  g.fillRect(v.x0 - 1, v.y0 - 1, v.x1 - v.x0 + 2, v.y1 - v.y0 + 2);
}

function noiseOver(g, k, alpha, color = '#000000', seed = 11) {
  const v = view(k);
  const c = cloudCanvas(256, 256, rng(seed), { octaves: 5, base: 3, color });
  g.save();
  g.globalAlpha = alpha;
  g.drawImage(c, v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  g.restore();
}

/** A rug centred on the table: rx, ry half sizes. */
function rug(g, rx, ry, { base, border, pattern, accent, round = false, fringe = '#e8dcc0' }) {
  g.save();
  // fringe
  if (!round) {
    g.strokeStyle = fringe;
    g.lineWidth = 0.006;
    for (let y = -ry; y <= ry; y += 0.025) { g.beginPath(); g.moveTo(-rx - 0.05, y); g.lineTo(-rx, y); g.moveTo(rx, y); g.lineTo(rx + 0.05, y); g.stroke(); }
  }
  g.beginPath();
  if (round) g.ellipse(0, 0, rx, ry, 0, 0, TAU); else g.rect(-rx, -ry, 2 * rx, 2 * ry);
  g.fillStyle = border;
  g.fill();
  g.clip();
  const b = 0.12;
  g.fillStyle = base;
  if (round) { g.beginPath(); g.ellipse(0, 0, rx - b, ry - b, 0, 0, TAU); g.fill(); } else g.fillRect(-rx + b, -ry + b, 2 * (rx - b), 2 * (ry - b));
  // pattern: diamonds / medallion
  g.strokeStyle = accent;
  g.lineWidth = 0.012;
  if (pattern === 'diamond') {
    for (let x = -rx; x < rx; x += 0.3) for (let y = -ry; y < ry; y += 0.3) {
      g.beginPath(); g.moveTo(x + 0.15, y); g.lineTo(x + 0.3, y + 0.15); g.lineTo(x + 0.15, y + 0.3); g.lineTo(x, y + 0.15); g.closePath(); g.stroke();
    }
  } else if (pattern === 'medallion') {
    for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, 0, rx * (0.3 + i * 0.15), ry * (0.3 + i * 0.15), 0, 0, TAU); g.stroke(); }
  }
  // inner border line
  g.strokeStyle = accent;
  g.lineWidth = 0.02;
  if (round) { g.beginPath(); g.ellipse(0, 0, rx - b * 0.5, ry - b * 0.5, 0, 0, TAU); g.stroke(); } else g.strokeRect(-rx + b * 0.5, -ry + b * 0.5, 2 * rx - b, 2 * ry - b);
  g.restore();
}

function shadowBlob(g, x, y, rx, ry, a = 0.35, ang = 0) {
  g.save();
  g.translate(x + 0.04, y + 0.06);
  g.rotate(ang);
  g.scale(rx / ry, 1);
  g.fillStyle = rgrad(g, 0, 0, 0, ry * 1.2, [[0, `rgba(0,0,0,${a})`], [0.7, `rgba(0,0,0,${a * 0.5})`], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(-ry * 1.2, -ry * 1.2, ry * 2.4, ry * 2.4);
  g.restore();
}

function roundTable(g, x, y, r, wood, items = [], seed = 1) {
  shadowBlob(g, x, y, r * 1.1, r * 1.1, 0.45);
  g.fillStyle = rgrad(g, x - r * 0.3, y - r * 0.4, r * 0.1, r * 1.1, [[0, shade(wood, 0.25)], [0.7, wood], [1, shade(wood, -0.4)]]);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = shade(wood, -0.35); g.lineWidth = 0.01; g.stroke();
  const r2 = rand(rng(seed));
  for (const it of items) {
    const a = r2.f(0, TAU), d = r2.f(0.2, 0.65) * r;
    const ix = x + Math.cos(a) * d, iy = y + Math.sin(a) * d;
    drawItem(g, it, ix, iy, r2);
  }
}

function drawItem(g, it, x, y, r) {
  if (it === 'pint' || it === 'beer') {
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(x + 0.01, y + 0.015, 0.042, 0, TAU); g.fill();
    g.fillStyle = it === 'pint' ? '#3a1d0c' : '#e0a030';
    g.beginPath(); g.arc(x, y, 0.04, 0, TAU); g.fill();
    g.fillStyle = '#f2ead6'; g.beginPath(); g.arc(x, y, 0.032, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 0.004; g.beginPath(); g.arc(x, y, 0.04, 3.6, 4.6); g.stroke();
  } else if (it === 'wine') {
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x, y, 0.035, 0, TAU); g.fill();
    g.fillStyle = '#6a0f1e'; g.beginPath(); g.arc(x, y, 0.024, 0, TAU); g.fill();
  } else if (it === 'cocktail') {
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(x, y, 0.04, 0, TAU); g.fill();
    g.fillStyle = r.pick(['#ff6b8a', '#ffb347', '#5fd4ff', '#b0ff5f']); g.beginPath(); g.arc(x, y, 0.028, 0, TAU); g.fill();
    g.strokeStyle = '#ffeb3b'; g.lineWidth = 0.006; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.05, y - 0.04); g.stroke();
  } else if (it === 'mat') {
    g.fillStyle = r.pick(['#c0392b', '#2c3e8f', '#f2f2f2']); g.save(); g.translate(x, y); g.rotate(r.f(0, 1)); g.fillRect(-0.045, -0.045, 0.09, 0.09); g.restore();
  } else if (it === 'candle') {
    g.fillStyle = '#f4ecd8'; g.beginPath(); g.arc(x, y, 0.022, 0, TAU); g.fill();
    g.fillStyle = '#ffcf6a'; g.beginPath(); g.arc(x, y, 0.007, 0, TAU); g.fill();
  } else if (it === 'chips') {
    for (let i = 0; i < 3; i++) { g.fillStyle = r.pick(['#c0392b', '#1f6fd0', '#2e8b57', '#111', '#f2f2f2']); g.beginPath(); g.arc(x + i * 0.05, y, 0.022, 0, TAU); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.004; g.setLineDash([0.008, 0.008]); g.stroke(); g.setLineDash([]); }
  } else if (it === 'ashtray') {
    g.fillStyle = '#9aa0a8'; g.beginPath(); g.arc(x, y, 0.045, 0, TAU); g.fill(); g.fillStyle = '#3a3a3a'; g.beginPath(); g.arc(x, y, 0.03, 0, TAU); g.fill();
  } else if (it === 'chalk') {
    g.fillStyle = '#2f6fd0'; g.fillRect(x - 0.012, y - 0.012, 0.024, 0.024);
  }
}

function stool(g, x, y, r, seat) {
  shadowBlob(g, x, y, r, r, 0.4);
  g.fillStyle = '#2a2a2e';
  g.beginPath(); g.arc(x, y, r * 1.15, 0, TAU); g.fill();
  g.fillStyle = rgrad(g, x - r * 0.3, y - r * 0.4, r * 0.1, r, [[0, shade(seat, 0.3)], [1, shade(seat, -0.3)]]);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.006; g.beginPath(); g.arc(x, y, r * 0.75, 0, TAU); g.stroke();
}

function chair(g, x, y, ang, color, w = 0.42) {
  g.save(); g.translate(x, y); g.rotate(ang);
  shadowBlob(g, 0, 0, w * 0.6, w * 0.6, 0.35);
  g.fillStyle = shade(color, -0.3);
  roundRect(g, -w / 2, -w / 2, w, w, 0.04); g.fill();
  g.fillStyle = lgrad(g, -w / 2, -w / 2, w / 2, w / 2, [[0, shade(color, 0.2)], [1, shade(color, -0.15)]]);
  roundRect(g, -w / 2 + 0.03, -w / 2 + 0.06, w - 0.06, w - 0.09, 0.04); g.fill();
  g.fillStyle = shade(color, -0.2);
  roundRect(g, -w / 2, -w / 2, w, 0.07, 0.03); g.fill(); // backrest
  g.restore();
}

function armchair(g, x, y, ang, leather, w = 0.85, d = 0.8) {
  g.save(); g.translate(x, y); g.rotate(ang);
  shadowBlob(g, 0, 0, w * 0.6, d * 0.6, 0.45);
  const L = leather;
  g.fillStyle = shade(L, -0.35); roundRect(g, -w / 2, -d / 2, w, d, 0.1); g.fill();
  // arms and back with tufting
  g.fillStyle = lgrad(g, 0, -d / 2, 0, d / 2, [[0, shade(L, 0.15)], [1, shade(L, -0.2)]]);
  roundRect(g, -w / 2 + 0.02, -d / 2 + 0.02, w - 0.04, 0.2, 0.08); g.fill();
  roundRect(g, -w / 2 + 0.02, -d / 2 + 0.05, 0.17, d - 0.07, 0.08); g.fill();
  roundRect(g, w / 2 - 0.19, -d / 2 + 0.05, 0.17, d - 0.07, 0.08); g.fill();
  g.fillStyle = rgrad(g, 0, 0.05, 0.05, w * 0.4, [[0, shade(L, 0.3)], [1, shade(L, -0.05)]]);
  roundRect(g, -w / 2 + 0.2, -d / 2 + 0.23, w - 0.4, d - 0.3, 0.06); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-w / 2 + 0.12 + i * (w - 0.24) / 4, -d / 2 + 0.11, 0.008, 0, TAU); g.fill(); }
  g.restore();
}

function sofa(g, x, y, ang, color, w = 1.9, d = 0.85) {
  g.save(); g.translate(x, y); g.rotate(ang);
  shadowBlob(g, 0, 0, w * 0.55, d * 0.6, 0.45);
  g.fillStyle = shade(color, -0.3); roundRect(g, -w / 2, -d / 2, w, d, 0.08); g.fill();
  g.fillStyle = lgrad(g, 0, -d / 2, 0, d / 2, [[0, shade(color, 0.12)], [1, shade(color, -0.15)]]);
  roundRect(g, -w / 2 + 0.03, -d / 2 + 0.03, w - 0.06, 0.2, 0.06); g.fill();
  for (let i = 0; i < 3; i++) {
    const cw = (w - 0.3) / 3;
    g.fillStyle = rgrad(g, -w / 2 + 0.15 + cw * (i + 0.5), 0.05, 0.02, cw * 0.7, [[0, shade(color, 0.25)], [1, shade(color, -0.02)]]);
    roundRect(g, -w / 2 + 0.15 + cw * i + 0.01, -d / 2 + 0.25, cw - 0.02, d - 0.32, 0.05); g.fill();
  }
  g.fillStyle = shade(color, -0.1);
  roundRect(g, -w / 2 + 0.02, -d / 2 + 0.05, 0.13, d - 0.08, 0.06); g.fill();
  roundRect(g, w / 2 - 0.15, -d / 2 + 0.05, 0.13, d - 0.08, 0.06); g.fill();
  g.restore();
}

function plant(g, x, y, r, seed = 1, color = '#2e7d32', pot = '#7a4a2a') {
  shadowBlob(g, x, y, r, r, 0.4);
  g.fillStyle = rgrad(g, x, y, r * 0.1, r * 0.45, [[0, shade(pot, 0.2)], [1, shade(pot, -0.3)]]);
  g.beginPath(); g.arc(x, y, r * 0.42, 0, TAU); g.fill();
  const rr = rand(rng(seed));
  const n = 9 + rr.i(0, 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rr.f(-0.2, 0.2), l = r * rr.f(0.7, 1.05);
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = lgrad(g, 0, 0, l, 0, [[0, shade(color, -0.3)], [0.6, color], [1, shade(color, 0.25)]]);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.5, -l * 0.22, l, 0); g.quadraticCurveTo(l * 0.5, l * 0.22, 0, 0); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.004; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.95, 0); g.stroke();
    g.restore();
  }
}

function palm(g, x, y, r, seed = 2) {
  shadowBlob(g, x + r * 0.3, y + r * 0.4, r * 1.1, r * 0.9, 0.35);
  const rr = rand(rng(seed));
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rr.f(-0.25, 0.25), l = r * rr.f(0.8, 1.1);
    g.save(); g.translate(x, y); g.rotate(a);
    g.strokeStyle = '#3f6b2a'; g.lineWidth = 0.02;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.5, l * 0.08, l, 0); g.stroke();
    for (let j = 1; j < 14; j++) {
      const t = j / 14, px = l * t, py = l * 0.08 * Math.sin(t * Math.PI) * 0.5, fl = r * 0.28 * Math.sin(t * Math.PI);
      g.strokeStyle = mix('#2f6b2a', '#8ac24a', t * 0.6);
      g.lineWidth = 0.012;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + fl * 0.3, py - fl); g.moveTo(px, py); g.lineTo(px + fl * 0.3, py + fl); g.stroke();
    }
    g.restore();
  }
  g.fillStyle = '#6b4a2a'; g.beginPath(); g.arc(x, y, r * 0.08, 0, TAU); g.fill();
}

function barrel(g, x, y, r) {
  shadowBlob(g, x, y, r, r, 0.5);
  g.fillStyle = rgrad(g, x - r * 0.3, y - r * 0.3, r * 0.1, r, [[0, '#8a5a32'], [0.8, '#5a3a1e'], [1, '#2a1a0c']]);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.006;
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x + i * r * 0.28, y - Math.sqrt(Math.max(0, r * r - (i * r * 0.28) ** 2))); g.lineTo(x + i * r * 0.28, y + Math.sqrt(Math.max(0, r * r - (i * r * 0.28) ** 2))); g.stroke(); }
  g.strokeStyle = '#2a2622'; g.lineWidth = 0.025;
  g.beginPath(); g.arc(x, y, r * 0.96, 0, TAU); g.stroke();
  g.beginPath(); g.arc(x, y, r * 0.62, 0, TAU); g.stroke();
  g.fillStyle = '#1a120a'; g.beginPath(); g.arc(x + r * 0.3, y, r * 0.06, 0, TAU); g.fill();
}

function slotMachine(g, x, y, ang, accent, seed) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const w = 0.6, d = 0.55;
  shadowBlob(g, 0, 0, w * 0.6, d * 0.6, 0.5);
  g.fillStyle = lgrad(g, -w / 2, 0, w / 2, 0, [[0, shade(accent, -0.5)], [0.5, accent], [1, shade(accent, -0.5)]]);
  roundRect(g, -w / 2, -d / 2, w, d, 0.05); g.fill();
  g.fillStyle = '#111'; roundRect(g, -w / 2 + 0.06, -d / 2 + 0.05, w - 0.12, 0.2, 0.02); g.fill();
  const rr = rand(rng(seed));
  for (let i = 0; i < 3; i++) {
    g.fillStyle = '#f4f1e6'; g.fillRect(-w / 2 + 0.09 + i * 0.145, -d / 2 + 0.07, 0.12, 0.16);
    g.fillStyle = rr.pick(['#e53935', '#fbc02d', '#43a047', '#1e88e5']);
    g.beginPath(); g.arc(-w / 2 + 0.15 + i * 0.145, -d / 2 + 0.15, 0.035, 0, TAU); g.fill();
  }
  g.fillStyle = '#c9ced6'; g.fillRect(w / 2 - 0.02, -0.05, 0.08, 0.02);
  g.fillStyle = '#e53935'; g.beginPath(); g.arc(w / 2 + 0.07, -0.04, 0.03, 0, TAU); g.fill();
  g.restore();
}

function miniPoolTable(g, x, y, ang, cloth, wood, lit = true) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const L = 2.54, W = 1.27, e = 0.15;
  shadowBlob(g, 0, 0, L * 0.6, W * 0.7, 0.55);
  g.fillStyle = lgrad(g, 0, -W / 2 - e, 0, W / 2 + e, [[0, shade(wood, 0.15)], [0.5, wood], [1, shade(wood, -0.3)]]);
  roundRect(g, -L / 2 - e, -W / 2 - e, L + 2 * e, W + 2 * e, 0.04); g.fill();
  g.fillStyle = lit ? cloth : shade(cloth, -0.35);
  g.fillRect(-L / 2, -W / 2, L, W);
  g.fillStyle = rgrad(g, 0, 0, 0.1, L * 0.6, [[0, 'rgba(255,255,255,0.12)'], [1, 'rgba(0,0,0,0.3)']]);
  g.fillRect(-L / 2, -W / 2, L, W);
  g.fillStyle = '#050505';
  for (const [px, py] of [[-L / 2, -W / 2], [0, -W / 2 - 0.02], [L / 2, -W / 2], [-L / 2, W / 2], [0, W / 2 + 0.02], [L / 2, W / 2]]) { g.beginPath(); g.arc(px, py, 0.06, 0, TAU); g.fill(); }
  const rr = rand(rng(Math.round(x * 100 + y * 7)));
  for (let i = 0; i < 7; i++) {
    g.fillStyle = rr.pick(['#f3c21c', '#1f4fc0', '#d42a1e', '#5b2c8f', '#f07a1a', '#12804a', '#7a1f1f', '#141414', '#f8f4e8']);
    g.beginPath(); g.arc(rr.f(-L / 2 + 0.1, L / 2 - 0.1), rr.f(-W / 2 + 0.1, W / 2 - 0.1), 0.0286, 0, TAU); g.fill();
  }
  g.restore();
}

function lampShade(g, x, y, w, h, color, ang = 0) {
  // a hanging lamp seen from above (drawn faint so it doesn't hide the floor)
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = lgrad(g, -w / 2, 0, w / 2, 0, [[0, shade(color, -0.4)], [0.5, color], [1, shade(color, -0.4)]]);
  roundRect(g, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.3); g.fill();
  g.restore();
}

function wallBand(g, k, side, dist, { color, trim, depth = 0.25 }) {
  // a wall running along one side of the room, `dist` metres from the table edge
  const v = view(k);
  g.save();
  if (side === 'top' || side === 'bottom') {
    const y = side === 'top' ? -k.hy - dist : k.hy + dist;
    const y0 = side === 'top' ? Math.min(v.y0, y - depth) - 1 : y;
    const y1 = side === 'top' ? y : Math.max(v.y1, y + depth) + 1;
    g.fillStyle = color; g.fillRect(v.x0 - 1, y0, v.x1 - v.x0 + 2, y1 - y0);
    g.fillStyle = trim; g.fillRect(v.x0 - 1, side === 'top' ? y - 0.05 : y, v.x1 - v.x0 + 2, 0.05);
    g.fillStyle = lgrad(g, 0, y, 0, y + (side === 'top' ? 0.35 : -0.35), [[0, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(v.x0 - 1, side === 'top' ? y : y - 0.35, v.x1 - v.x0 + 2, 0.35);
  } else {
    const x = side === 'left' ? -k.hx - dist : k.hx + dist;
    const x0 = side === 'left' ? Math.min(v.x0, x - depth) - 1 : x;
    const x1 = side === 'left' ? x : Math.max(v.x1, x + depth) + 1;
    g.fillStyle = color; g.fillRect(x0, v.y0 - 1, x1 - x0, v.y1 - v.y0 + 2);
    g.fillStyle = trim; g.fillRect(side === 'left' ? x - 0.05 : x, v.y0 - 1, 0.05, v.y1 - v.y0 + 2);
    g.fillStyle = lgrad(g, x, 0, x + (side === 'left' ? 0.35 : -0.35), 0, [[0, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(side === 'left' ? x : x - 0.35, v.y0 - 1, 0.35, v.y1 - v.y0 + 2);
  }
  g.restore();
}

/** Darken the room except around the lights. lights: [{x,y,r,a}] */
function lighting(g, k, dark, lights, tint) {
  const layer = makeCanvas(k.W * k.dpr, k.H * k.dpr);
  const lg = layer.getContext('2d');
  lg.fillStyle = dark;
  lg.fillRect(0, 0, layer.width, layer.height);
  lg.globalCompositeOperation = 'destination-out';
  metres(lg, k);
  for (const L of lights) {
    lg.save();
    lg.translate(L.x, L.y);
    if (L.sx) lg.scale(L.sx, 1);
    lg.fillStyle = rgrad(lg, 0, 0, 0, L.r, [[0, `rgba(0,0,0,${L.a ?? 1})`], [0.55, `rgba(0,0,0,${(L.a ?? 1) * 0.55})`], [1, 'rgba(0,0,0,0)']]);
    lg.fillRect(-L.r, -L.r, 2 * L.r, 2 * L.r);
    lg.restore();
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(layer, 0, 0);
  if (tint) {
    g.globalCompositeOperation = 'soft-light';
    g.fillStyle = tint;
    g.fillRect(0, 0, layer.width, layer.height);
  }
  g.restore();
}

/** Patrons standing or sitting around (static pose, drawn once). */
function patron(g, x, y, face, seed, opts = {}) {
  const r = rand(rng(seed));
  const shirts = opts.shirts || ['#7a1f2b', '#274b6d', '#2d4a3e', '#5b3a6e', '#6b4f2a', '#384048', '#c9a227', '#1f2a44', '#e2e2e2'];
  const hairs = ['#16110d', '#4a2f1c', '#9a6233', '#c58b45', '#8d8d8d', '#2b1d14', '#e2c07a'];
  const skins = ['#fbe0cc', '#eab994', '#d9a077', '#a56a43', '#6a3d22', '#f5cfb0'];
  const f = { skin: r.pick(skins), hair: r.pick(hairs), bald: r.chance(0.15), long: r.chance(0.35), afro: r.chance(0.06), hat: opts.hats && r.chance(0.4) ? r.pick(opts.hats) : null, hatColor: r.pick(['#1c1c22', '#5a3a22', '#7a1f2b', '#f2f2f2']), shirt: r.pick(shirts), trim: '#f0ece2' };
  drawFigure(g, f, { x, y, face, mode: 'idle', breathe: 0 }, 1);
}

/* --------------------------------------------------------------- venues */

const ROOMS = {};

ROOMS.pub = {
  dark: 'rgba(14,6,2,0.62)', tint: 'rgba(255,170,80,0.18)',
  paint(g, k) {
    planks(g, k, { base: '#6b4526', dark: '#3a2312', light: '#8a5c34', w: 0.14, seed: 4 });
    noiseOver(g, k, 0.12);
    metres(g, k);
    rug(g, k.hx + 0.75, k.hy + 0.6, { base: '#6a1420', border: '#3a0a12', accent: '#c89a3a', pattern: 'diamond' });
    wallBand(g, k, 'top', 1.25, { color: '#2a1810', trim: '#a8743c' });
    wallBand(g, k, 'left', 1.9, { color: '#2a1810', trim: '#a8743c' });
    // the bar along the right side
    const bx = k.hx + 1.25;
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(bx + 0.05, -k.hy - 3, 0.7, 2 * k.hy + 6);
    g.fillStyle = lgrad(g, bx, 0, bx + 0.65, 0, [[0, '#5a3418'], [0.15, '#8a5428'], [0.5, '#6b3e1c'], [1, '#3a200c']]);
    g.fillRect(bx, -k.hy - 3, 0.65, 2 * k.hy + 6);
    g.fillStyle = '#d6a84a'; g.fillRect(bx - 0.03, -k.hy - 3, 0.025, 2 * k.hy + 6); // brass rail
    const r = rand(rng(21));
    for (let y = -k.hy - 2.5; y < k.hy + 3; y += 0.5) {
      drawItem(g, r.pick(['pint', 'pint', 'beer', 'mat']), bx + r.f(0.15, 0.5), y + r.f(-0.1, 0.1), r);
      stool(g, bx - 0.32, y + 0.1, 0.17, '#7a1a22');
    }
    // beer taps
    for (let i = 0; i < 4; i++) { g.fillStyle = '#d8d8d8'; g.beginPath(); g.arc(bx + 0.55, -0.4 + i * 0.26, 0.035, 0, TAU); g.fill(); g.fillStyle = ['#c0392b', '#111', '#2e7d32', '#d4a017'][i]; g.fillRect(bx + 0.5, -0.43 + i * 0.26, 0.04, 0.06); }
    // left: round tables with pints and a fireplace on the wall
    roundTable(g, -k.hx - 0.95, -0.55, 0.36, '#5a3418', ['pint', 'pint', 'mat', 'ashtray'], 3);
    chair(g, -k.hx - 1.45, -0.55, Math.PI / 2, '#6a1a22');
    patron(g, -k.hx - 0.95, -1.05, Math.PI / 2, 41);
    roundTable(g, -k.hx - 0.95, 0.75, 0.36, '#5a3418', ['pint', 'mat', 'pint'], 5);
    chair(g, -k.hx - 0.95, 1.25, Math.PI, '#6a1a22');
    patron(g, -k.hx - 1.42, 0.78, 0, 42);
    // fireplace on the top wall
    const fy = -k.hy - 1.25;
    g.fillStyle = '#5a4a40'; g.fillRect(-0.7, fy - 0.1, 1.4, 0.45);
    g.fillStyle = '#1a0c06'; g.fillRect(-0.45, fy, 0.9, 0.28);
    // dartboard-side: chalk board and a coat rack
    plant(g, k.hx + 0.75, -k.hy - 0.95, 0.3, 7);
    patron(g, k.hx + 0.6, k.hy + 0.55, -Math.PI / 2, 44);
  },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.55, sx: k.hx / k.hy, a: 1 }, { x: 0, y: -k.hy - 1.15, r: 1.2, a: 0.9 }, { x: k.hx + 1.5, y: 0, r: 1.8, a: 0.6 }, { x: -k.hx - 0.95, y: 0, r: 1.4, a: 0.5 }]; },
  animate(g, k, t) {
    // the fire
    const fy = -k.hy - 1.25 + 0.14;
    const fl = 0.85 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.05;
    glow(g, glowSprite('#ff9a3a', 0.2), 0, fy, 0.55 * fl, 0.75);
    glow(g, glowSprite('#ffd27a', 0.35), Math.sin(t * 5) * 0.06, fy, 0.22 * fl, 0.9);
  },
};

ROOMS.cellar = {
  dark: 'rgba(8,4,2,0.72)', tint: 'rgba(255,140,50,0.2)',
  paint(g, k) {
    // flagstones
    const v = view(k), r = rand(rng(8));
    fillView(g, k, '#3a3430');
    for (let y = v.y0 - 0.5; y < v.y1; y += 0.45) {
      let x = v.x0 - r.f(0, 0.5);
      while (x < v.x1) {
        const w = r.f(0.35, 0.7);
        const c = mix('#6a6058', '#4a4038', r.f(0, 1));
        g.fillStyle = lgrad(g, x, y, x + w, y + 0.45, [[0, shade(c, 0.1)], [1, shade(c, -0.15)]]);
        roundRect(g, x + 0.012, y + 0.012, w - 0.024, 0.426, 0.03); g.fill();
        x += w;
      }
    }
    noiseOver(g, k, 0.25, '#000000', 12);
    metres(g, k);
    // brick vault walls on both sides with barrels
    wallBand(g, k, 'left', 1.7, { color: '#5a2e1e', trim: '#3a1a10', depth: 0.4 });
    wallBand(g, k, 'right', 1.7, { color: '#5a2e1e', trim: '#3a1a10', depth: 0.4 });
    wallBand(g, k, 'top', 1.1, { color: '#4a2618', trim: '#2a1208' });
    for (const side of [-1, 1]) {
      for (let y = -k.hy - 2; y < k.hy + 2.5; y += 0.82) {
        barrel(g, side * (k.hx + 1.3), y, 0.38);
      }
    }
    // a wine rack and crates
    roundTable(g, k.hx + 0.6, k.hy + 0.55, 0.3, '#4a2e18', ['wine', 'candle', 'wine'], 9);
    roundTable(g, -k.hx - 0.55, -k.hy - 0.45, 0.28, '#4a2e18', ['candle', 'wine'], 10);
    patron(g, -k.hx - 0.55, -k.hy - 0.95 + 0.05, Math.PI / 2, 51, { hats: ['flat', 'fedora'] });
    // cobwebs in the corners
    g.strokeStyle = 'rgba(220,220,220,0.12)'; g.lineWidth = 0.004;
    for (const [cx, cy] of [[-k.hx - 1.7, -k.hy - 1.1], [k.hx + 1.7, -k.hy - 1.1]]) {
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 0.5 + (cx > 0 ? Math.PI / 2 : 0); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 0.5 * (cx > 0 ? 1 : -1) * -1, cy + Math.sin(a) * 0.5); g.stroke(); }
    }
  },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.45, sx: k.hx / k.hy, a: 1 }, { x: k.hx + 0.6, y: k.hy + 0.55, r: 0.9, a: 0.8 }, { x: -k.hx - 0.55, y: -k.hy - 0.45, r: 0.9, a: 0.8 }]; },
  animate(g, k, t) {
    for (const [x, y, ph] of [[k.hx + 0.6, k.hy + 0.55, 0], [-k.hx - 0.55, -k.hy - 0.45, 2], [-k.hx - 1.3, 0.2, 4], [k.hx + 1.3, -0.6, 1]]) {
      const f = 0.8 + Math.sin(t * 11 + ph) * 0.1 + Math.sin(t * 27 + ph) * 0.06;
      glow(g, glowSprite('#ff8a2a', 0.18), x, y, 0.45 * f, 0.55);
      glow(g, glowSprite('#ffe0a0', 0.4), x, y, 0.06 * f, 0.95);
    }
  },
};

ROOMS.poolhall = {
  dark: 'rgba(4,6,12,0.66)', tint: 'rgba(120,160,255,0.12)',
  paint(g, k) {
    tiles(g, k, { c1: '#2c2f36', c2: '#1d1f25', size: 0.4, gloss: 0.06, seed: 6 });
    noiseOver(g, k, 0.15);
    metres(g, k);
    // neighbouring tables, dimmer
    for (const sx of [-1, 1]) {
      miniPoolTable(g, sx * (k.hx + 2.1), 0, 0, '#1c5a8c', '#5a2414', false);
      miniPoolTable(g, sx * (k.hx + 2.1), (k.hy + 1.35), 0, '#2b7a4b', '#5a2414', false);
      miniPoolTable(g, sx * (k.hx + 2.1), -(k.hy + 1.35), 0, '#8c1a2a', '#5a2414', false);
    }
    miniPoolTable(g, 0, -(k.hy + 1.35), 0, '#2b7a4b', '#5a2414', false);
    miniPoolTable(g, 0, (k.hy + 1.35), 0, '#8c1a2a', '#5a2414', false);
    // cue racks and chairs between tables
    for (const sx of [-1, 1]) {
      chair(g, sx * (k.hx + 0.6), -0.4, sx * Math.PI / 2, '#3a3a40', 0.4);
      chair(g, sx * (k.hx + 0.6), 0.25, sx * Math.PI / 2, '#3a3a40', 0.4);
      drawItem(g, 'beer', sx * (k.hx + 0.6), 0.8, rand(rng(2)));
      patron(g, sx * (k.hx + 0.55), 0.35 * sx, sx > 0 ? Math.PI : 0, 60 + sx, { hats: ['cap', 'fedora'] });
    }
    patron(g, k.hx + 0.55, -k.hy - 0.5, Math.PI * 0.75, 63);
    // overhead lamp shades of the other tables
    for (const sx of [-1, 1]) for (const sy of [-1, 0, 1]) {
      const x = sx * (k.hx + 2.1), y = sy * (k.hy + 1.35);
      for (let i = -1; i <= 1; i++) lampShade(g, x + i * 0.75, y, 0.45, 0.4, '#1f5a34');
    }
  },
  lights(k) {
    const L = [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.5, sx: k.hx / k.hy, a: 1 }];
    for (const sx of [-1, 1]) for (const sy of [-1, 0, 1]) L.push({ x: sx * (k.hx + 2.1), y: sy * (k.hy + 1.35), r: 1.8, sx: 1.6, a: 0.55 });
    return L;
  },
  animate(g, k, t) {
    // drifting smoke
    if (!this._smoke) this._smoke = cloudCanvas(256, 256, rng(31), { octaves: 4, base: 2, color: '#c8d0e0' });
    const v = view(k);
    g.save();
    g.globalAlpha = 0.07;
    const w = (v.x1 - v.x0) * 1.5, h = (v.y1 - v.y0) * 1.5;
    const ox = ((t * 0.03) % 1) * w;
    g.drawImage(this._smoke, v.x0 - ox, v.y0 - h * 0.2, w, h);
    g.drawImage(this._smoke, v.x0 - ox + w, v.y0 - h * 0.2, w, h);
    g.restore();
  },
};

ROOMS.beach = {
  dark: 'rgba(30,10,30,0.35)', tint: 'rgba(255,140,60,0.22)',
  paint(g, k) {
    // sand with ripples
    fillView(g, k, '#d9b98a');
    noiseOver(g, k, 0.18, '#7a5a30', 14);
    metres(g, k);
    const v = view(k), r = rand(rng(15));
    g.strokeStyle = 'rgba(120,90,50,0.15)'; g.lineWidth = 0.01;
    for (let i = 0; i < 80; i++) { const x = r.f(v.x0, v.x1), y = r.f(v.y0, v.y1); g.beginPath(); g.arc(x, y, r.f(0.2, 0.6), r.f(0, 3), r.f(3, 6)); g.stroke(); }
    // the sea along the bottom
    const seaY = k.hy + 1.05;
    g.fillStyle = lgrad(g, 0, seaY, 0, seaY + 3, [[0, '#2fb4c4'], [0.4, '#1a7fa8'], [1, '#0d3f6a']]);
    g.fillRect(v.x0 - 1, seaY, v.x1 - v.x0 + 2, 6);
    // bamboo deck under the table
    g.save();
    g.beginPath(); g.rect(-k.hx - 0.7, -k.hy - 0.55, 2 * k.hx + 1.4, 2 * k.hy + 1.1); g.clip();
    for (let x = -k.hx - 0.7; x < k.hx + 0.7; x += 0.11) {
      g.fillStyle = lgrad(g, x, 0, x + 0.11, 0, [[0, '#c9a466'], [0.5, '#e6c98c'], [1, '#9a7840']]);
      g.fillRect(x, -k.hy - 0.55, 0.105, 2 * k.hy + 1.1);
      g.fillStyle = 'rgba(90,60,20,0.5)';
      for (let y = -k.hy - 0.55; y < k.hy + 0.6; y += 0.38) g.fillRect(x, y + (x * 7 % 0.2), 0.105, 0.012);
    }
    g.restore();
    g.strokeStyle = '#7a5a2a'; g.lineWidth = 0.03; g.strokeRect(-k.hx - 0.7, -k.hy - 0.55, 2 * k.hx + 1.4, 2 * k.hy + 1.1);
    // the tiki bar on the top
    const by = -k.hy - 1.0;
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-2.5, by - 0.55, 5.1, 0.62);
    g.fillStyle = lgrad(g, 0, by - 0.6, 0, by, [[0, '#8a5a2a'], [1, '#5a3a1a']]);
    g.fillRect(-2.5, by - 0.6, 5, 0.55);
    for (let x = -2.5; x < 2.5; x += 0.09) { g.fillStyle = 'rgba(230,200,120,0.35)'; g.fillRect(x, by - 0.6, 0.02, 0.55); }
    for (let x = -2.2; x < 2.3; x += 0.55) { drawItem(g, 'cocktail', x, by - 0.32, r); stool(g, x, by + 0.2, 0.16, '#d4a24a'); }
    // palms, torches and loungers
    palm(g, -k.hx - 1.2, -k.hy - 0.6, 1.1, 3);
    palm(g, k.hx + 1.3, k.hy + 0.2, 1.2, 4);
    palm(g, k.hx + 1.6, -k.hy - 1.2, 0.9, 5);
    sofa(g, -k.hx - 1.0, k.hy + 0.25, Math.PI / 2, '#f2f2ea', 1.6, 0.65);
    patron(g, -k.hx - 0.95, 0.4, 0, 71, { shirts: ['#ff7043', '#29b6f6', '#ffee58', '#66bb6a', '#ec407a'], hats: ['cap', 'wide', 'visor'] });
    patron(g, k.hx + 0.75, -0.2, Math.PI, 72, { shirts: ['#ff7043', '#29b6f6', '#ffee58', '#66bb6a', '#ec407a'], hats: ['cap', 'wide'] });
    for (const [x, y] of this.torches(k)) { g.fillStyle = '#4a2a10'; g.beginPath(); g.arc(x, y, 0.05, 0, TAU); g.fill(); }
  },
  torches(k) { return [[-k.hx - 0.55, -k.hy - 0.4], [k.hx + 0.55, -k.hy - 0.4], [-k.hx - 0.55, k.hy + 0.4], [k.hx + 0.55, k.hy + 0.4]]; },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.8, sx: k.hx / k.hy, a: 1 }, ...this.torches(k).map(([x, y]) => ({ x, y, r: 0.9, a: 0.7 }))]; },
  animate(g, k, t) {
    const v = view(k), seaY = k.hy + 1.05;
    // surf lines
    g.save();
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.12 + i * 0.25) % 1;
      const y = seaY + 0.05 + ph * 1.6;
      g.strokeStyle = `rgba(255,255,255,${0.35 * (1 - ph)})`;
      g.lineWidth = 0.03;
      g.beginPath();
      for (let x = v.x0 - 0.5; x < v.x1 + 0.5; x += 0.2) { const yy = y + Math.sin(x * 2.1 + t + i) * 0.05; if (x === v.x0 - 0.5) g.moveTo(x, yy); else g.lineTo(x, yy); }
      g.stroke();
    }
    // shoreline foam
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.05;
    g.beginPath();
    for (let x = v.x0 - 0.5; x < v.x1 + 0.5; x += 0.15) { const yy = seaY + Math.sin(x * 3 + t * 1.3) * 0.04 + Math.sin(t * 0.7) * 0.05; if (x === v.x0 - 0.5) g.moveTo(x, yy); else g.lineTo(x, yy); }
    g.stroke();
    g.restore();
    for (const [i, [x, y]] of this.torches(k).entries()) {
      const f = 0.85 + Math.sin(t * 10 + i * 2) * 0.1 + Math.sin(t * 25 + i) * 0.05;
      glow(g, glowSprite('#ff7a1a', 0.2), x, y, 0.5 * f, 0.6);
      glow(g, glowSprite('#ffe08a', 0.4), x, y, 0.09 * f, 0.95);
    }
  },
};

ROOMS.riverboat = {
  dark: 'rgba(6,8,16,0.62)', tint: 'rgba(255,190,110,0.16)',
  paint(g, k) {
    planks(g, k, { base: '#8a5a34', dark: '#4a2e18', light: '#b07a48', w: 0.12, len: 3, vertical: false, seed: 9, gap: '#1a0e0688' });
    noiseOver(g, k, 0.12);
    metres(g, k);
    rug(g, k.hx + 0.55, k.hy + 0.5, { base: '#2a3a6a', border: '#16203e', accent: '#d8ac52', pattern: 'medallion', round: true });
    wallBand(g, k, 'top', 1.2, { color: '#4a1c10', trim: '#d8ac52' });
    wallBand(g, k, 'bottom', 1.2, { color: '#4a1c10', trim: '#d8ac52' });
    // brass-rimmed portholes on the walls show the river
    for (const sy of [-1, 1]) for (let x = -3; x <= 3; x += 1.5) {
      const y = sy * (k.hy + 1.2 + 0.12);
      g.fillStyle = '#d8ac52'; g.beginPath(); g.arc(x, y, 0.2, 0, TAU); g.fill();
      g.fillStyle = '#0b1a30'; g.beginPath(); g.arc(x, y, 0.15, 0, TAU); g.fill();
    }
    // card tables and gamblers
    for (const sx of [-1, 1]) {
      roundTable(g, sx * (k.hx + 1.05), 0, 0.5, '#1d5a3a', ['chips', 'cocktail', 'chips'], 12 + sx);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.5;
        patron(g, sx * (k.hx + 1.05) + Math.cos(a) * 0.72, Math.sin(a) * 0.72, a + Math.PI, 80 + i + sx * 5, { hats: ['flat', 'cowboy', 'tophat', 'bowler'], shirts: ['#2c2c34', '#3a2c22', '#5a2a27', '#1f2a44', '#e8e4dc'] });
      }
    }
    plant(g, k.hx + 0.9, -k.hy - 0.85, 0.3, 4);
    plant(g, -k.hx - 0.9, k.hy + 0.85, 0.3, 5);
  },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.5, sx: k.hx / k.hy, a: 1 }, { x: -k.hx - 1.05, y: 0, r: 1.3, a: 0.75 }, { x: k.hx + 1.05, y: 0, r: 1.3, a: 0.75 }]; },
  animate(g, k, t) {
    // moonlight shimmer in the portholes
    for (const sy of [-1, 1]) for (let x = -3; x <= 3; x += 1.5) {
      const y = sy * (k.hy + 1.2 + 0.12);
      g.save();
      g.beginPath(); g.arc(x, y, 0.15, 0, TAU); g.clip();
      for (let i = 0; i < 3; i++) {
        g.fillStyle = `rgba(200,220,255,${0.25 + 0.2 * Math.sin(t * 2 + x + i)})`;
        g.fillRect(x - 0.15 + ((t * 0.08 + i * 0.1 + x) % 0.3), y - 0.02 + i * 0.04, 0.08, 0.008);
      }
      g.restore();
    }
    // lamps sway gently
    const sw = Math.sin(t * 0.8) * 0.05;
    for (const sx of [-1, 1]) glow(g, glowSprite('#ffcf7a', 0.25), sx * (k.hx + 1.05) + sw, 0, 0.4, 0.35);
  },
};

ROOMS.club = {
  dark: 'rgba(8,6,4,0.6)', tint: 'rgba(255,220,160,0.12)',
  paint(g, k) {
    // green tartan carpet
    fillView(g, k, '#1d3a2a');
    const v = view(k);
    metres(g, k);
    for (let x = Math.floor(v.x0 / 0.4) * 0.4; x < v.x1; x += 0.4) {
      g.fillStyle = 'rgba(10,30,60,0.35)'; g.fillRect(x, v.y0, 0.12, v.y1 - v.y0);
      g.fillStyle = 'rgba(160,40,40,0.25)'; g.fillRect(x + 0.2, v.y0, 0.02, v.y1 - v.y0);
    }
    for (let y = Math.floor(v.y0 / 0.4) * 0.4; y < v.y1; y += 0.4) {
      g.fillStyle = 'rgba(10,30,60,0.3)'; g.fillRect(v.x0, y, v.x1 - v.x0, 0.12);
      g.fillStyle = 'rgba(220,200,120,0.12)'; g.fillRect(v.x0, y + 0.2, v.x1 - v.x0, 0.015);
    }
    noiseOver(g, k, 0.2, '#000000', 17);
    metres(g, k);
    // oak panelled walls left and right
    wallBand(g, k, 'left', 1.85, { color: '#3a2212', trim: '#c9a24a', depth: 0.3 });
    wallBand(g, k, 'right', 1.85, { color: '#3a2212', trim: '#c9a24a', depth: 0.3 });
    // chesterfields along the walls, a side table with the scoreboard
    for (const sx of [-1, 1]) {
      armchair(g, sx * (k.hx + 1.2), -0.85, sx * -Math.PI / 2, '#5a1a12');
      armchair(g, sx * (k.hx + 1.2), 0.85, sx * -Math.PI / 2, '#5a1a12');
      roundTable(g, sx * (k.hx + 1.25), 0, 0.22, '#3a2212', ['wine'], 30 + sx);
    }
    patron(g, -(k.hx + 1.2), -0.85, 0, 91, { shirts: ['#141418', '#24242c', '#3b1f2b'], hats: [] });
    patron(g, k.hx + 1.2, 0.85, Math.PI, 92, { shirts: ['#141418', '#24242c', '#2d4a3e'], hats: [] });
    // referee's spot and the marker board
    g.fillStyle = '#2a1a0c'; roundRect(g, -0.6, -k.hy - 0.75, 1.2, 0.22, 0.03); g.fill();
    g.fillStyle = '#c9a24a';
    for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(-0.52 + i * 0.095, -k.hy - 0.64, 0.015, 0, TAU); g.fill(); }
    plant(g, -k.hx - 1.4, -k.hy - 0.8, 0.35, 8, '#2e6b3a', '#c9a24a');
    plant(g, k.hx + 1.4, k.hy + 0.8, 0.35, 9, '#2e6b3a', '#c9a24a');
  },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.35, sx: k.hx / k.hy, a: 1 }, { x: -k.hx - 1.2, y: 0, r: 1.3, a: 0.55 }, { x: k.hx + 1.2, y: 0, r: 1.3, a: 0.55 }]; },
  animate() {},
};

ROOMS.vegas = {
  dark: 'rgba(10,2,16,0.5)', tint: 'rgba(255,80,180,0.12)',
  paint(g, k) {
    // busy casino carpet
    fillView(g, k, '#3a0a2a');
    metres(g, k);
    const v = view(k), r = rand(rng(19));
    const cols = ['#c2185b', '#7b1fa2', '#fbc02d', '#00897b', '#1565c0'];
    for (let x = Math.floor(v.x0 / 0.5) * 0.5; x < v.x1; x += 0.5) for (let y = Math.floor(v.y0 / 0.5) * 0.5; y < v.y1; y += 0.5) {
      g.save(); g.translate(x + 0.25, y + 0.25);
      g.strokeStyle = rgba(hexToRgb(r.pick(cols)), 0.45); g.lineWidth = 0.02;
      g.beginPath(); g.arc(0, 0, 0.16, 0, TAU); g.stroke();
      g.fillStyle = rgba(hexToRgb(r.pick(cols)), 0.4);
      for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, 0.05); g.lineTo(0.06, 0.2); g.lineTo(-0.06, 0.2); g.fill(); }
      g.fillStyle = rgba(hexToRgb('#fbc02d'), 0.5); g.beginPath(); g.arc(0, 0, 0.04, 0, TAU); g.fill();
      g.restore();
    }
    noiseOver(g, k, 0.2);
    metres(g, k);
    // velvet ropes around the table
    const rx = k.hx + 0.55, ry = k.hy + 0.5;
    for (const [px, py] of [[-rx, -ry], [rx, -ry], [-rx, ry], [rx, ry], [0, -ry], [0, ry]]) {
      g.fillStyle = '#ffd54f'; g.beginPath(); g.arc(px, py, 0.05, 0, TAU); g.fill();
    }
    g.strokeStyle = '#b71c1c'; g.lineWidth = 0.03;
    g.beginPath(); g.moveTo(-rx, -ry); g.quadraticCurveTo(-rx / 2, -ry + 0.06, 0, -ry); g.quadraticCurveTo(rx / 2, -ry + 0.06, rx, -ry); g.stroke();
    g.beginPath(); g.moveTo(-rx, ry); g.quadraticCurveTo(-rx / 2, ry + 0.06, 0, ry); g.quadraticCurveTo(rx / 2, ry + 0.06, rx, ry); g.stroke();
    // banks of slot machines
    for (const sx of [-1, 1]) {
      for (let y = -k.hy - 2.5; y < k.hy + 2.6; y += 0.62) slotMachine(g, sx * (k.hx + 1.45), y, sx * Math.PI / 2, r.pick(['#c2185b', '#7b1fa2', '#1565c0', '#00897b']), Math.round(y * 10 + sx * 3));
      for (let y = -k.hy - 2.2; y < k.hy + 2.4; y += 1.24) stool(g, sx * (k.hx + 0.95), y, 0.16, '#b71c1c');
      patron(g, sx * (k.hx + 0.95), 0.62 * sx, sx > 0 ? 0 : Math.PI, 100 + sx, { shirts: ['#e2e2e2', '#ffd54f', '#c2185b', '#1565c0', '#141418'], hats: ['fedora', 'visor', 'cowboy'] });
    }
    // a blackjack table at the top
    g.save(); g.translate(0, -k.hy - 1.25);
    shadowBlob(g, 0, 0, 1.1, 0.6, 0.5);
    g.fillStyle = '#4a2a14'; g.beginPath(); g.ellipse(0, 0, 1.0, 0.55, 0, 0, Math.PI); g.lineTo(-1.0, 0); g.fill();
    g.fillStyle = '#0e6a3a'; g.beginPath(); g.ellipse(0, 0, 0.9, 0.46, 0, 0, Math.PI); g.lineTo(-0.9, 0); g.fill();
    drawItem(g, 'chips', -0.3, 0.2, r); drawItem(g, 'chips', 0.2, 0.25, r);
    g.restore();
  },
  lights(k) {
    return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.5, sx: k.hx / k.hy, a: 1 },
      ...[-1, 1].map((sx) => ({ x: sx * (k.hx + 1.45), y: 0, r: 2.2, sx: 0.5, a: 0.75 })), { x: 0, y: -k.hy - 1.25, r: 1.2, a: 0.7 }];
  },
  animate(g, k, t) {
    // blinking slot machine screens and sparkles
    for (const sx of [-1, 1]) {
      let i = 0;
      for (let y = -k.hy - 2.5; y < k.hy + 2.6; y += 0.62, i++) {
        const on = (Math.floor(t * 3 + i * 1.7 + sx) % 4) !== 0;
        const c = ['#ff4fd8', '#ffe14f', '#4fd4ff', '#7dff4f'][(i + (sx > 0 ? 2 : 0)) % 4];
        if (on) glow(g, glowSprite(c, 0.2), sx * (k.hx + 1.45) - sx * 0.12, y, 0.35, 0.35);
      }
    }
    const r = rand(rng(Math.floor(t * 4)));
    const v = view(k);
    for (let i = 0; i < 6; i++) glow(g, glowSprite('#fff6c0', 0.3), r.f(v.x0, v.x1), r.f(v.y0, v.y1), 0.05, 0.6 * r.f(0.3, 1));
  },
};

ROOMS.penthouse = {
  dark: 'rgba(4,6,14,0.5)', tint: 'rgba(120,170,255,0.12)',
  paint(g, k) {
    tiles(g, k, { c1: '#e8e6e2', c2: '#dcd9d2', size: 0.6, grout: '#00000018', gloss: 0.18, seed: 7, marble: true });
    metres(g, k);
    rug(g, k.hx + 0.7, k.hy + 0.6, { base: '#3a3550', border: '#24203a', accent: '#8fa8d8', pattern: 'none' });
    // the glass wall with the night city on the right
    const v = view(k);
    const gx = k.hx + 1.6;
    g.fillStyle = '#05070f'; g.fillRect(gx, v.y0 - 1, v.x1 - gx + 2, v.y1 - v.y0 + 2);
    const r = rand(rng(23));
    // city blocks far below: rooftops and street grids
    for (let i = 0; i < 160; i++) {
      const x = gx + 0.1 + r.f(0, 6), y = r.f(v.y0 - 1, v.y1 + 1), w = r.f(0.1, 0.5), h = r.f(0.1, 0.5);
      g.fillStyle = mix('#0b1020', '#1a2240', r.f(0, 1)); g.fillRect(x, y, w, h);
      for (let j = 0; j < 4; j++) { g.fillStyle = r.pick(['#ffd27a', '#ffeaa0', '#9fd0ff', '#ff9a6a']); g.fillRect(x + r.f(0, w), y + r.f(0, h), 0.012, 0.012); }
    }
    g.strokeStyle = 'rgba(255,190,90,0.35)'; g.lineWidth = 0.015;
    for (let y = v.y0; y < v.y1; y += 0.9) { g.beginPath(); g.moveTo(gx, y); g.lineTo(v.x1 + 1, y + 0.1); g.stroke(); }
    // window mullions
    g.fillStyle = '#9aa3b0';
    g.fillRect(gx - 0.04, v.y0 - 1, 0.06, v.y1 - v.y0 + 2);
    for (let y = Math.floor(v.y0); y < v.y1; y += 1.4) g.fillRect(gx, y, 0.06, 0.04);
    // sofa, plants, a bar cart, the infinity pool edge on the left
    sofa(g, -k.hx - 1.05, 0, Math.PI / 2, '#d8d4cc', 2.2, 0.9);
    roundTable(g, -k.hx - 0.35, 0.1, 0.22, '#1a1a1e', ['cocktail', 'wine'], 33);
    plant(g, -k.hx - 1.0, -k.hy - 0.9, 0.4, 11, '#3a8a4a', '#e8e6e2');
    plant(g, k.hx + 1.0, k.hy + 0.9, 0.4, 12, '#3a8a4a', '#1a1a1e');
    patron(g, -k.hx - 1.0, -0.5, 0, 111, { shirts: ['#141418', '#e8eef4', '#3a3550'], hats: [] });
    patron(g, k.hx + 0.9, -0.6, Math.PI, 112, { shirts: ['#141418', '#e8eef4', '#7a1f2b'], hats: [] });
    const py = -k.hy - 1.05;
    g.fillStyle = lgrad(g, 0, py - 1.5, 0, py, [[0, '#0e4a6a'], [1, '#2fb4d4']]);
    g.fillRect(v.x0 - 1, py - 2.5, v.x1 - v.x0 + 2, 2.5);
    g.fillStyle = '#f4f2ee'; g.fillRect(v.x0 - 1, py - 0.08, v.x1 - v.x0 + 2, 0.08);
  },
  lights(k) { return [{ x: 0, y: 0, r: Math.max(k.hx, k.hy) * 1.7, sx: k.hx / k.hy, a: 1 }, { x: -k.hx - 1.0, y: 0, r: 1.5, a: 0.6 }]; },
  animate(g, k, t) {
    // twinkling city and the pool's caustics
    const v = view(k), gx = k.hx + 1.6;
    const r = rand(rng(Math.floor(t * 2)));
    for (let i = 0; i < 10; i++) glow(g, glowSprite(r.pick(['#ffd27a', '#9fd0ff', '#ff6a6a']), 0.3), gx + r.f(0.1, 5), r.f(v.y0, v.y1), 0.06, 0.8);
    const py = -k.hy - 1.05;
    g.save();
    g.globalAlpha = 0.25;
    g.strokeStyle = '#bff4ff'; g.lineWidth = 0.01;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      for (let x = v.x0; x < v.x1; x += 0.2) { const y = py - 0.3 - i * 0.3 + Math.sin(x * 4 + t * 1.5 + i) * 0.05; if (x === v.x0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
    g.restore();
  },
};

export const ROOM_IDS = Object.keys(ROOMS);

/**
 * Paint the static room into a canvas of the screen size.
 * k: { W, H, dpr, s, cx, cy, hx, hy } (hx, hy = half size of the table incl. rails, metres)
 */
export function paintRoom(id, k) {
  const room = ROOMS[id] || ROOMS.pub;
  const c = makeCanvas(k.W * k.dpr, k.H * k.dpr);
  const g = c.getContext('2d');
  metres(g, k);
  room.paint(g, k);
  metres(g, k);
  // the table's shadow on the floor
  g.fillStyle = rgrad(g, 0, 0, 0, Math.max(k.hx, k.hy) * 1.15, [[0, 'rgba(0,0,0,0.55)'], [0.75, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);
  g.save(); g.scale(k.hx / Math.max(k.hx, k.hy), k.hy / Math.max(k.hx, k.hy)); g.beginPath(); g.arc(0, 0, Math.max(k.hx, k.hy) * 1.15, 0, TAU); g.fill(); g.restore();
  lighting(g, k, room.dark, room.lights(k), room.tint);
  g.setTransform(1, 0, 0, 1, 0, 0);
  grain(g, c.width, c.height, 0.05);
  return c;
}

/** Draw the room's animated layer (transform: metres from the table centre). */
export function animateRoom(id, g, k, t) {
  const room = ROOMS[id] || ROOMS.pub;
  if (!room.animate) return;
  g.save();
  metres(g, k);
  g.globalCompositeOperation = 'lighter';
  room.animate(g, k, t);
  g.restore();
}
