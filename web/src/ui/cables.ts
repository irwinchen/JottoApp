// Patch cables for a Patchboard grid: drawn into an SVG laid over a
// `.pb-cells` grid, ending at each square's `.pb-jack`. Used by the game
// board and the example boards in the opening card and rules.
import { cables, wiredGroups } from '../patchboard/engine.js';

/** Cable colors, by wired-group order. Themes can restyle via --c. */
export const COLORS = ['#e53e33', '#3b6db4', '#549e44', '#d99a1e', '#7b4fa8', '#1d8a8a'];
/** Workshop theme: the same hues as dyed cotton (oxblood, navy, bottle green, ochre, plum, teal). */
export const DYES = ['#8c2b22', '#2c4270', '#3d5e33', '#a87a28', '#5b3c6e', '#2c6664'];

/** Workshop cable SVG defs: braid weave, bakelite and nickel shading, cast shadow. */
const workshopDefs = (id: string) => `<defs>
  <pattern id="${id}-weave" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="1.6" height="3.2" fill="rgba(0,0,0,0.38)"/>
    <rect x="1.6" width="1.6" height="3.2" fill="rgba(255,236,200,0.12)"/>
  </pattern>
  <linearGradient id="${id}-bakelite" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4a4540"/><stop offset="0.35" stop-color="#1a1816"/>
    <stop offset="0.8" stop-color="#0b0a09"/><stop offset="1" stop-color="#2a2622"/>
  </linearGradient>
  <linearGradient id="${id}-nickel" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8d8a84"/><stop offset="0.3" stop-color="#ecebe6"/>
    <stop offset="0.65" stop-color="#9c9993"/><stop offset="1" stop-color="#55524d"/>
  </linearGradient>
  <filter id="${id}-drop" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>`;

export type Pt = { x: number; y: number };

export interface CableGeo {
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

export interface ClothCables {
  geo: CableGeo[];
  /** Path for one cable at a given sag (1 = at rest). */
  pathFor: (g: CableGeo, swing: number) => string;
}

/**
 * Draws the cables for `groups` into `svg`, measuring jack positions from
 * the `.pb-cell` elements inside `board`. Workshop gets braided cloth
 * cables with plugs; other themes get plain colored curves.
 * Returns the cloth-cable geometry (for animation), or null.
 */
export function renderCables(
  board: HTMLElement,
  svg: SVGSVGElement,
  groups: number[],
  opts: { rest?: number; id?: string } = {},
): ClothCables | null {
  const rect = board.getBoundingClientRect();
  if (!rect.width) return null;
  const theme = document.documentElement.dataset.theme;
  const cellEls = [...board.querySelectorAll<HTMLElement>('.pb-cell')];
  // Wires end at each square's jack, wherever the theme puts it.
  const jack = (i: number) => {
    const cell = cellEls[i].getBoundingClientRect();
    const j = cellEls[i].querySelector('.pb-jack')?.getBoundingClientRect() ?? cell;
    return { x: j.left - rect.left + j.width / 2, y: j.top - rect.top + j.height / 2, w: cell.width };
  };
  svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
  const wired = wiredGroups(groups);
  if (theme === 'workshop') {
    const pw = cellEls[0]?.getBoundingClientRect().width ?? 48;
    return drawCloth(svg, groups, wired, jack, pw, opts.rest ?? 1, opts.id ?? 'pb');
  }
  svg.innerHTML = cables(groups)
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
  return null;
}

/** Braided cloth cables hanging between bakelite plugs, casting a soft shadow. */
function drawCloth(
  svg: SVGSVGElement,
  groups: number[],
  wired: number[],
  jack: (i: number) => Pt,
  pw: number,
  rest: number,
  id: string,
): ClothCables {
  const k = pw / 100; // plug drawing unit
  const plugLen = 27 * k; // jack center to the end of the ferrule
  const width = Math.max(2.5, pw * 0.085);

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
  const geo: CableGeo[] = cables(groups).map(({ group, from, to }, n) => {
    const a = jack(from);
    const b = jack(to);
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
      <rect x="${n(-6)}" y="${n(-8)}" width="${n(28)}" height="${n(16)}" rx="${n(4)}" fill="url(#${id}-bakelite)" stroke="#000" stroke-width="0.6"/>
      <rect x="${n(-3)}" y="${n(-8)}" width="${n(4)}" height="${n(16)}" fill="${dye}" opacity="0.9"/>
      ${[7, 11, 15].map((x) => `<rect x="${n(x)}" y="${n(-7)}" width="${n(1.2)}" height="${n(14)}" fill="rgba(255,255,255,0.09)"/>`).join('')}
      <rect x="${n(21)}" y="${n(-5.5)}" width="${n(6.5)}" height="${n(11)}" rx="${n(1.2)}" fill="url(#${id}-nickel)" stroke="#2a2825" stroke-width="0.5"/>
    </g>`;
  };
  const plugShadow = (at: Pt, u: Pt): string => {
    const deg = ((Math.atan2(u.y, u.x) * 180) / Math.PI).toFixed(1);
    return `<g transform="translate(${(at.x + 2).toFixed(1)} ${(at.y + 4).toFixed(1)}) rotate(${deg})"><rect x="${(-6 * k).toFixed(2)}" y="${(-8 * k).toFixed(2)}" width="${(34 * k).toFixed(2)}" height="${(16 * k).toFixed(2)}" rx="${(4 * k).toFixed(2)}"/></g>`;
  };

  const shadows = geo.map((g, n) => `<path class="pbw-shadow" data-n="${n}" d="${pathFor(g, rest)}" stroke-width="${width + 1.5}"/>`).join('');
  const plugShadows = geo.map((g) => plugShadow(g.a, g.ua) + plugShadow(g.b, g.ub)).join('');
  const cords = geo
    .map((g, n) => {
      const d = pathFor(g, rest);
      return `<g class="pbw-cord" data-n="${n}" style="--cw:${g.dye}">
        <path class="pbw-edge" d="${d}" stroke-width="${width}"/>
        <path class="pbw-body" d="${d}" stroke-width="${(width * 0.74).toFixed(2)}"/>
        <path class="pbw-weave" d="${d}" stroke="url(#${id}-weave)" stroke-width="${(width * 0.74).toFixed(2)}"/>
        <path class="pbw-sheen" d="${d}" stroke-width="${(width * 0.2).toFixed(2)}" transform="translate(${(-width * 0.14).toFixed(2)} ${(-width * 0.18).toFixed(2)})"/>
      </g>`;
    })
    .join('');
  const plugs = geo.map((g) => plug(g.a, g.ua, g.dye) + plug(g.b, g.ub, g.dye)).join('');
  svg.innerHTML = `${workshopDefs(id)}<g class="pbw-shadows" filter="url(#${id}-drop)">${shadows}${plugShadows}</g>${cords}${plugs}`;
  return { geo, pathFor };
}
