// Rotor screen: five rotor windows spelling the current word, a needle
// gauge showing how many letters are in the right place, and a paper tape
// of every move. Tap a rotor (or use the arrow keys), then type a letter.
import { current, giveUp, moves, rotorElapsed, selectRotor } from '../rotor/controller.js';
import { LENGTH, matches } from '../rotor/engine.js';
import { formatTime } from '../state/game.js';
import type { State } from '../state/store.js';
import { onAct, patch } from './dom.js';
import { Gauge } from './gauge.js';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const step = (l: string, d: number) => ALPHA[(ALPHA.indexOf(l) + d + 26) % 26];

export class RotorView {
  private needle: Gauge;
  private sig = '';
  private lastLen = 0;
  private lastRejects = 0;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="rg-wrap">
        <header class="ci-head">
          <div class="ci-title">
            <span class="eyebrow" id="rg-eyebrow"></span>
            <h2>Rotor</h2>
          </div>
          <div class="ci-instruments">
            <div class="ci-inst"><span class="ci-win" id="rg-moves">0</span><span class="ci-lbl">Moves</span></div>
            <div class="ci-inst"><span class="ci-win" id="rg-par">0</span><span class="ci-lbl">Par</span></div>
            <div class="ci-inst"><span class="ci-win" id="rg-clock">0:00</span><span class="ci-lbl">Clock</span></div>
          </div>
        </header>
        <div class="rg-machine">
          <div class="rg-gauge">
            <div class="gauge rg-needle" id="rg-needle"></div>
            <div class="rg-gauge-cap"><span class="rg-gauge-val" id="rg-match"></span><span class="rg-gauge-lbl">letters in place</span></div>
          </div>
          <div class="rg-rotors" id="rg-rotors" role="group" aria-label="Rotors"></div>
        </div>
        <div class="rg-tape-wrap"><ol class="rg-tape" id="rg-tape" aria-label="Moves"></ol></div>
        <div class="ci-foot">
          <p class="ci-status" id="rg-status"></p>
          <div class="ci-controls"><button type="button" class="btn ghost small" data-act="giveup">Give up</button></div>
        </div>
      </div>`;
    this.needle = new Gauge(root.querySelector('#rg-needle')!);
    root.querySelector('#rg-rotors')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.rg-rotor');
      if (b) selectRotor(Number(b.dataset.i));
    });
    onAct(root, { giveup: () => giveUp() });
  }

  update(s: State): void {
    const r = s.rotor;
    if (s.screen !== 'rotor' || !r) return;
    this.root.querySelector('#rg-clock')!.textContent = formatTime(rotorElapsed());

    const word = current(r);
    const done = r.solved || r.gaveUp;
    const sig = `${r.path.join(',')}|${r.selected}|${done}|${r.rejects}`;
    if (sig === this.sig) return;
    this.sig = sig;

    const target = r.puzzle.target;
    const m = matches(word, target);
    const grew = r.path.length > this.lastLen && this.lastLen > 0;
    const changedAt =
      grew && r.path.length > 1
        ? [...word].findIndex((ch, i) => ch !== r.path[r.path.length - 2][i])
        : -1;
    this.lastLen = r.path.length;

    patch(this.root.querySelector('#rg-eyebrow')!, r.practice ? 'Practice rotor' : `Daily · No. ${r.puzzle.number}`);
    this.root.querySelector('#rg-moves')!.textContent = String(moves(r));
    this.root.querySelector('#rg-par')!.textContent = String(r.puzzle.par);
    this.needle.set(m, LENGTH, { stepTicks: true, zone: [LENGTH - 1, LENGTH], text: String(m), cls: 'dial-hud rg-dial' });
    this.root.querySelector('#rg-match')!.textContent = `${m} of ${LENGTH}`;

    // Rotors: the letter in the window, with its neighbors on the drum.
    const rotors = [...word]
      .map((ch, i) => {
        const cls = ['rg-rotor', i === r.selected && !done ? 'sel' : '', i === changedAt ? 'turned' : '', r.solved ? 'won' : '']
          .filter(Boolean)
          .join(' ');
        return `<button type="button" class="${cls}" data-i="${i}" aria-label="Rotor ${i + 1}: ${ch}${i === r.selected ? ', selected' : ''}">
          <span class="rg-drum"><span class="rg-prev">${step(ch, -1)}</span><span class="rg-cur">${ch}</span><span class="rg-next">${step(ch, 1)}</span></span>
          <span class="rg-wheel" aria-hidden="true"></span>
          <i class="rg-lamp" aria-hidden="true"></i>
        </button>`;
      })
      .join('');
    const bank = this.root.querySelector<HTMLElement>('#rg-rotors')!;
    patch(bank, rotors);
    if (r.rejects !== this.lastRejects) {
      this.lastRejects = r.rejects;
      bank.classList.remove('shake');
      void bank.offsetWidth;
      bank.classList.add('shake');
    }

    // The tape: every word with its reading, the changed letter underlined.
    const tape = r.path
      .map((w, n) => {
        const prev = n > 0 ? r.path[n - 1] : null;
        const letters = [...w]
          .map((ch, i) => `<span class="${prev && prev[i] !== ch ? 'rg-chg' : ''}">${ch}</span>`)
          .join('');
        const reading = matches(w, target);
        const lamps = Array.from({ length: LENGTH }, (_, i) => `<i class="${i < reading ? 'on' : ''}"></i>`).join('');
        return `<li class="${n === r.path.length - 1 ? 'now' : ''}"><span class="rg-n">${n === 0 ? 'start' : n}</span><span class="rg-word">${letters}</span><span class="rg-read">${lamps}</span><span class="rg-num">${reading}</span></li>`;
      })
      .join('');
    const tapeEl = this.root.querySelector<HTMLElement>('#rg-tape')!;
    patch(tapeEl, tape);
    tapeEl.lastElementChild?.scrollIntoView({ block: 'nearest' });

    const status = this.root.querySelector<HTMLElement>('#rg-status')!;
    if (r.solved) status.textContent = `Unlocked: ${target}`;
    else if (r.gaveUp) status.textContent = `The hidden word was ${target}`;
    else status.textContent = `Rotor ${r.selected + 1} selected · type a letter to turn it (it must make a word)`;
    this.root.classList.toggle('done', done);
  }
}
