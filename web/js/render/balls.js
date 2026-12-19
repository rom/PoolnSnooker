// PoolnSnooker – ball sprites.
//
// Balls are rendered per pixel as real spheres: every pixel's surface
// normal is rotated into the ball's own frame (its orientation follows the
// physics' angular velocity), which decides the colour: stripe band,
// number circle with the digit, spots on a measles cue ball. Lighting
// (two lamp highlights, diffuse, a cloth-tinted rim and ambient occlusion
// at the bottom) is precomputed per size. A sprite is only redrawn when the
// ball has turned or the size changed.

import { makeCanvas } from './kit.js';

const glyphCache = new Map();
function glyph(text) {
  let g = glyphCache.get(text);
  if (g) return g;
  const S = 64;
  const c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#000';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `800 ${text.length > 1 ? 34 : 42}px "Inter", system-ui, sans-serif`;
  if (text.length > 1) x.setTransform(0.86, 0, 0, 1, S * 0.07, 0);
  x.fillText(text, S / 2, S / 2 + 2);
  if (text === '6' || text === '9') { x.setTransform(1, 0, 0, 1, 0, 0); x.fillRect(S * 0.36, S * 0.8, S * 0.28, S * 0.05); }
  const d = x.getImageData(0, 0, S, S).data;
  const a = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) a[i] = d[i * 4 + 3] / 255;
  g = { S, a };
  glyphCache.set(text, g);
  return g;
}

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// light directions (screen frame: x right, y down, z into the screen;
// the viewer looks along +z, so visible normals have nz < 0)
function norm(x, y, z) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
const L1 = norm(-0.32, -0.42, -0.85);
const L2 = norm(0.45, 0.25, -0.86);
const H1 = norm(L1[0], L1[1], L1[2] - 1);
const H2 = norm(L2[0], L2[1], L2[2] - 1);

const mapCache = new Map();
/** Per-size geometry and lighting of a sphere sprite. */
function sphereMap(D) {
  const key = D.toFixed(2);
  let m = mapCache.get(key);
  if (m) return m;
  const S = Math.ceil(D) + 2, r = D / 2, c = S / 2;
  const n = S * S;
  const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
  const cov = new Float32Array(n), dif = new Float32Array(n), spec = new Float32Array(n), rim = new Float32Array(n);
  const idx = [];
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i + 0.5 - c) / r, y = (j + 0.5 - c) / r;
      const d = Math.hypot(x, y);
      const k = j * S + i;
      const cv = Math.max(0, Math.min(1, (1 - d) * r + 0.5));
      if (cv <= 0) continue;
      const dd = Math.min(d, 0.9999);
      const sx = d > 0 ? (x / d) * dd : 0, sy = d > 0 ? (y / d) * dd : 0;
      const sz = -Math.sqrt(Math.max(0, 1 - dd * dd));
      nx[k] = sx; ny[k] = sy; nz[k] = sz;
      cov[k] = cv;
      const df = Math.max(0, sx * L1[0] + sy * L1[1] + sz * L1[2]) * 0.8 + Math.max(0, sx * L2[0] + sy * L2[1] + sz * L2[2]) * 0.25;
      dif[k] = df;
      const h1 = Math.max(0, sx * H1[0] + sy * H1[1] + sz * H1[2]);
      const h2 = Math.max(0, sx * H2[0] + sy * H2[1] + sz * H2[2]);
      spec[k] = Math.pow(h1, 90) * 1.15 + Math.pow(h1, 14) * 0.12 + Math.pow(h2, 120) * 0.45;
      rim[k] = Math.pow(1 + sz, 2.2); // 0 at the centre, 1 at the silhouette
      idx.push(k);
    }
  }
  m = { S, r, nx, ny, nz, cov, dif, spec, rim, idx: Int32Array.from(idx) };
  mapCache.set(key, m);
  return m;
}

/** Rotation matrix (row-major 3x3) helpers. */
export function rotAxis(ax, ay, az, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  return [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay,
    t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax,
    t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c];
}
export function matMul(a, b) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}

/**
 * Appearance of a ball: { base, stripe, number, ink, white, dots, logo, plain }.
 */
export class BallPainter {
  constructor() {
    this.sprites = new Map(); // id -> { canvas, key }
    this.cloth = [30, 110, 60];
  }

  setCloth(color) { this.cloth = hex(color); this.sprites.clear(); }
  reset() { this.sprites.clear(); }

  /** Sprite canvas for a ball. orient: 3x3 matrix (body -> screen). */
  sprite(id, look, D, orient, version) {
    const key = `${D.toFixed(2)}|${version}`;
    let e = this.sprites.get(id);
    if (e && e.key === key) return e.canvas;
    const m = sphereMap(D);
    if (!e || e.canvas.width !== m.S) {
      const canvas = makeCanvas(m.S, m.S);
      e = { canvas, ctx: canvas.getContext('2d'), img: null };
      this.sprites.set(id, e);
    }
    e.key = key;
    if (!e.img || e.img.width !== m.S) e.img = e.ctx.createImageData(m.S, m.S);
    this.paint(e.img.data, m, look, orient);
    e.ctx.putImageData(e.img, 0, 0);
    return e.canvas;
  }

  paint(out, m, look, M) {
    out.fill(0);
    const base = look.baseRgb || (look.baseRgb = hex(look.base));
    const white = look.whiteRgb || (look.whiteRgb = hex(look.white || '#f8f4e8'));
    const ink = look.inkRgb || (look.inkRgb = hex(look.ink || '#111111'));
    const dotC = [200, 30, 40];
    const g = look.number ? glyph(look.number) : null;
    const cloth = this.cloth;
    const aa = 1.6 / m.r;
    const stripeW = 0.5, numCos = 0.925, numSin = Math.sqrt(1 - numCos * numCos);
    // inverse rotation = transpose
    const m00 = M[0], m01 = M[3], m02 = M[6], m10 = M[1], m11 = M[4], m12 = M[7], m20 = M[2], m21 = M[5], m22 = M[8];
    const idx = m.idx;
    for (let q = 0; q < idx.length; q++) {
      const k = idx[q];
      const x = m.nx[k], y = m.ny[k], z = m.nz[k];
      // body coordinates
      const bx = m00 * x + m01 * y + m02 * z;
      const by = m10 * x + m11 * y + m12 * z;
      const bz = m20 * x + m21 * y + m22 * z;
      let r, gg, b;
      if (look.plain) { r = base[0]; gg = base[1]; b = base[2]; }
      else {
        // stripe band or solid colour
        let t;
        if (look.stripe) {
          const e = Math.abs(bz);
          t = Math.max(0, Math.min(1, (stripeW - e) / aa + 0.5));
        } else t = look.cue ? 0 : 1;
        r = white[0] + (base[0] - white[0]) * t;
        gg = white[1] + (base[1] - white[1]) * t;
        b = white[2] + (base[2] - white[2]) * t;
        // number circles at the ±X poles
        if (g) {
          const ax = Math.abs(bx);
          const wc = Math.max(0, Math.min(1, (ax - numCos) / (aa * 0.5) + 0.5));
          if (wc > 0) {
            r += (white[0] - r) * wc; gg += (white[1] - gg) * wc; b += (white[2] - b) * wc;
            const u = (bx > 0 ? by : -by) / numSin, v = bz / numSin;
            const gx = Math.floor((u * 0.5 + 0.5) * g.S), gy = Math.floor((v * 0.5 + 0.5) * g.S);
            if (gx >= 0 && gy >= 0 && gx < g.S && gy < g.S) {
              const a = g.a[gy * g.S + gx] * wc;
              r += (ink[0] - r) * a; gg += (ink[1] - gg) * a; b += (ink[2] - b) * a;
            }
          }
        }
        if (look.dots) {
          const mx = Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz));
          const a = Math.max(0, Math.min(1, (mx - 0.972) / (aa * 0.35) + 0.5));
          r += (dotC[0] - r) * a; gg += (dotC[1] - gg) * a; b += (dotC[2] - b) * a;
        } else if (look.logo) {
          const a = Math.max(0, Math.min(1, (bx - 0.955) / (aa * 0.4) + 0.5)) * (bx < 0.985 ? 1 : 0.15);
          r += (dotC[0] - r) * a; gg += (dotC[1] - gg) * a; b += (dotC[2] - b) * a;
        }
      }
      // lighting
      const ao = 0.75 + 0.25 * Math.max(0, Math.min(1, 0.6 - y * 0.5)); // a little darker towards the bottom
      const lit = (0.26 + 0.86 * m.dif[k]) * ao;
      const rim = m.rim[k] * 0.35;
      const sp = m.spec[k] * 255;
      let R = r * lit * (1 - rim) + cloth[0] * rim * 0.55 + sp;
      let Gc = gg * lit * (1 - rim) + cloth[1] * rim * 0.55 + sp;
      let B = b * lit * (1 - rim) + cloth[2] * rim * 0.55 + sp;
      const o = k * 4;
      out[o] = R > 255 ? 255 : R;
      out[o + 1] = Gc > 255 ? 255 : Gc;
      out[o + 2] = B > 255 ? 255 : B;
      out[o + 3] = m.cov[k] * 255;
    }
  }
}

/** Appearance for a ball id from the rules' info and the chosen sets. */
export function ballLook(info, set, cueStyle, uk, snookerColours) {
  if (!info) return { base: '#888888', plain: true };
  if (info.kind === 'cue') {
    return { base: set.white, white: set.white, cue: true, dots: cueStyle === 'dots', logo: cueStyle === 'logo', plain: cueStyle === 'plain' };
  }
  if (info.kind === 'red' && info.value === 1) return { base: snookerColours.red, plain: true };
  if (info.kind === 'colour') return { base: snookerColours[info.value], plain: true };
  if (uk) {
    if (info.kind === 'eight') return { base: uk.black, plain: true };
    return { base: uk[info.kind], plain: true };
  }
  const n = info.num;
  const col = set.colors[(n - 1) % 8];
  if (n === 8) return { base: col, number: '8', ink: set.ink, white: set.white };
  return { base: n > 8 ? set.colors[(n - 9) % 8] : col, stripe: n > 8, number: String(n), ink: set.ink, white: set.white };
}
