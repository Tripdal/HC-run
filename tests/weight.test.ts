import { beforeAll, describe, expect, it } from 'vitest'; import { Race, DT, initPhysics } from '../src/sim/Race.ts'; import { Tower } from '../src/sim/Tower.ts'; import { track } from './helper.ts'; import type { ItemId } from '../src/config/items.ts';
beforeAll(initPhysics);
const load = (r: Race, items: ItemId[]) => { for (const i of items) r.tower.add(i, () => 0.5); for (const l of r.tower.levels) { l.vx = l.vz = l.ax = l.az = 0; } (r as unknown as { massUpdate(): void }).massUpdate(); /* same call as after a real pickup */ };
/** Accelerates to 9 m/s, then brakes. */
function brakingDistance(items: ItemId[]) { const r = new Race(track); r.started = true; load(r, items); let s0 = -1; for (let i = 0; i < 60 * 40; i++) { r.step({ steer: 0, brake: s0 >= 0, push: s0 < 0, hit: false }); if (s0 < 0 && r.speed > 9) s0 = r.progress; if (s0 >= 0 && r.speed < 3) return r.progress - s0; } return Infinity; }
const HEAVY: ItemId[] = ['washer', 'sofa', 'tv', 'crt'];
describe('weight', () => {
  it('a loaded cart needs a longer way to stop', () => { const a = brakingDistance([]), b = brakingDistance(HEAVY); console.log('braking', a.toFixed(1), 'm empty,', b.toFixed(1), 'm loaded'); expect(b).toBeGreaterThan(a * 1.4); });
  it('a taller tower wobbles more and falls earlier', () => {
    const peak = (items: ItemId[], acc: number) => { const t = new Tower(); for (const i of items) t.add(i, () => 0.5); let m = 0, broke = false; for (let i = 0; i < 240; i++) { if (t.step(DT, Math.sin(i * 0.06) * acc, 0, 0, 0) >= 0) broke = true; m = Math.max(m, t.stress); } return { m, broke }; };
    const small = peak(['washer'], 3.5), big = peak(['washer', 'crt', 'fridge', 'washer', 'tv'], 3.5); expect(big.m).toBeGreaterThan(small.m * 1.3); expect(small.broke).toBe(false); expect(peak(['washer', 'crt', 'fridge', 'washer', 'fridge', 'microwave', 'fridge2', 'crt'], 6).broke).toBe(true);
  });
  it('mass and points are the sums of the items', () => { const t = new Tower(); t.add('tv', () => 0.5); t.add('washer', () => 0.5); expect(t.mass).toBe(78); expect(t.points).toBe(640); });
});
