import RAPIER from '@dimforge/rapier3d-compat';
import { Track, STEP_LEN } from './Track.ts';
import { RAMPS, SHORTCUT } from '../config/track.ts';

export interface MeshData { pos: Float32Array; idx: Uint32Array }

/** Rows of the road mesh: every metre, plus both edges of every stair step. */
export function rows(track: Track): number[] {
  const [a, b] = track.stairs(), out: number[] = [];
  for (let s = 0; s <= track.main.length; s++) if (s <= a || s >= b) out.push(s);
  const fl = (b - a) / 3, ex: number[] = [];
  for (let k = 0; k < 3; k++) { const o = a + k * fl; ex.push(o, o + 2); for (let q = 2; q < fl - 1.2; q += STEP_LEN) ex.push(o + q + STEP_LEN - 0.05, o + q + STEP_LEN - 0.001); }
  return [...out, ...ex, b].sort((x, y) => x - y).filter((v, i, r) => !i || v - r[i - 1] > 0.0005);
}
export function crossSection(hw: number, sw: number): number[] {
  const e = hw - sw; if (sw === 0) return [-hw, -hw * 0.5, 0, hw * 0.5, hw];
  return [-hw, -e - 0.13, -e + 0.05, -e * 0.5, 0, e * 0.5, e - 0.05, e + 0.13, hw];
}
function ribbon(rowsS: number[], cols: (s: number) => number[], pt: (s: number, d: number) => { x: number; y: number; z: number }): MeshData {
  const pos: number[] = [], idx: number[] = []; let prev = -1, prevN = 0;
  for (const s of rowsS) {
    const c = cols(s), base = pos.length / 3; for (const d of c) { const p = pt(s, d); pos.push(p.x, p.y, p.z); }
    if (prev >= 0) {
      if (prevN === c.length) for (let i = 0; i < c.length - 1; i++) { const a = prev + i, b = prev + i + 1, e = base + i, f = base + i + 1; idx.push(a, e, b, b, e, f); }
      else { let i = 0, j = 0; while (i < prevN - 1 || j < c.length - 1) { if (j >= c.length - 1 || (i < prevN - 1 && i / (prevN - 1) <= j / (c.length - 1))) { idx.push(prev + i, base + j, prev + i + 1); i++; } else { idx.push(prev + i, base + j, base + j + 1); j++; } } }
    }
    prev = base; prevN = c.length;
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
export const roadMesh = (t: Track) => ribbon(rows(t), (s) => crossSection(t.main.at(s).hw, t.sidewalk(s)), (s, d) => t.point(s, d));
export function cutMesh(t: Track) {
  const r: number[] = []; for (let s = Math.max(0, t.cutOpen[0] - 6); s <= Math.min(t.cut.length, t.cutOpen[1] + 6); s++) r.push(s);
  return ribbon(r, () => [-SHORTCUT.hw, 0, SHORTCUT.hw], (s, d) => t.point(s, d, 0, true));
}
/** Wedge with a slightly curved kicker, in ramp space: x = left, z = forward. */
export function rampProfile(len: number, h: number): [number, number][] { const o: [number, number][] = []; for (let i = 0; i <= 8; i++) { const u = i / 8; o.push([u * len, h * (0.55 * u + 0.45 * u * u)]); } return o; }

export interface WallSeg { x: number; y: number; z: number; h: number; half: number }
/** Straight wall pieces on both sides, with gaps where the shortcut starts and ends. */
export function walls(t: Track): WallSeg[] {
  const out: WallSeg[] = [], STEP = 2;
  for (const side of [-1, 1]) for (let s = 0; s < t.main.length - STEP; s += STEP) {
    const a = t.main.at(s), pa = t.point(s, side * a.hw), pb = t.point(s + STEP, side * t.main.at(s + STEP).hw), mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2;
    if (s > SHORTCUT.from - 10 && s < SHORTCUT.to + 10) { const c = t.cut.project(mx, mz); if (Math.abs(c.d) < SHORTCUT.hw + 0.2 && c.s > 2 && c.s < t.cut.length - 2) continue; }
    const h = Math.atan2(pb.x - pa.x, pb.z - pa.z), half = Math.hypot(pb.x - pa.x, pb.z - pa.z) / 2 + 0.05;
    out.push({ x: mx + side * Math.cos(h) * 0.25, y: (pa.y + pb.y) / 2, z: mz - side * Math.sin(h) * 0.25, h, half });
  }
  for (const side of [-1, 1]) for (let s = t.cutOpen[0]; s < t.cutOpen[1]; s += STEP) {
    const pa = t.point(s, side * SHORTCUT.hw, 0, true), pb = t.point(s + STEP, side * SHORTCUT.hw, 0, true);
    const m = t.main.project((pa.x + pb.x) / 2, (pa.z + pb.z) / 2, SHORTCUT.from + s, 60); if (Math.abs(m.d) < t.main.at(m.s).hw + 0.1) continue;
    const h = Math.atan2(pb.x - pa.x, pb.z - pa.z);
    out.push({ x: (pa.x + pb.x) / 2 + side * Math.cos(h) * 0.25, y: (pa.y + pb.y) / 2, z: (pa.z + pb.z) / 2 - side * Math.sin(h) * 0.25, h, half: STEP / 2 + 0.1 });
  }
  const e = t.main.at(t.main.length - 2); out.push({ x: e.x, y: e.y, z: e.z, h: e.h + Math.PI / 2, half: e.hw });
  const b = t.main.at(1); out.push({ x: b.x, y: b.y, z: b.z, h: b.h + Math.PI / 2, half: b.hw });
  return out;
}

export const GROUP = { STATIC: 0x0001, CART: 0x0002, PROP: 0x0004, LOOSE: 0x0008, DOLL: 0x0010 };
export const groups = (member: number, mask: number) => ((member << 16) | mask) >>> 0;

export function buildStatic(world: RAPIER.World, t: Track) {
  const g = groups(GROUP.STATIC, 0xffff);
  const add = (d: RAPIER.ColliderDesc) => world.createCollider(d.setCollisionGroups(g));
  for (const m of [roadMesh(t), cutMesh(t)]) add(RAPIER.ColliderDesc.trimesh(m.pos, m.idx).setFriction(0.7));
  for (const w of walls(t)) add(RAPIER.ColliderDesc.cuboid(0.25, 5, w.half).setTranslation(w.x, w.y + 4, w.z).setRotation({ x: 0, y: Math.sin(w.h / 2), z: 0, w: Math.cos(w.h / 2) }).setFriction(0.05).setRestitution(0.3));
  for (const r of RAMPS) {
    const pos: number[] = [], idx: number[] = []; const pr = rampProfile(r.len, r.h);
    pr.forEach(([z, y], i) => { for (const x of [-r.w / 2, r.w / 2]) { const p = t.point(r.s + z, r.d + x); pos.push(p.x, p.y + y, p.z); } if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b - 1, b, b + 1); } });
    add(RAPIER.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx)).setFriction(0.6));
  }
}
