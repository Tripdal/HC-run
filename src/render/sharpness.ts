/** Chooses how many pixels are drawn per screen point. Starts sharp, gives up sharpness only when that really makes the game faster, and takes it back later. */
const STEP = 0.85, SLOW = 1 / 42, GOOD = 1 / 52, FRAMES = 60;
export class Sharpness {
  ratio: number; private min: number; private cap: number;
  private sum = 0; private n = 0; private good = 0; private before = 0; private from = 0; private lock = 0; private rose = false; /** frames per second of the last second */ fps = 0;
  constructor(min: number, max: number) { this.min = Math.min(min, max); this.cap = this.ratio = max; }
  /** Call with the length of every picture in seconds. True when `ratio` has changed. */
  tick(dt: number): boolean {
    this.lock -= dt; if (dt > 0.09) return false; // loading or a hidden page says nothing about speed
    this.sum += dt; if (++this.n < FRAMES) return false; const t = this.sum / this.n; this.sum = this.n = 0; this.fps = Math.round(1 / t); const old = this.ratio;
    if (this.from && this.ratio <= this.from * STEP * STEP * 1.01) { if (t > this.before * 0.88) { this.ratio = this.from; this.lock = 45; } this.from = 0; } // two steps without a clear gain: the pixels are not the problem, so be sharp again
    else if (t > SLOW && this.ratio > this.min && this.lock <= 0) { if (this.rose) this.cap = this.ratio * STEP; else if (!this.from) { this.from = this.ratio; this.before = t; } this.ratio = Math.max(this.min, this.ratio * STEP); this.good = 0; }
    else { if (t <= SLOW) this.from = 0; this.good = t < GOOD ? this.good + 1 : 0; if (this.good >= 5 && this.ratio < this.cap * 0.99) { this.ratio = Math.min(this.cap, this.ratio / STEP); this.good = 0; this.rose = true; return true; } }
    this.rose = false; return Math.abs(old - this.ratio) > 1e-4;
  }
}
/** Sharpest and softest picture for a screen. `phone`: small and dense screen, looked at from near. */
export function pixelRange(w: number, h: number, dpr: number, wish: number, phone: boolean): [number, number] {
  if (!phone) { const max = dpr > 1.5 ? wish : Math.min(dpr, wish); return [max * 0.7, max]; }
  const max = Math.min(dpr, wish, Math.max(1, Math.sqrt(1.6e6 / Math.max(1, w * h)))); return [Math.min(max, 1.15), max];
}
