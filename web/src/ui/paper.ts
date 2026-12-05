// Paper feed for the side panels: the content scrolls like teleprinter paper
// between two rollers. Themes decide how the rollers look (Modern hides them).
// This module only tracks scroll state and lets the knob wind the paper.

export const ROLLER_TOP = '<div class="roller roller-top" aria-hidden="true"></div>';
export const ROLLER_BOTTOM =
  '<div class="roller roller-bottom" aria-hidden="true"><span class="knob" title="Drag to wind the paper"></span></div>';

const WIND_RATIO = 1.6; // pixels of paper per pixel of knob drag
const DEG_PER_PX = 1.1; // how far the knob turns per pixel scrolled

export function paperFeed(panel: HTMLElement): void {
  const body = panel.querySelector<HTMLElement>('.panel-body');
  const knob = panel.querySelector<HTMLElement>('.knob');
  if (!body) return;

  const update = () => {
    const max = body.scrollHeight - body.clientHeight;
    const top = body.scrollTop;
    panel.classList.toggle('can-scroll', max > 2);
    panel.classList.toggle('can-up', top > 2);
    panel.classList.toggle('can-down', top < max - 2);
    panel.style.setProperty('--turn', `${(top * DEG_PER_PX).toFixed(1)}deg`);
  };

  body.addEventListener('scroll', update, { passive: true });
  // Content changes (new guesses, pins) and size changes (sheet opening,
  // notes box resized) both change how much paper is left.
  const resize = new ResizeObserver(update);
  resize.observe(body);
  const watchChildren = () => {
    for (const child of Array.from(body.children)) resize.observe(child);
  };
  watchChildren();
  new MutationObserver(() => {
    watchChildren();
    update();
  }).observe(body, { childList: true, subtree: true, characterData: true });

  if (knob) {
    let lastY: number | null = null;
    knob.addEventListener('pointerdown', (e) => {
      lastY = e.clientY;
      knob.setPointerCapture(e.pointerId);
      panel.classList.add('winding');
      e.preventDefault();
    });
    knob.addEventListener('pointermove', (e) => {
      if (lastY === null) return;
      body.scrollTop += (e.clientY - lastY) * WIND_RATIO;
      lastY = e.clientY;
    });
    const stop = () => {
      lastY = null;
      panel.classList.remove('winding');
    };
    knob.addEventListener('pointerup', stop);
    knob.addEventListener('pointercancel', stop);
    knob.addEventListener(
      'wheel',
      (e) => {
        body.scrollTop += e.deltaY;
        e.preventDefault();
      },
      { passive: false },
    );
  }

  update();
}
