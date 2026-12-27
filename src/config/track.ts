import type { ItemId } from './items.ts';

/** Change this whenever anything below changes: ghosts from another version are ignored. */
export const TRACK_VERSION = 2;

export type Zone = 'castle' | 'street' | 'tram' | 'market' | 'stairs' | 'lane' | 'bridge' | 'steep' | 'square';
export interface Segment { len: number; turn: number; slope: number; hw: number; zone: Zone }

/** The centre line: length in m, turn in degrees (+ = left), slope as fall per metre, half width in m. */
export const SEGMENTS: Segment[] = [
  { len: 46,  turn: 0,    slope: 0.035, hw: 9.5, zone: 'castle' },
  { len: 74,  turn: -14,  slope: 0.105, hw: 6.6, zone: 'street' },
  { len: 66,  turn: 30,   slope: 0.100, hw: 6.4, zone: 'street' },
  { len: 34,  turn: 0,    slope: 0.090, hw: 6.8, zone: 'street' },
  { len: 58,  turn: -78,  slope: 0.080, hw: 8.0, zone: 'tram' },
  { len: 120, turn: -8,   slope: 0.085, hw: 8.4, zone: 'tram' },
  { len: 54,  turn: 72,   slope: 0.075, hw: 8.4, zone: 'tram' },
  { len: 118, turn: 10,   slope: 0.070, hw: 9.6, zone: 'market' },
  { len: 54,  turn: 0,    slope: 0.200, hw: 7.0, zone: 'stairs' },
  { len: 34,  turn: 58,   slope: 0.080, hw: 6.0, zone: 'lane' },
  { len: 58,  turn: -112, slope: 0.075, hw: 6.0, zone: 'lane' },
  { len: 44,  turn: 60,   slope: 0.080, hw: 6.4, zone: 'lane' },
  { len: 26,  turn: 0,    slope: 0.070, hw: 7.0, zone: 'lane' },
  { len: 146, turn: 0,    slope: 0.045, hw: 6.2, zone: 'bridge' },
  { len: 58,  turn: 52,   slope: 0.090, hw: 7.0, zone: 'steep' },
  { len: 62,  turn: -46,  slope: 0.110, hw: 6.8, zone: 'steep' },
  { len: 84,  turn: 0,    slope: 0.150, hw: 7.4, zone: 'steep' },
  { len: 34,  turn: 0,    slope: 0.060, hw: 14,  zone: 'square' },
  { len: 110, turn: 0,    slope: 0.012, hw: 27,  zone: 'square' },
];

/** Shortcut through a house passage: leaves the lane, cuts the double bend and rejoins it. */
export const SHORTCUT = { from: 622, to: 768, hw: 2.7 };

export interface Pickup { s: number; d: number; item: ItemId }
export interface RampDef { s: number; d: number; w: number; len: number; h: number }
export type ObstacleKind = 'stall' | 'crate' | 'barrel' | 'bollard' | 'table' | 'planter' | 'cone' | 'parkedTram' | 'fountain' | 'basket' | 'bicycle' | 'statue' | 'lamp' | 'truck' | 'van' | 'bus';
export interface ObstacleDef { s: number; d: number; kind: ObstacleKind; rot?: number; /** its own model instead of the usual one */ model?: string }
export interface ScammerDef { s: number; side: 1 | -1 }

export const FINISH_FROM_END = 62;

/** Goods of the year, month by month (see year.ts). Rows are arranged so that the greedy line is never the clean line. */
export const PICKUPS: Pickup[] = [
  /* Jan */ { s: 62, d: -1.6, item: 'microwave' }, { s: 84, d: 1.8, item: 'crt' }, { s: 104, d: -2.4, item: 'treadmill' },
  /* Feb */ { s: 134, d: 2.4, item: 'teddy' }, { s: 152, d: -2.6, item: 'gramophone' }, { s: 180, d: 1.2, item: 'coffee' },
  /* Mar */ { s: 246, d: -3.2, item: 'washer' }, { s: 288, d: -2.4, item: 'vacuum' },
  /* Apr */ { s: 318, d: -3.4, item: 'mixer' }, { s: 366, d: 3.4, item: 'chesterfield' }, { s: 390, d: -2.2, item: 'tv' },
  /* May */ { s: 424, d: 3.4, item: 'mower' }, { s: 466, d: -3.4, item: 'grill' },
  /* Jun */ { s: 494, d: 3.2, item: 'fridge2' }, { s: 522, d: -0.8, item: 'cooler' }, { s: 548, d: 3.2, item: 'aircon' },
  /* Jul */ { s: 612, d: -2.8, item: 'suitcase' }, { s: 676, d: 1.8, item: 'aircon' },
  /* Aug */ { s: 706, d: 2.0, item: 'cooler' }, { s: 736, d: -2.2, item: 'fridge' },
  /* Sep */ { s: 800, d: 2.2, item: 'pc' }, { s: 826, d: -2.4, item: 'chair' }, { s: 856, d: 2.4, item: 'microwave' },
  /* Oct */ { s: 908, d: -1.8, item: 'gramophone' }, { s: 944, d: 2.4, item: 'sofa' }, { s: 974, d: -2.4, item: 'coffee' },
  /* Nov */ { s: 1012, d: 2.2, item: 'tv' }, { s: 1036, d: -1.8, item: 'fridge2' }, { s: 1066, d: 2.0, item: 'pc' },
  /* Dec */ { s: 1158, d: -2.6, item: 'gift' }, { s: 1176, d: 2.8, item: 'minitree' }, { s: 1194, d: -1.6, item: 'teddy' },
];
/** Bonus items inside the shortcut, measured along the shortcut. */
export const SHORTCUT_PICKUPS: Pickup[] = [{ s: 56, d: 0, item: 'gramophone' }];

export const RAMPS: RampDef[] = [
  { s: 200, d: 0.4, w: 3.4, len: 4.2, h: 0.85 },
  { s: 452, d: -2.4, w: 3.4, len: 4.4, h: 1.0 },
  { s: 838, d: 0, w: 3.6, len: 4.6, h: 1.0 },
  { s: 1108, d: 0, w: 10.5, len: 9.0, h: 2.3 },
];

export const SCAMMERS: ScammerDef[] = [
  { s: 166, side: 1 }, { s: 330, side: -1 }, { s: 434, side: 1 }, { s: 534, side: -1 },
  { s: 700, side: 1 }, { s: 872, side: -1 }, { s: 966, side: 1 }, { s: 1036, side: -1 },
];

export const OBSTACLES: ObstacleDef[] = [
  { s: 74, d: 4.3, kind: 'planter' }, { s: 96, d: 4.6, kind: 'table' }, { s: 114, d: -4.4, kind: 'barrel' }, { s: 115.2, d: -4.0, kind: 'barrel' },
  { s: 142, d: -4.4, kind: 'bicycle' }, { s: 158, d: 3.9, kind: 'crate' }, { s: 159, d: 4.4, kind: 'crate' }, { s: 172, d: -3.8, kind: 'table' },
  { s: 214, d: 4.4, kind: 'cone' }, { s: 217, d: 3.6, kind: 'cone' }, { s: 220, d: 2.8, kind: 'cone' },
  { s: 268, d: -5.2, kind: 'planter' }, { s: 338, d: 3.4, kind: 'parkedTram' }, { s: 352, d: -5.4, kind: 'table' }, { s: 372, d: -4.6, kind: 'barrel' }, { s: 373.1, d: -4.0, kind: 'barrel' }, { s: 408, d: 5.4, kind: 'crate' }, { s: 409, d: 4.8, kind: 'crate' },
  { s: 462, d: 6.6, kind: 'stall', rot: -1 }, { s: 469, d: 6.8, kind: 'stall', rot: -1 }, { s: 480, d: -6.8, kind: 'stall', rot: 1 }, { s: 487, d: -6.8, kind: 'stall', rot: 1 },
  { s: 476, d: 1.0, kind: 'crate' }, { s: 477, d: 1.6, kind: 'crate' }, { s: 476.6, d: 0.3, kind: 'basket' },
  { s: 502, d: 6.8, kind: 'stall', rot: -1 }, { s: 509, d: 6.8, kind: 'stall', rot: -1 }, { s: 506, d: -2.6, kind: 'stall', rot: 1 },
  { s: 528, d: -6.8, kind: 'stall', rot: 1 }, { s: 535, d: -6.8, kind: 'stall', rot: 1 }, { s: 530, d: 2.2, kind: 'barrel' }, { s: 531, d: 2.9, kind: 'barrel' }, { s: 531, d: 1.6, kind: 'basket' },
  { s: 554, d: -2.4, kind: 'crate' }, { s: 555, d: -1.8, kind: 'crate' }, { s: 556, d: 6.6, kind: 'stall', rot: -1, model: 'icecream' }, { s: 540, d: 7.9, kind: 'truck', model: 'icetruck' }, { s: 872, d: -4.9, kind: 'bus', model: 'schoolbus' }, { s: 1086, d: 5.6, kind: 'van', model: 'van' },
  { s: 634, d: -3.4, kind: 'barrel' }, { s: 680, d: -3.6, kind: 'crate' }, { s: 716, d: 3.8, kind: 'planter' }, { s: 726, d: 3.8, kind: 'table' }, { s: 774, d: 4.0, kind: 'bicycle' },
  { s: 808, d: -3.0, kind: 'crate' }, { s: 862, d: -0.6, kind: 'barrel' }, { s: 863, d: 0.1, kind: 'barrel' }, { s: 904, d: 3.0, kind: 'basket' },
  { s: 926, d: 2.4, kind: 'barrel' }, { s: 927, d: 3.1, kind: 'barrel' }, { s: 942, d: -4.6, kind: 'planter' }, { s: 960, d: 4.6, kind: 'table' }, { s: 996, d: 0.6, kind: 'cone' }, { s: 998, d: 1.4, kind: 'cone' }, { s: 978, d: 3.8, kind: 'crate' }, { s: 1030, d: 4.4, kind: 'crate' }, { s: 1031, d: 3.8, kind: 'crate' }, { s: 1072, d: -4.6, kind: 'crate' }, { s: 1062, d: 4.8, kind: 'planter' },
  { s: 1166, d: 6.2, kind: 'crate' }, { s: 1167, d: 5.6, kind: 'crate' }, { s: 1184, d: -6.0, kind: 'crate' }, { s: 1185, d: -5.4, kind: 'crate' },
];

/** The crossing tram, driven by race time so that every player meets it. */
export const TRAM = { s0: 446, s1: 352, d: 3.4, start: 17, speed: 6 };
