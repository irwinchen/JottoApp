// Patchboard screen: three rows of five squares, patch cables joining the
// squares that share a letter, a needle gauge for your best score against
// the board's top score (with par marked), and a tape of every answer.
import { bestSub, clearBoard, fillScore, finish, patchIn, selectCell } from '../patchboard/controller.js';
import { cables, CELLS, COLS, valueOf, wiredGroups } from '../patchboard/engine.js';
import type { State } from '../state/store.js';
import { onAct, patch } from './dom.js';
import { Gauge } from './gauge.js';

/** Cable colors, by wired-group order. Themes can restyle via --c. */
const COLORS = ['#e53e33', '#3b6db4', '#549e44', '#d99a1e', '#7b4fa8', '#1d8a8a'];

export class PatchView {
  private needle: Gauge;
  private sig = '';
  private wireSig = '';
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
            <button type="button" class="btn ghost small" data-act="pb-finish">Finish</button>
            <button type="button" class="btn small" data-act="pb-patch">Patch in</button>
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
    onAct(root, { 'pb-clear': () => clearBoard(), 'pb-finish': () => finish(), 'pb-patch': () => patchIn() });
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
    const sig = `${p.cells.join('')}|${p.selected}|${p.subs.length}|${p.finished}|${p.rejects}|${p.puzzle.groups.join('')}`;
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
      ]
        .filter(Boolean)
        .join(' ');
      const style = w >= 0 ? ` style="--c:${COLORS[w % COLORS.length]}"` : '';
      const label = `Row ${Math.floor(i / COLS) + 1}, square ${(i % COLS) + 1}: ${l || 'empty'}${w >= 0 ? ', on a cable' : ''}`;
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
    patch(this.root.querySelector('#pb-tape')!, tape || '<li class="pb-empty">Answers you patch in print here.</li>');
    this.root.querySelector('#pb-tape')!.lastElementChild?.scrollIntoView({ block: 'nearest' });

    const status = this.root.querySelector<HTMLElement>('#pb-status')!;
    if (p.finished) status.textContent = `Top answer: ${p.puzzle.best.join(' · ')} (${bestScore})`;
    else if (!p.subs.length) status.textContent = 'Squares on one cable share a letter. All other squares differ. Make three real words.';
    else status.textContent = 'Change some letters and patch in again to beat your best. Finish when you’re done.';
    this.root.classList.toggle('done', p.finished);
  }

  /** Cables: sagging curves between the jacks of joined squares. */
  private drawWires(): void {
    const p = this.current?.patch;
    if (!p || this.current?.screen !== 'patch') return;
    const rect = this.board.getBoundingClientRect();
    if (!rect.width) return;
    const sig = `${p.puzzle.groups.join(',')}|${Math.round(rect.width)}x${Math.round(rect.height)}|${document.documentElement.dataset.theme}`;
    if (sig === this.wireSig) return;
    this.wireSig = sig;
    const wired = wiredGroups(p.puzzle.groups);
    const cellEls = [...this.board.querySelectorAll<HTMLElement>('.pb-cell')];
    // Wires end at each square's jack, wherever the theme puts it.
    const jack = (i: number) => {
      const cell = cellEls[i].getBoundingClientRect();
      const j = cellEls[i].querySelector('.pb-jack')?.getBoundingClientRect() ?? cell;
      return { x: j.left - rect.left + j.width / 2, y: j.top - rect.top + j.height / 2, w: cell.width };
    };
    const paths = cables(p.puzzle.groups)
      .map(({ group, from, to }) => {
        const a = jack(from);
        const b = jack(to);
        const sameCol = Math.abs(a.x - b.x) < 2;
        const dx = b.x - a.x;
        const sag = a.w * 0.45 + Math.abs(dx) * 0.12;
        const bulge = sameCol ? a.w * 0.62 : 0;
        const d = `M${a.x} ${a.y} C${a.x + dx * 0.2 + bulge} ${a.y + sag} ${b.x - dx * 0.2 + bulge} ${b.y + sag} ${b.x} ${b.y}`;
        const c = COLORS[wired.indexOf(group) % COLORS.length];
        return `<path class="pb-cable-shadow" d="${d}"/><path class="pb-cable" d="${d}" style="--c:${c}"/>`;
      })
      .join('');
    this.svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    this.svg.innerHTML = paths;
  }
}
