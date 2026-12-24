// Self-play: node web/test/selfplay.mjs [rules] [levelA] [levelB] [frames]
import { TABLES, buildTable, makeBall, Sim } from '../js/physics.js';
import { createRules, newFrameState, CUE, ruleEnglish } from '../js/rules.js';
import { AIPlayer } from '../js/ai.js';

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function playFrame(rulesId, levels, seed = 1, verbose = false) {
  const rng = mulberry(seed);
  const rules = createRules(rulesId);
  const T = buildTable(TABLES[rules.def.table]);
  const balls = rules.rack(T, rng).map((b) => makeBall(b.id, b.x, b.y));
  const st = newFrameState(rulesId, seed % 2);
  const ais = levels.map((l, i) => new AIPlayer(l, {}, mulberry(seed * 7 + i)));
  let shots = 0, planMs = 0, pots = [0, 0], fouls = [0, 0];
  while (!st.over && shots < 300) {
    const t0 = performance.now();
    const plan = await ais[st.turn].plan({ T, balls, rules, st });
    planMs += performance.now() - t0;
    const cue = balls.find((b) => b.id === CUE);
    if (plan.place) Object.assign(cue, { x: plan.place.x, y: plan.place.y, on: true, moving: false });
    if (!cue.on) throw new Error('cue ball off the table without ball in hand: ' + JSON.stringify(st));
    const sim = new Sim(T, balls, { trackRotation: false });
    sim.strike(CUE, plan.angle, plan.speed, plan.side, plan.height);
    const log = sim.run(30, 1 / 120);
    const p = st.turn;
    const out = rules.evaluate(st, log, balls, T);
    if (out.foul) fouls[p]++;
    pots[p] += log.potted.filter((x) => x.id !== CUE).length;
    if (verbose) console.log(shots, 'P' + p, plan.kind, plan.note || '', 'pots', log.potted.map((x) => x.id).join(','), out.foul ? 'FOUL ' + ruleEnglish(out.reason) : '', out.continue ? 'cont' : '', JSON.stringify(st.scores), st.ballOn ?? '', st.groups.join('/'));
    shots++;
  }
  return { over: st.over, winner: st.winner, reason: ruleEnglish(st.reason), shots, msPerPlan: planMs / shots, scores: st.scores, pots, fouls, best: st.bestBreak };
}

if (process.argv[1].endsWith('selfplay.mjs')) {
  const [rulesId = '8ball', a = 'normal', b = 'normal', n = '4', v] = process.argv.slice(2);
  const res = [];
  for (let i = 1; i <= Number(n); i++) {
    const r = await playFrame(rulesId, [a, b], i, v === 'v');
    res.push(r);
    console.log(rulesId, a, b, JSON.stringify(r));
  }
  const wins = res.filter((r) => r.winner === 0).length;
  console.log(`A(${a}) won ${wins}/${res.length}; unfinished ${res.filter((r) => !r.over).length}; avg shots ${(res.reduce((s, r) => s + r.shots, 0) / res.length).toFixed(1)}`);
}
