import { ITEMS, type ItemId } from '../config/items.ts';
import { clamp } from './rng.ts';

export interface ScoreInput { delivered: ItemId[]; time: number; hits: number; air: number; finished: boolean }
export interface ScoreParts { goods: number; late: number; time: number; hits: number; air: number; perfect: number; total: number }

export const PAR_TIME = 125, HIT_POINTS = 60, AIR_POINTS = 60, TIME_POINTS = 14, PERFECT_POINTS = 500, MAX_AIR = 12;
/** Goods lose value when they arrive late: full value until 100 s, 30 % from 142 s. */
export const freshness = (time: number) => clamp(1 - (time - 100) / 60, 0.3, 1);

/** The only place where a score is computed; the server uses the same function to check uploads. */
export function score(i: ScoreInput, collected: number): ScoreParts {
  const full = i.finished ? i.delivered.reduce((a, d) => a + ITEMS[d].points, 0) : 0;
  const goods = Math.round(full * freshness(i.time)), late = goods - full;
  const time = i.finished ? Math.max(0, Math.round((PAR_TIME - i.time) * TIME_POINTS)) : 0;
  const hits = i.hits * HIT_POINTS, air = Math.round(Math.min(i.air, MAX_AIR) * AIR_POINTS);
  const perfect = i.finished && i.delivered.length >= 3 && i.delivered.length === collected ? PERFECT_POINTS : 0;
  return { goods, late, time, hits, air, perfect, total: goods + time + hits + air + perfect };
}
