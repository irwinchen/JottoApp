// Entry point: mounts the views, wires input, applies the theme.
import './styles/base.css';
import './styles/workshop.css';
import './styles/modern.css';
import { audio } from './core/audio.js';
import { loadOnline } from './core/storage.js';
import { closeSheet, hooks, joinRoom, key, resumeOnline, setLobbyCode, setMode, start } from './state/game.js';
import { emit, state, subscribe, type State } from './state/store.js';
import { BoardView } from './ui/board.js';
import { $ } from './ui/dom.js';
import { celebrate } from './ui/fx.js';
import { OpponentAlert } from './ui/alert.js';
import { InterceptView } from './ui/intercept.js';
import './intercept/controller.js';
import './rotor/controller.js';
import { RotorView } from './ui/rotor.js';
import './patchboard/controller.js';
import { PatchView } from './ui/patch.js';
import { ActionBar, GaugeStrip, TopBar } from './ui/hud.js';
import { Keyboard } from './ui/keyboard.js';
import { NotesPanel, OpponentPanel } from './ui/panels.js';
import { Sheets, Stage, TitleScreen, ToastView } from './ui/screens.js';

const views = [
  new TopBar($('#topbar')),
  new GaugeStrip($('#gauges')),
  new BoardView($('#board')),
  new ActionBar($('#actionbar')),
  new Keyboard($('#keyboard')),
  new NotesPanel($('#notes')),
  new OpponentPanel($('#opponent')),
  new Stage($('#stage')),
  new InterceptView($('#cipher')),
  new RotorView($('#rotor-game')),
  new PatchView($('#patch-game')),
  new TitleScreen($('#title')),
  new Sheets($('#sheets')),
  new ToastView($('#toast')),
];

const fxCanvas = $('#fx') as HTMLCanvasElement;
hooks.celebrate = () => celebrate(fxCanvas);
const oppAlert = new OpponentAlert($('#opp-alert'));
hooks.opponentGuess = (info) => oppAlert.show(info);

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme(s: State): void {
  const root = document.documentElement;
  const dark = s.settings.appearance === 'dark' || (s.settings.appearance === 'auto' && darkQuery.matches);
  root.dataset.theme = s.settings.theme;
  root.dataset.scheme = dark ? 'dark' : 'light';
  root.dataset.screen = s.screen;
  root.dataset.mode = s.mode;
  root.classList.toggle('has-side', s.mode !== 'solo' && s.screen === 'game');
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#F3EFE1');
}

subscribe((s) => {
  applyTheme(s);
  for (const v of views) v.update(s);
});
darkQuery.addEventListener('change', () => emit());

// Physical keyboard. Ignored while typing in a text field.
window.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('input, textarea, select')) {
    if (e.key === 'Escape') (t as HTMLInputElement).blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') {
    if (state.sheet) closeSheet();
    return;
  }
  if (state.sheet && state.sheet !== 'notes' && state.sheet !== 'opponent') return;
  if (state.screen === 'title' && e.key === 'Enter') {
    start();
    e.preventDefault();
    return;
  }
  const arrows: Record<string, string> = { ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN' };
  if ((state.screen === 'rotor' || state.screen === 'patch') && arrows[e.key]) {
    if (state.screen === 'patch' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      key(arrows[e.key]);
      e.preventDefault();
      return;
    }
  }
  if (e.key === 'Enter') key('ENTER');
  else if (e.key === 'Backspace') key('BACK');
  else if (/^[a-z]$/i.test(e.key)) key(e.key.toUpperCase());
  else return;
  e.preventDefault();
});

// Close a sheet by tapping the dimmed backdrop.
$('#scrim').addEventListener('click', () => closeSheet());

// First gesture unlocks audio (browsers block it before that).
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
audio.setSound(state.settings.sound);
audio.setMusic(state.settings.music);

// Solo clock: the gauge strip only re-renders when the shown second changes.
window.setInterval(() => {
  if (state.screen === 'game' && state.mode === 'solo' && state.clockStart !== null) emit();
  if (state.screen === 'cipher' && state.cipher && !state.cipher.solved) emit();
  if (state.screen === 'rotor' && state.rotor && !state.rotor.solved && !state.rotor.gaveUp) emit();
}, 250);

// ?room=ABCD opens the online lobby with the code filled in.
const params = new URLSearchParams(location.search);
const roomParam = params.get('room');
const saved = loadOnline();
if (roomParam && saved && saved.code === roomParam.toUpperCase()) {
  resumeOnline(saved.code, saved.token, saved.seat);
} else if (roomParam) {
  setMode('online');
  start();
  setLobbyCode(roomParam);
  // A room link means "join this room": do it right away. If it fails (full,
  // expired), the lobby shows the error with the code still filled in.
  void joinRoom();
}
if (roomParam) history.replaceState(null, '', location.pathname);

emit();
