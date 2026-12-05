// Enigma lamp-brightness rotary selector, drawn as SVG. Used for Type/Mark
// in the game bar and for word length on the home screen (Workshop theme).

/** Point on a circle, angle in degrees clockwise from 12 o'clock. */
function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

export const ROTARY_ANGLE = 36; // pointer swing either side of straight up

/**
 * Enigma-style rotary selector: a curved enamel plate lettered with two
 * settings, a bakelite pointer knob, and a lamp at each end that lights for
 * the active one (`.rot-lamp-a` left, `.rot-lamp-b` right). The knob turns by
 * the `--rot` custom property on any ancestor. `id` keeps SVG ids unique
 * when more than one dial is on the page.
 */
export function rotarySvg(labels: [string, string], id: string): string {
  const cx = 80;
  const cy = 62;
  const f = (n: number) => n.toFixed(2);
  const span = 64; // plate runs from -64° to +64°
  const [ox1, oy1] = polar(cx, cy, 52, -span);
  const [ox2, oy2] = polar(cx, cy, 52, span);
  const [ix1, iy1] = polar(cx, cy, 34, -span);
  const [ix2, iy2] = polar(cx, cy, 34, span);
  const band = `M${f(ox1)} ${f(oy1)}A52 52 0 0 1 ${f(ox2)} ${f(oy2)}L${f(ix2)} ${f(iy2)}A34 34 0 0 0 ${f(ix1)} ${f(iy1)}Z`;
  const [tx1, ty1] = polar(cx, cy, 44.5, -span);
  const [tx2, ty2] = polar(cx, cy, 44.5, span);
  // put each word right over the pointer's stop
  const at = (deg: number) => `${(((deg + span) / (2 * span)) * 100).toFixed(1)}%`;
  const textPath = `M${f(tx1)} ${f(ty1)}A44.5 44.5 0 0 1 ${f(tx2)} ${f(ty2)}`;
  const tick = (deg: number) => {
    const [a, b] = polar(cx, cy, 34.5, deg);
    const [c, d] = polar(cx, cy, 39, deg);
    return `<line class="rot-tick" x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}"/>`;
  };
  const [sx, sy] = polar(cx, cy, 44.5, 0);
  const [lx1, ly1] = polar(cx, cy, 43, -76);
  const [lx2, ly2] = polar(cx, cy, 43, 76);
  return `<svg class="rotary-svg" viewBox="0 0 160 74" aria-hidden="true">
    <path class="rot-band" d="${band}"/>
    <path id="${id}-path" d="${textPath}" fill="none"/>
    <text class="rot-label"><textPath href="#${id}-path" startOffset="${at(-ROTARY_ANGLE)}" text-anchor="middle">${labels[0]}</textPath></text>
    <text class="rot-label"><textPath href="#${id}-path" startOffset="${at(ROTARY_ANGLE)}" text-anchor="middle">${labels[1]}</textPath></text>
    ${tick(-ROTARY_ANGLE)}${tick(ROTARY_ANGLE)}
    <g class="rot-screw"><circle cx="${f(sx)}" cy="${f(sy)}" r="2.6"/><line x1="${f(sx - 1.8)}" y1="${f(sy + 0.6)}" x2="${f(sx + 1.8)}" y2="${f(sy - 0.6)}"/></g>
    <circle class="rot-lamp rot-lamp-a" cx="${f(lx1)}" cy="${f(ly1)}" r="4.2"/>
    <circle class="rot-lamp rot-lamp-b" cx="${f(lx2)}" cy="${f(ly2)}" r="4.2"/>
    <g class="rot-knob">
      <path class="rot-pointer" d="M${cx - 7} ${cy} L${cx - 2.2} ${cy - 29} Q${cx} ${cy - 31.5} ${cx + 2.2} ${cy - 29} L${cx + 7} ${cy} Z"/>
      <path class="rot-facet" d="M${cx} ${cy - 2} L${cx} ${cy - 28}"/>
      <circle class="rot-hub" cx="${cx}" cy="${cy}" r="10"/>
      <circle class="rot-rivet" cx="${cx}" cy="${cy - 1}" r="2.4"/>
    </g>
  </svg>`;
}
