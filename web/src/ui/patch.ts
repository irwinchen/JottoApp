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
/** Workshop theme: the same hues as dyed cotton (oxblood, navy, bottle green, ochre, plum, teal). */
const DYES = ['#8c2b22', '#2c4270', '#3d5e33', '#a87a28', '#5b3c6e', '#2c6664'];

/** Workshop cable SVG defs: braid weave, bakelite and nickel shading, cast shadow. */
const WORKSHOP_DEFS = `<defs>
  <pattern id="pb-weave" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="1.6" height="3.2" fill="rgba(0,0,0,0.38)"/>
    <rect x="1.6" width="1.6" height="3.2" fill="rgba(255,236,200,0.12)"/>
  </pattern>
  <linearGradient id="pb-bakelite" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4a4540"/><stop offset="0.35" stop-color="#1a1816"/>
    <stop offset="0.8" stop-color="#0b0a09"/><stop offset="1" stop-color="#2a2622"/>
  </linearGradient>
  <linearGradient id="pb-nickel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8d8a84"/><stop offset="0.3" stop-color="#ecebe6"/>
    <stop offset="0.65" stop-color="#9c9993"/><stop offset="1" stop-color="#55524d"/>
  </linearGradient>
  <filter id="pb-drop" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>`;

type Pt = { x: number; y: number };
interface CableGeo {
  /** Jack centers at each end. */
  a: Pt;
  b: Pt;
  /** Unit vectors from each jack toward where its plug points. */
  ua: Pt;
  ub: Pt;
  dye: string;
  /** Phase offset so cables don't swing in step. */
  phase: number;
}

export class PatchView {
  private needle: Gauge;
  private sig = '';
  private wireSig = '';
  /** Groups of the last board whose cables swung into place. */
  private swungFor = '';
  private swayRaf = 0;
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
    // The cables swing in when the opening card closes, not behind it.
    const introOpen = s.sheet === 'intro';
    if (this.introWasOpen && !introOpen) {
      this.introWasOpen = false;
      this.wireSig = '';
      this.drawWires();
    }
    this.introWasOpen = introOpen;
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
      const style = w >= 0 ? ` style="--c:${COLORS[w % COLORS.length]};--cw:${DYES[w % DYES.length]}"` : '';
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
    const theme = document.documentElement.dataset.theme;
    const sig = `${p.puzzle.groups.join(',')}|${Math.round(rect.width)}x${Math.round(rect.height)}|${theme}`;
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
    this.svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    cancelAnimationFrame(this.swayRaf);
    if (theme === 'workshop') {
      this.drawClothCables(p.puzzle.groups, wired, jack, cellEls[0]?.getBoundingClientRect().width ?? 48);
      return;
    }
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
    this.svg.innerHTML = paths;
  }

  /**
   * Workshop theme: braided cloth cables hanging between bakelite plugs,
   * casting a soft shadow on the plate. They swing into place the first
   * time a board is shown.
   */
  private drawClothCables(groups: number[], wired: number[], jack: (i: number) => Pt & { w: number }, pw: number): void {
    const k = pw / 100; // plug drawing unit
    const plugLen = 27 * k; // jack center to the end of the ferrule
    const width = Math.max(3.5, pw * 0.085);
    const list = cables(groups);

    // Where each plug points: out of the jack toward its cable's first bend.
    const geo: CableGeo[] = list.map(({ group, from, to }, n) => {
      const a = jack(from);
      const b = jack(to);
      const unit = (v: Pt): Pt => {
        const m = Math.hypot(v.x, v.y) || 1;
        return { x: v.x / m, y: v.y / m };
      };
      // Toward the other end, pulled down by the cable's weight. Cables
      // straight down a column swing out to the right instead.
      const aim = (from: Pt, to: Pt): Pt => {
        if (Math.abs(from.x - to.x) < 2) return unit(from.y < to.y ? { x: 0.55, y: 1 } : { x: 0.7, y: -0.45 });
        const t = unit({ x: to.x - from.x, y: to.y - from.y });
        return unit({ x: t.x, y: t.y + 0.9 });
      };
      return { a, b, ua: aim(a, b), ub: aim(b, a), dye: DYES[wired.indexOf(group) % DYES.length], phase: n * 1.7 };
    });

    // Two plugs in one jack: fan them apart so both stay visible.
    const ends = new Map<string, Array<{ g: CableGeo; end: 'a' | 'b' }>>();
    for (const g of geo) {
      for (const end of ['a', 'b'] as const) {
        const p = g[end];
        const key = `${Math.round(p.x)},${Math.round(p.y)}`;
        ends.set(key, [...(ends.get(key) ?? []), { g, end }]);
      }
    }
    const rot = (v: Pt, deg: number): Pt => {
      const r = (deg * Math.PI) / 180;
      return { x: v.x * Math.cos(r) - v.y * Math.sin(r), y: v.x * Math.sin(r) + v.y * Math.cos(r) };
    };
    for (const shared of ends.values()) {
      if (shared.length < 2) continue;
      const u = (e: { g: CableGeo; end: 'a' | 'b' }) => (e.end === 'a' ? e.g.ua : e.g.ub);
      const [e1, e2] = shared;
      const ang = (v: Pt) => (Math.atan2(v.y, v.x) * 180) / Math.PI;
      const gap = ang(u(e2)) - ang(u(e1));
      if (Math.abs(gap) >= 70) continue;
      const push = (70 - Math.abs(gap)) / 2;
      const s = gap >= 0 ? 1 : -1;
      const set = (e: typeof e1, v: Pt) => (e.end === 'a' ? (e.g.ua = v) : (e.g.ub = v));
      set(e1, rot(u(e1), -push * s));
      set(e2, rot(u(e2), push * s));
    }

    // The cable itself: leaves each ferrule along the plug, then hangs.
    const pathFor = (g: CableGeo, swing: number): string => {
      const s = { x: g.a.x + g.ua.x * plugLen, y: g.a.y + g.ua.y * plugLen };
      const e = { x: g.b.x + g.ub.x * plugLen, y: g.b.y + g.ub.y * plugLen };
      const span = Math.hypot(e.x - s.x, e.y - s.y);
      const sameCol = Math.abs(g.a.x - g.b.x) < 2;
      const sag = (pw * 0.22 + Math.min(span * 0.14, pw * 0.45)) * swing;
      const reach = pw * 0.25 + span * 0.1; // how far the cable keeps the plug's line
      const bulge = sameCol ? pw * 0.5 : 0;
      const c1 = { x: s.x + g.ua.x * reach + bulge, y: s.y + g.ua.y * reach + sag };
      const c2 = { x: e.x + g.ub.x * reach + bulge, y: e.y + g.ub.y * reach + sag };
      const f = (n: number) => n.toFixed(1);
      return `M${f(s.x)} ${f(s.y)} C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(e.x)} ${f(e.y)}`;
    };

    // Plug: bakelite body with grip ridges, a dyed band by the jack, nickel ferrule.
    const plug = (at: Pt, u: Pt, dye: string): string => {
      const deg = ((Math.atan2(u.y, u.x) * 180) / Math.PI).toFixed(1);
      const n = (v: number) => (v * k).toFixed(2);
      return `<g transform="translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${deg})">
        <rect x="${n(-6)}" y="${n(-8)}" width="${n(28)}" height="${n(16)}" rx="${n(4)}" fill="url(#pb-bakelite)" stroke="#000" stroke-width="0.6"/>
        <rect x="${n(-3)}" y="${n(-8)}" width="${n(4)}" height="${n(16)}" fill="${dye}" opacity="0.9"/>
        ${[7, 11, 15].map((x) => `<rect x="${n(x)}" y="${n(-7)}" width="${n(1.2)}" height="${n(14)}" fill="rgba(255,255,255,0.09)"/>`).join('')}
        <rect x="${n(21)}" y="${n(-5.5)}" width="${n(6.5)}" height="${n(11)}" rx="${n(1.2)}" fill="url(#pb-nickel)" stroke="#2a2825" stroke-width="0.5"/>
      </g>`;
    };
    const plugShadow = (at: Pt, u: Pt): string => {
      const deg = ((Math.atan2(u.y, u.x) * 180) / Math.PI).toFixed(1);
      return `<g transform="translate(${(at.x + 2).toFixed(1)} ${(at.y + 4).toFixed(1)}) rotate(${deg})"><rect x="${(-6 * k).toFixed(2)}" y="${(-8 * k).toFixed(2)}" width="${(34 * k).toFixed(2)}" height="${(16 * k).toFixed(2)}" rx="${(4 * k).toFixed(2)}"/></g>`;
    };

    // Behind the opening card, cables wait raised, ready to drop when it closes.
    const waiting = this.current?.sheet === 'intro';
    const rest = waiting ? 0.45 : 1;
    const shadows = geo.map((g, n) => `<path class="pbw-shadow" data-n="${n}" d="${pathFor(g, rest)}" stroke-width="${width + 1.5}"/>`).join('');
    const plugShadows = geo.map((g) => plugShadow(g.a, g.ua) + plugShadow(g.b, g.ub)).join('');
    const cords = geo
      .map((g, n) => {
        const d = pathFor(g, rest);
        return `<g class="pbw-cord" data-n="${n}" style="--cw:${g.dye}">
          <path class="pbw-edge" d="${d}" stroke-width="${width}"/>
          <path class="pbw-body" d="${d}" stroke-width="${(width * 0.74).toFixed(2)}"/>
          <path class="pbw-weave" d="${d}" stroke-width="${(width * 0.74).toFixed(2)}"/>
          <path class="pbw-sheen" d="${d}" stroke-width="${(width * 0.2).toFixed(2)}" transform="translate(${(-width * 0.14).toFixed(2)} ${(-width * 0.18).toFixed(2)})"/>
        </g>`;
      })
      .join('');
    const plugs = geo.map((g) => plug(g.a, g.ua, g.dye) + plug(g.b, g.ub, g.dye)).join('');
    this.svg.innerHTML = `${WORKSHOP_DEFS}<g class="pbw-shadows" filter="url(#pb-drop)">${shadows}${plugShadows}</g>${cords}${plugs}`;

    // Swing into place once per board (not on resize or theme switches). A
    // redraw mid-swing (the first resize callback lands right after the
    // first draw) carries on from the same start.
    const DURATION = 1400;
    if (waiting) return;
    const key = groups.join(',');
    if (key !== this.swungFor) {
      this.swungFor = key;
      this.swayT0 = performance.now();
    }
    const t0 = this.swayT0;
    if (performance.now() - t0 >= DURATION) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
