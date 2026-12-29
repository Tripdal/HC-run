import { Color, Shape, Vector2, Vector3, type Path } from 'three/webgpu';
import { ART, ATLAS_H, ATLAS_W } from './atlas.ts';
import { MeshBuilder } from './MeshBuilder.ts';
import type { Plot } from './townPlan.ts';

/** One builder per material. */
export class TownBuilders { wall = new MeshBuilder(); trim = new MeshBuilder(); stone = new MeshBuilder(); roof = new MeshBuilder(); wood = new MeshBuilder(); glass = new MeshBuilder(); cloth = new MeshBuilder(); art = new MeshBuilder(); all() { return { wall: this.wall, trim: this.trim, stone: this.stone, roof: this.roof, wood: this.wood, glass: this.glass, cloth: this.cloth, art: this.art }; } }
export const V = (x: number, y: number, z: number) => new Vector3(x, y, z), P2 = (x: number, y: number) => new Vector2(x, y);
/** Everything the parts of a house need to know. x runs along the front, y = 0 is the street at the higher end, z points to the street. */
export interface House { b: TownBuilders; p: Plot; r: () => number; W: number; D: number; /** height of the eaves */ H: number; /** height of the ground floor */ g: number; fh: number; floors: number; bays: number; bw: number; lo: number; wall: Color; trim: Color; accent: Color; frame: Color; pane: number; code: number; /** simpler parts for phones */ lite: boolean; /** height of the street at x */ gy: (x: number) => number; month: number }
export const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)];

/** Picture from the atlas on a quad: corners bottom left, bottom right, top right, top left. u0/u1 cut out a part of its width. */
export function artQuad(b: TownBuilders, name: string, A: Vector3, B: Vector3, C: Vector3, D: Vector3, col: Color | number = 0xffffff, k = 0, u0 = 0, u1 = 1) {
  const [x, y, w, h] = ART[name], n = B.clone().sub(A).cross(D.clone().sub(A)).normalize(), m = b.art.color(col, k), U = (u: number) => (x + 1.5 + u * (w - 3)) / ATLAS_W, t = (y + 1.5) / ATLAS_H, o = (y + h - 1.5) / ATLAS_H;
  const i = m.vert(A.x, A.y, A.z, n.x, n.y, n.z, U(u0), o); m.vert(B.x, B.y, B.z, n.x, n.y, n.z, U(u1), o); m.vert(C.x, C.y, C.z, n.x, n.y, n.z, U(u1), t); m.vert(D.x, D.y, D.z, n.x, n.y, n.z, U(u0), t); m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
export const art = (b: TownBuilders, name: string, x: number, y: number, z: number, w: number, h: number, col: Color | number = 0xffffff, k = 0, u0 = 0, u1 = 1) => artQuad(b, name, V(x, y, z), V(x + w, y, z), V(x + w, y + h, z), V(x, y + h, z), col, k, u0, u1);
/** Window: one quad, the material draws frame, glass and curtains. */
export function pane(b: TownBuilders, A: Vector3, B: Vector3, C: Vector3, D: Vector3, frame: Color | number, code: number, rnd: number) {
  const n = B.clone().sub(A).cross(D.clone().sub(A)).normalize(), m = b.glass.color(frame, code); m.useY = false; m.a = rnd; const i = m.vert(A.x, A.y, A.z, n.x, n.y, n.z, 0, 0); m.vert(B.x, B.y, B.z, n.x, n.y, n.z, 1, 0); m.vert(C.x, C.y, C.z, n.x, n.y, n.z, 1, 1); m.vert(D.x, D.y, D.z, n.x, n.y, n.z, 0, 1); m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
export function tri(b: MeshBuilder, a: Vector3, c: Vector3, d: Vector3) { const n = c.clone().sub(a).cross(d.clone().sub(a)).normalize(), f = Math.abs(n.x) > 0.7, i = b.vert(a.x, a.y, a.z, n.x, n.y, n.z, f ? a.z : a.x, a.y); b.vert(c.x, c.y, c.z, n.x, n.y, n.z, f ? c.z : c.x, c.y); b.vert(d.x, d.y, d.z, n.x, n.y, n.z, f ? d.z : d.x, d.y); b.idx.push(i, i + 1, i + 2); }
/** Outline as points without doubles. */
export function outline(p: Path, seg = 7) { const q = p.getPoints(seg).filter((v, i, a) => !i || v.distanceTo(a[i - 1]) > 1e-4); if (q[0].distanceTo(q[q.length - 1]) < 1e-3) q.pop(); return q; }
/** Flat band around an opening with a rectangular outside, raised by z1 - z0. */
export function band(m: MeshBuilder, x: number, y: number, w: number, h: number, t: number, z0: number, z1: number, sides = true) {
  const q = (a: number, c: number, e: number, f: number) => m.quad(V(a, c, z1), V(e, c, z1), V(e, f, z1), V(a, f, z1)); q(x - t, y, x, y + h); q(x + w, y, x + w + t, y + h); q(x - t, y + h, x + w + t, y + h + t);
  if (sides) { m.quad(V(x - t, y, z0), V(x - t, y, z1), V(x - t, y + h + t, z1), V(x - t, y + h + t, z0)); m.quad(V(x + w + t, y, z1), V(x + w + t, y, z0), V(x + w + t, y + h + t, z0), V(x + w + t, y + h + t, z1)); m.quad(V(x - t, y + h + t, z1), V(x + w + t, y + h + t, z1), V(x + w + t, y + h + t, z0), V(x - t, y + h + t, z0)); }
}
/** Band that follows a curved outline: `out` and `inn` have the same number of points. */
export function ribbon(m: MeshBuilder, out: Vector2[], inn: Vector2[], z0: number, z1: number, open = true) {
  const n = out.length; for (let i = 0; i < (open ? n - 1 : n); i++) { const a = out[i], c = out[(i + 1) % n], d = inn[(i + 1) % n], e = inn[i]; const A = V(a.x, a.y, z1), C = V(c.x, c.y, z1), D = V(d.x, d.y, z1), E = V(e.x, e.y, z1); if ((c.x - a.x) * (d.y - a.y) - (c.y - a.y) * (d.x - a.x) > 0) m.quad(A, C, D, E); else m.quad(C, A, E, D); }
  if (z1 > z0) m.rim(out, z0, z1, false, !open);
}
/** Moulding across the front with a stepped profile, so that it throws a real shadow. */
export function cornice(m: MeshBuilder, x: number, w: number, y: number, steps: [h: number, d: number][], z = 0) { let q = y; steps.forEach(([h, d], i) => { m.box(x - d * 0.2, q, z, w + d * 0.4, h, d, i === steps.length - 1 ? 'k' : 'kt'); q += h; }); }
export const plate = (m: MeshBuilder, pts: Vector2[], z: number) => m.shape(new Shape(pts), z);
