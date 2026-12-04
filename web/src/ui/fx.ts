// A short confetti burst on wins. Skipped when the user prefers reduced motion.

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  s: number;
  r: number;
  vr: number;
  c: string;
  round: boolean;
}

export function celebrate(canvas: HTMLCanvasElement): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const css = getComputedStyle(document.documentElement);
  const colors = ['--fx-1', '--fx-2', '--fx-3', '--fx-4'].map((v) => css.getPropertyValue(v).trim() || '#E53E33');
  const bits: Bit[] = Array.from({ length: 110 }, () => ({
    x: w / 2 + (Math.random() - 0.5) * w * 0.3,
    y: h * 0.42,
    vx: (Math.random() - 0.5) * 11,
    vy: -6 - Math.random() * 9,
    s: 4 + Math.random() * 6,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    c: colors[Math.floor(Math.random() * colors.length)],
    round: Math.random() < 0.35,
  }));

  const t0 = performance.now();
  const frame = (t: number) => {
    const age = t - t0;
    ctx.clearRect(0, 0, w, h);
    for (const b of bits) {
      b.vy += 0.32;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / 1900);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillStyle = b.c;
      if (b.round) {
        ctx.beginPath();
        ctx.arc(0, 0, b.s / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-b.s / 2, -b.s / 2, b.s, b.s);
      }
      ctx.restore();
    }
    if (age < 1900) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, w, h);
  };
  requestAnimationFrame(frame);
}
