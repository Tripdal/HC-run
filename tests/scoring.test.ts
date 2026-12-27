import { describe, expect, it } from 'vitest'; import { freshness, PERFECT_POINTS, score, HIT_POINTS } from '../src/sim/scoring.ts'; import { ITEMS } from '../src/config/items.ts';
const base = { delivered: ['tv', 'washer', 'crt'] as never, time: 95, hits: 2, air: 3, finished: true };
describe('scoring', () => {
  it('adds up its parts', () => { const p = score(base, 3); expect(p.total).toBe(p.goods + p.time + p.hits + p.air + p.perfect); expect(p.goods).toBe(ITEMS.tv.points + ITEMS.washer.points + ITEMS.crt.points); expect(p.hits).toBe(2 * HIT_POINTS); expect(p.perfect).toBe(PERFECT_POINTS); });
  it('gives the perfect bonus only when nothing was lost', () => { expect(score(base, 4).perfect).toBe(0); });
  it('pays less for late goods', () => { expect(freshness(90)).toBe(1); expect(freshness(130)).toBeCloseTo(0.5); expect(freshness(190)).toBe(0.3); expect(score({ ...base, time: 130 }, 3).late).toBeLessThan(0); });
  it('pays nothing for goods when the race is not finished', () => { const p = score({ ...base, finished: false }, 3); expect(p.goods).toBe(0); expect(p.time).toBe(0); expect(p.perfect).toBe(0); });
});
