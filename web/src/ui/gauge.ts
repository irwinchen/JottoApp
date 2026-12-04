// Needle gauges drawn in SVG. One markup serves both themes: Workshop shows the
// face, ticks and needle; Modern hides those and shows the flat value arc.

const CX = 50;
const CY = 50;
const R = 38;
const SWEEP = 240; // degrees, from -120 to +120

const angleFor = (value: number, max: number) =>
  -SWEEP / 2 + SWEEP * Math.min(1, Math.max(0, max > 0 ? value / max : 0));

function point(angleDeg: number, r: number): [number, number] {
  const a = (angleDeg * Math.PI) / 180;
  return [CX + r * Math.sin(a), CY - r * Math.cos(a)];
}

function arcPath(from: number, to: number, r: number): string {
  const [x1, y1] = point(from, r);
  const [x2, y2] = point(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export interface DialOptions {
  /** Draw a tick at every integer step (good for small maxima). */
  stepTicks?: boolean;
  /** Extra ticks at these values, e.g. token thresholds on the clock. */
  marks?: number[];
  /** A highlighted band on the scale. */
  zone?: [number, number];
  /** Text in the dial center. */
  text?: string;
  /** Extra class on the <svg>. */
  cls?: string;
}

export function dialSvg(value: number, max: number, opts: DialOptions = {}): string {
  const ticks: string[] = [];
  if (opts.stepTicks && max <= 12) {
    for (let i = 0; i <= max; i++) {
      const a = angleFor(i, max);
      const [x1, y1] = point(a, R - 7);
      const [x2, y2] = point(a, R - 1);
      ticks.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`);
    }
  }
  for (const m of opts.marks ?? []) {
    const a = angleFor(m, max);
    const [x1, y1] = point(a, R - 10);
    const [x2, y2] = point(a, R + 2);
    ticks.push(`<line class="g-mark" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`);
  }
  const zone = opts.zone
    ? `<path class="g-zone" d="${arcPath(angleFor(opts.zone[0], max), angleFor(opts.zone[1], max), R - 3)}"/>`
    : '';
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const a = angleFor(value, max);
  return `<svg class="dial ${opts.cls ?? ''}" viewBox="0 0 100 100" aria-hidden="true">
<circle class="g-bezel" cx="50" cy="50" r="48"/>
<circle class="g-face" cx="50" cy="50" r="43"/>
<path class="g-track" d="${arcPath(-120, 120, R)}" pathLength="100"/>
<path class="g-value" d="${arcPath(-120, 120, R)}" pathLength="100" stroke-dasharray="${pct.toFixed(1)} 100"/>
${zone}<g class="g-ticks">${ticks.join('')}</g>
<g class="g-needle" style="--a:${a.toFixed(1)}deg"><path d="M48.6 52 L50 17 L51.4 52 Z"/><path class="g-tail" d="M49 52 L50 60 L51 52 Z"/></g>
<circle class="g-hub" cx="50" cy="50" r="3.6"/>
<text class="g-text" x="50" y="79" text-anchor="middle">${opts.text ?? ''}</text>
</svg>`;
}

/**
 * A gauge that stays mounted so the needle can swing between values.
 * Rebuilds the markup only when the scale (max/marks) changes.
 */
export class Gauge {
  private scaleKey = '';
  private svg: SVGSVGElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  set(value: number, max: number, opts: DialOptions = {}): void {
    const key = `${max}|${opts.marks?.join(',')}|${opts.zone?.join(',')}|${opts.stepTicks}|${opts.cls}`;
    if (key !== this.scaleKey || !this.svg) {
      this.scaleKey = key;
      this.host.innerHTML = dialSvg(value, max, opts);
      this.svg = this.host.querySelector('svg');
      return;
    }
    const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
    this.svg.querySelector<SVGGElement>('.g-needle')?.style.setProperty('--a', `${angleFor(value, max).toFixed(1)}deg`);
    this.svg.querySelector('.g-value')?.setAttribute('stroke-dasharray', `${pct.toFixed(1)} 100`);
    const t = this.svg.querySelector('.g-text');
    if (t && t.textContent !== (opts.text ?? '')) t.textContent = opts.text ?? '';
  }
}
