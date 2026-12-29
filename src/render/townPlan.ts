import type { Track } from '../sim/Track.ts';
import { SHORTCUT, type Zone } from '../config/track.ts';
import { rng } from '../sim/rng.ts';
import { monthAt } from '../config/year.ts';

export interface Plot { x: number; z: number; /** facade direction, unit */ ux: number; uz: number; /** towards the street, unit */ nx: number; nz: number; w: number; depth: number; yHi: number; yLo: number; hiAtStart: boolean; zone: Zone; s: number; seed: number; side: number; /** 2 = full, 1 = simpler for phones, 0 = second row */ detail: number; look?: Look }
export type Style = 'renaissance' | 'sgraffito' | 'baroque' | 'gothic' | 'empire' | 'nouveau' | 'timber' | 'burgher';
/** What a house looks like. Chosen along the street, so that neighbours differ. `shop` is a number in SHOPS or -1. */
export interface Look { style: Style; tint: number; shop: number; arcade: boolean; /** round tower */ corner: boolean; month: number; /** side walls that can be seen: at the lower and the higher metre */ open: [boolean, boolean] }
/** Styles that fit each part of the town; repeated names are more likely. */
const STYLES: Record<Zone, Style[]> = {
  castle: ['renaissance', 'sgraffito', 'baroque', 'gothic', 'empire'], street: ['burgher', 'baroque', 'gothic', 'sgraffito', 'timber', 'burgher', 'empire', 'renaissance'], tram: ['nouveau', 'empire', 'baroque', 'burgher', 'nouveau', 'renaissance', 'gothic'],
  market: ['renaissance', 'baroque', 'sgraffito', 'burgher', 'gothic', 'timber'], stairs: ['gothic', 'burgher', 'timber', 'renaissance'], lane: ['timber', 'gothic', 'burgher', 'sgraffito', 'burgher', 'baroque'], bridge: ['burgher'], steep: ['nouveau', 'burgher', 'baroque', 'timber', 'empire', 'gothic', 'sgraffito'], square: ['renaissance', 'baroque', 'sgraffito', 'empire', 'gothic', 'renaissance'],
};
function dress(plots: Plot[], simple: boolean) {
  const r = rng(1716); for (const side of [1, -1]) { let before: Style[] = [], shop = side > 0 ? 0 : 7, n = 0, sinceTower = 3; for (const p of plots) { if (p.side !== side) continue; let list = STYLES[p.zone].filter((q) => !before.includes(q)); if (p.w > 10.5) list = list.filter((q) => q !== 'gothic' && q !== 'timber'); if (p.w < 8) list = list.filter((q) => q !== 'empire' && q !== 'nouveau'); if (!list.length) list = ['burgher'];
    const style = list[Math.floor(r() * list.length)]; before = [style, ...before].slice(0, 2); const drop = p.yHi - p.yLo, arcade = p.w > 7 && drop < 1 && ((p.zone === 'square' && style !== 'empire' && r() < 0.75) || (p.zone === 'market' && r() < 0.35)), can = p.w > 6.6 && drop < 1.45 && style !== 'timber', hasShop = arcade || (can && r() < ({ castle: 0.25, street: 0.62, tram: 0.7, market: 0.8, stairs: 0, lane: 0.45, bridge: 0, steep: 0.65, square: 0.7 } as Record<Zone, number>)[p.zone]);
    const corner = ++sinceTower > 4 && p.w > 9 && p.depth > 8 && (style === 'renaissance' || style === 'nouveau' || style === 'burgher' || style === 'baroque') && r() < 0.5; if (corner) sinceTower = 0; p.look = { style, tint: n++ + Math.floor(r() * 2), shop: hasShop ? (shop = (shop + 5) % 16) : -1, arcade, corner, month: monthAt(p.s), open: [false, false] }; p.detail = simple ? 1 : 2; }
    const row = plots.filter((p) => p.side === side); row.forEach((p, i) => { const a = row[i - 1], e = row[i + 1]; p.look!.open = [!a || p.s - p.w / 2 - (a.s + a.w / 2) > 2, !e || e.s - e.w / 2 - (p.s + p.w / 2) > 2]; }); }
}

/** Splits both street sides into house plots. Depth is reduced until a house blocks neither the road nor the shortcut. */
export function planTown(t: Track, simple = false): Plot[] {
  const rnd = rng(4242), out: Plot[] = [], end = t.main.length;
  const clear = (x: number, z: number, pad: number) => { const m = t.main.project(x, z); if (Math.abs(m.d) < t.main.at(m.s).hw + pad && m.s > 0.5 && m.s < end - 0.5) return false; const c = t.cut.project(x, z); return !(Math.abs(c.d) < SHORTCUT.hw + pad && c.s > 1 && c.s < t.cut.length - 1); };
  for (const side of [1, -1]) {
    let s = 1;
    while (s < end - 7) {
      const zone = t.main.at(s + 3).zone; if (zone === 'bridge') { s += 1; continue; }
      let w = (zone === 'square' ? 9 : zone === 'lane' ? 6.6 : 7.6) + rnd() * (zone === 'lane' ? 3 : 4.6); w = Math.min(w, end - 1 - s); const s1 = s + w; if (t.main.at(Math.min(s1, end)).zone === 'bridge' && s1 - w / 2 > 785) { s += 1; continue; }
      const a = t.main.at(s), pa = t.point(s, side * (a.hw + 0.15)), b = t.main.at(s1), pb = t.point(s1, side * (b.hw + 0.15)), ch = Math.hypot(pb.x - pa.x, pb.z - pa.z);
      let push = 0; const h = Math.atan2(pb.x - pa.x, pb.z - pa.z), nx = -side * Math.cos(h), nz = side * Math.sin(h);
      for (let q = 0.1; q < 1; q += 0.1) { const c = t.main.at(s + w * q), e = t.point(s + w * q, side * (c.hw + 0.15)); push = Math.max(push, -((e.x - pa.x) * nx + (e.z - pa.z) * nz)); }
      const x = pa.x - nx * push, z = pa.z - nz * push, ux = (pb.x - pa.x) / ch, uz = (pb.z - pa.z) / ch;
      let depth = 0; for (const d of [11, 8.5, 6.5, 5, 3.5, 2.2]) { let ok = true; for (let i = 0; i <= 4 && ok; i++) for (let j = 1; j <= 4 && ok; j++) ok = clear(x + ux * ch * (i / 4) - nx * d * (j / 4), z + uz * ch * (i / 4) - nz * d * (j / 4), 0.35); if (ok) { depth = d; break; } }
      const front = [0, 0.25, 0.5, 0.75, 1].every((q) => { const c = t.cut.project(x + ux * ch * q, z + uz * ch * q); return !(Math.abs(c.d) < SHORTCUT.hw + 0.3 && c.s > 2 && c.s < t.cut.length - 2); });
      if (!depth || !front) { s += 0.8; continue; }
      out.push({ x, z, ux, uz, nx, nz, w: ch, depth, yHi: Math.max(pa.y, pb.y), yLo: Math.min(pa.y, pb.y), hiAtStart: pa.y >= pb.y, zone, s: s + w / 2, seed: Math.floor(rnd() * 1e9), side, detail: 2 });
      s = s1 + 0.02;
    }
  }
  dress(out, simple); return out;
}
/** Simple houses further back, so that the town goes on behind the first row. */
export function planBackRows(t: Track, front: Plot[]): Plot[] {
  const rnd = rng(99), out: Plot[] = []; const taken: [number, number, number][] = front.map((p) => [p.x + p.ux * p.w / 2 - p.nx * p.depth / 2, p.z + p.uz * p.w / 2 - p.nz * p.depth / 2, Math.hypot(p.w, p.depth) / 2]);
  for (const side of [1, -1]) for (const off of [24, 40, 58, 78]) for (let s = -10; s < t.main.length + 40; s += 13 + rnd() * 6 + off * 0.08) {
    const q = Math.min(Math.max(s, 0), t.main.length - 1), p = t.main.at(q), ex = s - q, d = side * (p.hw + off + (rnd() - 0.5) * 6); const x = p.x + d * Math.cos(p.h) + Math.sin(p.h) * ex, z = p.z - d * Math.sin(p.h) + Math.cos(p.h) * ex, m = t.main.project(x, z), m2 = t.main.at(m.s);
    if (p.zone === 'bridge' || m2.zone === 'bridge' || (m.s > 768 && m.s < 950)) continue; if (Math.abs(m.d) < m2.hw + 14 && m.s > 1 && m.s < t.main.length - 1) continue; if (s > t.main.length - 6 && Math.abs(d) < 40) continue; if (s < 10 && Math.abs(d) < 45) continue;
    const c = t.cut.project(x, z); if (Math.abs(c.d) < 10 && c.s > 1 && c.s < t.cut.length - 1) continue; const w = 9 + rnd() * 5, dp = 9 + rnd() * 3; if (taken.some((k) => Math.hypot(k[0] - x, k[1] - z) < k[2] + 6.4)) continue; taken.push([x, z, 6.5]);
    const h = p.h + (rnd() - 0.5) * 0.3, nx = -side * Math.cos(h), nz = side * Math.sin(h); out.push({ x: x - Math.sin(h) * w / 2, z: z - Math.cos(h) * w / 2, ux: Math.sin(h), uz: Math.cos(h), nx, nz, w, depth: dp, yHi: p.y + 1 + rnd() * 3, yLo: p.y - 4, hiAtStart: true, zone: 'street', s: q, seed: Math.floor(rnd() * 1e9), side, detail: 0 });
  }
  return out;
}
