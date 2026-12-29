import { describe, expect, it } from 'vitest';
import { hump, jump, runStep, Spring } from '../src/render/motion.ts';

describe('movement of people', () => {
  it('springs come to rest at the target, also with long pictures', () => { for (const dt of [1 / 144, 1 / 30, 0.25]) { const s = new Spring(2.5, 0.34); for (let t = 0; t < 6; t += dt) s.step(1, dt); expect(s.x).toBeCloseTo(1, 2); } });
  it('springs overshoot a little, never wildly', () => { const s = new Spring(1.5, 0.42); let m = 0; for (let i = 0; i < 300; i++) m = Math.max(m, s.step(1, 1 / 60)); expect(m).toBeGreaterThan(1.05); expect(m).toBeLessThan(1.4); });
  it('a running step has no jumps and stays above the ground', () => { let a = runStep(0, 0.4, 0.3); for (let i = 1; i <= 400; i++) { const b = runStep(i / 400, 0.4, 0.3); expect(Math.abs(b.z - a.z)).toBeLessThan(0.03); expect(Math.abs(b.y - a.y)).toBeLessThan(0.03); expect(Math.abs(b.pitch - a.pitch)).toBeLessThan(0.08); expect(b.y).toBeGreaterThan(-0.001); a = b; } });
  it('a jump starts and ends on the ground', () => { expect(jump(0).hip).toBeCloseTo(0); expect(jump(0.999).feet).toBe(0); expect(jump(0.42).feet).toBeGreaterThan(0.15); expect(hump(0.5, 0, 0.2, 0.8, 1)).toBe(1); });
});
it('a spring with a limit never goes beyond it', () => { const s = new Spring(1.7, 0.45); for (let i = 0; i < 200; i++) expect(Math.abs(s.step(0, 1 / 60, i < 60 ? 400 : -400, 0.42))).toBeLessThanOrEqual(0.42); });
