import { beforeEach, describe, expect, it } from 'vitest';

// The controller saves to localStorage and plays sounds; give it a quiet stand-in.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  window: globalThis,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (id: number) => clearTimeout(id),
});

const { state } = await import('../src/state/store.js');
const ctl = await import('../src/patchboard/controller.js');

const groupOf = (i: number) => state.patch!.puzzle.groups[i];
const spacesOf = (g: number) => state.patch!.puzzle.groups.flatMap((gg, i) => (gg === g ? [i] : []));

describe('Patchboard hints', () => {
  beforeEach(() => {
    mem.clear();
    ctl.startPatchboard();
    state.sheet = null;
  });

  it('fills the selected cable with the par letter and locks it', () => {
    const p = state.patch!;
    const par = p.puzzle.par.join('');
    p.selected = 0;
    ctl.hint();
    for (const i of spacesOf(groupOf(0))) expect(p.cells[i]).toBe(par[i]);
    expect(p.hinted).toEqual([groupOf(0)]);
    // Typing or erasing on a hinted cable is refused.
    p.selected = 0;
    const before = p.cells.join('');
    ctl.patchKey(par[0] === 'Z' ? 'Q' : 'Z');
    ctl.patchKey('BACK');
    expect(p.cells.join('')).toBe(before);
    // Clear keeps hinted letters.
    ctl.clearBoard();
    expect(p.cells[0]).toBe(par[0]);
  });

  it('clears a cable that already holds the hinted letter', () => {
    const p = state.patch!;
    const par = p.puzzle.par.join('');
    const g0 = groupOf(0);
    const other = p.puzzle.groups.findIndex((g) => g !== g0);
    p.selected = other;
    ctl.type(par[0]); // put cable 0's par letter somewhere else first
    expect(p.cells[other]).toBe(par[0]);
    p.selected = 0;
    ctl.hint();
    expect(p.cells[0]).toBe(par[0]);
    expect(p.cells[other]).toBe('');
  });

  it('skips cables that are already right and says so when all are', () => {
    const p = state.patch!;
    const par = p.puzzle.par.join('');
    p.cells = [...par];
    ctl.hint();
    expect(p.hinted).toEqual([]);
  });

  it('a hinted board pays the first-answer token but not the par token', () => {
    const p = state.patch!;
    const par = p.puzzle.par.join('');
    const tokens = state.stats.tokens;
    ctl.hint();
    p.cells = [...par];
    ctl.patchIn();
    expect(state.stats.tokens).toBe(tokens + 1);
    expect(ctl.patchStats().parDays).toBe(0);
  });

  it('an unhinted par answer pays both tokens', () => {
    const p = state.patch!;
    const tokens = state.stats.tokens;
    p.cells = [...p.puzzle.par.join('')];
    ctl.patchIn();
    expect(state.stats.tokens).toBe(tokens + 2);
  });

  it('giving up reveals par and top answers', () => {
    ctl.finish();
    const labels = state.result!.reveal.map((r) => r.label).join(' | ');
    expect(labels).toMatch(/Par/);
    expect(labels).toMatch(/[Tt]op/);
    expect(state.result!.title).toBe('Board unplugged');
  });

  it('hints survive a reload', () => {
    ctl.hint();
    const g = state.patch!.hinted[0];
    ctl.startPatchboard();
    expect(state.patch!.hinted).toEqual([g]);
  });
});
