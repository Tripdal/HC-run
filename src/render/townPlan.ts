import type { Track } from '../sim/Track.ts';
import { SHORTCUT, type Zone } from '../config/track.ts';
import { rng } from '../sim/rng.ts';

export interface Plot { x: number; z: number; /** facade direction, unit */ ux: number; uz: number; /** towards the street, unit */ nx: number; nz: number; w: number; depth: number; yHi: number; yLo: number; hiAtStart: boolean; zone: Zone; s: number; seed: number; side: number; detail: number; alley?: boolean }

/** Splits both street sides into house plots. Depth is reduced until a house blocks neither the road nor the shortcut. */
export function planTown(t: Track): Plot[] {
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
  return out;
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
