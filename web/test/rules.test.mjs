// Rules tests: node --test web/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABLES, buildTable, makeBall } from '../js/physics.js';
import { createRules, newFrameState, CUE, RED_BASE } from '../js/rules.js';

function setup(id, breaker = 0) {
  const rules = createRules(id);
  const T = buildTable(TABLES[rules.def.table]);
  let s = 7;
  const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const balls = rules.rack(T, rng).map((b) => makeBall(b.id, b.x, b.y));
  const st = newFrameState(id, breaker);
  return { rules, T, balls, st };
}

const log = (o = {}) => ({ cue: CUE, firstContact: null, potted: [], cushionAfterContact: false, cushionBalls: new Set(), ballsHit: new Set(), cueCushionsBeforeContact: 0, contacts: [], ...o });
const pot = (balls, ids, pocket = 0) => ids.map((id) => { const b = balls.find((x) => x.id === id); b.on = false; return { id, pocket }; });

test('8-ball: the first legal pot after the break assigns the groups', () => {
  const { rules, T, balls, st } = setup('8ball');
  rules.evaluate(st, log({ firstContact: 1, cushionAfterContact: true }), balls, T); // break, nothing potted
  assert.equal(st.turn, 1);
  const out = rules.evaluate(st, log({ firstContact: 11, potted: pot(balls, [11]) }), balls, T);
  assert.equal(out.foul, false);
  assert.equal(st.groups[1], 'stripe');
  assert.equal(st.groups[0], 'solid');
  assert.equal(out.continue, true);
  assert.equal(st.turn, 1);
});

test('8-ball: a scratch is a foul with ball in hand anywhere', () => {
  const { rules, T, balls, st } = setup('8ball');
  st.isBreak = false;
  const out = rules.evaluate(st, log({ firstContact: 3, potted: pot(balls, [CUE]) }), balls, T);
  assert.equal(out.foul, true);
  assert.equal(st.turn, 1);
  assert.equal(st.ballInHand, 'anywhere');
});

test('8-ball: potting the 8 early loses the frame', () => {
  const { rules, T, balls, st } = setup('8ball');
  st.isBreak = false;
  st.groups = ['solid', 'stripe'];
  rules.evaluate(st, log({ firstContact: 2, potted: pot(balls, [8]) }), balls, T);
  assert.equal(st.over, true);
  assert.equal(st.winner, 1);
});

test('8-ball: the 8 potted on the break is re-spotted', () => {
  const { rules, T, balls, st } = setup('8ball');
  const out = rules.evaluate(st, log({ firstContact: 1, potted: pot(balls, [8]) }), balls, T);
  assert.equal(st.over, false);
  assert.ok(out.respot.includes(8));
  assert.ok(balls.find((b) => b.id === 8).on);
});

test('9-ball: potting the 9 with a legal hit wins, even as a combination', () => {
  const { rules, T, balls, st } = setup('9ball');
  st.isBreak = false;
  rules.evaluate(st, log({ firstContact: 1, potted: pot(balls, [9]) }), balls, T);
  assert.equal(st.over, true);
  assert.equal(st.winner, 0);
});

test('9-ball: hitting a higher ball first is a foul', () => {
  const { rules, T, balls, st } = setup('9ball');
  st.isBreak = false;
  const out = rules.evaluate(st, log({ firstContact: 5, cushionAfterContact: true }), balls, T);
  assert.equal(out.foul, true);
  assert.equal(st.ballInHand, 'anywhere');
});

test('snooker: red then colour scores and the colour is re-spotted', () => {
  const { rules, T, balls, st } = setup('snooker');
  st.isBreak = false;
  let out = rules.evaluate(st, log({ firstContact: RED_BASE, potted: pot(balls, [RED_BASE]) }), balls, T);
  assert.equal(out.foul, false);
  assert.equal(st.scores[0], 1);
  assert.equal(st.ballOn, 'colour');
  out = rules.evaluate(st, log({ firstContact: 7, potted: pot(balls, [7]) }), balls, T);
  assert.equal(st.scores[0], 8);
  assert.ok(out.respot.includes(7));
  assert.ok(balls.find((b) => b.id === 7).on);
  assert.equal(st.ballOn, 'red');
  assert.equal(st.run, 8);
});

test('snooker: a miss gives at least four points to the opponent', () => {
  const { rules, T, balls, st } = setup('snooker');
  st.isBreak = false;
  const out = rules.evaluate(st, log({ firstContact: null }), balls, T);
  assert.equal(out.foul, true);
  assert.equal(st.scores[1], 4);
  assert.equal(st.turn, 1);
});

test('snooker: hitting the black instead of a red costs seven', () => {
  const { rules, T, balls, st } = setup('snooker');
  st.isBreak = false;
  rules.evaluate(st, log({ firstContact: 7 }), balls, T);
  assert.equal(st.scores[1], 7);
});
