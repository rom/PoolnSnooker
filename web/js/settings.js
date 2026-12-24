// Player settings, stored in localStorage: key bindings, look of the
// table and the room, sound and gameplay options.

import { N_, t } from './i18n.js';

const KEY = 'poolnsnooker.settings.v1';

/** Bindable actions and their default keys (KeyboardEvent.code). */
export const ACTIONS = [
  { id: 'left', label: N_('Aim left (menus: left)'), group: N_('Aiming'), keys: ['ArrowLeft', 'KeyA'] },
  { id: 'right', label: N_('Aim right (menus: right)'), group: N_('Aiming'), keys: ['ArrowRight', 'KeyD'] },
  { id: 'fineLeft', label: N_('Fine aim left'), group: N_('Aiming'), keys: ['KeyQ', 'Comma'] },
  { id: 'fineRight', label: N_('Fine aim right'), group: N_('Aiming'), keys: ['KeyE', 'Period'] },
  { id: 'up', label: N_('More power (menus: up)'), group: N_('Aiming'), keys: ['ArrowUp', 'KeyW'] },
  { id: 'down', label: N_('Less power (menus: down)'), group: N_('Aiming'), keys: ['ArrowDown', 'KeyS'] },
  { id: 'confirm', label: N_('Shoot / place ball / confirm'), group: N_('Aiming'), keys: ['Space', 'Enter'] },
  { id: 'spinUp', label: N_('Top spin (follow)'), group: N_('Spin'), keys: ['KeyI'] },
  { id: 'spinDown', label: N_('Back spin (draw)'), group: N_('Spin'), keys: ['KeyK'] },
  { id: 'spinLeft', label: N_('Left side'), group: N_('Spin'), keys: ['KeyJ'] },
  { id: 'spinRight', label: N_('Right side'), group: N_('Spin'), keys: ['KeyL'] },
  { id: 'spinReset', label: N_('Centre ball'), group: N_('Spin'), keys: ['KeyO'] },
  { id: 'menu', label: N_('Pause menu / back'), group: N_('Other'), keys: ['Escape', 'KeyP'] },
  { id: 'guide', label: N_('Aiming guide on/off'), group: N_('Other'), keys: ['KeyG'] },
  { id: 'help', label: N_('Rules and help'), group: N_('Other'), keys: ['KeyH', 'F1'] },
  { id: 'music', label: N_('Music on/off'), group: N_('Other'), keys: ['KeyM'] },
  { id: 'fullscreen', label: N_('Full screen'), group: N_('Other'), keys: ['KeyF'] },
  { id: 'speed', label: N_('Fast forward (hold)'), group: N_('Other'), keys: ['ShiftLeft', 'ShiftRight'] },
];

export const QUALITIES = [
  { value: 'low', label: N_('Low'), hint: N_('For slow devices') },
  { value: 'medium', label: N_('Medium') },
  { value: 'high', label: N_('High') },
  { value: 'ultra', label: N_('Ultra'), hint: N_('Full resolution on 4K screens') },
];

export function defaults() {
  const keys = {};
  for (const a of ACTIONS) keys[a.id] = [...a.keys];
  return {
    name: '',
    lang: '', // en | sv | '' = as the browser
    avatar: 'player',
    keys,
    theme: 'classic',
    cloth: 'venue',
    clothCustom: '#1d6e3c',
    rail: 'venue',
    ballSet: 'classic',
    cueBall: 'dots',
    cue: 'classic',
    room: 'venue',
    quality: 'high',
    guide: 'auto', // auto (by difficulty), full, off
    aimSpeed: 1,
    reduceMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    largeText: false,
    showPlayers: true,
    quips: true,
    music: 0.5,
    sfx: 0.85,
    muted: false,
    musicTrack: 'venue',
    lastSetup: null,
  };
}

let state = load();
const listeners = new Set();

function load() {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const s = { ...d, ...raw, keys: { ...d.keys, ...(raw.keys || {}) } };
      for (const a of ACTIONS) if (!Array.isArray(s.keys[a.id])) s.keys[a.id] = [...a.keys];
      return s;
    }
  } catch { /* corrupted: start fresh */ }
  return d;
}

export function get() { return state; }

/** Has the player saved this field? */
export function has(field) {
  try { return field in JSON.parse(localStorage.getItem(KEY)); } catch { return false; }
}

export function set(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota or private mode */ }
  for (const fn of listeners) fn(state, patch);
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function resetKeys() { set({ keys: defaults().keys }); }

/** Map of KeyboardEvent.code -> [action ids]. */
export function keyMap() {
  const m = new Map();
  for (const [id, codes] of Object.entries(state.keys)) {
    for (const c of codes) {
      if (!m.has(c)) m.set(c, []);
      m.get(c).push(id);
    }
  }
  return m;
}

/** Human readable name of a key code. */
export function keyName(code) {
  if (!code) return '—';
  const named = { Space: t('Space'), Enter: 'Enter', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    ShiftLeft: t('L-Shift'), ShiftRight: t('R-Shift'), ControlLeft: t('L-Ctrl'), ControlRight: t('R-Ctrl'), AltLeft: t('L-Alt'), AltRight: t('R-Alt'),
    Backspace: t('Backspace'), Tab: 'Tab', Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
  if (named[code]) return named[code];
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^Digit(\d)$/.exec(code); if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code); if (m) return 'Num ' + m[1];
  return code;
}
