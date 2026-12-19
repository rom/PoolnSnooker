// Physics sanity checks: node --test web/test
import test from 'node:test';
import assert from 'node:assert/strict';
import { TABLES, buildTable, makeBall, Sim } from '../js/physics.js';
import { createRules } from '../js/rules.js';

const T = buildTable(TABLES.pool);
const R = T.R;

function shot(height, speed = 2) {
  const cue = makeBall(0, 0.6, T.W / 2), obj = makeBall(1, 1.2, T.W / 2);
  const sim = new Sim(T, [cue, obj]);
  sim.strike(0, 0, speed, 0, height);
  const log = sim.run();
  return { cue, obj, log };
}

test('stun shot: cue ball stops dead at contact when it slides into the ball', () => {
  // with a hard low hit the ball is still sliding with no spin when it arrives
  const cue = makeBall(0, 0.6, T.W / 2), obj = makeBall(1, 1.2, T.W / 2);
  const sim = new Sim(T, [cue, obj]);
  sim.strike(0, 0, 3, 0, -0.12);
  while (sim.log.firstContact === null) sim.step(1 / 240);
  for (let i = 0; i < 60; i++) sim.step(1 / 240);
  const r = { cue };
  assert.equal(sim.log.firstContact, 1);
  assert.ok(Math.abs(r.cue.x - (1.2 - 2 * R)) < 0.15, `cue at ${r.cue.x}`);
});

test('draw shot comes back, follow shot goes through', () => {
  const draw = shot(-0.55, 2);
  const follow = shot(0.5, 1.4);
  assert.ok(draw.cue.x < 1.2 - 2 * R - 0.15, `draw cue at ${draw.cue.x}`);
  assert.ok(follow.cue.x > 1.2 + 0.1 || !follow.cue.on, `follow cue at ${follow.cue.x}`);
});

test('energy: everything stops, nothing leaves the table without a pocket', () => {
  const balls = [makeBall(0, 0.5, 0.5)];
  for (let i = 1; i < 10; i++) balls.push(makeBall(i, 1.5 + (i % 3) * 0.06, 0.4 + Math.floor(i / 3) * 0.06));
  const sim = new Sim(T, balls);
  sim.strike(0, 0.12, 9, 0.3, 0.1);
  sim.run(40);
  assert.equal(sim.moving(), false);
  for (const b of balls) {
    if (!b.on) continue;
    assert.ok(b.x > 0 && b.x < T.L && b.y > 0 && b.y < T.W, `ball ${b.id} at ${b.x},${b.y}`);
  }
});

test('a straight shot into the corner pocket drops', () => {
  const cue = makeBall(0, 0.6, 0.6), obj = makeBall(1, 0.3, 0.3);
  const sim = new Sim(T, [cue, obj]);
  sim.strike(0, Math.atan2(-0.3, -0.3), 2.5, 0, 0);
  const log = sim.run();
  assert.deepEqual(log.potted.map((p) => p.id).includes(1), true, JSON.stringify(log.potted));
  assert.equal(log.potted.find((p) => p.id === 1).pocket, 0);
});

test('side pocket takes a straight ball', () => {
  const cue = makeBall(0, T.L / 2, T.W / 2 + 0.3), obj = makeBall(1, T.L / 2, T.W / 2);
  const sim = new Sim(T, [cue, obj]);
  sim.strike(0, -Math.PI / 2, 2.2);
  const log = sim.run();
  assert.ok(log.potted.some((p) => p.id === 1 && p.pocket === 1), JSON.stringify(log.potted));
});

test('cushion rebound angle and side spin', () => {
  const run = (side) => {
    const b = makeBall(0, 1.0, T.W / 2);
    const sim = new Sim(T, [b]);
    sim.strike(0, -Math.PI / 2, 1.5, side, 0.3);
    sim.step(0.6);
    return b;
  };
  const plain = run(0), right = run(0.5), left = run(-0.5);
  assert.ok(Math.abs(plain.x - 1.0) < 0.02, `plain drifted to ${plain.x}`);
  assert.ok(Math.sign(right.x - 1.0) !== Math.sign(left.x - 1.0), `${right.x} ${left.x}`);
  assert.ok(plain.vy > 0, 'came back off the cushion');
});

test('deterministic', () => {
  const mk = () => { const b = [makeBall(0, 0.5, 0.5), makeBall(1, 1, 0.55), makeBall(2, 1.5, 0.7)]; const s = new Sim(T, b); s.strike(0, 0.05, 6, 0.2, -0.3); s.run(); return b.map((x) => [x.x, x.y, x.on]); };
  assert.deepEqual(mk(), mk());
});

test('a full break spreads the rack', () => {
  let moved = 0;
  const N = 10;
  for (let k = 1; k <= N; k++) {
    let seed = k;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const balls = createRules('8ball').rack(T, rng).map((b) => makeBall(b.id, b.x, b.y));
    const cue = balls.find((b) => b.id === 0);
    Object.assign(cue, { on: true, x: T.L * 0.22, y: T.W / 2 + (rng() - 0.5) * 0.03 });
    const apex = balls.filter((b) => b.id !== 0).reduce((m, b) => (b.x < m.x ? b : m));
    const start = new Map(balls.map((b) => [b.id, [b.x, b.y]]));
    const sim = new Sim(T, balls, { trackRotation: false });
    sim.strike(0, Math.atan2(apex.y - cue.y, apex.x - cue.x), T.spec.breakSpeed * 0.9, 0, -0.1);
    sim.run(30, 1 / 120);
    for (const b of balls) {
      if (b.id === 0) continue;
      const [x, y] = start.get(b.id);
      if (!b.on || Math.hypot(b.x - x, b.y - y) > 0.3) moved++;
    }
  }
  // a real break scatters nearly the whole rack; pair-by-pair collision
  // chains used to leave half of it in place
  assert.ok(moved / N >= 10, `only ${(moved / N).toFixed(1)} of 15 balls moved more than 30 cm`);
});
