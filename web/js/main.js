// PoolnSnooker – screens and start-up.
//
// The page is one full-screen canvas (the table and the room) with DOM
// screens on top. Behind the title screen the computer plays itself in a
// random venue (attract mode). Screens: title, quick match, world tour,
// top 10, settings, how to play, results and the pause menu.

import { h, $, toast, modal, countTo, navigate, segmented, slider, toggle, escapeHTML } from './ui.js';
import * as settings from './settings.js';
import { ACTIONS, QUALITIES } from './settings.js';
import { setHandler, captureKey } from './input.js';
import { api } from './api.js';
import { AudioEngine } from './audio.js';
import { framed, exitGame, canExit } from './arcade.js';
import { avatarURL, CHARACTERS } from './avatars.js';
import { Renderer } from './render/renderer.js';
import { Game } from './game.js';
import { RULESETS } from './rules.js';
import { DIFFICULTIES, VENUES, venue as venueInfo, OPPONENTS, TOUR, CLOTHS, RAILS, BALLSETS, CUEBALLS, THEMES, CUES, AVATARS } from './data.js';

const app = $('#app');
const hudRoot = $('#hud-root');
const canvas = $('#stage');
const renderer = new Renderer(canvas);
let audio = null;
let info = { title: 'PoolnSnooker', exitUrl: '', topN: 10, defaults: {} };
let profile = null;
let game = null; // the match or the attract mode

/* ============================================================== start-up */

function applyLook() {
  const s = settings.get();
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.classList.toggle('large-text', !!s.largeText);
  root.classList.toggle('reduce-motion', !!s.reduceMotion);
  root.classList.toggle('framed', framed);
  renderer.setQuality(s.quality);
}

function initAudio() {
  if (audio) { audio.unlock(); return; }
  try {
    const s = settings.get();
    audio = new AudioEngine({ musicVolume: s.muted ? 0 : s.music, sfxVolume: s.muted ? 0 : s.sfx });
    audio.unlock();
    playMusicFor(currentTrack);
  } catch { audio = null; }
}
let currentTrack = 'menu';
function playMusicFor(track) {
  currentTrack = track;
  const s = settings.get();
  if (!audio) return;
  const t = s.musicTrack !== 'venue' && s.musicTrack ? s.musicTrack : track;
  audio.playMusic(t);
}
function applyVolumes() {
  if (!audio) return;
  const s = settings.get();
  audio.setMusicVolume(s.muted ? 0 : s.music);
  audio.setSfxVolume(s.muted ? 0 : s.sfx);
}
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, initAudio, { once: false, passive: true });

function sfx(name, o) { if (audio) audio.sfx(name, o); }

async function boot() {
  applyLook();
  settings.onChange((s, patch) => {
    if ('theme' in patch || 'largeText' in patch || 'reduceMotion' in patch || 'quality' in patch) applyLook();
    if ('music' in patch || 'sfx' in patch || 'muted' in patch) applyVolumes();
    if ('musicTrack' in patch) playMusicFor(currentTrack);
  });
  try {
    info = await api.info();
    document.title = info.title || 'PoolnSnooker';
    if (!localStorage.getItem('poolnsnooker.settings.v1') && info.defaults && info.defaults.theme) settings.set({ theme: info.defaults.theme });
  } catch (e) { toast(e.message, 'error', 5000); }
  await loadProfile();
  startAttract();
  showTitle();
  addEventListener('resize', () => renderer.invalidate());
}

async function loadProfile() {
  const name = settings.get().name;
  if (!name) { profile = null; return; }
  try { profile = await api.profile(name); } catch { profile = null; }
}

/* ============================================================== attract */

function startAttract() {
  stopGame();
  const v = VENUES[Math.floor(Math.random() * VENUES.length)];
  const rules = ['8ball', '9ball', 'uk8ball', 'snooker6', '10ball'][Math.floor(Math.random() * 5)];
  const others = Object.keys(OPPONENTS).filter((k) => k !== v.opponent);
  game = new Game({ renderer, audio: null, hud: hudRoot, attract: true, attractOther: others[Math.floor(Math.random() * others.length)],
    setup: { name: 'CPU', rules, venue: v.id, difficulty: 'hard', raceTo: 9, opponent: v.opponent, tour: 0 } });
  game.start();
  playMusicFor('menu');
}

function stopGame() {
  if (game) { game.stop(); game = null; }
  hudRoot.replaceChildren();
}

/* ============================================================== screens */

let screenHandler = null;
function screen(el, handler, cls = '') {
  app.replaceChildren(el);
  app.className = `screen-host ${cls}`;
  screenHandler = handler || null;
  setHandler((a, e) => {
    if (screenHandler && screenHandler(a, e)) return true;
    if (['left', 'right', 'up', 'down'].includes(a)) { navigate(a, app); return true; }
    if (a === 'confirm' && document.activeElement && app.contains(document.activeElement) && document.activeElement.tagName !== 'INPUT') { document.activeElement.click(); return true; }
    if (a === 'music') { toggleMusic(); return true; }
    if (a === 'fullscreen') { toggleFullscreen(); return true; }
    return false;
  }, true);
  requestAnimationFrame(() => {
    const f = el.querySelector('[autofocus]') || el.querySelector('.btn-primary') || el.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  });
}

function toggleMusic() {
  const s = settings.get();
  settings.set({ music: s.music > 0 ? 0 : 0.5 });
  toast(settings.get().music > 0 ? 'Music on' : 'Music off');
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } catch { /* not allowed */ }
}

function backBtn(onClick = showTitle) {
  return h('button', { class: 'btn btn-ghost back', onClick: () => { sfx('click'); onClick(); } }, '‹ Back');
}

function panel(title, ...body) {
  return h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, backBtn(), h('h2', {}, title)), h('div', { class: 'panel-body' }, ...body));
}

/* ---------------------------------------------------------------- title */

function playerCard() {
  const s = settings.get();
  if (!s.name) {
    return h('button', { class: 'player-card empty', onClick: () => askName().then(showTitle) },
      h('img', { src: avatarURL(s.avatar || 'player'), alt: '' }), h('div', {}, h('b', {}, 'Who is playing?'), h('small', {}, 'Choose your name to earn XP and get on the top 10')));
  }
  const p = profile || { level: 1, title: 'Rack Boy', xp: 0, levelXp: 0, nextXp: 100 };
  const frac = p.nextXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextXp - p.levelXp) : 0;
  const bar = h('div', { class: 'xpbar' }, h('div', { class: 'xpfill' }));
  bar.firstChild.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac)).toFixed(3)})`;
  return h('button', { class: 'player-card', title: 'Change name or portrait', onClick: () => showSettings('player') },
    h('img', { src: avatarURL(s.avatar || 'player'), alt: '' }),
    h('div', { class: 'pc-info' }, h('b', {}, s.name), h('small', {}, `Level ${p.level} · ${p.title}`), bar,
      h('small', { class: 'pc-xp' }, `${p.xp.toLocaleString()} XP · ${Math.max(0, p.nextXp - p.xp).toLocaleString()} to next level`)));
}

function showTitle() {
  if (!game || !game.attract) startAttract();
  const items = [
    h('button', { class: 'btn btn-primary btn-xl', onClick: () => { sfx('click'); showQuick(); } }, 'Quick match'),
    h('button', { class: 'btn btn-xl', onClick: () => { sfx('click'); showTour(); } }, 'World tour'),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showTop(); } }, 'Top 10'),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showSettings(); } }, 'Settings'),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showHelp(); } }, 'How to play'),
  ];
  if (canExit(info.exitUrl)) items.push(h('button', { class: 'btn btn-ghost', onClick: () => exitGame(info.exitUrl) }, framed ? 'Back to the arcade' : 'Exit'));
  const el = h('div', { class: 'title-screen' },
    h('div', { class: 'logo' }, h('div', { class: 'logo-balls' }, ...['b1', 'b2', 'b3'].map((c) => h('span', { class: c }))),
      h('h1', {}, 'Pooln', h('em', {}, 'Snooker')), h('p', { class: 'tagline' }, 'Pool and snooker against the house, from a London pub to a Las Vegas casino.')),
    playerCard(),
    h('nav', { class: 'menu' }, ...items),
    h('footer', { class: 'title-foot' }, `v${info.version || ''}`));
  screen(el, (a) => {
    if (a === 'menu' && canExit(info.exitUrl)) return false;
    return false;
  }, 'title');
}

async function askName() {
  return new Promise((resolve) => {
    const s = settings.get();
    const input = h('input', { type: 'text', maxlength: 16, value: s.name || '', placeholder: 'Your name', autofocus: true, autocomplete: 'nickname', spellcheck: 'false' });
    const err = h('div', { class: 'form-err' });
    const ok = (close) => {
      const v = input.value.trim().replace(/\s+/g, ' ');
      if (!v) { err.textContent = 'Please enter a name.'; return; }
      if (!/^[\p{L}\p{N} _.'-]{1,16}$/u.test(v)) { err.textContent = "Letters, digits, spaces and - _ . ' only (16 at most)."; return; }
      settings.set({ name: v });
      close();
      loadProfile().then(() => resolve(v));
    };
    const m = modal({ title: 'Your name', body: h('div', { class: 'form' }, h('p', {}, 'Your name goes on the top 10 and keeps your XP and tour progress.'), input, err),
      actions: [{ label: 'Cancel', onClick: (c) => { c(); resolve(null); } }, { label: 'Save', primary: true, onClick: ok }], dismissable: true, onClose: () => resolve(settings.get().name || null) });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(m.close); } });
  });
}

/* ---------------------------------------------------------------- thumbnails */

const thumbs = new Map();
function venueThumb(id) {
  if (thumbs.has(id)) return thumbs.get(id);
  const c = document.createElement('canvas');
  const r = new Renderer(c);
  r.fixed = { W: 320, H: 180, dpr: 1 };
  r.setInsets({ top: 6, bottom: 6, left: 6, right: 6 });
  r.zoom = 0.62;
  const v = venueInfo(id);
  const rules = id === 'club' || id === 'penthouse' ? 'snooker6' : id === 'pub' ? 'uk8ball' : '8ball';
  import('./rules.js').then(({ createRules }) => import('./physics.js').then(({ TABLES, buildTable, makeBall }) => import('./game.js').then(({ styleFor }) => {
    const ru = createRules(rules);
    const T = buildTable(TABLES[ru.def.table]);
    let seed = 3;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const balls = ru.rack(T, rng).map((b) => makeBall(b.id, b.x, b.y));
    r.setScene({ T, rules: ru, venue: id, style: { ...styleFor(id, rules), cloth: v.cloth } });
    r.draw({ t: 1, dt: 0, balls, figures: [], reduceMotion: true });
    img.src = c.toDataURL('image/jpeg', 0.82);
  })));
  const img = h('img', { class: 'thumb', alt: '' });
  thumbs.set(id, img);
  return img;
}

/* ---------------------------------------------------------------- quick match */

function lastSetup() {
  const s = settings.get().lastSetup || {};
  const d = info.defaults || {};
  const v = s.venue || d.venue || 'pub';
  return { rules: s.rules || d.rules || '8ball', venue: v, difficulty: s.difficulty || d.difficulty || 'normal', raceTo: s.raceTo || d.raceTo || 3, opponent: s.opponent || venueInfo(v).opponent };
}

function optionCards(items, value, onPick, render) {
  const wrap = h('div', { class: 'cards', role: 'radiogroup' });
  const draw = () => wrap.replaceChildren(...items.map((it) => {
    const b = h('button', { class: `card ${it.id === value ? 'on' : ''}`, role: 'radio', 'aria-checked': String(it.id === value), onClick: () => { value = it.id; sfx('click'); draw(); onPick(it.id); b.focus(); } }, ...render(it));
    return b;
  }));
  draw();
  wrap.set = (v) => { value = v; draw(); };
  return wrap;
}

function showQuick() {
  const su = lastSetup();
  const summary = h('div', { class: 'summary' });
  const upd = () => {
    const r = RULESETS.find((x) => x.id === su.rules), v = venueInfo(su.venue), o = OPPONENTS[su.opponent], d = DIFFICULTIES.find((x) => x.id === su.difficulty);
    summary.replaceChildren(h('img', { src: avatarURL(o.avatar), alt: '' }),
      h('div', {}, h('b', {}, `${r.name} vs ${o.name}`), h('small', {}, `${v.name} · ${d.name} · race to ${su.raceTo}`)));
  };
  let oppCards;
  const rules = optionCards(RULESETS, su.rules, (id) => { su.rules = id; upd(); }, (r) => [h('b', {}, r.name), h('small', {}, r.short)]);
  const venues = optionCards(VENUES, su.venue, (id) => { su.venue = id; su.opponent = venueInfo(id).opponent; oppCards.set(su.opponent); upd(); },
    (v) => [venueThumb(v.id), h('b', {}, v.name), h('small', {}, v.place)]);
  venues.classList.add('cards-venues');
  oppCards = optionCards(Object.entries(OPPONENTS).map(([id, o]) => ({ id, ...o })), su.opponent, (id) => { su.opponent = id; upd(); },
    (o) => [h('img', { class: 'av', src: avatarURL(o.avatar), alt: '' }), h('b', {}, o.name), h('small', {}, o.bio)]);
  oppCards.classList.add('cards-opp');
  const diff = segmented(DIFFICULTIES.map((d) => ({ value: d.id, label: d.short, hint: d.desc })), su.difficulty, (v) => { su.difficulty = v; upd(); diffDesc.textContent = DIFFICULTIES.find((x) => x.id === v).desc; }, 'seg-diff');
  const diffDesc = h('p', { class: 'muted' }, DIFFICULTIES.find((x) => x.id === su.difficulty).desc);
  const race = segmented([1, 2, 3, 4, 5, 7, 9].map((n) => ({ value: n, label: String(n) })), su.raceTo, (v) => { su.raceTo = v; upd(); });
  upd();
  const go = h('button', { class: 'btn btn-primary btn-xl', onClick: () => startMatch({ ...su, tour: 0 }) }, 'Break off');
  screen(panel('Quick match',
    h('h3', {}, 'Game'), rules,
    h('h3', {}, 'Venue'), venues,
    h('h3', {}, 'Opponent'), oppCards,
    h('div', { class: 'row2' }, h('div', {}, h('h3', {}, 'Difficulty'), diff, diffDesc), h('div', {}, h('h3', {}, 'Race to (frames)'), race)),
    h('div', { class: 'go-bar' }, summary, go)), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide');
}

/* ---------------------------------------------------------------- tour */

async function showTour() {
  let diff = lastSetup().difficulty;
  const list = h('div', { class: 'tour' });
  const draw = () => {
    const cleared = (profile && profile.tour && profile.tour[diff]) || 0;
    list.replaceChildren(...TOUR.map((t) => {
      const v = venueInfo(t.venue), o = OPPONENTS[v.opponent], r = RULESETS.find((x) => x.id === t.rules);
      const locked = t.level > cleared + 1;
      const done = t.level <= cleared;
      return h('button', { class: `tour-stop ${locked ? 'locked' : ''} ${done ? 'done' : ''}`, disabled: locked ? true : undefined,
        onClick: () => startMatch({ rules: t.rules, venue: t.venue, difficulty: diff, raceTo: t.raceTo, opponent: v.opponent, tour: t.level }) },
      venueThumb(t.venue),
      h('div', { class: 'ts-num' }, String(t.level)),
      h('div', { class: 'ts-info' }, h('b', {}, v.name), h('small', {}, `${r.name} · race to ${t.raceTo}`), h('small', {}, `vs ${o.name}`)),
      h('img', { class: 'av', src: avatarURL(o.avatar), alt: '' }),
      h('div', { class: 'ts-state' }, locked ? '🔒' : done ? '✓' : 'Play'));
    }));
  };
  const seg = segmented(DIFFICULTIES.map((d) => ({ value: d.id, label: d.short })), diff, (v) => { diff = v; draw(); }, 'seg-diff');
  draw();
  screen(panel('World tour',
    h('p', { class: 'muted' }, 'Eight venues, eight residents. Win a stop to unlock the next one. Each difficulty has its own tour, and tour wins pay bonus XP.'),
    seg, list), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide');
  if (settings.get().name && !profile) { await loadProfile(); draw(); }
}

/* ---------------------------------------------------------------- top 10 */

async function showTop(diff = 'all') {
  const body = h('div', { class: 'top-body' }, h('div', { class: 'loading' }, 'Loading…'));
  const seg = segmented([{ value: 'all', label: 'All' }, ...DIFFICULTIES.map((d) => ({ value: d.id, label: d.short }))], diff, (v) => load(v), 'seg-diff');
  const load = async (d) => {
    try {
      const res = await api.scores(d, info.topN || 10);
      const me = settings.get().name;
      if (!res.entries.length) { body.replaceChildren(h('p', { class: 'empty' }, 'No scores yet. Be the first!')); return; }
      body.replaceChildren(h('table', { class: 'top' },
        h('thead', {}, h('tr', {}, ...['#', 'Player', 'Score', 'Result', 'Game', 'Venue', 'Level', 'Date'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...res.entries.map((e, i) => h('tr', { class: e.name === me ? 'me' : '' },
          h('td', { class: 'rank' }, String(i + 1)),
          h('td', {}, e.name, h('small', {}, DIFFICULTIES.find((x) => x.id === e.difficulty)?.short || '')),
          h('td', { class: 'num' }, e.score.toLocaleString()),
          h('td', {}, `${e.result === 'won' ? 'Won' : 'Lost'} ${e.frames}`, e.bestBreak ? h('small', {}, `best ${e.bestBreak}`) : null),
          h('td', {}, RULESETS.find((r) => r.id === e.rules)?.name || e.rules, e.tour ? h('small', {}, `Tour ${e.tour}`) : null),
          h('td', {}, venueInfo(e.venue).name),
          h('td', { class: 'num' }, String(e.level || '')),
          h('td', {}, new Date(e.date).toLocaleDateString()))))));
    } catch (e) { body.replaceChildren(h('p', { class: 'empty' }, e.message)); }
  };
  screen(panel('Top 10', seg, body), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide');
  load(diff);
}

/* ---------------------------------------------------------------- help */

function helpBody() {
  const keys = (id) => settings.get().keys[id].map((k) => h('kbd', {}, settings.keyName(k)));
  return h('div', { class: 'help' },
    h('h3', {}, 'Controls'),
    h('ul', {},
      h('li', {}, h('b', {}, 'Mouse: '), 'move to aim. Press, pull back and let go to shoot: the further you pull, the harder the shot. The wheel aims finely.'),
      h('li', {}, h('b', {}, 'Touch: '), 'drag on the table to aim, then pull the power bar down and let go. Or put your finger on the cue ball and pull back.'),
      h('li', {}, h('b', {}, 'Keyboard: '), 'aim ', keys('left'), keys('right'), ', fine ', keys('fineLeft'), keys('fineRight'), ', power ', keys('up'), keys('down'), ', shoot ', keys('confirm'), ', spin ', keys('spinUp'), keys('spinDown'), keys('spinLeft'), keys('spinRight'), '.'),
      h('li', {}, h('b', {}, 'Gamepad: '), 'left stick aims, the shoulder buttons aim finely, the triggers set the power, the right stick sets the spin, A shoots, Start pauses.'),
      h('li', {}, h('b', {}, 'Spin: '), 'click the cue ball at the bottom left. Hit high to follow through, low to draw back, to the side to swerve off the cushions.'),
      h('li', {}, h('b', {}, 'Ball in hand: '), 'move the cue ball where you want it (the marked area after a break or a scratch) and click to place it.'),
      h('li', {}, 'Hold ', keys('speed'), ' to fast-forward the balls. ', keys('menu'), ' pauses.')),
    h('h3', {}, 'The games'),
    ...RULESETS.map((r) => h('details', {}, h('summary', {}, h('b', {}, r.name), ' — ', r.short), h("div", {}, ...r.help.map((l) => h("p", {}, l))))),
    h('h3', {}, 'Scoring and XP'),
    h('p', {}, 'Every frame earns XP: more for winning, more on harder levels, and a bonus for winning the match and for tour wins. Your match score counts pots, breaks and wins, scaled by the difficulty, and the best go on the top 10.'));
}

function showHelp() {
  screen(panel('How to play', helpBody()), (a) => { if (a === 'menu' || a === 'help') { showTitle(); return true; } return false; }, 'wide');
}

/* ---------------------------------------------------------------- settings */

function showSettings(tab = 'player', fromGame = null) {
  const s = () => settings.get();
  const tabs = [['player', 'Player'], ['table', 'Table & room'], ['display', 'Display'], ['sound', 'Sound'], ['controls', 'Controls']];
  const body = h('div', { class: 'settings-body' });
  const pick = (label, list, key, opts = {}) => {
    const sel = h('select', { 'aria-label': label, onChange: (e) => { settings.set({ [key]: e.target.value }); opts.after && opts.after(); } },
      ...list.map((o) => { const op = h('option', { value: o.id }, o.name); if (o.id === s()[key]) op.selected = true; return op; }));
    return h('label', { class: 'field' }, h('span', {}, label), sel);
  };
  const render = (t) => {
    tab = t;
    tabBar.set(t);
    if (t === 'player') {
      const name = h('input', { type: 'text', maxlength: 16, value: s().name, placeholder: 'Your name', spellcheck: 'false' });
      name.addEventListener('change', () => {
        const v = name.value.trim().replace(/\s+/g, ' ');
        if (v && !/^[\p{L}\p{N} _.'-]{1,16}$/u.test(v)) { toast("Letters, digits, spaces and - _ . ' only", 'error'); return; }
        settings.set({ name: v }); loadProfile();
      });
      const avs = optionCards([...AVATARS, ...Object.keys(CHARACTERS).filter((k) => !AVATARS.includes(k))].map((id) => ({ id })), s().avatar, (id) => settings.set({ avatar: id }),
        (a) => [h('img', { class: 'av', src: avatarURL(a.id), alt: a.id })]);
      avs.classList.add('cards-av');
      body.replaceChildren(h('label', { class: 'field' }, h('span', {}, 'Name'), name), h('h3', {}, 'Portrait'), avs,
        profile ? h('div', { class: 'stats' }, ...[['Level', `${profile.level} · ${profile.title}`], ['XP', profile.xp.toLocaleString()], ['Matches', `${profile.matchesWon} won of ${profile.matches}`],
          ['Frames', `${profile.framesWon} won of ${profile.framesPlayed}`], ['Balls potted', profile.ballsPotted], ['Best break', profile.bestBreak], ['Best score', profile.bestScore.toLocaleString()]].map(([k, v]) => h('div', {}, h('small', {}, k), h('b', {}, String(v))))) : null);
    } else if (t === 'table') {
      const custom = h('input', { type: 'color', value: s().clothCustom, onInput: (e) => settings.set({ clothCustom: e.target.value, cloth: 'custom' }) });
      body.replaceChildren(
        pick('Cloth', CLOTHS, 'cloth'), h('label', { class: 'field' }, h('span', {}, 'Custom cloth colour'), custom),
        pick('Rails', RAILS, 'rail'), pick('Ball set', BALLSETS, 'ballSet'), pick('Cue ball', CUEBALLS, 'cueBall'), pick('Cue', CUES, 'cue'),
        pick('Room', [{ id: 'venue', name: 'The venue\'s own' }, ...VENUES.map((v) => ({ id: v.id, name: v.name }))], 'room'),
        h('p', { class: 'muted' }, 'Changes apply from the next frame or match.'));
    } else if (t === 'display') {
      body.replaceChildren(
        h('h3', {}, 'Theme'),
        optionCards(THEMES, s().theme, (id) => settings.set({ theme: id }), (th) => [h('span', { class: `swatch sw-${th.id}` }), h('b', {}, th.name), h('small', {}, th.desc)]),
        h('h3', {}, 'Graphics quality'),
        segmented(QUALITIES, s().quality, (v) => settings.set({ quality: v })),
        h('h3', {}, 'Aiming guide'),
        segmented([{ value: 'auto', label: 'By difficulty' }, { value: 'full', label: 'Full' }, { value: 'off', label: 'Off' }], s().guide, (v) => settings.set({ guide: v })),
        slider({ label: 'Aiming speed', min: 0.3, max: 2, step: 0.1, value: s().aimSpeed, fmt: (v) => `${v.toFixed(1)}×`, onInput: (v) => settings.set({ aimSpeed: v }) }),
        toggle('Show the players', s().showPlayers, (v) => settings.set({ showPlayers: v }), 'Draw the people at the table'),
        toggle('Opponent chat', s().quips, (v) => settings.set({ quips: v })),
        toggle('Large text', s().largeText, (v) => settings.set({ largeText: v })),
        toggle('Reduce motion', s().reduceMotion, (v) => settings.set({ reduceMotion: v }), 'Fewer animations'));
    } else if (t === 'sound') {
      const tracks = audio ? audio.musicTracks : [];
      body.replaceChildren(
        slider({ label: 'Music', value: s().music, onInput: (v) => settings.set({ music: v }) }),
        slider({ label: 'Sound effects', value: s().sfx, onInput: (v) => { settings.set({ sfx: v }); sfx('clack', { v: 0.6 }); } }),
        toggle('Mute everything', s().muted, (v) => settings.set({ muted: v })),
        pick('Music', [{ id: 'venue', name: 'The venue\'s own tune' }, ...tracks.map((t2) => ({ id: t2.id, name: `${t2.name} (${t2.style})` }))], 'musicTrack'),
        tracks.length ? null : h('p', { class: 'muted' }, 'Sound starts after the first click or key press.'));
    } else if (t === 'controls') {
      const rows = [];
      let group = '';
      for (const a of ACTIONS) {
        if (a.group !== group) { group = a.group; rows.push(h('h3', {}, group)); }
        const keys = h('span', { class: 'keys' }, ...s().keys[a.id].map((k) => h('kbd', {}, settings.keyName(k))));
        rows.push(h('div', { class: 'bind' }, h('span', {}, a.label), keys,
          h('button', { class: 'btn btn-small', onClick: async (e) => {
            const btn = e.currentTarget; btn.textContent = 'Press a key…';
            const code = await captureKey();
            if (code) {
              const k = { ...s().keys };
              for (const id of Object.keys(k)) k[id] = k[id].filter((c) => c !== code || id === a.id);
              k[a.id] = [code, ...k[a.id].filter((c) => c !== code)].slice(0, 2);
              settings.set({ keys: k });
            }
            render('controls');
          } }, 'Change')));
      }
      body.replaceChildren(...rows, h('button', { class: 'btn', onClick: () => { settings.resetKeys(); render('controls'); } }, 'Reset to defaults'));
    }
  };
  const tabBar = segmented(tabs.map(([v, l]) => ({ value: v, label: l })), tab, (v) => render(v), 'tabs');
  const back = fromGame || showTitle;
  const el = h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, backBtn(back), h('h2', {}, 'Settings')), h('div', { class: 'panel-body' }, tabBar, body));
  render(tab);
  screen(el, (a) => { if (a === 'menu') { back(); return true; } return false; }, 'wide');
}

/* ============================================================== a match */

async function startMatch(setup) {
  initAudio();
  if (!settings.get().name) {
    const n = await askName();
    if (!n) return;
  }
  setup = { ...setup, name: settings.get().name };
  settings.set({ lastSetup: { rules: setup.rules, venue: setup.venue, difficulty: setup.difficulty, raceTo: setup.raceTo, opponent: setup.opponent } });
  let res;
  try {
    res = await api.create(setup);
  } catch (e) { toast(e.message, 'error', 4500); return; }
  profile = res.player;
  stopGame();
  app.replaceChildren();
  app.className = 'screen-host in-game';
  game = new Game({ renderer, audio, hud: hudRoot, setup, matchId: res.id,
    onEnd: (r) => showResults(r),
    onPause: () => pauseMenu(),
    onHelp: () => { game.pause(true); modal({ title: 'How to play', body: helpBody(), className: 'modal-wide', actions: [{ label: 'Close', primary: true }], onClose: () => game && game.pause(false) }); },
    onMusic: toggleMusic, onFullscreen: toggleFullscreen });
  game.player = profile;
  game.start();
  playMusicFor(venueInfo(setup.venue).music);
}

function pauseMenu() {
  if (!game || game.attract || game.paused) return;
  game.pause(true);
  const g = game;
  const resume = () => { g.pause(false); };
  modal({
    title: 'Paused',
    body: h('div', { class: 'pause-body' },
      h('p', {}, `${g.rules.def.name} · ${g.names[0]} ${g.frames[0]} – ${g.frames[1]} ${g.names[1]}`)),
    className: 'modal-pause',
    actions: [
      { label: 'Resume', primary: true, onClick: (c) => { c(); } },
      { label: 'Concede frame', onClick: (c) => { c(); g.concede(); } },
      { label: 'Rules & controls', onClick: (c) => { c(); g.pause(true); modal({ title: 'How to play', body: helpBody(), className: 'modal-wide', actions: [{ label: 'Close', primary: true }], onClose: resume }); } },
      { label: 'Quit match', className: 'btn-danger', onClick: (c) => { c(); quitMatch(); } },
    ],
    onClose: () => { if (game === g && !g.quitting) setTimeout(() => { if (!document.querySelector('.modal-wrap:not(.closing)')) resume(); }, 0); },
  });
}

async function quitMatch() {
  if (!game) return;
  game.quitting = true;
  const id = game.matchId;
  if (id) api.quit(id).catch(() => {});
  stopGame();
  await loadProfile();
  showTitle();
}

async function showResults(r) {
  const { won, frames, res, sub, setup, opponent } = r;
  stopGame();
  if (res && res.player) profile = res.player;
  sfx(won ? 'bigwin' : 'lose');
  if (audio && won) audio.sfx('applause', { amount: 1 });
  const tourNext = won && setup.tour && setup.tour < TOUR.length ? TOUR[setup.tour] : null;
  const score = h('div', { class: 'big-num' }, '0');
  const xp = h('div', { class: 'big-num xp' }, '0');
  const p = profile || { level: 1, title: '', xp: 0, levelXp: 0, nextXp: 100 };
  const bar = h('div', { class: 'xpbar' }, h('div', { class: 'xpfill' }));
  const items = [
    h('button', { class: 'btn btn-primary', onClick: () => startMatch(setup) }, won ? 'Play again' : 'Rematch'),
    tourNext ? h('button', { class: 'btn btn-primary', onClick: () => { const v = venueInfo(tourNext.venue); startMatch({ rules: tourNext.rules, venue: tourNext.venue, difficulty: setup.difficulty, raceTo: tourNext.raceTo, opponent: v.opponent, tour: tourNext.level }); } }, `Next stop: ${venueInfo(tourNext.venue).name}`) : null,
    h('button', { class: 'btn', onClick: () => showTop(setup.difficulty) }, 'Top 10'),
    h('button', { class: 'btn btn-ghost', onClick: showTitle }, 'Menu'),
  ];
  const el = h('section', { class: `panel results ${won ? 'won' : 'lost'}` },
    h('div', { class: 'res-head' },
      h('img', { class: 'av', src: avatarURL(opponent.avatar), alt: '' }),
      h('div', {}, h('h2', {}, won ? 'Match won!' : 'Match lost'), h('p', { class: 'muted' }, `${setup.name} ${frames[0]} – ${frames[1]} ${opponent.name}`),
        setup.tour ? h('p', {}, won ? (setup.tour === TOUR.length ? 'You have won the World Tour!' : `Tour stop ${setup.tour} cleared.`) : `Tour stop ${setup.tour}: try again.`) : null)),
    h('div', { class: 'res-nums' },
      h('div', {}, h('small', {}, 'Match score'), score),
      h('div', {}, h('small', {}, 'XP this match'), xp),
      h('div', {}, h('small', {}, 'Top 10'), h('div', { class: 'big-num' }, sub && sub.rank ? `#${sub.rank}` : '—'))),
    h('div', { class: 'res-level' }, h('small', {}, `Level ${p.level} · ${p.title}`), bar),
    h('nav', { class: 'menu row' }, ...items));
  screen(el, (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'results-host');
  countTo(score, res ? res.matchScore : 0, 1200);
  countTo(xp, r.xp || 0, 1200);
  const frac = p.nextXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextXp - p.levelXp) : 0;
  requestAnimationFrame(() => { bar.firstChild.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac)).toFixed(3)})`; });
  if (sub && sub.rank) setTimeout(() => { toast(`You made #${sub.rank} on the top 10!`, 'gold', 4000); sfx('levelup'); }, 1300);
  playMusicFor('menu');
}

boot();
