// Patchboard screen: three rows of five spaces, patch cables joining the
// spaces that share a letter, a needle gauge for your best score against
// the board's top score (with par marked), and a tape of every answer.
import { bestSub, clearBoard, fillScore, finish, hint, patchIn, selectCell } from '../patchboard/controller.js';
import { CELLS, COLS, valueOf, wiredGroups } from '../patchboard/engine.js';
import type { State } from '../state/store.js';
import { onAct, patch } from './dom.js';
import { Gauge } from './gauge.js';

import { COLORS, DYES, renderCables } from './cables.js';

export class PatchView {
  private needle: Gauge;
  private sig = '';
  private wireSig = '';
  /** Groups of the last board whose cables swung into place. */
  private swungFor = '';
  private swayRaf = 0;
  private armTimer = 0;
  /** When the current swing started (redraws mid-swing carry on from it). */
  private swayT0 = 0;
  private introWasOpen = false;
  private lastRejects = 0;
  private board: HTMLElement;
  private svg: SVGSVGElement;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="rg-wrap pb-wrap">
        <header class="ci-head">
          <div class="ci-title">
            <span class="eyebrow" id="pb-eyebrow"></span>
            <h2>Patchboard</h2>
          </div>
          <div class="ci-instruments">
            <div class="ci-inst"><span class="ci-win" id="pb-now">0</span><span class="ci-lbl">Board</span></div>
            <div class="ci-inst"><span class="ci-win" id="pb-best">0</span><span class="ci-lbl">Best</span></div>
            <div class="ci-inst"><span class="ci-win" id="pb-par">0</span><span class="ci-lbl">Par</span></div>
          </div>
        </header>
        <div class="rg-machine pb-machine">
          <div class="rg-gauge">
            <div class="gauge rg-needle" id="pb-needle"></div>
            <div class="rg-gauge-cap"><span class="rg-gauge-val" id="pb-gauge-val"></span><span class="rg-gauge-lbl" id="pb-gauge-lbl"></span></div>
          </div>
          <div class="pb-board" id="pb-board" role="grid" aria-label="Patchboard">
            <div class="pb-cells" id="pb-cells"></div>
            <svg class="pb-wires" id="pb-wires" aria-hidden="true"></svg>
          </div>
        </div>
        <div class="rg-tape-wrap"><ol class="rg-tape pb-tape" id="pb-tape" aria-label="Answers"></ol></div>
        <div class="ci-foot">
          <p class="ci-status" id="pb-status"></p>
          <div class="ci-controls">
            <button type="button" class="btn ghost small" data-act="pb-clear">Clear</button>
            <button type="button" class="btn ghost small" data-act="pb-hint">Hint</button>
            <button type="button" class="btn ghost small" data-act="pb-finish" id="pb-finish">Give up</button>
            <button type="button" class="btn primary small pb-submit" data-act="pb-patch"><span>Submit</span></button>
          </div>
        </div>
      </div>`;
    this.needle = new Gauge(root.querySelector('#pb-needle')!);
    this.board = root.querySelector('#pb-board')!;
    this.svg = root.querySelector('#pb-wires')!;
    root.querySelector('#pb-cells')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.pb-cell');
      if (b) selectCell(Number(b.dataset.i));
    });
    onAct(root, {
      'pb-clear': () => clearBoard(),
      'pb-hint': () => hint(),
      'pb-finish': (el) => this.finishOrGiveUp(el),
      'pb-patch': () => patchIn(),
    });
    new ResizeObserver(() => {
      this.wireSig = '';
      this.drawWires();
    }).observe(this.board);
  }

  private current: State | null = null;

  update(s: State): void {
    const p = s.patch;
    this.current = s;
    if (s.screen !== 'patch' || !p) return;
    // The cables swing in when the opening card closes, not behind it.
    const introOpen = s.sheet === 'intro';
    if (this.introWasOpen && !introOpen) {
      this.introWasOpen = false;
      this.wireSig = '';
      this.drawWires();
    }
    this.introWasOpen = introOpen;
    const sig = `${p.cells.join('')}|${p.selected}|${p.subs.length}|${p.finished}|${p.rejects}|${p.puzzle.groups.join('')}|${p.hinted.join(',')}`;
    if (sig === this.sig) return;
    this.sig = sig;

    const { groups, parScore, bestScore } = p.puzzle;
    const wired = wiredGroups(groups);
    const best = bestSub(p);
    const now = fillScore(p);
    const selGroup = groups[p.selected];

    patch(this.root.querySelector('#pb-eyebrow')!, p.practice ? 'Practice board' : `Daily · No. ${p.puzzle.number}`);
    this.root.querySelector('#pb-now')!.textContent = String(now);
    this.root.querySelector('#pb-best')!.textContent = String(best);
    this.root.querySelector('#pb-par')!.textContent = String(parScore);
    this.needle.set(best, bestScore, { marks: [parScore], zone: [parScore, bestScore], text: String(best), cls: 'dial-hud' });
    this.root.querySelector('#pb-gauge-val')!.textContent = best ? `${best} of ${bestScore}` : `Top ${bestScore}`;
    this.root.querySelector('#pb-gauge-lbl')!.textContent = best > parScore ? 'over par' : best === parScore ? 'at par' : best ? `par ${parScore}` : 'your best score';

    const cells = Array.from({ length: CELLS }, (_, i) => {
      const l = p.cells[i];
      const g = groups[i];
      const w = wired.indexOf(g);
      const cls = [
        'pb-cell',
        i === p.selected && !p.finished ? 'sel' : '',
        g === selGroup && !p.finished && w >= 0 ? 'linked' : '',
        l ? 'filled' : '',
        w >= 0 ? 'wired' : '',
        p.hinted.includes(g) ? 'hinted' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const style = w >= 0 ? ` style="--c:${COLORS[w % COLORS.length]};--cw:${DYES[w % DYES.length]}"` : '';
      const label = `Row ${Math.floor(i / COLS) + 1}, space ${(i % COLS) + 1}: ${l || 'empty'}${w >= 0 ? ', on a cable' : ''}${p.hinted.includes(g) ? ', set by a hint' : ''}`;
      return `<button type="button" class="${cls}" data-i="${i}"${style} aria-label="${label}">
        <span class="pb-l">${l}</span>${l ? `<span class="pb-v">${valueOf(l)}</span>` : ''}${w >= 0 ? '<i class="pb-jack"></i>' : ''}
      </button>`;
    }).join('');
    const cellsEl = this.root.querySelector<HTMLElement>('#pb-cells')!;
    patch(cellsEl, cells);
    if (p.rejects !== this.lastRejects) {
      this.lastRejects = p.rejects;
      cellsEl.classList.remove('shake');
      void cellsEl.offsetWidth;
      cellsEl.classList.add('shake');
    }
    this.drawWires();

    const top = Math.max(...p.subs.map((x) => x.score), 0);
    const tape = p.subs
      .map((x, n) => {
        const pct = Math.round((x.score / bestScore) * 100);
        return `<li class="${x.score === top ? 'now' : ''}"><span class="rg-n">${n + 1}</span><span class="pb-words">${x.rows.join(' ')}</span><span class="pb-bar"><i style="width:${pct}%"></i></span><span class="rg-num">${x.score}</span></li>`;
      })
      .join('');
    patch(this.root.querySelector('#pb-tape')!, tape || '<li class="pb-empty">Answers you submit print here.</li>');
    this.root.querySelector('#pb-tape')!.lastElementChild?.scrollIntoView({ block: 'nearest' });

    const status = this.root.querySelector<HTMLElement>('#pb-status')!;
    if (p.finished) status.textContent = `Top answer: ${p.puzzle.best.join(' · ')} (${bestScore})`;
    else if (!p.subs.length) status.textContent = 'Spaces on one cable share a letter. All other spaces differ. Make three real words.';
    else status.textContent = 'Change some letters and submit again to beat your best. Finish when you’re done.';
    this.root.classList.toggle('done', p.finished);
    // With nothing patched in yet, ending the board is giving up.
    const fin = this.root.querySelector<HTMLButtonElement>('#pb-finish')!;
    if (!fin.classList.contains('armed')) fin.textContent = p.subs.length ? 'Finish' : 'Give up';
  }

  /** Cables: sagging curves between the jacks of joined spaces. */
  /** Finish closes the board. Giving up (nothing submitted yet) asks for a second tap. */
  private finishOrGiveUp(el: HTMLElement): void {
    const p = this.current?.patch;
    if (!p) return;
    if (p.subs.length || el.classList.contains('armed')) {
      clearTimeout(this.armTimer);
      el.classList.remove('armed');
      finish();
      return;
    }
    el.classList.add('armed');
    el.textContent = 'Sure? Tap again';
    this.armTimer = window.setTimeout(() => {
      el.classList.remove('armed');
      el.textContent = 'Give up';
    }, 3000);
  }

  private drawWires(): void {
    const p = this.current?.patch;
    if (!p || this.current?.screen !== 'patch') return;
    const rect = this.board.getBoundingClientRect();
    if (!rect.width) return;
    const sig = `${p.puzzle.groups.join(',')}|${Math.round(rect.width)}x${Math.round(rect.height)}|${document.documentElement.dataset.theme}`;
    if (sig === this.wireSig) return;
    this.wireSig = sig;
    cancelAnimationFrame(this.swayRaf);
    // Behind the opening card, cloth cables wait raised, ready to drop when it closes.
    const waiting = this.current?.sheet === 'intro';
    const cloth = renderCables(this.board, this.svg, p.puzzle.groups, { rest: waiting ? 0.45 : 1 });
    if (!cloth || waiting) return;

    // Swing into place once per board (not on resize or theme switches). A
    // redraw mid-swing (the first resize callback lands right after the
    // first draw) carries on from the same start.
    const DURATION = 1400;
    const key = p.puzzle.groups.join(',');
    if (key !== this.swungFor) {
      this.swungFor = key;
      this.swayT0 = performance.now();
    }
    const t0 = this.swayT0;
    if (performance.now() - t0 >= DURATION) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { geo, pathFor } = cloth;
    const paths = geo.map((_, n) => [...this.svg.querySelectorAll<SVGPathElement>(`[data-n="${n}"] path, path[data-n="${n}"]`)]);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / DURATION);
      geo.forEach((g, n) => {
        // Dropped from a little high, then a damped bounce settling at full sag.
        const swing = t >= 1 ? 1 : 1 - 0.55 * Math.exp(-4.2 * t) * Math.cos(t * 15 + g.phase * 0.25);
        const d = pathFor(g, swing);
        for (const el of paths[n]) el.setAttribute('d', d);
      });
      if (t < 1) this.swayRaf = requestAnimationFrame(step);
    };
    this.swayRaf = requestAnimationFrame(step);
  }
}
