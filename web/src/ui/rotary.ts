// Enigma lamp-brightness rotary selector, drawn as SVG. Used for Type/Mark
// in the game bar and for word length on the home screen (Workshop theme).

/** Point on a circle, angle in degrees clockwise from 12 o'clock. */
function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

export const ROTARY_ANGLE = 36; // pointer swing either side of straight up

/**
 * Enigma lamp-brightness switch: a nickel crescent plate with rounded ends
 * and a slotted screw in each, two settings engraved on it over tick marks,
 * a black bakelite wedge knob with a nickel rivet, and an amber lamp past
 * each end that lights for the active setting (`.rot-lamp-a` left,
 * `.rot-lamp-b` right; labels `.rot-label-a` / `.rot-label-b`). The knob
 * turns by the `--rot` custom property on any ancestor. `id` keeps SVG ids
 * unique when more than one dial is on the page.
 */
export function rotarySvg(labels: [string, string], id: string): string {
  const cx = 80;
  const cy = 62;
  const f = (n: number) => n.toFixed(2);
  const R_OUT = 52;
  const R_IN = 34;
  const R_MID = (R_OUT + R_IN) / 2;
  const CAP = (R_OUT - R_IN) / 2;
  const span = 62; // plate runs from -62° to +62°, then rounds off
  const [ox1, oy1] = polar(cx, cy, R_OUT, -span);
  const [ox2, oy2] = polar(cx, cy, R_OUT, span);
  const [ix1, iy1] = polar(cx, cy, R_IN, -span);
  const [ix2, iy2] = polar(cx, cy, R_IN, span);
  // crescent with semicircular ends
  const band =
    `M${f(ix1)} ${f(iy1)}A${CAP} ${CAP} 0 0 1 ${f(ox1)} ${f(oy1)}` +
    `A${R_OUT} ${R_OUT} 0 0 1 ${f(ox2)} ${f(oy2)}` +
    `A${CAP} ${CAP} 0 0 1 ${f(ix2)} ${f(iy2)}` +
    `A${R_IN} ${R_IN} 0 0 0 ${f(ix1)} ${f(iy1)}Z`;
  const [tx1, ty1] = polar(cx, cy, R_MID + 1.5, -span);
  const [tx2, ty2] = polar(cx, cy, R_MID + 1.5, span);
  // put each word right over the pointer's stop
  const at = (deg: number) => `${(((deg + span) / (2 * span)) * 100).toFixed(1)}%`;
  const textPath = `M${f(tx1)} ${f(ty1)}A${R_MID + 1.5} ${R_MID + 1.5} 0 0 1 ${f(tx2)} ${f(ty2)}`;
  const tick = (deg: number) => {
    const [a, b] = polar(cx, cy, R_IN + 0.6, deg);
    const [c, d] = polar(cx, cy, R_IN + 5, deg);
    return `<line class="rot-tick" x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}"/>`;
  };
  const screw = (deg: number) => {
    const [sx, sy] = polar(cx, cy, R_MID, deg);
    const slot = deg + 35; // slots set at an angle, as screws are
    const [a, b] = polar(sx, sy, 2.6, slot);
    const [c, d] = polar(sx, sy, 2.6, slot + 180);
    return `<g class="rot-screw"><circle cx="${f(sx)}" cy="${f(sy)}" r="3.4" fill="url(#${id}-screw)"/><line x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}"/></g>`;
  };
  const [lx1, ly1] = polar(cx, cy, R_MID, -86);
  const [lx2, ly2] = polar(cx, cy, R_MID, 86);
  // bakelite wedge: two faces meeting on a ridge, flat base under the pivot
  const base = cy + 7;
  const sh = cy - 17;
  const tip = cy - 31;
  return `<svg class="rotary-svg" viewBox="0 0 160 74" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-nickel" x1="0" y1="0" x2="0.35" y2="1">
        <stop offset="0" stop-color="#fbfaf6"/><stop offset="0.45" stop-color="#dcd9d1"/>
        <stop offset="0.8" stop-color="#bdb9b0"/><stop offset="1" stop-color="#d6d3cb"/>
      </linearGradient>
      <radialGradient id="${id}-screw" cx="0.35" cy="0.35" r="0.75">
        <stop offset="0" stop-color="#f2f0ea"/><stop offset="0.6" stop-color="#a9a59c"/><stop offset="1" stop-color="#6b6862"/>
      </radialGradient>
      <filter id="${id}-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="1.4" dy="2.2" stdDeviation="1.4" flood-color="#000" flood-opacity="0.55"/></filter>
    </defs>
    <path class="rot-band" d="${band}" fill="url(#${id}-nickel)" filter="url(#${id}-shadow)"/>
    <path id="${id}-path" d="${textPath}" fill="none"/>
    <text class="rot-label rot-label-a"><textPath href="#${id}-path" startOffset="${at(-ROTARY_ANGLE)}" text-anchor="middle">${labels[0]}</textPath></text>
    <text class="rot-label rot-label-b"><textPath href="#${id}-path" startOffset="${at(ROTARY_ANGLE)}" text-anchor="middle">${labels[1]}</textPath></text>
    ${tick(-ROTARY_ANGLE)}${tick(ROTARY_ANGLE)}
    ${screw(-span)}${screw(span)}
    <circle class="rot-lamp-rim" cx="${f(lx1)}" cy="${f(ly1)}" r="5.4"/>
    <circle class="rot-lamp-rim" cx="${f(lx2)}" cy="${f(ly2)}" r="5.4"/>
    <circle class="rot-lamp rot-lamp-a" cx="${f(lx1)}" cy="${f(ly1)}" r="3.9"/>
    <circle class="rot-lamp rot-lamp-b" cx="${f(lx2)}" cy="${f(ly2)}" r="3.9"/>
    <g filter="url(#${id}-shadow)"><g class="rot-knob">
      <path class="rot-face-l" d="M${cx - 8.5} ${base} L${cx - 6.5} ${sh} L${cx} ${tip} L${cx} ${base} Z"/>
      <path class="rot-face-r" d="M${cx + 8.5} ${base} L${cx + 6.5} ${sh} L${cx} ${tip} L${cx} ${base} Z"/>
      <path class="rot-edge" d="M${cx - 8.5} ${base} L${cx - 6.5} ${sh} L${cx} ${tip} L${cx + 6.5} ${sh} L${cx + 8.5} ${base} Z"/>
      <path class="rot-ridge" d="M${cx} ${tip + 1.5} L${cx} ${base - 1}"/>
      <circle class="rot-rivet" cx="${cx}" cy="${cy - 2}" r="2.5" fill="url(#${id}-screw)"/>
    </g></g>
  </svg>`;
}
