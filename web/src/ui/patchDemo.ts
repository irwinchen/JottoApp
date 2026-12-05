// Patchboard example solve: a small carousel for the opening card and the
// rules sheet. Four slides, one per how-to-play step, each showing a mini
// board at that stage of a fixed example (never today's puzzle).
import { CELLS, score, valueOf, wiredGroups, wiring } from '../patchboard/engine.js';
import { COLORS, DYES, renderCables } from './cables.js';
import { esc } from './dom.js';

/** First answer, then a better one on the same wiring. */
const FIRST = ['MOUSE', 'SOUND', 'DUSTY'];
const BETTER = ['WRACK', 'CRAZY', 'YACHT'];
const GROUPS = wiring(FIRST);
/** The letter typed on slide 2, and its cable. */
const TYPED = 'U';
const TYPED_GROUP = GROUPS[FIRST.join('').indexOf(TYPED)];

interface Slide {
  cells: string[];
  /** Squares lit as the active cable. */
  lit: number[];
  readout: string;
}

function slides(): Slide[] {
  const empty = Array<string>(CELLS).fill('');
  const flat = FIRST.join('');
  const typed = empty.map((_, i) => (GROUPS[i] === TYPED_GROUP ? TYPED : ''));
  const litTyped = GROUPS.flatMap((g, i) => (g === TYPED_GROUP ? [i] : []));
  const s1 = score(FIRST);
  const s2 = score(BETTER);
  return [
    { cells: empty, lit: [], readout: `${wiredGroups(GROUPS).length} cables, ${CELLS} squares` },
    { cells: typed, lit: litTyped, readout: `Typed <span class="pbd-key">${TYPED}</span> → ${litTyped.length} squares filled` },
    { cells: [...flat], lit: [], readout: `${FIRST.join(' ')} · <strong>${s1}</strong> points` },
    { cells: [...BETTER.join('')], lit: [], readout: `${BETTER.join(' ')} · <strong>${s2}</strong> points <span class="pbd-was">(was ${s1})</span>` },
  ];
}

function board(sl: Slide): string {
  const wired = wiredGroups(GROUPS);
  const cells = sl.cells
    .map((l, i) => {
      const w = wired.indexOf(GROUPS[i]);
      const cls = ['pb-cell', l ? 'filled' : '', w >= 0 ? 'wired' : '', sl.lit.includes(i) ? 'linked' : ''].filter(Boolean).join(' ');
      const style = w >= 0 ? ` style="--c:${COLORS[w % COLORS.length]};--cw:${DYES[w % DYES.length]}"` : '';
      return `<div class="${cls}"${style}><span class="pb-l">${l}</span>${l ? `<span class="pb-v">${valueOf(l)}</span>` : ''}${w >= 0 ? '<i class="pb-jack"></i>' : ''}</div>`;
    })
    .join('');
  return `<div class="rg-machine pb-machine pbd-plate">
    <div class="pb-board pbd-board"><div class="pb-cells">${cells}</div><svg class="pb-wires" aria-hidden="true"></svg></div>
  </div>`;
}

/**
 * The carousel. `steps` are the four how-to-play lines, used as captions.
 * In the opening card ('intro') the last slide's button starts the game and
 * a Skip link is always there; in the rules sheet ('help') it just pages.
 */
export function demoHtml(steps: string[], where: 'intro' | 'help'): string {
  const all = slides();
  const n = all.length;
  const slideHtml = all
    .map(
      (sl, i) => `<figure class="pbd-slide" aria-roledescription="slide" aria-label="Step ${i + 1} of ${n}"${i ? ' aria-hidden="true"' : ''}>
        ${board(sl)}
        <p class="pbd-readout">${sl.readout}</p>
        <figcaption class="pbd-cap"><span class="pbd-num">${i + 1}</span><span>${esc(steps[i] ?? '')}</span></figcaption>
      </figure>`,
    )
    .join('');
  const dots = all.map((_, i) => `<button type="button" class="pbd-dot" data-act="pbd-dot" data-i="${i}" aria-label="Step ${i + 1}"${i ? '' : ' aria-current="step"'}></button>`).join('');
  return `<section class="pbd" data-where="${where}" data-i="0" data-n="${n}" aria-roledescription="carousel" aria-label="Example solve">
    <div class="pbd-view"><div class="pbd-track">${slideHtml}</div></div>
    <div class="pbd-nav">
      <button type="button" class="btn ghost small pbd-prev" data-act="pbd-prev" disabled>Back</button>
      <span class="pbd-dots">${dots}</span>
      <button type="button" class="btn ${where === 'intro' ? 'primary' : 'ghost'} small pbd-next" data-act="pbd-next">Next</button>
    </div>
    ${where === 'intro' ? '<button type="button" class="link-btn pbd-skip" data-act="close">Skip the example</button>' : ''}
  </section>`;
}

/** Draws the cables on every example board inside `root` (call after rendering, and on theme change). */
export function drawDemo(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.pbd-board').forEach((b, n) => {
    const svg = b.querySelector<SVGSVGElement>('svg');
    if (svg) renderCables(b, svg, GROUPS, { id: `pbd${n}` });
  });
}

/** Moves the carousel in `root` to slide `i`. Returns false if there's no carousel. */
export function demoGo(root: HTMLElement, i: number): boolean {
  const c = root.querySelector<HTMLElement>('.pbd');
  if (!c) return false;
  const n = Number(c.dataset.n);
  const to = Math.max(0, Math.min(n - 1, i));
  c.dataset.i = String(to);
  c.querySelector<HTMLElement>('.pbd-track')!.style.transform = `translateX(${-to * 100}%)`;
  c.querySelectorAll<HTMLElement>('.pbd-slide').forEach((s, k) => s.setAttribute('aria-hidden', String(k !== to)));
  c.querySelectorAll<HTMLElement>('.pbd-dot').forEach((d, k) => (k === to ? d.setAttribute('aria-current', 'step') : d.removeAttribute('aria-current')));
  (c.querySelector('.pbd-prev') as HTMLButtonElement).disabled = to === 0;
  const next = c.querySelector<HTMLButtonElement>('.pbd-next')!;
  const last = to === n - 1;
  if (c.dataset.where === 'intro') {
    next.textContent = last ? 'Start' : 'Next';
    next.dataset.act = last ? 'close' : 'pbd-next';
  } else {
    next.disabled = last;
  }
  return true;
}

export function demoStep(root: HTMLElement, by: number): boolean {
  const c = root.querySelector<HTMLElement>('.pbd');
  return c ? demoGo(root, Number(c.dataset.i) + by) : false;
}

/** Swipe left/right on the slides to page. */
export function wireDemoSwipe(root: HTMLElement): void {
  let x0: number | null = null;
  let y0 = 0;
  root.addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest('.pbd-view')) return;
    x0 = e.clientX;
    y0 = e.clientY;
  });
  root.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) demoStep(root, dx < 0 ? 1 : -1);
  });
  root.addEventListener('pointercancel', () => (x0 = null));
}
