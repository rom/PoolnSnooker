// PoolnSnooker – screens and start-up.
//
// The page is one full-screen canvas (the table and the room) with DOM
// screens on top. Behind the title screen the computer plays itself in a
// random venue (attract mode). Screens: title, quick match, world tour,
// top 10, settings, how to play, results and the pause menu.

import { h, $, fmtNum, toast, modal, countTo, navigate, segmented, slider, toggle, escapeHTML } from './ui.js';
import * as settings from './settings.js';
import { ACTIONS, QUALITIES } from './settings.js';
import { setHandler, captureKey } from './input.js';
import { api, errorText } from './api.js';
import { t, N_, locale, liveText, pickLang, setLang, onLang } from './i18n.js';
import { mountFlags, showFlags } from './flags.js';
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
  audio.playMusic(s.musicTrack !== 'venue' && s.musicTrack ? s.musicTrack : track);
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
  setLang(pickLang(settings.get().lang)); // before the first screen
  mountFlags((lang) => settings.set({ lang }));
  onLang(() => {
    if (game) game.langChanged();
    if (redraw && app.childElementCount) keepScroll(redraw);
  });
  applyLook();
  settings.onChange((s, patch) => {
    if ('theme' in patch || 'largeText' in patch || 'reduceMotion' in patch || 'quality' in patch) applyLook();
    if ('music' in patch || 'sfx' in patch || 'muted' in patch) applyVolumes();
    if ('musicTrack' in patch) playMusicFor(currentTrack);
  });
  try {
    info = await api.info();
    document.title = info.title || 'PoolnSnooker';
    if (!settings.has('theme') && info.defaults && info.defaults.theme) settings.set({ theme: info.defaults.theme });
  } catch (e) { toast(errorText(e), 'error', 5000); }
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
  showFlags(true);
}

/* ============================================================== screens */

let screenHandler = null;
let redraw = null; // shows the current screen again, in the new language

function keepScroll(fn) {
  const top = $('.panel-body')?.scrollTop || 0;
  fn();
  if (top) $('.panel-body').scrollTop = top;
}

function screen(el, handler, cls, again) {
  redraw = again;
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
  toast(settings.get().music > 0 ? t('Music on') : t('Music off'));
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } catch { /* not allowed */ }
}

function backBtn(onClick = showTitle) {
  return h('button', { class: 'btn btn-ghost back', onClick: () => { sfx('click'); onClick(); } }, '‹ ' + t('Back'));
}

function panel(title, ...body) {
  return h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, backBtn(), h('h2', {}, title)), h('div', { class: 'panel-body' }, ...body));
}

/* ---------------------------------------------------------------- title */

function playerCard() {
  const s = settings.get();
  if (!s.name) {
    return h('button', { class: 'player-card empty', onClick: () => askName().then(showTitle) },
      h('img', { src: avatarURL(s.avatar || 'player'), alt: '' }), h('div', {}, h('b', {}, t('Who is playing?')), h('small', {}, t('Choose your name to earn XP and get on the top 10'))));
  }
  const p = profile || { level: 1, title: N_('Rack Boy'), xp: 0, levelXp: 0, nextXp: 100 };
  const frac = p.nextXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextXp - p.levelXp) : 0;
  const bar = h('div', { class: 'xpbar' }, h('div', { class: 'xpfill' }));
  bar.firstChild.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac)).toFixed(3)})`;
  return h('button', { class: 'player-card', title: t('Change name or portrait'), onClick: () => showSettings('player') },
    h('img', { src: avatarURL(s.avatar || 'player'), alt: '' }),
    h('div', { class: 'pc-info' }, h('b', {}, s.name), h('small', {}, `${t('Level {n}', { n: p.level })} · ${t(p.title)}`), bar,
      h('small', { class: 'pc-xp' }, t('{xp} XP · {n} to next level', { xp: fmtNum(p.xp), n: fmtNum(Math.max(0, p.nextXp - p.xp)) }))));
}

function showTitle() {
  if (!game || !game.attract) startAttract();
  const items = [
    h('button', { class: 'btn btn-primary btn-xl', onClick: () => { sfx('click'); showQuick(); } }, t('Quick match')),
    h('button', { class: 'btn btn-xl', onClick: () => { sfx('click'); showTour(); } }, t('World tour')),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showTop(); } }, t('Top 10')),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showSettings(); } }, t('Settings')),
    h('button', { class: 'btn', onClick: () => { sfx('click'); showHelp(); } }, t('How to play')),
  ];
  if (canExit(info.exitUrl)) items.push(h('button', { class: 'btn btn-ghost', onClick: () => exitGame(info.exitUrl) }, framed ? t('Back to the arcade') : t('Exit')));
  const el = h('div', { class: 'title-screen' },
    h('div', { class: 'logo' }, h('div', { class: 'logo-balls' }, ...['b1', 'b2', 'b3'].map((c) => h('span', { class: c }))),
      h('h1', {}, 'Pooln', h('em', {}, 'Snooker')), h('p', { class: 'tagline' }, t('Pool and snooker against the house, from a London pub to a Las Vegas casino.'))),
    playerCard(),
    h('nav', { class: 'menu' }, ...items),
    h('footer', { class: 'title-foot' }, `v${info.version || ''}`));
  screen(el, (a) => {
    if (a === 'menu' && canExit(info.exitUrl)) return false;
    return false;
  }, 'title', showTitle);
}

async function askName() {
  return new Promise((resolve) => {
    const s = settings.get();
    const input = h('input', { type: 'text', maxlength: 16, value: s.name || '', autofocus: true, autocomplete: 'nickname', spellcheck: 'false' });
    const err = h('div', { class: 'form-err' });
    const ok = (close) => {
      const v = input.value.trim().replace(/\s+/g, ' ');
      if (!v) { liveText(err, () => t('Please enter a name.')); return; }
      if (!/^[\p{L}\p{N} _.'-]{1,16}$/u.test(v)) { liveText(err, () => t('Letters, digits, spaces and - _ . \' only (16 at most).')); return; }
      settings.set({ name: v });
      close();
      loadProfile().then(() => resolve(v));
    };
    const m = modal({ onClose: () => resolve(settings.get().name || null) }, () => {
      input.placeholder = t('Your name');
      return {
        title: t('Your name'),
        body: h('div', { class: 'form' }, h('p', {}, t('Your name goes on the top 10 and keeps your XP and tour progress.')), input, err),
        actions: [{ label: t('Cancel'), onClick: (c) => { c(); resolve(null); } }, { label: t('Save'), primary: true, onClick: ok }],
      };
    });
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

function showQuick(su = lastSetup()) {
  const summary = h('div', { class: 'summary' });
  const upd = () => {
    const r = RULESETS.find((x) => x.id === su.rules), v = venueInfo(su.venue), o = OPPONENTS[su.opponent], d = DIFFICULTIES.find((x) => x.id === su.difficulty);
    summary.replaceChildren(h('img', { src: avatarURL(o.avatar), alt: '' }),
      h('div', {}, h('b', {}, t('{game} vs {name}', { game: t(r.name), name: o.name })), h('small', {}, `${t(v.name)} · ${t(d.name)} · ${t('race to {n}', { n: su.raceTo })}`)));
  };
  let oppCards;
  const rules = optionCards(RULESETS, su.rules, (id) => { su.rules = id; upd(); }, (r) => [h('b', {}, t(r.name)), h('small', {}, t(r.short))]);
  const venues = optionCards(VENUES, su.venue, (id) => { su.venue = id; su.opponent = venueInfo(id).opponent; oppCards.set(su.opponent); upd(); },
    (v) => [venueThumb(v.id), h('b', {}, t(v.name)), h('small', {}, t(v.place))]);
  venues.classList.add('cards-venues');
  oppCards = optionCards(Object.entries(OPPONENTS).map(([id, o]) => ({ id, ...o })), su.opponent, (id) => { su.opponent = id; upd(); },
    (o) => [h('img', { class: 'av', src: avatarURL(o.avatar), alt: '' }), h('b', {}, o.name), h('small', {}, t(o.bio))]);
  oppCards.classList.add('cards-opp');
  const diff = segmented(DIFFICULTIES.map((d) => ({ value: d.id, label: t(d.short), hint: t(d.desc) })), su.difficulty, (v) => { su.difficulty = v; upd(); diffDesc.textContent = t(DIFFICULTIES.find((x) => x.id === v).desc); }, 'seg-diff');
  const diffDesc = h('p', { class: 'muted' }, t(DIFFICULTIES.find((x) => x.id === su.difficulty).desc));
  const race = segmented([1, 2, 3, 4, 5, 7, 9].map((n) => ({ value: n, label: String(n) })), su.raceTo, (v) => { su.raceTo = v; upd(); });
  upd();
  const go = h('button', { class: 'btn btn-primary btn-xl', onClick: () => startMatch({ ...su, tour: 0 }) }, t('Break off'));
  screen(panel(t('Quick match'),
    h('h3', {}, t('Game')), rules,
    h('h3', {}, t('Venue')), venues,
    h('h3', {}, t('Opponent')), oppCards,
    h('div', { class: 'row2' }, h('div', {}, h('h3', {}, t('Difficulty')), diff, diffDesc), h('div', {}, h('h3', {}, t('Race to (frames)')), race)),
    h('div', { class: 'go-bar' }, summary, go)), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide', () => showQuick(su));
}

/* ---------------------------------------------------------------- tour */

async function showTour(diff = lastSetup().difficulty) {
  const list = h('div', { class: 'tour' });
  const draw = () => {
    const cleared = (profile && profile.tour && profile.tour[diff]) || 0;
    list.replaceChildren(...TOUR.map((stop) => {
      const v = venueInfo(stop.venue), o = OPPONENTS[v.opponent], r = RULESETS.find((x) => x.id === stop.rules);
      const locked = stop.level > cleared + 1;
      const done = stop.level <= cleared;
      return h('button', { class: `tour-stop ${locked ? 'locked' : ''} ${done ? 'done' : ''}`, disabled: locked ? true : undefined,
        onClick: () => startMatch({ rules: stop.rules, venue: stop.venue, difficulty: diff, raceTo: stop.raceTo, opponent: v.opponent, tour: stop.level }) },
      venueThumb(stop.venue),
      h('div', { class: 'ts-num' }, String(stop.level)),
      h('div', { class: 'ts-info' }, h('b', {}, t(v.name)), h('small', {}, `${t(r.name)} · ${t('race to {n}', { n: stop.raceTo })}`), h('small', {}, t('vs {name}', { name: o.name }))),
      h('img', { class: 'av', src: avatarURL(o.avatar), alt: '' }),
      h('div', { class: 'ts-state' }, locked ? '🔒' : done ? '✓' : t('Play')));
    }));
  };
  const seg = segmented(DIFFICULTIES.map((d) => ({ value: d.id, label: t(d.short) })), diff, (v) => { diff = v; draw(); }, 'seg-diff');
  draw();
  screen(panel(t('World tour'),
    h('p', { class: 'muted' }, t('Eight venues, eight residents. Win a stop to unlock the next one. Each difficulty has its own tour, and tour wins pay bonus XP.')),
    seg, list), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide', () => showTour(diff));
  if (settings.get().name && !profile) { await loadProfile(); draw(); }
}

/* ---------------------------------------------------------------- top 10 */

async function showTop(diff = 'all') {
  const body = h('div', { class: 'top-body' }, h('div', { class: 'loading' }, t('Loading…')));
  const seg = segmented([{ value: 'all', label: t('All') }, ...DIFFICULTIES.map((d) => ({ value: d.id, label: t(d.short) }))], diff, (v) => load(v), 'seg-diff');
  const load = async (d) => {
    diff = d;
    try {
      const res = await api.scores(d, info.topN || 10);
      const me = settings.get().name;
      if (!res.entries.length) { body.replaceChildren(h('p', { class: 'empty' }, t('No scores yet. Be the first!'))); return; }
      body.replaceChildren(h('table', { class: 'top' },
        h('thead', {}, h('tr', {}, ...['#', t('Player'), t('Score'), t('Result'), t('Game'), t('Venue'), t('Level'), t('Date')].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...res.entries.map((e, i) => h('tr', { class: e.name === me ? 'me' : '' },
          h('td', { class: 'rank' }, String(i + 1)),
          h('td', {}, e.name, h('small', {}, t(DIFFICULTIES.find((x) => x.id === e.difficulty)?.short || ''))),
          h('td', { class: 'num' }, fmtNum(e.score)),
          h('td', {}, `${e.result === 'won' ? t('Won') : t('Lost')} ${e.frames}`, e.bestBreak ? h('small', {}, t('best {n}', { n: e.bestBreak })) : null),
          h('td', {}, t(RULESETS.find((r) => r.id === e.rules)?.name || e.rules), e.tour ? h('small', {}, t('Tour {n}', { n: e.tour })) : null),
          h('td', {}, t(venueInfo(e.venue).name)),
          h('td', { class: 'num' }, String(e.level || '')),
          h('td', {}, new Date(e.date).toLocaleDateString(locale())))))));
    } catch (e) { body.replaceChildren(h('p', { class: 'empty' }, errorText(e))); }
  };
  screen(panel(t('Top 10'), seg, body), (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'wide', () => showTop(diff));
  load(diff);
}

/* ---------------------------------------------------------------- help */

function helpBody() {
  // Text with keys in it: {left} shows the keys of the action "left".
  const line = (head, text) => h('li', {}, head ? h('b', {}, head + ' ') : null,
    text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? settings.get().keys[part].map((k) => h('kbd', {}, settings.keyName(k))) : part)));
  return h('div', { class: 'help' },
    h('h3', {}, t('Controls')),
    h('ul', {},
      line(t('Mouse:'), t('move to aim. Press, pull back and let go to shoot: the further you pull, the harder the shot. The wheel aims finely.')),
      line(t('Touch:'), t('drag on the table to aim, then pull the power bar down and let go. Or put your finger on the cue ball and pull back.')),
      line(t('Keyboard:'), t('aim {left}{right}, fine {fineLeft}{fineRight}, power {up}{down}, shoot {confirm}, spin {spinUp}{spinDown}{spinLeft}{spinRight}.')),
      line(t('Gamepad:'), t('left stick aims, the shoulder buttons aim finely, the triggers set the power, the right stick sets the spin, A shoots, Start pauses.')),
      line(t('Spin:'), t('click the cue ball at the bottom left. Hit high to follow through, low to draw back, to the side to swerve off the cushions.')),
      line(t('Ball in hand:'), t('move the cue ball where you want it (the marked area after a break or a scratch) and click to place it.')),
      line('', t('Hold {speed} to fast-forward the balls. {menu} pauses.'))),
    h('h3', {}, t('The games')),
    ...RULESETS.map((r) => h('details', {}, h('summary', {}, h('b', {}, t(r.name)), ' — ', t(r.short)), h('div', {}, ...r.help.map((l) => h('p', {}, t(l)))))),
    h('h3', {}, t('Scoring and XP')),
    h('p', {}, t('Every frame earns XP: more for winning, more on harder levels, and a bonus for winning the match and for tour wins. Your match score counts pots, breaks and wins, scaled by the difficulty, and the best go on the top 10.')));
}

function showHelp() {
  screen(panel(t('How to play'), helpBody()), (a) => { if (a === 'menu' || a === 'help') { showTitle(); return true; } return false; }, 'wide', showHelp);
}

/* ---------------------------------------------------------------- settings */

function showSettings(tab = 'player', fromGame = null) {
  const s = () => settings.get();
  const tabs = [['player', t('Player')], ['table', t('Table & room')], ['display', t('Display')], ['sound', t('Sound')], ['controls', t('Controls')]];
  const body = h('div', { class: 'settings-body' });
  const pick = (label, list, key, opts = {}) => {
    const sel = h('select', { 'aria-label': label, onChange: (e) => { settings.set({ [key]: e.target.value }); opts.after && opts.after(); } },
      ...list.map((o) => { const op = h('option', { value: o.id }, t(o.name)); if (o.id === s()[key]) op.selected = true; return op; }));
    return h('label', { class: 'field' }, h('span', {}, label), sel);
  };
  const render = (id) => {
    tab = id;
    tabBar.set(id);
    if (id === 'player') {
      const name = h('input', { type: 'text', maxlength: 16, value: s().name, placeholder: t('Your name'), spellcheck: 'false' });
      name.addEventListener('change', () => {
        const v = name.value.trim().replace(/\s+/g, ' ');
        if (v && !/^[\p{L}\p{N} _.'-]{1,16}$/u.test(v)) { toast(t('Letters, digits, spaces and - _ . \' only (16 at most).'), 'error'); return; }
        settings.set({ name: v }); loadProfile();
      });
      const avs = optionCards([...AVATARS, ...Object.keys(CHARACTERS).filter((k) => !AVATARS.includes(k))].map((id) => ({ id })), s().avatar, (av) => settings.set({ avatar: av }),
        (a) => [h('img', { class: 'av', src: avatarURL(a.id), alt: a.id })]);
      avs.classList.add('cards-av');
      body.replaceChildren(h('label', { class: 'field' }, h('span', {}, t('Name')), name), h('h3', {}, t('Portrait')), avs,
        profile ? h('div', { class: 'stats' }, ...[[t('Level'), `${profile.level} · ${t(profile.title)}`], ['XP', fmtNum(profile.xp)], [t('Matches'), t('{n} won of {total}', { n: profile.matchesWon, total: profile.matches })],
          [t('Frames'), t('{n} won of {total}', { n: profile.framesWon, total: profile.framesPlayed })], [t('Balls potted'), profile.ballsPotted], [t('Best break'), profile.bestBreak], [t('Best score'), fmtNum(profile.bestScore)]].map(([k, v]) => h('div', {}, h('small', {}, k), h('b', {}, String(v))))) : null);
    } else if (id === 'table') {
      const custom = h('input', { type: 'color', value: s().clothCustom, onInput: (e) => settings.set({ clothCustom: e.target.value, cloth: 'custom' }) });
      body.replaceChildren(
        pick(t('Cloth'), CLOTHS, 'cloth'), h('label', { class: 'field' }, h('span', {}, t('Custom cloth colour')), custom),
        pick(t('Rails'), RAILS, 'rail'), pick(t('Ball set'), BALLSETS, 'ballSet'), pick(t('Cue ball'), CUEBALLS, 'cueBall'), pick(t('Cue'), CUES, 'cue'),
        pick(t('Room'), [{ id: 'venue', name: N_('The venue\'s own') }, ...VENUES.map((v) => ({ id: v.id, name: v.name }))], 'room'),
        h('p', { class: 'muted' }, t('Changes apply from the next frame or match.')));
    } else if (id === 'display') {
      body.replaceChildren(
        h('h3', {}, t('Theme')),
        optionCards(THEMES, s().theme, (id) => settings.set({ theme: id }), (th) => [h('span', { class: `swatch sw-${th.id}` }), h('b', {}, t(th.name)), h('small', {}, t(th.desc))]),
        h('h3', {}, t('Graphics quality')),
        segmented(QUALITIES.map((q) => ({ value: q.value, label: t(q.label), hint: t(q.hint || '') })), s().quality, (v) => settings.set({ quality: v })),
        h('h3', {}, t('Aiming guide')),
        segmented([{ value: 'auto', label: t('By difficulty') }, { value: 'full', label: t('Full') }, { value: 'off', label: t('Off') }], s().guide, (v) => settings.set({ guide: v })),
        slider({ label: t('Aiming speed'), min: 0.3, max: 2, step: 0.1, value: s().aimSpeed, fmt: (v) => `${v.toFixed(1)}×`, onInput: (v) => settings.set({ aimSpeed: v }) }),
        toggle(t('Show the players'), s().showPlayers, (v) => settings.set({ showPlayers: v }), t('Draw the people at the table')),
        toggle(t('Opponent chat'), s().quips, (v) => settings.set({ quips: v })),
        toggle(t('Large text'), s().largeText, (v) => settings.set({ largeText: v })),
        toggle(t('Reduce motion'), s().reduceMotion, (v) => settings.set({ reduceMotion: v }), t('Fewer animations')));
    } else if (id === 'sound') {
      const tracks = audio ? audio.musicTracks : [];
      body.replaceChildren(
        slider({ label: t('Music'), value: s().music, onInput: (v) => settings.set({ music: v }) }),
        slider({ label: t('Sound effects'), value: s().sfx, onInput: (v) => { settings.set({ sfx: v }); sfx('clack', { v: 0.6 }); } }),
        toggle(t('Mute everything'), s().muted, (v) => settings.set({ muted: v })),
        pick(t('Music'), [{ id: 'venue', name: N_('The venue\'s own tune') }, ...tracks.map((t2) => ({ id: t2.id, name: `${t2.name} (${t(t2.style)})` }))], 'musicTrack'),
        tracks.length ? null : h('p', { class: 'muted' }, t('Sound starts after the first click or key press.')));
    } else if (id === 'controls') {
      const rows = [];
      let group = '';
      for (const a of ACTIONS) {
        if (a.group !== group) { group = a.group; rows.push(h('h3', {}, t(group))); }
        const keys = h('span', { class: 'keys' }, ...s().keys[a.id].map((k) => h('kbd', {}, settings.keyName(k))));
        rows.push(h('div', { class: 'bind' }, h('span', {}, t(a.label)), keys,
          h('button', { class: 'btn btn-small', onClick: async (e) => {
            const btn = e.currentTarget; btn.textContent = t('Press a key…');
            const code = await captureKey();
            if (code) {
              const k = { ...s().keys };
              for (const other of Object.keys(k)) k[other] = k[other].filter((c) => c !== code || other === a.id);
              k[a.id] = [code, ...k[a.id].filter((c) => c !== code)].slice(0, 2);
              settings.set({ keys: k });
            }
            render('controls');
          } }, t('Change'))));
      }
      body.replaceChildren(...rows, h('button', { class: 'btn', onClick: () => { settings.resetKeys(); render('controls'); } }, t('Reset to defaults')));
    }
  };
  const tabBar = segmented(tabs.map(([v, l]) => ({ value: v, label: l })), tab, (v) => render(v), 'tabs');
  const back = fromGame || showTitle;
  const el = h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, backBtn(back), h('h2', {}, t('Settings'))), h('div', { class: 'panel-body' }, tabBar, body));
  render(tab);
  screen(el, (a) => { if (a === 'menu') { back(); return true; } return false; }, 'wide', () => showSettings(tab, fromGame));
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
  } catch (e) { toast(errorText(e), 'error', 4500); return; }
  profile = res.player;
  stopGame();
  app.replaceChildren();
  app.className = 'screen-host in-game';
  game = new Game({ renderer, audio, hud: hudRoot, setup, matchId: res.id,
    onEnd: (r) => showResults(r),
    onPause: () => pauseMenu(),
    onHelp: () => { game.pause(true); helpModal(() => game && game.pause(false)); },
    onMusic: toggleMusic, onFullscreen: toggleFullscreen });
  game.player = profile;
  game.start();
  playMusicFor(venueInfo(setup.venue).music);
}

function helpModal(onClose) {
  modal({ className: 'modal-wide', onClose }, () => ({ title: t('How to play'), body: helpBody(), actions: [{ label: t('Close'), primary: true }] }));
}

function pauseMenu() {
  if (!game || game.attract || game.paused) return;
  game.pause(true);
  const g = game;
  const resume = () => { g.pause(false); };
  modal({
    className: 'modal-pause',
    onClose: () => { if (game === g && !g.quitting) setTimeout(() => { if (!document.querySelector('.modal-wrap:not(.closing)')) resume(); }, 0); },
  }, () => ({
    title: t('Paused'),
    body: h('div', { class: 'pause-body' },
      h('p', {}, `${t(g.rules.def.name)} · ${g.names[0]} ${g.frames[0]} – ${g.frames[1]} ${g.names[1]}`)),
    actions: [
      { label: t('Resume'), primary: true, onClick: (c) => { c(); } },
      { label: t('Concede frame'), onClick: (c) => { c(); g.concede(); } },
      { label: t('Rules & controls'), onClick: (c) => { c(); g.pause(true); helpModal(resume); } },
      { label: t('Quit match'), className: 'btn-danger', onClick: (c) => { c(); quitMatch(); } },
    ],
  }));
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

function showResults(r) {
  const { won, res, sub } = r;
  stopGame();
  if (res && res.player) profile = res.player;
  sfx(won ? 'bigwin' : 'lose');
  if (audio && won) audio.sfx('applause', { amount: 1 });
  resultsScreen(r, 1200);
  if (sub && sub.rank) setTimeout(() => { toast(t('You made #{rank} on the top 10!', { rank: sub.rank }), 'gold', 4000); sfx('levelup'); }, 1300);
  playMusicFor('menu');
}

function resultsScreen(r, countMs) {
  const { won, frames, res, sub, setup, opponent } = r;
  const tourNext = won && setup.tour && setup.tour < TOUR.length ? TOUR[setup.tour] : null;
  const score = h('div', { class: 'big-num' }, '0');
  const xp = h('div', { class: 'big-num xp' }, '0');
  const p = profile || { level: 1, title: '', xp: 0, levelXp: 0, nextXp: 100 };
  const bar = h('div', { class: 'xpbar' }, h('div', { class: 'xpfill' }));
  const items = [
    h('button', { class: 'btn btn-primary', onClick: () => startMatch(setup) }, won ? t('Play again') : t('Rematch')),
    tourNext ? h('button', { class: 'btn btn-primary', onClick: () => { const v = venueInfo(tourNext.venue); startMatch({ rules: tourNext.rules, venue: tourNext.venue, difficulty: setup.difficulty, raceTo: tourNext.raceTo, opponent: v.opponent, tour: tourNext.level }); } }, t('Next stop: {name}', { name: t(venueInfo(tourNext.venue).name) })) : null,
    h('button', { class: 'btn', onClick: () => showTop(setup.difficulty) }, t('Top 10')),
    h('button', { class: 'btn btn-ghost', onClick: () => showTitle() }, t('Menu')),
  ];
  const el = h('section', { class: `panel results ${won ? 'won' : 'lost'}` },
    h('div', { class: 'res-head' },
      h('img', { class: 'av', src: avatarURL(opponent.avatar), alt: '' }),
      h('div', {}, h('h2', {}, won ? t('Match won!') : t('Match lost')), h('p', { class: 'muted' }, `${setup.name} ${frames[0]} – ${frames[1]} ${opponent.name}`),
        setup.tour ? h('p', {}, won ? (setup.tour === TOUR.length ? t('You have won the World Tour!') : t('Tour stop {n} cleared.', { n: setup.tour })) : t('Tour stop {n}: try again.', { n: setup.tour })) : null)),
    h('div', { class: 'res-nums' },
      h('div', {}, h('small', {}, t('Match score')), score),
      h('div', {}, h('small', {}, t('XP this match')), xp),
      h('div', {}, h('small', {}, t('Top 10')), h('div', { class: 'big-num' }, sub && sub.rank ? `#${sub.rank}` : '—'))),
    h('div', { class: 'res-level' }, h('small', {}, `${t('Level {n}', { n: p.level })} · ${t(p.title)}`), bar),
    h('nav', { class: 'menu row' }, ...items));
  screen(el, (a) => { if (a === 'menu') { showTitle(); return true; } return false; }, 'results-host', () => resultsScreen(r, 0));
  countTo(score, res ? res.matchScore : 0, countMs);
  countTo(xp, r.xp || 0, countMs);
  const frac = p.nextXp > p.levelXp ? (p.xp - p.levelXp) / (p.nextXp - p.levelXp) : 0;
  requestAnimationFrame(() => { bar.firstChild.style.transform = `scaleX(${Math.max(0.02, Math.min(1, frac)).toFixed(3)})`; });
}

boot();
