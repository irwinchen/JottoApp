// Paper feed for the side panels: the content scrolls like teleprinter paper
// between two rollers. Themes decide how it looks (Modern hides the rollers
// and grips). This module tracks scroll state and lets you pull the paper by
// its sprocket-hole edges, the way you'd feed a real teleprinter.

export const ROLLER_TOP = '<div class="roller roller-top" aria-hidden="true"></div>';
export const ROLLER_BOTTOM = '<div class="roller roller-bottom" aria-hidden="true"></div>';

/** Wraps panel contents in the paper body plus the two edge grips. */
export function paperBody(inner: string): string {
  return `<div class="paper">
    <div class="panel-body">${inner}</div>
    <span class="grip grip-l" aria-hidden="true"></span>
    <span class="grip grip-r" aria-hidden="true"></span>
  </div>`;
}

export function paperFeed(panel: HTMLElement): void {
  const body = panel.querySelector<HTMLElement>('.panel-body');
  if (!body) return;

  const update = () => {
    const max = body.scrollHeight - body.clientHeight;
    const top = body.scrollTop;
    panel.classList.toggle('can-scroll', max > 2);
    panel.classList.toggle('can-up', top > 2);
    panel.classList.toggle('can-down', top < max - 2);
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

  // Pull the paper by its edges: drag up to feed more paper through.
  panel.querySelectorAll<HTMLElement>('.grip').forEach((grip) => {
    let lastY: number | null = null;
    grip.addEventListener('pointerdown', (e) => {
      lastY = e.clientY;
      grip.setPointerCapture(e.pointerId);
      panel.classList.add('pulling');
      e.preventDefault();
    });
    grip.addEventListener('pointermove', (e) => {
      if (lastY === null) return;
      body.scrollTop -= e.clientY - lastY;
      lastY = e.clientY;
    });
    const stop = () => {
      lastY = null;
      panel.classList.remove('pulling');
    };
    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    // The grips sit over the paper, so pass the wheel through to it.
    grip.addEventListener(
      'wheel',
      (e) => {
        body.scrollTop += e.deltaY;
        e.preventDefault();
      },
      { passive: false },
    );
  });

  update();
}
