import { BufferGeometry, InstancedBufferAttribute, InstancedMesh, BufferAttribute, DynamicDrawUsage, type Group, type Material, type Matrix4, type Vector3 } from 'three/webgpu';
// @ts-expect-error three ships this file without types
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import type { Part } from './assets.ts';

export const lodReady: Promise<void> = MeshoptSimplifier.ready; const made = new WeakMap<BufferGeometry, BufferGeometry>();
const tris = (g: BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** About ten times lighter version of a model. Shares the vertices, only the triangle list is new. */
function light(g: BufferGeometry, keep: number): BufferGeometry {
  let o = made.get(g); if (o) return o; const p = g.attributes.position, pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
  const idx = new Uint32Array(g.index!.array), want = Math.min(idx.length / 3, Math.max(80, Math.round((idx.length / 3) * keep))) * 3; const t = g.attributes.uv, uvs = new Float32Array(p.count * 2); if (t) for (let i = 0; i < t.count; i++) { uvs[i * 2] = t.getX(i); uvs[i * 2 + 1] = t.getY(i); }
  const [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, uvs, 2, [0.5, 0.5], null, want, 0.5, ['Permissive']); // may merge across texture seams, but keeps the picture in place
  o = new BufferGeometry(); for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k]); o.setIndex(new BufferAttribute(r.slice(), 1)); made.set(g, o); return o;
}
/** The whole model with fewer triangles, for small things that are never seen up close. */
export const simpler = (parts: Part[], keep: number): Part[] => parts.map((p) => (p.geometry.index ? { ...p, geometry: light(p.geometry, keep) } : p));
/** Many copies of one model: full detail near the player, light version further away, nothing beyond `far`. */
export class Lod {
  ms: Matrix4[]; dirty = true; private sets: InstancedMesh[][] = [[], []]; private ph: InstancedBufferAttribute[] = []; private org: InstancedBufferAttribute[] = []; private near: number; private far: number; private last: Vector3 | null = null;
  static worth(parts: Part[], n: number) { return n > 0 && parts.every((p) => !!p.geometry.index) && parts.reduce((a, p) => a + tris(p.geometry), 0) >= 900; }
  constructor(parts: Part[], ms: Matrix4[], mat: (p: Part) => Material, into: Group, o: { shadow: boolean; near: number; far: number; keep?: number; farShadow?: boolean; org?: boolean }) {
    this.ms = ms; this.near = o.near ** 2; this.far = o.far ** 2; for (let k = 0; k < 2; k++) { const ph = new InstancedBufferAttribute(new Float32Array(ms.length), 1); ph.setUsage(DynamicDrawUsage); this.ph.push(ph); if (o.org) { const w = new InstancedBufferAttribute(new Float32Array(ms.length * 4), 4); w.setUsage(DynamicDrawUsage); this.org.push(w); } }
    for (const p of parts) { const m = mat(p); for (const k of [0, 1]) { const src = k ? light(p.geometry, o.keep ?? 0.1) : p.geometry, g = new BufferGeometry(); for (const n of Object.keys(src.attributes)) g.setAttribute(n, src.attributes[n]); g.setIndex(src.index); g.setAttribute('ph', this.ph[k]); if (o.org) g.setAttribute('org', this.org[k]); const q = new InstancedMesh(g, m, ms.length); q.instanceMatrix.setUsage(DynamicDrawUsage); q.castShadow = o.shadow && (!k || o.farShadow !== false); q.receiveShadow = true; q.count = 0; q.visible = false; into.add(q); this.sets[k].push(q); } }
  }
  update(eye: Vector3) {
    if (!this.dirty && this.last && this.last.distanceToSquared(eye) < 6) return; this.dirty = false; (this.last ??= eye.clone()).copy(eye); const n = [0, 0];
    for (let i = 0; i < this.ms.length; i++) { const e = this.ms[i].elements, d = (e[12] - eye.x) ** 2 + (e[13] - eye.y) ** 2 + (e[14] - eye.z) ** 2; if (d > this.far) continue; const k = d < this.near ? 0 : 1, j = n[k]++; for (const m of this.sets[k]) m.setMatrixAt(j, this.ms[i]); this.ph[k].setX(j, i * 1.93); this.org[k]?.setXYZW(j, e[12], e[13], e[14], Math.atan2(e[8], e[10])); }
    for (const k of [0, 1]) for (const m of this.sets[k]) { m.count = n[k]; m.visible = n[k] > 0; if (n[k]) { m.instanceMatrix.needsUpdate = true; this.ph[k].needsUpdate = true; if (this.org[k]) this.org[k].needsUpdate = true; m.computeBoundingSphere(); } }
  }
}
