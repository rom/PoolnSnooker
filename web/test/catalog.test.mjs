// The client's catalogue must match the server's (internal/game/catalog.go
// and internal/config/config.go): ids of rules, venues, opponents,
// difficulties, themes and the tour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RULESETS } from '../js/rules.js';
import { VENUES, OPPONENTS, DIFFICULTIES, TOUR, THEMES } from '../js/data.js';

const go = readFileSync(new URL('../../internal/game/catalog.go', import.meta.url), 'utf8');
const cfg = readFileSync(new URL('../../internal/config/config.go', import.meta.url), 'utf8');
const ids = (block) => [...block.matchAll(/ID:\s*"([^"]+)"/g)].map((m) => m[1]);
const section = (start) => go.slice(go.indexOf(start), go.indexOf('\n}\n', go.indexOf(start)));

test('rule sets', () => assert.deepEqual(ids(section('var Rules = ')).sort(), RULESETS.map((r) => r.id).sort()));

test('venues and their resident opponents', () => {
  const s = section('var Venues');
  const pairs = [...s.matchAll(/ID:\s*"([^"]+)".*Opponent:\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(pairs, VENUES.map((v) => [v.id, v.opponent]));
});

test('opponents', () => {
  const s = go.slice(go.indexOf('var Opponents'), go.indexOf('}', go.indexOf('var Opponents')));
  const list = [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(list.sort(), Object.keys(OPPONENTS).sort());
});

test('difficulties', () => assert.deepEqual(ids(section('var Difficulties')), DIFFICULTIES.map((d) => d.id)));

test('tour', () => {
  const s = section('var Tour');
  const stops = [...s.matchAll(/\{(\d+),\s*"([^"]+)",\s*"([^"]+)",\s*(\d+)\}/g)].map((m) => ({ level: +m[1], venue: m[2], rules: m[3], raceTo: +m[4] }));
  assert.deepEqual(stops, TOUR);
});

test('themes', () => {
  const m = /Themes\s*=\s*\[\]string\{([^}]*)\}/.exec(cfg);
  assert.ok(m, 'config.Themes not found');
  const list = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(list, THEMES.map((t) => t.id));
});
