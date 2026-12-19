// PoolnSnooker – the cue and the players, seen from above.
//
// Everything here draws in table metres (the renderer sets the transform).
// A player is drawn as an overhead figure: shoulders, arms, hands and a
// head with hair or a hat, in the colours of their portrait. When aiming,
// they lean over the cue: the bridge hand sits behind the cue ball, the
// back hand holds the butt and moves with the stroke. While waiting they
// stand by the table with the cue upright.

import { rgba, hexToRgb, mix, shade, lgrad, rgrad } from './kit.js';

/** Draw the cue: tip at (tx, ty), pointing along angle (towards the ball). */
export function drawCue(g, tx, ty, angle, cue, len = 1.47, alpha = 1, shadow = true) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const bx = tx - dx * len, by = ty - dy * len;
  const nx = -dy, ny = dx;
  const wTip = 0.0062, wButt = 0.0155;
  const at = (t) => [tx - dx * len * t, ty - dy * len * t];
  const half = (t) => wTip + (wButt - wTip) * Math.pow(t, 1.15);
  g.save();
  g.globalAlpha = alpha;
  if (shadow) {
    // soft shadow on the cloth, offset away from the lamp
    g.save();
    g.translate(0.018, 0.03);
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineCap = 'round';
    g.lineWidth = wButt * 1.6;
    g.beginPath(); g.moveTo(tx, ty); g.lineTo(bx, by); g.stroke();
    g.restore();
  }
  // body polygon in segments with different materials
  const seg = (t0, t1, fill) => {
    const [x0, y0] = at(t0), [x1, y1] = at(t1);
    const h0 = half(t0), h1 = half(t1);
    g.beginPath();
    g.moveTo(x0 + nx * h0, y0 + ny * h0);
    g.lineTo(x1 + nx * h1, y1 + ny * h1);
    g.lineTo(x1 - nx * h1, y1 - ny * h1);
    g.lineTo(x0 - nx * h0, y0 - ny * h0);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  const cyl = (c) => {
    const [x0, y0] = at(0.5);
    const h = half(0.5);
    return lgrad(g, x0 + nx * h, y0 + ny * h, x0 - nx * h, y0 - ny * h, [[0, shade(c, 0.35)], [0.3, shade(c, 0.12)], [0.65, c], [1, shade(c, -0.45)]]);
  };
  seg(0, 0.008, '#2f6fd0'); // chalked tip
  seg(0.008, 0.022, '#f4f1ea'); // ferrule
  seg(0.022, 0.52, cyl(cue.shaft));
  seg(0.52, 0.535, cyl(cue.ring)); // joint
  seg(0.535, 0.97, cyl(cue.butt));
  // inlay points on the butt
  for (let i = 0; i < 4; i++) {
    const t0 = 0.6 + i * 0.07;
    const [x0, y0] = at(t0), [x1, y1] = at(t0 + 0.05);
    const h = half(t0 + 0.02) * 0.55;
    g.beginPath();
    g.moveTo(x0, y0); g.lineTo(x1 + nx * h, y1 + ny * h); g.lineTo(x1 - nx * h, y1 - ny * h); g.closePath();
    g.fillStyle = rgba(hexToRgb(cue.inlay), 0.85);
    g.fill();
  }
  seg(0.75, 0.765, cyl(cue.ring));
  seg(0.97, 1, '#111'); // bumper
  // specular streak
  const [sx0, sy0] = at(0.03), [sx1, sy1] = at(0.96);
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 0.0022;
  g.beginPath(); g.moveTo(sx0 + nx * wTip * 0.4, sy0 + ny * wTip * 0.4); g.lineTo(sx1 + nx * wButt * 0.45, sy1 + ny * wButt * 0.45); g.stroke();
  g.restore();
}

/** Figure colours from an avatar spec (see avatars.js NAMED). */
export function figureFrom(spec, fallbackShirt = '#2b3a55') {
  const s = spec || {};
  return {
    skin: s.skin || '#e8bd9a',
    hair: s.hairStyle === 'bald' ? (s.skin || '#e8bd9a') : (s.hair || '#3a2a20'),
    bald: s.hairStyle === 'bald' || s.hairStyle === 'buzz',
    long: ['long', 'wavy', 'curly', 'afro', 'ponytail', 'bun'].includes(s.hairStyle),
    afro: s.hairStyle === 'afro',
    hat: s.hat && s.hat !== 'none' && s.hat !== 'tiara' ? s.hat : null,
    hatColor: s.hatColor || '#222',
    shirt: s.clothes || fallbackShirt,
    trim: s.shirt || mix(s.clothes || fallbackShirt, '#ffffff', 0.5),
  };
}

/**
 * Draw a figure. pose: { x, y, face (radians, direction the body faces),
 *   mode: 'aim' | 'idle', bridge: {x,y}, hand: {x,y}, cueTip/cueAngle for idle,
 *   lean 0..1, breathe 0..1 }
 */
export function drawFigure(g, f, pose, alpha = 1) {
  const { x, y, face } = pose;
  const cos = Math.cos(face), sin = Math.sin(face);
  // local -> world: forward = (cos, sin), right = (-sin, cos)
  const W = (fx, rx) => [x + cos * fx - sin * rx, y + sin * fx + cos * rx];
  g.save();
  g.globalAlpha = alpha;
  const shoulderW = 0.235, depth = 0.115;
  const breathe = 1 + Math.sin((pose.breathe || 0) * Math.PI * 2) * 0.012;
  const sl = W(0.0, -shoulderW), sr = W(0.0, shoulderW);
  const skin = f.skin;

  // shadow of the whole figure
  g.save();
  g.translate(0.05, 0.08);
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath();
  g.ellipse(x, y, shoulderW * 1.1, depth * 1.3, face + Math.PI / 2, 0, Math.PI * 2);
  g.fill();
  if (pose.mode === 'aim') {
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 0.085;
    g.beginPath(); g.moveTo(sl[0], sl[1]); g.lineTo(pose.bridge.x, pose.bridge.y); g.stroke();
    g.beginPath(); g.moveTo(sr[0], sr[1]); g.lineTo(pose.hand.x, pose.hand.y); g.stroke();
  }
  g.restore();

  const arm = (from, to, elbowSide) => {
    // two-segment arm with a slight elbow bend
    const mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2;
    const dx = to[0] - from[0], dy = to[1] - from[1], d = Math.hypot(dx, dy) || 1;
    const bend = Math.max(0, 0.5 - d) * 0.35 + 0.02;
    const ex = mx + (-dy / d) * bend * elbowSide, ey = my + (dx / d) * bend * elbowSide;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = shade(f.shirt, -0.25);
    g.lineWidth = 0.088;
    g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(ex, ey); g.lineTo(to[0], to[1]); g.stroke();
    g.strokeStyle = f.shirt;
    g.lineWidth = 0.07;
    g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(ex, ey); g.lineTo(to[0] * 0.8 + ex * 0.2, to[1] * 0.8 + ey * 0.2); g.stroke();
    // forearm skin and hand
    g.strokeStyle = skin;
    g.lineWidth = 0.05;
    g.beginPath(); g.moveTo(to[0] * 0.75 + ex * 0.25, to[1] * 0.75 + ey * 0.25); g.lineTo(to[0], to[1]); g.stroke();
    g.fillStyle = rgrad(g, to[0] - 0.01, to[1] - 0.01, 0.005, 0.04, [[0, shade(skin, 0.15)], [1, shade(skin, -0.2)]]);
    g.beginPath(); g.arc(to[0], to[1], 0.034, 0, Math.PI * 2); g.fill();
  };

  // torso (shoulders seen from above)
  g.save();
  g.translate(x, y);
  g.rotate(face);
  g.scale(breathe, breathe);
  g.fillStyle = rgrad(g, -0.02, -0.04, 0.02, shoulderW * 1.15, [[0, shade(f.shirt, 0.28)], [0.55, f.shirt], [1, shade(f.shirt, -0.45)]]);
  g.beginPath();
  g.ellipse(0, 0, depth, shoulderW, 0, 0, Math.PI * 2);
  g.fill();
  // collar
  g.fillStyle = f.trim;
  g.beginPath(); g.ellipse(0.015, 0, 0.045, 0.075, 0, 0, Math.PI * 2); g.fill();
  g.restore();

  if (pose.mode === 'aim') {
    arm(sr, [pose.hand.x, pose.hand.y], 1);
    if (pose.cue) drawCue(g, pose.cue.tx, pose.cue.ty, pose.cue.angle, pose.cue.style, 1.47, 1, false);
    arm(sl, [pose.bridge.x, pose.bridge.y], -1);
    // bridge fingers spread on the cloth
    g.fillStyle = shade(skin, -0.05);
    for (let i = -2; i <= 2; i++) {
      const a = pose.cueAngle + Math.PI / 2 + i * 0.35;
      g.beginPath();
      g.ellipse(pose.bridge.x + Math.cos(a) * 0.035, pose.bridge.y + Math.sin(a) * 0.035, 0.022, 0.008, a, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // idle: arms down, cue held upright next to the body
    const hand = W(0.09, shoulderW * 0.95);
    arm(sr, hand, 1);
    arm(sl, W(0.06, -shoulderW * 0.9), -1);
    g.fillStyle = '#2f6fd0';
    g.beginPath(); g.arc(hand[0] + cos * 0.025, hand[1] + sin * 0.025, 0.011, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f1ea';
    g.beginPath(); g.arc(hand[0] + cos * 0.025, hand[1] + sin * 0.025, 0.007, 0, Math.PI * 2); g.fill();
  }

  // head
  const lean = pose.mode === 'aim' ? 0.09 : 0.02;
  const [hx, hy] = W(lean, pose.mode === 'aim' ? 0.05 : 0);
  const hr = 0.088;
  g.fillStyle = rgrad(g, hx - 0.02, hy - 0.03, 0.01, hr * 1.4, [[0, shade(skin, 0.15)], [1, shade(skin, -0.3)]]);
  g.beginPath(); g.arc(hx, hy, hr * 0.92, 0, Math.PI * 2); g.fill();
  if (f.hat) {
    const brim = { cowboy: 0.2, wide: 0.19, fedora: 0.14, tophat: 0.12, bowler: 0.115, chef: 0.1, fur: 0.11, beret: 0.1, cap: 0.1, visor: 0.12, flat: 0.12 }[f.hat] || 0.11;
    g.fillStyle = rgrad(g, hx - 0.03, hy - 0.04, 0.01, brim * 1.2, [[0, shade(f.hatColor, 0.25)], [1, shade(f.hatColor, -0.35)]]);
    g.beginPath(); g.arc(hx, hy, brim, 0, Math.PI * 2); g.fill();
    g.fillStyle = shade(f.hatColor, f.hat === 'chef' ? -0.05 : 0.12);
    g.beginPath(); g.arc(hx, hy, Math.min(brim, hr) * 0.85, 0, Math.PI * 2); g.fill();
    if (f.hat === 'cap' || f.hat === 'visor') {
      g.fillStyle = shade(f.hatColor, -0.2);
      g.beginPath(); g.ellipse(hx + cos * 0.09, hy + sin * 0.09, 0.05, 0.08, face, 0, Math.PI * 2); g.fill();
    }
  } else if (!f.bald || f.hair !== skin) {
    const hrr = f.afro ? hr * 1.45 : f.long ? hr * 1.12 : hr;
    g.fillStyle = rgrad(g, hx - 0.025, hy - 0.035, 0.01, hrr * 1.3, [[0, shade(f.hair, 0.35)], [0.6, f.hair], [1, shade(f.hair, -0.4)]]);
    g.beginPath();
    if (f.long) g.ellipse(hx - cos * 0.03, hy - sin * 0.03, hrr, hrr * 0.95, face, 0, Math.PI * 2);
    else g.arc(hx - cos * 0.012, hy - sin * 0.012, hrr * (f.bald ? 0.85 : 0.95), 0, Math.PI * 2);
    g.fill();
    // a parting / shine
    g.strokeStyle = rgba([255, 255, 255], 0.12);
    g.lineWidth = 0.008;
    g.beginPath(); g.arc(hx, hy, hrr * 0.6, face + Math.PI * 0.8, face + Math.PI * 1.3); g.stroke();
  } else {
    // bald: a shine
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.arc(hx - 0.02, hy - 0.025, 0.025, 0, Math.PI * 2); g.fill();
  }
  // nose hint so the facing reads
  g.fillStyle = shade(skin, -0.1);
  g.beginPath(); g.arc(hx + cos * hr * 0.95, hy + sin * hr * 0.95, 0.014, 0, Math.PI * 2); g.fill();
  g.restore();
}

/** Stance for aiming: where the body, the bridge and the back hand go. */
export function aimPose(cx, cy, angle, R, pull = 0) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const nx = -dy, ny = dx;
  const bridgeD = R + 0.2;
  const bridge = { x: cx - dx * bridgeD, y: cy - dy * bridgeD };
  const handD = R + 0.95 + pull;
  const hand = { x: cx - dx * handD + nx * 0.03, y: cy - dy * handD + ny * 0.03 };
  // body behind the bridge, a little to the left of the cue (right-handed)
  const bodyD = R + 0.62 + pull * 0.2;
  const body = { x: cx - dx * bodyD - nx * 0.13, y: cy - dy * bodyD - ny * 0.13 };
  return { x: body.x, y: body.y, face: angle - 0.35, mode: 'aim', bridge, hand, cueAngle: angle };
}
