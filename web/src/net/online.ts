// Client for /api/room. Polls every 2 seconds while a game is live and the
// tab is visible. Turn-based Jotto doesn't need a socket.
import type { RoomAction, RoomResponse, RoomView } from '../../shared/online.js';

const POLL_MS = 2000;

export async function call(body: RoomAction): Promise<RoomResponse> {
  try {
    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return (await res.json()) as RoomResponse;
  } catch {
    return { ok: false, error: 'Network error. Check your connection.' };
  }
}

export async function fetchRoom(code: string, token: string): Promise<RoomResponse> {
  try {
    const res = await fetch(`/api/room?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
    });
    return (await res.json()) as RoomResponse;
  } catch {
    return { ok: false, error: 'Network error' };
  }
}

export class Poller {
  private timer: number | null = null;
  private inFlight = false;

  constructor(
    private readonly code: string,
    private readonly token: string,
    private readonly onView: (v: RoomView) => void,
    private readonly onGone: (error: string) => void,
  ) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  start(): void {
    this.stopTimer();
    void this.tick();
    this.timer = window.setInterval(() => void this.tick(), POLL_MS);
  }

  stop(): void {
    this.stopTimer();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private stopTimer(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  private onVisibility = (): void => {
    if (document.visibilityState === 'visible') this.start();
    else this.stopTimer();
  };

  private async tick(): Promise<void> {
    if (this.inFlight || document.visibilityState === 'hidden') return;
    this.inFlight = true;
    const res = await fetchRoom(this.code, this.token);
    this.inFlight = false;
    if (res.ok && res.view) this.onView(res.view);
    else if (res.error && res.error !== 'Network error') this.onGone(res.error);
  }
}
