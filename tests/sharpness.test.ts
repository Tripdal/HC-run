import { describe, expect, it } from 'vitest';
import { pixelRange, Sharpness } from '../src/render/sharpness.ts';
/** A device that needs `cpu` ms plus `gpu` ms per squared ratio and shows at most 60 (or `hz`) pictures per second. */
const run = (s: Sharpness, cpu: number, gpu: number, sec: number, hz = 60) => { let changes = 0; for (let t = 0; t < sec; ) { const dt = Math.max(1 / hz, (cpu + gpu * s.ratio ** 2) / 1000); if (s.tick(dt)) changes++; t += dt; } return changes; };
describe('sharpness', () => {
  it('stays sharp on a fast phone', () => { const s = new Sharpness(1.15, 1.8); expect(run(s, 4, 3, 60)).toBe(0); expect(s.ratio).toBe(1.8); });
  it('stays sharp when the phone shows only 30 pictures per second to save power', () => { const s = new Sharpness(1.15, 1.8); run(s, 4, 3, 30, 30); expect(s.ratio).toBe(1.8); });
  it('stays sharp when fewer pixels would not help', () => { const s = new Sharpness(1.15, 1.8); run(s, 34, 0.5, 30); expect(s.ratio).toBe(1.8); });
  it('gives up some sharpness on a slow graphics chip and then stays calm', () => { const s = new Sharpness(1.15, 1.8); run(s, 5, 9, 20); expect(s.ratio).toBeLessThan(1.6); expect(s.ratio).toBeGreaterThanOrEqual(1.15); expect(run(s, 5, 9, 120)).toBeLessThan(6); });
  it('becomes sharp again after a slow moment', () => { const s = new Sharpness(1.15, 1.8); run(s, 5, 12, 10); expect(s.ratio).toBeLessThan(1.7); run(s, 4, 3, 60); expect(s.ratio).toBeCloseTo(1.8); });
  it('ignores loading pauses', () => { const s = new Sharpness(1.15, 1.8); for (let i = 0; i < 500; i++) expect(s.tick(0.1)).toBe(false); });
  it('knows screens', () => { expect(pixelRange(863, 360, 2.6, 1.8, true)).toEqual([1.15, 1.8]); expect(pixelRange(1180, 820, 2, 1.8, true)[1]).toBeCloseTo(1.286, 2); expect(pixelRange(1920, 1080, 1, 1.5, false)[1]).toBe(1); });
});
