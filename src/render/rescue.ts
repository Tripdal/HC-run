import type { QualityName } from './quality.ts';
/** What to do when the device drops the graphics connection or shows only black. Phones do that when a page needs too much or was in the background. */
export interface Mode { q: QualityName; gl: boolean }
const DOWN: Record<QualityName, QualityName | null> = { ultra: 'high', high: 'light', light: 'dev', dev: null };
/** The next, easier mode: first WebGL 2 instead of WebGPU, then lower quality. Null when nothing is left to try. */
export function easier(m: Mode, phone: boolean): Mode | null { if (!m.gl) return { q: phone && m.q !== 'dev' ? 'light' : m.q, gl: true }; const q = DOWN[m.q]; return q ? { q, gl: true } : null; }

const touch = () => matchMedia('(pointer: coarse)').matches;
/** WebGL 2 on phones: it is the older and steadier way to the graphics chip there. `?gl=0` and `?gl=1` decide by hand. */
export function pickGL(): boolean { const p = new URLSearchParams(location.search).get('gl'); return p ? p === '1' : localStorage.getItem('cc.gl') === '1' || touch(); }
export const lastProblem = () => localStorage.getItem('cc.problem') ?? '';
/** True once after an automatic restart. */
export function rescued(): boolean { const r = sessionStorage.getItem('cc.rescued') === '1'; sessionStorage.removeItem('cc.rescued'); return r; }

let hiddenAt = -1e9, busy = false; document.addEventListener('visibilitychange', () => { hiddenAt = performance.now(); });
/** Starts the page again in an easier mode. A page that was in the background keeps its mode. */
export function rescue(now: Mode, why: string, giveUp: () => void) {
  if (busy) return; busy = true; const back = document.hidden || performance.now() - hiddenAt < 4000, m = back ? now : easier(now, touch());
  localStorage.setItem('cc.problem', `${now.gl ? 'WebGL' : 'WebGPU'} ${now.q}: ${why.slice(0, 120)}`); if (!m) { giveUp(); return; }
  if (!back) { localStorage.setItem('cc.quality', m.q); localStorage.setItem('cc.rescuedAt', String(Date.now())); if (m.gl) localStorage.setItem('cc.gl', '1'); sessionStorage.setItem('cc.rescued', '1'); }
  const go = () => { const u = new URL(location.href); if (!back) { u.searchParams.delete('q'); u.searchParams.delete('gl'); } location.replace(u.href); }; if (document.hidden) document.addEventListener('visibilitychange', go, { once: true }); else setTimeout(go, 50);
}

/** Looks at a tiny copy of the picture now and then. Call right after rendering. True after three black looks in a row. */
export class BlackWatch {
  private c = document.createElement('canvas'); private x: CanvasRenderingContext2D | null; private wait = 0; private n = 0; private early = 6; looks = 0;
  constructor() { this.c.width = 16; this.c.height = 9; this.x = this.c.getContext('2d', { willReadFrequently: true }); }
  /** A new scene starts: look more often for a few seconds. */
  soon() { this.early = 6; this.wait = Math.min(this.wait, 0.5); }
  check(src: HTMLCanvasElement, dt: number): boolean {
    this.early -= dt; this.wait -= dt; if (this.wait > 0 || !this.x || !src.width || !src.height) return false; this.wait = this.early > 0 || this.n ? 0.5 : 4; this.looks++;
    this.x.clearRect(0, 0, 16, 9); this.x.drawImage(src, 0, 0, 16, 9); const d = this.x.getImageData(0, 0, 16, 9).data; let top = 0; for (let i = 0; i < d.length; i += 4) top = Math.max(top, d[i], d[i + 1], d[i + 2]); this.n = top < 6 ? this.n + 1 : 0; return this.n >= 3;
  }
}
