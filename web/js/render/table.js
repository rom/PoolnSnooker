// PoolnSnooker – the table, painted once per size and style into an
// offscreen canvas: mitred wooden rails with grain and varnish, sights,
// cloth-covered cushions that follow the pocket jaws, pockets with
// leather, brass or chrome surrounds, cloth with nap and lamp light, and
// the markings of pool or snooker.

import { makeCanvas, rng, lgrad, rgrad, hexToRgb, rgba, mix, shade } from './kit.js';
import { snookerSpots } from '../rules.js';

const woodCache = new Map();
/** A strip of wood texture with the grain running along x. */
function woodStrip(w, len = 1024, h = 160) {
  const key = JSON.stringify(w) + len + h;
  let c = woodCache.get(key);
  if (c) return c;
  c = makeCanvas(len, h);
  const g = c.getContext('2d');
  const r = rng(7 + len);
  g.fillStyle = lgrad(g, 0, 0, 0, h, [[0, w.base], [0.5, shade(w.base, 0.04)], [1, w.base]]);
  g.fillRect(0, 0, len, h);
  if (w.carbon) {
    for (let y = 0; y < h; y += 6) for (let x = 0; x < len; x += 6) {
      g.fillStyle = ((x + y) / 6) % 2 ? rgba(hexToRgb(w.light), 0.18) : rgba(hexToRgb(w.dark), 0.4);
      g.fillRect(x, y, 6, 3); g.fillRect(x + 3, y + 3, 3, 3);
    }
  } else if (w.bamboo) {
    for (let x = 0; x < len; x += 70 + r() * 40) {
      g.fillStyle = rgba(hexToRgb(w.dark), 0.55); g.fillRect(x, 0, 4, h);
      g.fillStyle = rgba(hexToRgb(w.light), 0.5); g.fillRect(x + 4, 0, 2, h);
    }
    for (let i = 0; i < 60; i++) { g.strokeStyle = rgba(hexToRgb(w.dark), 0.15); g.lineWidth = 1; const y = r() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(len, y + (r() - 0.5) * 4); g.stroke(); }
  } else {
    const dark = hexToRgb(w.dark), light = hexToRgb(w.light);
    const n = Math.round(120 * (w.grain + 0.2));
    for (let i = 0; i < n; i++) {
      const y0 = r() * h, amp = 2 + r() * 10, fr = 0.002 + r() * 0.01, ph = r() * 6;
      g.strokeStyle = r() < 0.6 ? rgba(dark, 0.1 + r() * 0.3 * w.grain) : rgba(light, 0.06 + r() * 0.2 * w.grain);
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      for (let x = 0; x <= len; x += 8) {
        const y = y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1 + ph * 2) * amp * 0.3;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // a few knots / figure
    for (let i = 0; i < 4 * w.grain; i++) {
      const x = r() * len, y = r() * h;
      g.fillStyle = rgrad(g, x, y, 0, 14 + r() * 20, [[0, rgba(dark, 0.35)], [1, rgba(dark, 0)]]);
      g.beginPath(); g.ellipse(x, y, 40, 10, 0, 0, Math.PI * 2); g.fill();
    }
  }
  woodCache.set(key, c);
  return c;
}

const clothTile = new Map();
/** Fine cloth noise (luminance only), tiled over the bed. */
function clothNoise(px) {
  const key = Math.round(px);
  let c = clothTile.get(key);
  if (c) return c;
  const S = 256;
  c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const r = rng(99);
  for (let i = 0; i < S * S; i++) {
    const y = Math.floor(i / S);
    const v = 128 + (r() - 0.5) * 50 + Math.sin(y * 0.9) * 6; // a hint of weave
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  clothTile.set(key, c);
  return c;
}

/**
 * Paint the table. Returns { canvas, ox, oy } where (ox, oy) is the pixel
 * position of the table origin (0,0) in the canvas.
 * style: { cloth, wood (WOODS entry), pockets: 'leather'|'brass'|'chrome'|'gold'|'rattan', light }
 */
export function paintTable(T, style, s) {
  const { L, W } = T;
  const spec = T.spec;
  const rail = spec.rail, cush = spec.cushion;
  const pad = 0.06;
  const ext = rail + cush + pad;
  const cw = Math.ceil((L + 2 * ext) * s), ch = Math.ceil((W + 2 * ext) * s);
  const canvas = makeCanvas(cw, ch);
  const g = canvas.getContext('2d');
  const ox = ext * s, oy = ext * s;
  g.setTransform(s, 0, 0, s, ox, oy);
  const wood = style.wood;
  const cloth = style.cloth;
  const clothRgb = hexToRgb(cloth);
  const outer = rail + cush; // distance from the nose line to the outer edge
  const snooker = spec.kind === 'snooker';

  // --- rails: four mitred pieces with the grain along each piece --------
  const rr = snooker ? 0.06 : 0.035;
  const pieces = [
    { pts: [[-outer, -outer], [L + outer, -outer], [L + cush, -cush], [-cush, -cush]], horiz: true },
    { pts: [[-outer, W + outer], [L + outer, W + outer], [L + cush, W + cush], [-cush, W + cush]], horiz: true },
    { pts: [[-outer, -outer], [-cush, -cush], [-cush, W + cush], [-outer, W + outer]], horiz: false },
    { pts: [[L + outer, -outer], [L + cush, -cush], [L + cush, W + cush], [L + outer, W + outer]], horiz: false },
  ];
  const strip = woodStrip(wood);
  g.save();
  roundRectPath(g, -outer, -outer, L + 2 * outer, W + 2 * outer, rr);
  g.clip();
  for (const p of pieces) {
    g.save();
    g.beginPath();
    p.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.clip();
    if (p.horiz) {
      g.drawImage(strip, -outer, p.pts[0][1] < 0 ? -outer : W + cush, L + 2 * outer, rail + 0.002);
    } else {
      g.save();
      g.translate(p.pts[0][0] < 0 ? -cush : L + outer, -outer);
      g.rotate(Math.PI / 2);
      g.drawImage(strip, 0, 0, W + 2 * outer, rail + 0.002);
      g.restore();
    }
    g.restore();
  }
  // varnish: light from above, darker towards the outside, a bevel at the inside
  const gl = (a) => rgba([255, 255, 255], a);
  const varnish = [[0, -outer, 0, -cush], [0, W + outer, 0, W + cush], [-outer, 0, -cush, 0], [L + outer, 0, L + cush, 0]];
  pieces.forEach((p, i) => {
    const [x0, y0, x1, y1] = varnish[i];
    g.save();
    g.beginPath();
    p.pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.clip();
    g.fillStyle = lgrad(g, x0, y0, x1, y1, [[0, 'rgba(0,0,0,0.4)'], [0.16, 'rgba(0,0,0,0.04)'], [0.42, gl(wood.lacquer ? 0.28 : 0.16)], [0.55, gl(0.03)], [0.88, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0.45)']]);
    g.fillRect(-outer, -outer, L + 2 * outer, W + 2 * outer);
    g.restore();
  });
  g.restore();
  // mitre lines
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.2 / s;
  for (const [ax, ay, bx, by] of [[-outer, -outer, -cush, -cush], [L + outer, -outer, L + cush, -cush], [-outer, W + outer, -cush, W + cush], [L + outer, W + outer, L + cush, W + cush]]) {
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
  // outer edge highlight
  g.strokeStyle = gl(0.18);
  g.lineWidth = 2 / s;
  roundRectPath(g, -outer + 1 / s, -outer + 1 / s, L + 2 * outer - 2 / s, W + 2 * outer - 2 / s, rr);
  g.stroke();

  // --- cloth bed (under the cushions too) ---------------------------------
  g.fillStyle = cloth;
  g.fillRect(-cush, -cush, L + 2 * cush, W + 2 * cush);

  // --- pocket holes --------------------------------------------------------
  for (const p of T.pockets) {
    const corner = p.kind === 'corner';
    const hr = corner ? spec.cornerMouth * 0.66 : spec.sideMouth * 0.6;
    const hx = corner ? (p.x < L / 2 ? -cush * 0.35 : L + cush * 0.35) : p.x;
    const hy = corner ? (p.y < W / 2 ? -cush * 0.35 : W + cush * 0.35) : (p.y < W / 2 ? -cush * 0.62 : W + cush * 0.62);
    p.hole = { x: hx, y: hy, r: hr };
    // liner / plate on the rail
    const plate = { leather: ['#2a1a12', '#5a3a26'], brass: ['#8a6420', '#f0cf7a'], chrome: ['#6e747c', '#f4f7fa'], gold: ['#8a6a1a', '#ffe08a'], rattan: ['#6b4a22', '#d8b070'] }[style.pockets] || ['#2a1a12', '#5a3a26'];
    g.save();
    g.beginPath();
    g.arc(hx, hy, hr * 1.45, 0, Math.PI * 2);
    g.fillStyle = rgrad(g, hx - hr * 0.4, hy - hr * 0.5, hr * 0.2, hr * 1.6, [[0, plate[1]], [0.55, plate[0]], [1, shade(plate[0], -0.5)]]);
    g.fill();
    g.restore();
    // the hole itself
    g.beginPath();
    g.arc(hx, hy, hr, 0, Math.PI * 2);
    g.fillStyle = rgrad(g, hx, hy, 0, hr, [[0, '#000'], [0.7, '#050403'], [0.92, '#1a1410'], [1, '#2a2018']]);
    g.fill();
  }

  // --- cushions -------------------------------------------------------------
  const cc = spec.cornerMouth / Math.SQRT2, sm = spec.sideMouth / 2, j = spec.jaw, sj = spec.sideJaw;
  const kC = cush / j, kS = cush / sj;
  const cushions = [
    // top, left half and right half
    [[cc, 0], [L / 2 - sm, 0], [L / 2 - sm + sj * 0.22 * kS, -cush], [cc - j * 0.55 * kC, -cush]],
    [[L / 2 + sm, 0], [L - cc, 0], [L - cc + j * 0.55 * kC, -cush], [L / 2 + sm - sj * 0.22 * kS, -cush]],
    [[cc, W], [L / 2 - sm, W], [L / 2 - sm + sj * 0.22 * kS, W + cush], [cc - j * 0.55 * kC, W + cush]],
    [[L / 2 + sm, W], [L - cc, W], [L - cc + j * 0.55 * kC, W + cush], [L / 2 + sm - sj * 0.22 * kS, W + cush]],
    [[0, cc], [0, W - cc], [-cush, W - cc + j * 0.55 * kC], [-cush, cc - j * 0.55 * kC]],
    [[L, cc], [L, W - cc], [L + cush, W - cc + j * 0.55 * kC], [L + cush, cc - j * 0.55 * kC]],
  ];
  const dark = mix(cloth, '#000000', 0.35), lite = mix(cloth, '#ffffff', 0.12);
  for (const q of cushions) {
    g.beginPath();
    q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    // gradient from the nose (lit) to the rail (shadowed)
    const mx = (q[0][0] + q[1][0]) / 2, my = (q[0][1] + q[1][1]) / 2;
    const bx = (q[2][0] + q[3][0]) / 2, by = (q[2][1] + q[3][1]) / 2;
    g.fillStyle = lgrad(g, mx, my, bx, by, [[0, lite], [0.12, cloth], [0.7, mix(cloth, '#000', 0.18)], [1, dark]]);
    g.fill();
    // nose line
    g.strokeStyle = rgba([255, 255, 255], 0.09);
    g.lineWidth = 1.2 / s;
    g.beginPath(); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.stroke();
  }
  // inner rail edge (where cushion meets wood)
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 2 / s;
  g.strokeRect(-cush, -cush, L + 2 * cush, W + 2 * cush);

  // --- cloth texture and light ----------------------------------------------
  g.save();
  g.beginPath();
  g.rect(-cush, -cush, L + 2 * cush, W + 2 * cush);
  for (const p of T.pockets) { g.moveTo(p.hole.x + p.hole.r, p.hole.y); g.arc(p.hole.x, p.hole.y, p.hole.r, 0, Math.PI * 2, true); }
  g.clip('evenodd');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.22;
  g.fillStyle = g.createPattern(clothNoise(s), 'repeat');
  g.fillRect(0, 0, cw, ch);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.setTransform(s, 0, 0, s, ox, oy);
  // lamps: three pools of light along the table (one broad canopy for snooker)
  const lampsN = snooker ? 1 : 3;
  const lightRgb = hexToRgb(style.light || '#fff4dc');
  g.globalCompositeOperation = 'soft-light';
  for (let i = 0; i < lampsN; i++) {
    const lx = snooker ? L / 2 : L * (0.2 + 0.3 * i), ly = W / 2;
    const rx = snooker ? L * 0.62 : L * 0.27, ry = snooker ? W * 0.8 : W * 0.75;
    g.save();
    g.translate(lx, ly);
    g.scale(rx / ry, 1);
    g.fillStyle = rgrad(g, 0, 0, 0, ry, [[0, rgba(lightRgb, 0.55)], [0.6, rgba(lightRgb, 0.2)], [1, rgba(lightRgb, 0)]]);
    g.fillRect(-ry, -ry, 2 * ry, 2 * ry);
    g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  // vignette towards the cushions
  g.fillStyle = 'rgba(0,0,0,1)';
  const vg = (x0, y0, x1, y1) => lgrad(g, x0, y0, x1, y1, [[0, 'rgba(0,0,0,0.32)'], [1, 'rgba(0,0,0,0)']]);
  g.fillStyle = vg(0, -cush, 0, 0.18); g.fillRect(-cush, -cush, L + 2 * cush, 0.18 + cush);
  g.fillStyle = vg(0, W + cush, 0, W - 0.18); g.fillRect(-cush, W - 0.18, L + 2 * cush, 0.18 + cush);
  g.fillStyle = vg(-cush, 0, 0.18, 0); g.fillRect(-cush, -cush, 0.18 + cush, W + 2 * cush);
  g.fillStyle = vg(L + cush, 0, L - 0.18, 0); g.fillRect(L - 0.18, -cush, 0.18 + cush, W + 2 * cush);
  g.restore();

  // --- markings ----------------------------------------------------------------
  const markA = rgba(mix(cloth, '#ffffff', 0.55) === '' ? [255, 255, 255] : hexToRgb(mix(cloth, '#ffffff', 0.6)), 0.5);
  g.strokeStyle = markA;
  g.fillStyle = markA;
  g.lineWidth = Math.max(1.1 / s, 0.0025);
  if (snooker) {
    const sp = snookerSpots(T);
    g.beginPath(); g.moveTo(sp.baulk, 0); g.lineTo(sp.baulk, W); g.stroke();
    g.beginPath(); g.arc(sp.baulk, W / 2, sp.dR, Math.PI / 2, Math.PI * 1.5); g.stroke();
    for (const v of [2, 3, 4, 5, 6, 7]) { g.beginPath(); g.arc(sp[v].x, sp[v].y, 0.0035, 0, Math.PI * 2); g.fill(); }
  } else {
    g.globalAlpha = 0.6;
    g.setLineDash([0.012, 0.012]);
    g.beginPath(); g.moveTo(L / 4, 0.02); g.lineTo(L / 4, W - 0.02); g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    for (const [x, y] of [[L * 0.75, W / 2], [L / 4, W / 2]]) { g.beginPath(); g.arc(x, y, 0.0045, 0, Math.PI * 2); g.fill(); }
  }

  // --- sights (diamonds) on the rails -------------------------------------------
  if (!snooker) {
    const sightY = -cush - rail * 0.5;
    const pearl = wood.lacquer ? '#20252c' : '#efe9dc';
    const sight = (x, y) => {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
      const d = 0.0085;
      g.fillStyle = lgrad(g, -d, -d, d, d, [[0, '#ffffff'], [0.5, pearl], [1, shade(pearl, -0.35)]]);
      g.fillRect(-d / 2, -d / 2, d, d);
      g.restore();
    };
    for (let i = 1; i < 8; i++) { if (i === 4) continue; sight((L * i) / 8, sightY); sight((L * i) / 8, W - sightY); }
    for (let i = 1; i < 4; i++) { sight(sightY, (W * i) / 4); sight(L - sightY, (W * i) / 4); }
  } else {
    // a brass name plate on the baulk end
    g.fillStyle = lgrad(g, 0, 0, 0, 0.03, [[0, '#f6dc8e'], [1, '#9a7428']]);
    g.save(); g.translate(-cush - rail * 0.5, W / 2); g.rotate(-Math.PI / 2);
    g.fillRect(-0.07, -0.012, 0.14, 0.024);
    g.fillStyle = '#4a3410'; g.font = '700 0.014px "Playfair Display", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PoolnSnooker', 0, 0.001);
    g.restore();
  }
  return { canvas, ox, oy };
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Outer size of the table in metres (for layout). */
export function tableExtent(T) {
  const e = T.spec.rail + T.spec.cushion;
  return { x0: -e, y0: -e, x1: T.L + e, y1: T.W + e };
}
