/** Building blocks for the movement of people: springs, a running step and a jump. Pure numbers, no graphics. */
export const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** Rises from 0 at `a` to 1 at `b`, stays, falls back to 0 between `c` and `d`. */
export const hump = (x: number, a: number, b: number, c: number, d: number) => ease((x - a) / (b - a)) * (1 - ease((x - c) / (d - c)));

/** A weight on a spring: follows its target with a natural delay and a little overshoot. `f` in swings per second, `z` = damping (1 = none left). */
export class Spring {
  x: number; v = 0; private f: number; private z: number;
  constructor(f: number, z: number, x = 0) { this.f = f; this.z = z; this.x = x; }
  /** `push` is an acceleration from outside, for example a bump; the spring never goes beyond `limit`. */
  step(target: number, dt: number, push = 0, limit = Infinity): number { const w = this.f * 2 * Math.PI, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v + push) * h; this.x += this.v * h; if (Math.abs(this.x) > limit) { this.x = Math.sign(this.x) * limit; this.v = 0; } } return this.x; }
  set(x: number) { this.x = x; this.v = 0; }
}

export interface Step { z: number; y: number; pitch: number; ground: boolean }
/** One foot of a runner. `u` runs from 0 to 1 per two steps, `stride` is half the way on the ground in metres. pitch > 0 = toes down. */
export function runStep(u: number, stride: number, lift: number): Step {
  u -= Math.floor(u); const S = 0.34; if (u < S) { const k = u / S; return { z: stride * (1 - 2 * k), y: 0.05 * ease((k - 0.6) / 0.4), pitch: -0.28 * (1 - ease(k / 0.25)) + 0.75 * ease((k - 0.55) / 0.45), ground: true }; }
  const k = (u - S) / (1 - S); return { z: -stride + 2 * stride * ease(k * 1.04) - 0.16 * Math.sin(Math.PI * Math.min(1, k * 2.2)) * stride, y: 0.05 * (1 - k) + lift * Math.sin(Math.PI * k ** 0.72), pitch: 0.75 * (1 - ease(k / 0.7)) - 0.28 * ease((k - 0.7) / 0.3), ground: false };
}
/** A jump for joy, `u` from 0 to 1: bend, fly, land softly. Returns the height of the hips (can be negative) and of the feet. */
export function jump(u: number): { hip: number; feet: number; up: number } { u -= Math.floor(u); const bend = hump(u, 0, 0.17, 0.2, 0.29), k = (u - 0.27) / 0.31, fly = k > 0 && k < 1 ? 4 * k * (1 - k) : 0, land = hump(u, 0.57, 0.65, 0.68, 0.94); return { hip: fly * 0.24 - bend * 0.13 - land * 0.1, feet: fly * 0.2, up: hump(u, 0.16, 0.32, 0.55, 0.9) }; }
