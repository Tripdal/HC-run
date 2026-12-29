import type { Lang } from './texts.ts';
import type { ObstacleKind } from './track.ts';

/** The run is one year of shopping: every month is a stretch of the track with its own goods, weather and decoration. */
export interface Month {
  /** first metre of the month */
  s: number; name: Record<Lang, string>; short: Record<Lang, string>; motto: Record<Lang, string>;
  /** banner and bunting colours; the first one is the background of the banner */
  cols: [number, number, number];
  /** weather on the ground: snow, autumn leaves, spring blossom (0–1) */
  snow: number; autumn: number; spring: number;
  /** light: sun strength and colour, sky/ambient strength, sky tint, haze, evening (0 = day, 1 = blue hour) */
  sun: number; sunCol: number; env: number; sky: number; haze: number; dusk: number; /** how blue the sky is (0 = golden light) */ blue: number; /** wet road, 0 = dry */ wet: number;
  /** what falls from the sky */
  fall: 'snow' | 'petal' | 'leaf' | null; amount: number;
  /** obstacles that look different in this month (same size, same physics) */
  skin?: Partial<Record<ObstacleKind, [model: string, scale: number]>>;
}

export const YEAR: Month[] = [
  { s: 0,    name: { cs: 'Leden', en: 'January' },    short: { cs: 'led', en: 'Jan' }, motto: { cs: 'Novoroční výprodej', en: 'New Year sale' },       cols: [0x2f6ea8, 0xf4f8fb, 0x9cc7e6], snow: 1,    autumn: 0,    spring: 0,    sun: 0.74, sunCol: 0xffeedd, env: 0.92, sky: 0xb9cfe8, haze: 1.1, dusk: 0, blue: 0.9, wet: 0.6,    fall: 'snow', amount: 0.75, skin: { barrel: ['snowman', 0.48] } },
  { s: 118,  name: { cs: 'Únor', en: 'February' },    short: { cs: 'úno', en: 'Feb' }, motto: { cs: 'Z lásky, na jeden vozík', en: 'With love, on one cart' }, cols: [0xd3224f, 0xffffff, 0xf6a3bb], snow: 0.55, autumn: 0,    spring: 0,    sun: 0.86, sunCol: 0xffe0c4, env: 0.92, sky: 0xe0cfe0, haze: 1.05, dusk: 0, blue: 0.5, wet: 0.62,    fall: 'snow', amount: 0.16 },
  { s: 226,  name: { cs: 'Březen', en: 'March' },     short: { cs: 'bře', en: 'Mar' }, motto: { cs: 'Jarní úklid', en: 'Spring cleaning' },             cols: [0xf0c419, 0xffffff, 0x79b04b], snow: 0.08, autumn: 0,    spring: 0.35, sun: 0.95, sunCol: 0xffe4c6, env: 1,    sky: 0xe6f0ff, haze: 0.85,    dusk: 0, blue: 0.68, wet: 0.6,    fall: null,   amount: 0 },
  { s: 304,  name: { cs: 'Duben', en: 'April' },      short: { cs: 'dub', en: 'Apr' }, motto: { cs: 'Hody, hody, doprovody', en: 'Easter, delivered' }, cols: [0x5da63c, 0xffe26a, 0xf7a8c4], snow: 0,    autumn: 0,    spring: 1,    sun: 1,    sunCol: 0xffefd8, env: 1.05, sky: 0xeaf4ff, haze: 0.72,  dusk: 0, blue: 0.84, wet: 0.62,    fall: 'petal', amount: 0.3, skin: { barrel: ['egg', 0.95] } },
  { s: 404,  name: { cs: 'Květen', en: 'May' },       short: { cs: 'kvě', en: 'May' }, motto: { cs: 'Zahrada volá', en: 'The garden is calling' },     cols: [0xe88bb0, 0xffffff, 0x6fae52], snow: 0,    autumn: 0,    spring: 1,    sun: 1.04, sunCol: 0xfff2de, env: 1.08, sky: 0xeef6ff, haze: 0.66,  dusk: 0, blue: 0.86, wet: 0.4,    fall: 'petal', amount: 0.8 },
  { s: 482,  name: { cs: 'Červen', en: 'June' },      short: { cs: 'čer', en: 'Jun' }, motto: { cs: 'Léto se rozjíždí', en: 'Summer gets rolling' },    cols: [0xe8562a, 0xfff1c9, 0x3aa0a0], snow: 0,    autumn: 0,    spring: 0.35, sun: 1.12, sunCol: 0xfff4e4, env: 1.12, sky: 0xf2f8ff, haze: 0.58,  dusk: 0, blue: 0.94, wet: 0.2,    fall: null,   amount: 0 },
  { s: 570,  name: { cs: 'Červenec', en: 'July' },    short: { cs: 'čvc', en: 'Jul' }, motto: { cs: 'Kufry a klimatizace', en: 'Suitcases and air con' }, cols: [0x159fb5, 0xffffff, 0xffc93c], snow: 0,    autumn: 0,    spring: 0,    sun: 1.18, sunCol: 0xfff6ea, env: 1.15, sky: 0xf0faff, haze: 0.5,  dusk: 0, blue: 1, wet: 0.08,    fall: null,   amount: 0, skin: { crate: ['cooler', 1.08] } },
  { s: 690,  name: { cs: 'Srpen', en: 'August' },     short: { cs: 'srp', en: 'Aug' }, motto: { cs: 'Pod stan i s lednicí', en: 'Camping with a fridge' },  cols: [0xf09a1c, 0xfff4d4, 0x4a8f4f], snow: 0,    autumn: 0.06, spring: 0,    sun: 1.14, sunCol: 0xffe8c2, env: 1.08, sky: 0xfff6e6, haze: 0.68,  dusk: 0, blue: 0.62, wet: 0.12,    fall: null,   amount: 0, skin: { barrel: ['melon', 1.9] } },
  { s: 786,  name: { cs: 'Září', en: 'September' },   short: { cs: 'zář', en: 'Sep' }, motto: { cs: 'Zpátky do školy', en: 'Back to school' },          cols: [0x24603f, 0xffffff, 0xf2c230], snow: 0,    autumn: 0.35, spring: 0,    sun: 1.02, sunCol: 0xffcf96, env: 0.98, sky: 0xffeed8, haze: 0.85,    dusk: 0.04, blue: 0.24, wet: 0.35, fall: 'leaf', amount: 0.12, skin: { crate: ['books', 0.7], barrel: ['books', 0.95] } },
  { s: 896,  name: { cs: 'Říjen', en: 'October' },    short: { cs: 'říj', en: 'Oct' }, motto: { cs: 'Dýně, listí, gauč', en: 'Pumpkins, leaves, sofa' }, cols: [0xd4600f, 0x1f1a17, 0xf2a93b], snow: 0,    autumn: 1,    spring: 0,    sun: 0.86, sunCol: 0xffb877, env: 0.86, sky: 0xffdcb8, haze: 1.2,  dusk: 0.16, blue: 0, wet: 0.6, fall: 'leaf', amount: 0.85, skin: { barrel: ['pumpkin', 1.2], crate: ['hay', 0.66] } },
  { s: 992,  name: { cs: 'Listopad', en: 'November' }, short: { cs: 'lis', en: 'Nov' }, motto: { cs: 'Black Friday celý měsíc', en: 'Black Friday, all month' }, cols: [0x17181a, 0xe11931, 0xffdf43], snow: 0.05, autumn: 0.55, spring: 0,   sun: 0.5,  sunCol: 0xffa878, env: 0.66, sky: 0xd9c9d8, haze: 1.7,  dusk: 0.5, blue: 0.15, wet: 0.68,  fall: 'leaf', amount: 0.3, skin: { crate: ['carton', 0.98] } },
  { s: 1096, name: { cs: 'Prosinec', en: 'December' }, short: { cs: 'pro', en: 'Dec' }, motto: { cs: 'Veselé Vánoce', en: 'Merry Christmas' },          cols: [0xb3142a, 0xffffff, 0x1f6b3a], snow: 1,    autumn: 0,    spring: 0,    sun: 0.13, sunCol: 0xa9bcff, env: 0.4,  sky: 0x7f9be0, haze: 1.2,  dusk: 1, blue: 0, wet: 0.5,    fall: 'snow', amount: 1, skin: { crate: ['presents', 0.86] } },
];
/** Where one month turns into the next, in metres before and after its first metre. */
export const BLEND = 16;

export const monthAt = (s: number) => { let i = YEAR.length - 1; while (i > 0 && s < YEAR[i].s) i--; return i; };
/** The two months to mix at a place and how much of the second one. */
export function monthMix(s: number): [Month, Month, number] {
  const i = monthAt(s), m = YEAR[i], u = (s - m.s) / BLEND, n = YEAR[i + 1], v = n ? (s - n.s) / BLEND + 1 : 0;
  const e = (x: number) => x * x * (3 - 2 * x); if (i > 0 && u < 1) return [YEAR[i - 1], m, e(0.5 + u * 0.5)]; if (n && v > 0) return [m, n, e(v * 0.5)]; return [m, m, 0];
}
