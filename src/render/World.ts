import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, Quaternion, RingGeometry, Shape, Sprite, SpriteNodeMaterial, SphereGeometry, Vector2, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, fract, max as maxN, vec2, positionLocal, sin, smoothstep, uv, vec3, vec4, texture, positionWorld, mix, color } from 'three/tsl';
import type { Assets, Part } from './assets.ts';
import type { Materials } from './materials.ts';
import { uTime } from './materials.ts';
import { SNOW, uDusk } from './season.ts';
import { YEAR, monthAt } from '../config/year.ts';
import { Decor } from './Decor.ts';
import { Lod, simpler } from './lod.ts';
import { archPath, MeshBuilder } from './MeshBuilder.ts';
import { buildHouse, TownBuilders } from './house.ts';
import { planBackRows, planTown } from './townPlan.ts';
import type { Quality } from './quality.ts';
import type { Track } from '../sim/Track.ts';
import type { Race } from '../sim/Race.ts';
import { rampProfile, rows } from '../sim/collision.ts';
import { OBSTACLES, PICKUPS, RAMPS, SHORTCUT, TRAM, type ObstacleKind } from '../config/track.ts';
import { ITEMS } from '../config/items.ts';
import { rng, smooth } from '../sim/rng.ts';
import { brand } from '../config/brand.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const blend = mix as N, fractN = fract as N;
const CHUNK = 120, UP = new Vector3(0, 1, 0);
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export class World {
  root = new Group(); near = new Group(); far = new Group(); track: Track; q: Quality;
  private props: { lod: Lod; list: number[]; off: number; sc: number }[] = []; private pickupMeshes: Group[] = []; tram = new Group(); private rings: Mesh[] = [];
  private balloon: Object3D | null = null; private pigeons: { mesh: InstancedMesh[]; p: Vector3[]; v: Vector3[]; t: number[] } | null = null;
  mt: Materials;
  constructor(track: Track, q: Quality, mt: Materials) { this.track = track; this.q = q; this.mt = mt; this.root.add(this.near, this.far); }

  // ---------------------------------------------------------------- ground
  buildGround(mt: Materials) {
    const t = this.track, all = rows(t), ends = Math.ceil(t.main.length / CHUNK);
    const pave = (s: number) => { const f = (z: number) => { const k = t.main.at(Math.min(Math.max(s + z, 0), t.main.length)).zone; return k === 'square' || k === 'castle' || k === 'bridge' || k === 'market' ? 1 : 0; }; return (f(-4) + f(-2) + f(0) + f(2) + f(4)) / 5; };
    for (let c = 0; c < ends; c++) {
      const r = all.filter((s) => s >= c * CHUNK - 0.001 && s <= (c + 1) * CHUNK + 0.001); if (r.length < 2) continue; if (r[r.length - 1] < (c + 1) * CHUNK - 0.01 && c < ends - 1) r.push((c + 1) * CHUNK);
      const strip = (cols: (s: number) => [d: number, y: number, k?: number][] | null, mat: MeshStandardNodeMaterial, mixq = false) => {
        const pos: number[] = [], uvs: number[] = [], mq: number[] = [], idx: number[] = []; let prev = -1, pn = 0;
        for (const s of r) { const cc = cols(s); if (!cc) { prev = -1; continue; } const b = pos.length / 3; for (const [d, y, k] of cc) { const p = t.point(s, d); pos.push(p.x, y < -90 ? p.y : p.y + y, p.z); uvs.push(d, s); if (mixq) mq.push(k ?? pave(s)); } if (prev >= 0 && pn === cc.length) for (let i = 0; i < cc.length - 1; i++) { const a = prev + i, e = b + i; idx.push(a, e, a + 1, a + 1, e, e + 1); } prev = b; pn = cc.length; }
        if (!idx.length) return; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); if (mixq) g.setAttribute('mixq', new BufferAttribute(new Float32Array(mq), 1)); g.setIndex(idx); g.computeVertexNormals(); const m = new Mesh(g, mat); m.receiveShadow = true; this.near.add(m);
      };
      const e = (s: number) => t.main.at(s).hw - t.sidewalk(s);
      strip((s) => { const k = e(s) - 0.02; return [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((q) => [q * k, 0]); }, mt.road, true);
      for (const sd of [-1, 1]) {
        type C = [number, number, number?]; const o = (a: C[]) => (sd > 0 ? a : a.map(([d, y, k]) => [-d, y, k] as C).reverse());
        strip((s) => (t.sidewalk(s) ? o([[e(s) - 0.03, 0], [e(s) + 0.05, 0.03], [e(s) + 0.3, 0.012]]) : null), mt.curb);
        strip((s) => { const w = t.main.at(s).hw; return t.sidewalk(s) ? o([[e(s) + 0.3, 0.004, 0], [Math.max(e(s) + 0.35, w - 0.7), 0.004, 0], [w + 0.16, 0.004, 1], [w + 0.5, 0.004, 1]]) : null; }, mt.walk, true); // darker towards the wall
      }
      // tram rails, slightly above the setts
      const rail = (d: number) => strip((s) => (s > 60 && s < 560 ? [[d - 0.024, 0.012], [d + 0.024, 0.012]] : null), mt.rail), groove = (d: number) => strip((s) => (s > 60 && s < 560 ? [[d - 0.062, 0.006], [d + 0.062, 0.006]] : null), mt.groove);
      for (const cx of [TRAM.d, -0.2]) for (const k of [-0.72, 0.72]) { rail(cx + k); groove(cx + k); }
    }
    // shortcut floor
    const cut = new MeshBuilder(); for (let s = Math.max(0, t.cutOpen[0] - 8); s < Math.min(t.cut.length - 1, t.cutOpen[1] + 8); s++) for (const [a, b] of [[-1, 0], [0, 1]]) { const h = SHORTCUT.hw + 0.2, p = [t.point(s, b * h, 0.02, true), t.point(s, a * h, 0.02, true), t.point(s + 1, a * h, 0.02, true), t.point(s + 1, b * h, 0.02, true)]; const i = cut.vert(p[0].x, p[0].y, p[0].z, 0, 1, 0, b * h, s); cut.vert(p[1].x, p[1].y, p[1].z, 0, 1, 0, a * h, s); cut.vert(p[2].x, p[2].y, p[2].z, 0, 1, 0, a * h, s + 1); cut.vert(p[3].x, p[3].y, p[3].z, 0, 1, 0, b * h, s + 1); cut.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    const cg = cut.build(); cg.setAttribute('mixq', new BufferAttribute(new Float32Array(cut.pos.length / 3), 1)); const cm = new Mesh(cg, mt.road); cm.receiveShadow = true; this.near.add(cm);
    // ramps: planks on a timber frame with warning stripes
    const rb = new MeshBuilder(), rs = new MeshBuilder();
    for (const r of RAMPS) { const pr = rampProfile(r.len, r.h), h = t.main.at(r.s + r.len / 2).h, P = (z: number, x: number, y: number) => t.point(r.s + z, r.d + x).add(V(0, y, 0)); void h;
      for (let i = 0; i < pr.length - 1; i++) { const [z0, y0] = pr[i], [z1, y1] = pr[i + 1], w = r.w / 2; const a = P(z0, w, y0 + 0.01), b = P(z0, -w, y0 + 0.01), c = P(z1, -w, y1 + 0.01), d = P(z1, w, y1 + 0.01); const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), q = rb.vert(a.x, a.y, a.z, n.x, n.y, n.z, 0, z0); rb.vert(b.x, b.y, b.z, n.x, n.y, n.z, r.w, z0); rb.vert(c.x, c.y, c.z, n.x, n.y, n.z, r.w, z1); rb.vert(d.x, d.y, d.z, n.x, n.y, n.z, 0, z1); rb.idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
        for (const sd of [-1, 1]) { const A = P(z0, sd * w, -0.1), B = P(z1, sd * w, -0.1), C = P(z1, sd * w, y1), D = P(z0, sd * w, y0); if (sd > 0) rb.quad(A, D, C, B); else rb.quad(B, C, D, A); } }
      const [, yt] = pr[pr.length - 1], A = P(r.len, r.w / 2, -0.1), B = P(r.len, -r.w / 2, -0.1); rb.quad(A, P(r.len, r.w / 2, yt), P(r.len, -r.w / 2, yt), B);
      const n = Math.round(r.w / 0.4), z0 = r.len - 0.5, y0 = pr[7][1] + ((yt - pr[7][1]) * (z0 - pr[7][0])) / (r.len - pr[7][0]); for (let i = 0; i < n; i++) { rs.color(i % 2 ? 0xf0ece2 : brand.accentHex); const x0 = r.w / 2 - (i * r.w) / n, x1 = x0 - r.w / n; const a = P(z0, x0, y0 + 0.03), b = P(z0, x1, y0 + 0.03), c = P(r.len, x1, yt + 0.03), d = P(r.len, x0, yt + 0.03); rs.quad(a, b, c, d); }
    }
    for (const [b, m] of [[rb, mt.planks], [rs, mt.cloth]] as const) { const k = new Mesh(b.build(), m); k.castShadow = k.receiveShadow = true; this.near.add(k); }
  }

  // ---------------------------------------------------------------- town
  /** Builds houses. `near` first part gives a quick playable scene, the rest follows in steps. */
  async buildTown(mt: Materials, step: () => Promise<void>) {
    const simple = this.q.name === 'light' || this.q.name === 'dev', plots = planTown(this.track, simple), back = this.q.backRows ? planBackRows(this.track, plots) : [], groups = new Map<number, typeof plots>(); this.houses = [...plots, ...back].map((p) => [p.x + (p.ux * p.w) / 2 - (p.nx * p.depth) / 2, p.z + (p.uz * p.w) / 2 - (p.nz * p.depth) / 2, Math.hypot(p.w, p.depth) / 2]);
    for (const p of plots) { const k = Math.floor(p.s / CHUNK); (groups.get(k) ?? groups.set(k, []).get(k)!).push(p); } let n = 0;
    const add = (b: TownBuilders, g: Group, shadow: boolean, all = false) => { const mats = { wall: mt.wall, trim: mt.trim, stone: mt.stone, roof: mt.roof, wood: mt.wood, glass: mt.glass, cloth: mt.cloth, art: mt.art }; for (const [k, v] of Object.entries(b.all())) { if (v.empty) continue; const m = new Mesh(v.build(), mats[k as keyof typeof mats]); m.castShadow = shadow && k !== 'glass' && k !== 'art' && (k !== 'wood' || all) && !(simple && (k === 'trim' || k === 'stone' || k === 'wood')); /* small parts throw no shadow on phones */ m.receiveShadow = true; g.add(m); } };
    for (const [, list] of [...groups].sort((a, b) => a[0] - b[0])) { const b = new TownBuilders(); for (const p of list) { buildHouse(b, p); if (++n % 7 === 0) await step(); } add(b, this.near, true); await step(); }
    const cells = new Map<string, typeof back>(); for (const p of back) { const k = `${Math.floor(p.x / 160)},${Math.floor(p.z / 160)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
    for (const list of cells.values()) { const b = new TownBuilders(); for (const p of list) buildHouse(b, p); add(b, this.far, this.q.name === 'ultra'); await step(); }
    const extra = new TownBuilders(); this.alley(extra); this.bridge(extra, mt); this.squareDressing(extra); add(extra, this.near, true, true); this.bunting(mt); this.terrain(mt); this.decor.gates();
  }
  private alley(b: TownBuilders) {
    const t = this.track, w = b.wall, [a, e] = t.cutOpen; w.useY = true;
    for (const sd of [1, -1]) for (let s = a - 1; s < e + 1; s += 3) {
      const s1 = Math.min(s + 3, e + 1), pa = t.point(s, sd * (SHORTCUT.hw + 0.02), 0, true), pb = t.point(s1, sd * (SHORTCUT.hw + 0.02), 0, true), m = t.main.project((pa.x + pb.x) / 2, (pa.z + pb.z) / 2, SHORTCUT.from + s, 70); if (Math.abs(m.d) < t.main.at(m.s).hw + 0.2) continue;
      w.y0 = pa.y; w.color(sd > 0 ? 0xd9b98a : 0xcdbf9f); const lo = -1.5, hi = 7.5, A = pa.clone().setY(pa.y + lo), B = pb.clone().setY(pb.y + lo), C = pb.clone().setY(pa.y + hi), D = pa.clone().setY(pa.y + hi); if (sd < 0) w.quad(A, D, C, B); else w.quad(A, B, C, D);
    }
    // two stone gates and a vaulted middle part
    const mid = (a + e) / 2, st = b.stone, tr = b.trim;
    for (const s of [mid - 9, mid + 9]) { const p = t.point(s, 0, 0, true), h = t.cut.at(s).h, W = SHORTCUT.hw * 2 + 0.4, sh = new Shape([new Vector2(-W / 2, -1), new Vector2(W / 2, -1), new Vector2(W / 2, 7.4), new Vector2(-W / 2, 7.4)]), hole = archPath(-W / 2 + 0.25, -0.9, W - 0.5, 5.3, 1.9); sh.holes.push(hole);
      for (const f of [0, Math.PI]) { const m = new Matrix4().makeRotationY(h + f).setPosition(p); st.m.copy(m); st.useY = false; st.shape(sh, 0.35); st.rim(hole.getPoints(8), 0, 0.35, true); tr.m.copy(m); tr.color(0xeee4cf).box(-W / 2, 5.9, 0.35, W, 0.18, 0.12); } }
    st.m.identity(); tr.m.identity(); for (let s = mid - 9; s < mid + 9; s += 3) { const p = (q: number, d: number) => t.point(q, d * (SHORTCUT.hw + 0.05), 4.6, true); b.wall.useY = false; b.wall.a = 4; b.wall.color(0xb8a27c).quad(p(s, -1), p(s, 1), p(s + 3, 1), p(s + 3, -1)); }
  }
  private bridge(b: TownBuilders, mt: Materials) {
    const t = this.track, z = t.zones.find((q) => q.zone === 'bridge')!, a = z.from + 2, e = z.to - 4, s = b.stone; s.m.identity(); s.useY = false; s.color(0xf2e8d8); const water = t.main.at((a + e) / 2).y - 11;
    for (const sd of [1, -1]) for (let q = a; q < e; q += 2) { const hw = (k: number) => t.main.at(k).hw, P = (k: number, o: number, y: number) => t.point(k, sd * (hw(k) + o), y), q1 = Math.min(q + 2, e), f = (A: Vector3, B: Vector3, C: Vector3, D: Vector3) => (sd < 0 ? s.quad(A, B, C, D) : s.quad(B, A, D, C)); f(P(q, 0.05, -0.3), P(q, 0.05, 1.0), P(q1, 0.05, 1.0), P(q1, 0.05, -0.3)); f(P(q, -0.03, 1.0), P(q, 0.6, 1.0), P(q1, 0.6, 1.0), P(q1, -0.03, 1.0)); f(P(q, -0.03, 1.0), P(q, -0.03, 1.14), P(q1, -0.03, 1.14), P(q1, -0.03, 1.0)); f(P(q, -0.03, 1.14), P(q, 0.6, 1.14), P(q1, 0.6, 1.14), P(q1, -0.03, 1.14)); }
    // arches seen from the sides
    const mid = t.main.at((a + e) / 2), L = e - a, n = 6, w = L / n; for (const sd of [1, -1]) { const p0 = t.point(sd > 0 ? e : a, sd * (t.main.at((a + e) / 2).hw + 0.6)), m = new Matrix4().makeRotationY(mid.h + sd * Math.PI / 2).setPosition(p0.x, water, p0.z); const ya = t.main.at(sd > 0 ? e : a).y - water + 1, yb = t.main.at(sd > 0 ? a : e).y - water + 1; s.m.copy(m); const sh = new Shape([new Vector2(0, -2), new Vector2(-L * 1, -2), new Vector2(-L, yb), new Vector2(0, ya)].map((v) => new Vector2(-v.x, v.y))); for (let i = 0; i < n; i++) { const hole = archPath(i * w + 1.8, -1.5, w - 3.6, 9.4, 6, 10); sh.holes.push(hole); s.rim(hole.getPoints(10), -14, 0, true); } s.shape(sh, 0, 10); for (let i = 1; i < n; i++) s.box(i * w - 1.7, -2, 0, 3.4, 6.5, 2.2, 'kb'); }
    s.m.identity();
    const wm = new Mesh(new PlaneGeometry(1400, 150), mt.water); wm.rotation.set(-Math.PI / 2, 0, 0); const wg = new Group(); wg.add(wm); wg.rotation.y = mid.h; wg.position.set(mid.x, water, mid.z); wm.receiveShadow = true; this.near.add(wg);
    for (const sd of [1, -1]) for (let q = a + 9, i = 0; q < e - 4; q += 17, i++) { const p = t.point(q, sd * (t.main.at(q).hw + 0.32)); s.m.makeRotationY(t.main.at(q).h).setPosition(p); s.box(-0.55, 0.9, -0.55, 1.1, 1.0, 1.1, 'b'); s.box(-0.68, 1.9, -0.68, 1.36, 0.16, 1.36, ''); this.statues.push({ p: p.clone().add(V(0, 2.06, 0)), h: t.main.at(q).h - sd * Math.PI / 2, k: (i + (sd > 0 ? 0 : 1)) % 2 }); } s.m.identity();
  }
  statues: { p: Vector3; h: number; k: number }[] = [];
  private squareDressing(b: TownBuilders) {
    // crowd barriers towards the finish and the finish arch
    const t = this.track, w = b.wood; w.useY = false; const f0 = 1150, f1 = t.finish + 24;
    for (const sd of [1, -1]) for (let s = f0; s < f1; s += 2.3) { const p = t.point(s, sd * 9.5), h = t.main.at(s).h; w.m.makeRotationY(h).setPosition(p); w.color(0xaab0b4); w.box(-0.02, 1.02, 0, 0.045, 0.045, 2.15, ''); w.box(-0.02, 0.22, 0, 0.045, 0.045, 2.15, ''); for (let k = 0; k <= 9; k++) w.box(-0.012, 0.22, k * 0.235, 0.022, 0.82, 0.022, 'tb'); for (const k of [0.3, 1.8]) w.box(-0.3, 0, k, 0.6, 0.04, 0.05, 'b'); if (Math.floor((s - f0) / 2.3) % 3 === 1) { b.cloth.m.copy(w.m); b.cloth.useY = false; b.cloth.color(brand.accentHex).box(-0.05 * sd - (sd > 0 ? 0.02 : -0.02), 0.32, 0.1, 0.012, 0.62, 1.95, ''); } }
    const p = t.point(t.finish, 0), h = t.main.at(t.finish).h; w.m.makeRotationY(h).setPosition(p); for (const x of [-8.6, 8.2]) { w.color(0x33363a); for (const [dx, dz] of [[0, 0], [0.4, 0], [0, 0.4], [0.4, 0.4]]) w.box(x + dx, 0, dz, 0.06, 6.2, 0.06, 'b'); for (let y = 0.3; y < 6; y += 0.55) { w.box(x, y, 0, 0.46, 0.03, 0.03, ''); w.box(x, y, 0.43, 0.46, 0.03, 0.03, ''); w.box(x, y, 0, 0.03, 0.03, 0.46, ''); w.box(x + 0.43, y, 0, 0.03, 0.03, 0.46, ''); } }
    const c = b.cloth; c.m.copy(w.m); for (let i = 0; i < 48; i++) for (let j = 0; j < 3; j++) { c.color((i + j) % 2 ? 0xf4f2ec : 0x1b1c1e); const x = -8.4 + i * 0.35; c.quad(V(x + 0.35, 0.02 + 0, j * 0.4 + 0.005), V(x, 0.02, j * 0.4 + 0.005), V(x, 0.02, j * 0.4 + 0.4), V(x + 0.35, 0.02, j * 0.4 + 0.4)); }
    this.gate = { p: p.clone(), h }; w.m.identity(); c.m.identity();
  }
  gate = { p: new Vector3(), h: 0 }; decor = new Decor(this);
  private bunting(mt: Materials) {
    const t = this.track, c = new MeshBuilder(), w = new MeshBuilder(), r = rng(8), paint = (p: Vector3, i: number) => { const y = YEAR[monthAt(t.main.project(p.x, p.z).s)].cols; return y[i % 3]; }; w.color(0x1c1c1e);
    const wire = (a: Vector3, b: Vector3, sag: number, flags: boolean, th = 0.012) => { const c0 = flags ? [0, 1, 2].map((i) => paint(a, i)) : []; let prev = a.clone(); const n = Math.max(8, Math.round(a.distanceTo(b) / 0.9)); for (let i = 1; i <= n; i++) { const u = i / n, p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * sag; const d = p.clone().sub(prev), sd = d.clone().cross(UP).normalize().multiplyScalar(th), up2 = V(0, th, 0); w.quad(prev.clone().sub(up2), p.clone().sub(up2), p.clone().add(up2), prev.clone().add(up2)); w.quad(prev.clone().sub(sd), p.clone().sub(sd), p.clone().add(sd), prev.clone().add(sd)); if (flags) { const m = prev.clone().lerp(p, 0.5), q = d.multiplyScalar(0.33); c.color(c0[i % 3]); const A = m.clone().add(q), B = m.clone().sub(q), C = m.clone().add(V((r() - 0.5) * 0.12, -0.42, (r() - 0.5) * 0.12)); const nn = V(0, 0, 1).cross(UP); const k = c.vert(A.x, A.y, A.z, nn.x, 0.2, 1, 0, 0); c.vert(B.x, B.y, B.z, nn.x, 0.2, 1, 1, 0); c.vert(C.x, C.y, C.z, nn.x, 0.2, 1, 0, 1); c.idx.push(k, k + 1, k + 2); } prev = p; } };
    for (let s = 455; s < 566; s += 9) if (Math.abs(s - 482) > 7) wire(t.point(s, t.main.at(s).hw, 6.2), t.point(s + 5, -t.main.at(s + 5).hw, 6.0), 1.1, true);
    for (let s = 60; s < 1096; s += 15) { const z = t.main.at(s).zone; if ((s > 440 && s < 575) || z === 'stairs' || z === 'bridge' || YEAR.some((m) => Math.abs(m.s + 1 - s) < 6)) continue; const y = z === 'lane' ? 5.7 : z === 'tram' ? 7.2 : 6.5; wire(t.point(s, t.main.at(s).hw, y), t.point(s + 3, -t.main.at(s + 3).hw, y + 0.2), z === 'lane' ? 0.5 : 0.9, true); }
    for (const cx of [TRAM.d, -0.2]) for (let s = 62; s < 556; s += 16) wire(t.point(s, cx, 5.9), t.point(s + 16, cx, 5.9), 0.08, false, 0.014);
    for (let s = 62; s < 560; s += 32) wire(t.point(s, t.main.at(s).hw, 6.7), t.point(s, -t.main.at(s).hw, 6.7), 0.6, false, 0.01);
    for (const [b, m] of [[c, mt.cloth], [w, mt.wood]] as const) { const k = new Mesh(b.build(), m); k.castShadow = b === c; this.near.add(k); }
  }
  /** Height of the land around the town: follows the road, drops into the river valley, rises to the horizon. */
  private hs = (() => { const r = rng(3); return Array.from({ length: 14 }, () => [r() * 6.28, 0.6 + r() * 1.6, r()]); })(); private bz: { a: number; e: number } | null = null;
  landY(x: number, z: number) {
    const t = this.track; if (!this.bz) { const b = t.zones.find((q) => q.zone === 'bridge')!; this.bz = { a: b.from, e: b.to }; } const mid = t.main.at(640), bm = t.main.at((this.bz.a + this.bz.e) / 2), m = t.main.project(x, z), q = t.main.at(m.s), dist = m.dist; let y = q.y - 2.2 - Math.min(dist, 60) * 0.02; const dx = x - bm.x, dz = z - bm.z, al = dx * Math.sin(bm.h) + dz * Math.cos(bm.h), riv = smooth(0, 1, 1 - Math.max(0, Math.abs(al) - 58) / 18);
    let hill = 0; const a = Math.atan2(x - mid.x, z - mid.z); for (const h of this.hs) hill += Math.max(0, Math.sin(a * h[1] * 2 + h[0])) * h[2]; hill = Math.max(0, dist - 170) * 0.16 * (0.35 + hill * 0.13); y += hill * smooth(62, 250, Math.abs(al)); return { y: y * (1 - riv) + (bm.y - 16) * riv, riv, dist, d: m.d, s: m.s, al };
  }
  private terrain(mt: Materials) {
    const t = this.track, k0 = this.q.name === 'light' || this.q.name === 'dev' ? 0.55 : 1, g = new PlaneGeometry(1900, 2300, Math.round(120 * k0), Math.round(150 * k0)); g.rotateX(-Math.PI / 2); const p = g.attributes.position as BufferAttribute, mid = t.main.at(640);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + mid.x, z = p.getZ(i) + mid.z; p.setXYZ(i, x, this.landY(x, z).y, z); }
    g.computeVertexNormals(); const m = new MeshStandardNodeMaterial(), P = (positionWorld as N).xz as N, n = (k: number) => texture(mt.noise, P.mul(1 / k)) as N, big = n(310), mid2 = n(74), fine = n(3.1), gr = n(17); const grass = blend(color(0x4d5a2a), color(0x7c7a3c), big.r) as N, field = blend(grass, color(0x9a8448), smoothstep(0.52, 0.6, big.b)) as N; m.colorNode = blend(field, color(0x323d1f), (smoothstep(0.35, 0.8, mid2.g) as N).mul(0.55)).mul((fine.a as N).mul(0.35).add(0.72)).mul((gr.b as N).mul(0.4).add(0.8)); { const S = mt.season.at() as N, c = m.colorNode as N, l = c.dot(vec3(0.3, 0.6, 0.1)) as N; let q: N = blend(c, vec3(0.2, 0.34, 0.07).mul(l.mul(5.4)), S.b.mul(0.75)); q = blend(q, vec3(0.5, 0.26, 0.08).mul(l.mul(4.6)), S.g.mul(0.8)); m.colorNode = blend(q, SNOW, smoothstep(0.1, 0.5, S.r.sub((gr.b as N).mul(0.32)))); }
    { // woods and hedges on the hills, so that they do not look like empty sheets
      const wood = smoothstep(0.5, 0.545, big.g.mul(0.62).add(mid2.r.mul(0.34)).add((gr.g as N).mul(0.12))) as N, lines = (smoothstep(0.035, 0.0, (big.r.mul(9).fract() as N).sub(0.5).abs()) as N).mul(smoothstep(0.42, 0.6, gr.r)) as N, S = mt.season.at() as N, crown = (fine.g as N).mul(0.9).add((fine.r as N).mul(0.5)).add(0.25) as N;
      const leafy = blend(blend(vec3(0.05, 0.085, 0.035), vec3(0.3, 0.13, 0.03), S.g.mul(0.85)), vec3(0.075, 0.105, 0.11), S.r) as N; m.colorNode = blend(m.colorNode, leafy.mul(crown).add(SNOW.mul(S.r.mul(0.16))), (maxN as N)(wood.mul(0.92), lines.mul(0.75))); }
    m.roughness = 1; const k = new Mesh(g, m); k.receiveShadow = true; this.far.add(k);
  }
  /** Photoscanned trees as camera-facing cards with baked normals. They stay at least 20 m from the road. */
  async buildTrees(a: Assets) {
    const [col, nor] = await Promise.all([a.texture('trees_d', true), a.texture('trees_n')]), t = this.track, r = rng(61), o: number[] = [], c: number[] = [], houses = this.houses, mid = t.main.at(640), bank = (al: number) => Math.abs(Math.abs(al) - 66) < 9, max = this.q.name === 'dev' ? 260 : this.q.name === 'light' ? 600 : 1500;
    for (let i = 0; i < 16000 && c.length / 2 < max; i++) { const near = i < 9000, x = mid.x + (r() - 0.5) * (near ? 900 : 1700), z = mid.z + (r() - 0.5) * (near ? 1500 : 2100), l = this.landY(x, z), hw = t.main.at(l.s).hw; if (l.dist < hw + 21 || l.riv > 0.5) continue; const grove = Math.sin(x * 0.021) + Math.sin(z * 0.017 + x * 0.008) + Math.sin(x * 0.006 - z * 0.011); if (grove < (bank(l.al) ? -1.2 : l.dist < 120 ? 0.2 : 0.75)) continue; if (houses.some((h) => (h[0] - x) ** 2 + (h[1] - z) ** 2 < (h[2] + 3.6) ** 2)) continue; o.push(x, l.y - 0.3, z, 8 + r() * 6); c.push(Math.floor(r() * 6), 0.75 + r() * 0.45); }
    for (const q of this.decor.trees) { let y = 0.75; do y = 0.78 + r() * 0.4; while ((y * 37) % 1 < 0.64); o.push(q.p.x, q.p.y - 0.1, q.p.z, q.h); c.push(Math.floor(r() * 6), y); }
    const g = new InstancedBufferGeometry(); const q = new PlaneGeometry(1, 1).translate(0, 0.5, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('normal', q.attributes.normal); g.setAttribute('uv', q.attributes.uv); g.instanceCount = c.length / 2; g.setAttribute('tree', new InstancedBufferAttribute(new Float32Array(o), 4)); g.setAttribute('kind', new InstancedBufferAttribute(new Float32Array(c), 2));
    const m = new MeshStandardNodeMaterial(), T = attribute('tree', 'vec4') as N, K = attribute('kind', 'vec2') as N, to = (cameraPosition as N).xz.sub(T.xz).normalize() as N, right = vec3(to.y, 0, to.x.negate()) as N, sway = (sin(uTime.mul(1.1).add(T.x)) as N).mul(0.012).mul((positionLocal as N).y); m.positionNode = T.xyz.add(right.mul((positionLocal as N).x.add(sway).mul(T.w))).add(vec3(0, 1, 0).mul((positionLocal as N).y.mul(T.w)));
    const U = vec2((uv() as N).x.mul(0.96).add(0.02).add(K.x).div(6), (uv() as N).y.oneMinus()) as N, s = texture(col, U) as N, nn = (texture(nor, U) as N).xyz.mul(2).sub(1).normalize() as N; m.colorNode = s.rgb.mul(K.y).mul(1.5); m.opacityNode = s.a; m.alphaTest = 0.42; m.roughness = 0.9; m.normalNode = nn; { const S = this.mt.season.at(T.xz) as N, l = s.rgb.dot(vec3(0.33, 0.5, 0.17)) as N, green = smoothstep(0.02, 0.2, s.g.sub(s.r.mul(0.8)).div(s.g.add(0.004))) as N, au = blend(vec3(0.95, 0.36, 0.05), vec3(1, 0.68, 0.1), K.y.sub(0.75).mul(2.2)) as N; let c: N = s.rgb.mul(K.y).mul(1.5); c = blend(c, au.mul(l.mul(8.5).add(0.03)), (smoothstep(0.15, 0.6, S.g) as N).mul(green).mul(0.95)); c = blend(c, vec3(1, 0.62, 0.74).mul(l.mul(7.5).add(0.1)), (smoothstep(0.42, 0.8, S.b) as N).mul(green).mul(smoothstep(0.42, 0.62, fractN(K.y.mul(37))))); c = blend(c, SNOW.mul(l.mul(1.6).add(0.42)), smoothstep(0.2, 0.9, S.r).mul(nn.y.mul(0.5).add(0.62)).clamp(0, 0.9)); m.colorNode = c; m.emissiveNode = c.mul(0.12); } m.side = DoubleSide; const k = new Mesh(g, m); k.frustumCulled = false; k.receiveShadow = false; this.far.add(k);
  }
  private houses: [number, number, number][] = [];

  // ---------------------------------------------------------------- props
  private lods: Lod[] = [];
  /** Copies of a model. Detailed ones get distance detail; `fixed` keeps plain instancing (for things the game moves every frame). */
  inst(parts: Part[], ms: Matrix4[], shadow = true, mat?: (p: Part) => MeshStandardNodeMaterial | null, into: Group = this.near, fixed = false): InstancedMesh[] {
    if (!fixed && Lod.worth(parts, ms.length)) { this.lod(parts, ms, shadow, mat, into); return []; }
    return parts.map((p) => { const m = new InstancedMesh(p.geometry, (mat?.(p) ?? this.mt.season.dress(p.material)) as never, ms.length); ms.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); into.add(m); return m; });
  }
  /** true while the crowd is built: hundreds of people stand close together at the finish, so they switch to the light version sooner. */
  private people = false;
  private lod(parts: Part[], ms: Matrix4[], shadow = true, mat?: (p: Part) => MeshStandardNodeMaterial | null, into: Group = this.near) { const people = this.people, light = this.q.name === 'light', dev = this.q.name === 'dev' || light, u = this.q.name === 'ultra', l = new Lod(parts, ms, (p) => (mat?.(p) ?? this.mt.season.dress(p.material)) as never, into, { shadow, near: people ? (dev ? 9 : u ? 18 : 12) : dev ? 13 : u ? 40 : 24, keep: people && u ? 0.16 : people && light ? 0.055 : 0.1, farShadow: u || !people, far: ms.length < 3 ? 900 : Math.min(this.q.drawDistance, light ? 180 : dev ? 120 : u ? 380 : 230) }); this.lods.push(l); return l; }
  /** Splits a long list along the track so that far groups are culled. */
  spread(parts: Part[], items: { s: number; m: Matrix4 }[], shadow = true, mat?: (p: Part) => MeshStandardNodeMaterial | null) { const g = new Map<number, Matrix4[]>(); for (const i of items) { const k = Math.floor(i.s / 180); (g.get(k) ?? g.set(k, []).get(k)!).push(i.m); } for (const l of g.values()) this.inst(parts, l, shadow, mat); }
  at(s: number, d: number, rot = 0, sc = 1, up = 0) { const p = this.track.point(s, d, up); return new Matrix4().compose(p, new Quaternion().setFromAxisAngle(UP, this.track.main.at(s).h + rot), V(sc, sc, sc)); }

  async buildLandmarks(a: Assets) {
    const t = this.track, e = t.main.at(t.main.length), b0 = t.main.at(0), put = async (n: string, x: number, y: number, z: number, h: number, shadow = true) => { const low = this.q.name === 'light' || this.q.name === 'dev', all = await a.model(n), parts = low ? simpler(all, 0.6) : all, g = new Group(); for (const p of parts) { const m = new Mesh(p.geometry, this.mt.season.dress(p.material)); m.castShadow = shadow && !low; m.receiveShadow = true; g.add(m); } g.position.set(x, y, z); g.rotation.y = h; this.far.add(g); return g; };
    const f = (s: { x: number; z: number; h: number }, fw: number, l: number) => [s.x + Math.sin(s.h) * fw + Math.cos(s.h) * l, s.z + Math.cos(s.h) * fw - Math.sin(s.h) * l];
    const [cx, cz] = f(e, 26, 0), [kx, kz] = f(b0, -48, 6), [tx, tz] = f(e, 8, 24);
    await Promise.all([put('church', cx, e.y - 0.4, cz, e.h + Math.PI), put('cathedral', kx, b0.y - 1.5, kz, b0.h), put('clocktower', tx, e.y - 0.3, tz, e.h + Math.PI), put('balloon', bx(t, 860, 120)[0], t.main.at(860).y + 62, bx(t, 860, 120)[1], 0.4, false).then((g) => { this.balloon = g; })]);
    function bx(tr: Track, s: number, d: number) { const p = tr.point(s, d); return [p.x, p.z]; }
  }
  async buildProps(a: Assets, race: Race) {
    const t = this.track, r = rng(21), OFF: Partial<Record<ObstacleKind, number>> = { stall: 1.2, crate: 0.28, barrel: 0.42, table: 0.42, planter: 0.35, cone: 0.32, basket: 0.2, bicycle: 0.5, truck: 1.2, van: 1.15, bus: 1.3 };
    const sets = new Map<string, { model: string; sc: number; off: number; list: number[] }>(); race.props.forEach((p, i) => { const off = OFF[p.kind]; if (off === undefined) return; const o = OBSTACLES[i], [model, sc] = o.model ? [o.model, 1] : (YEAR[monthAt(o.s)].skin?.[p.kind] ?? [p.kind, 1]), k = `${model}|${sc}|${off}`; (sets.get(k) ?? sets.set(k, { model, sc, off, list: [] }).get(k)!).list.push(i); });
    await Promise.all([...sets.values()].map(async ({ model, sc, off, list }) => { const parts = await a.model(model), lod = this.lod(parts, list.map(() => new Matrix4())); this.props.push({ lod, list, off, sc }); }));
    this.syncProps(race, true);
    const planter = race.props.filter((p) => p.kind === 'planter').map((p) => new Matrix4().makeTranslation(p.p0.x, p.p0.y + 0.2, p.p0.z)); this.inst(await a.model('plant'), planter);
    // trams
    const tramParts = await a.model('tram'); for (const p of tramParts) { const m = new Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = true; this.tram.add(m); } this.near.add(this.tram); this.tram.visible = false;
    const parked = race.props.find((p) => p.kind === 'parkedTram'); if (parked) this.inst(tramParts, [new Matrix4().compose(parked.p0.clone().add(V(0, -1.6, 0)), new Quaternion().setFromAxisAngle(UP, t.main.at(338).h), V(1, 1, 1))]);
    // street furniture along both pavements
    const lamps: { s: number; m: Matrix4 }[] = [], bulbs: Vector3[] = []; for (let s = 14, k = 0; s < t.main.length - 10; s += 23, k++) { const z = t.main.at(s), sd = k % 2 ? 1 : -1; if (s > SHORTCUT.from - 6 && s < SHORTCUT.to + 4 && this.nearCut(s, sd)) continue; const e = z.zone === 'bridge' ? z.hw - 0.4 : z.zone === 'square' ? Math.min(z.hw - 2, 12.5) : z.hw - t.sidewalk(s) + 0.45; if (z.zone === 'stairs') continue; lamps.push({ s, m: this.at(s, sd * e) }); bulbs.push(t.point(s, sd * e, 3.42)); }
    this.spread(await a.model('lamp'), lamps); this.glow(bulbs, 0.55, 0xffc67a, 1.4);
    const [bench, scooter, kiosk, umbrella, manhole, foodcart, statue1, statue2, horse, carriage] = await Promise.all(['bench', 'scooter', 'kiosk', 'umbrella', 'manhole', 'foodcart', 'statue1', 'statue2', 'horse', 'carriage'].map((n) => a.model(n)));
    const side = (z: number, sd: number, gap = 0.45) => sd * (t.main.at(z).hw - gap), rot = (sd: number) => (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
    this.spread(bench, [32, 128, 246, 312, 742, 1066].map((s, i) => ({ s, m: this.at(s, side(s, i % 2 ? 1 : -1, 0.5), rot(i % 2 ? 1 : -1)) }))); this.spread(scooter, [[88, -1], [226, 1], [300, 1], [708, 1], [1026, -1]].map(([s, sd]) => ({ s, m: this.at(s, side(s, sd, 0.85), 0.25) }))); this.spread(kiosk, [{ s: 262, m: this.at(262, side(262, 1, 1.1), rot(1)) }, { s: 1172, m: this.at(1172, 23, rot(1)) }]);
    this.spread(foodcart, [{ s: 26, m: this.at(26, 7.6, rot(1)) }, { s: 1178, m: this.at(1178, -17, rot(-1)) }, { s: 1190, m: this.at(1190, 18.5, rot(1)) }]); this.spread(umbrella, [96, 172, 352, 726, 960].map((s, i) => { const o = race.props.find((p) => p.kind === 'table' && Math.abs(t.main.project(p.p0.x, p.p0.z).s - s) < 2), p = o ? o.p0 : t.point(s, 0); void i; return { s, m: new Matrix4().compose(p.clone().add(V(0, -0.42, 0)), new Quaternion(), V(1, 1, 1)) }; }));
    const mh: { s: number; m: Matrix4 }[] = []; for (let s = 38; s < 1200; s += 31 + r() * 22) if (t.main.at(s).zone !== 'stairs' && t.main.at(s).zone !== 'bridge') { const n = t.main.at(s).slope, m = this.at(s, (r() - 0.5) * 4 - 1.6, 0, 1, -0.012); m.multiply(new Matrix4().makeRotationX(Math.atan(n))); mh.push({ s, m }); } this.spread(manhole, mh, false);
    for (const [k, parts] of [statue1, statue2].entries()) this.inst(parts, this.statues.filter((q) => q.k === k).map((q) => new Matrix4().compose(q.p, new Quaternion().setFromAxisAngle(UP, q.h), V(1, 1, 1))));
    this.inst(horse, [this.at(1196, -21, rot(-1), 1, 0)]); this.inst(carriage, [this.at(1158, -20, 0.5)]);
    // goods on the stalls
    const apple = await a.model('apple'), ap: Matrix4[] = []; for (const p of race.props) if (p.kind === 'stall') { const q = p.body.rotation(), qq = new Quaternion(q.x, q.y, q.z, q.w); for (let i = 0; i < 46; i++) { const l = V(-0.95 + r() * 1.9, -0.05 + r() * 0.1, 0.35 + r() * 0.5).applyQuaternion(qq).add(p.p0); ap.push(new Matrix4().compose(l, new Quaternion().setFromAxisAngle(V(r(), r(), r()).normalize(), r() * 6), V(1.5, 1.5, 1.5))); } } this.spread(simpler(apple, 0.6), ap.map((m) => ({ s: t.main.project(m.elements[12], m.elements[14]).s, m })), false);
    await this.buildPickups(a, race);
  }
  nearCut(s: number, sd: number) { const p = this.track.point(s, sd * this.track.main.at(s).hw), c = this.track.cut.project(p.x, p.z); return Math.abs(c.d) < SHORTCUT.hw + 1.2; }
  glow(ps: Vector3[], size: number, hex: number, k: number) {
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }); const d = (uv() as N).sub(0.5).length().mul(2) as N; m.colorNode = vec4(color(hex).mul(k).mul(blend(1, 1.8, uDusk)), smoothstep(1, 0, d).pow(2.4)); for (const p of ps) { const s = new Sprite(m); s.position.copy(p); s.scale.setScalar(size); this.near.add(s); }
  }
  private async buildPickups(a: Assets, race: Race) {
    const ids = [...new Set(race.pickups.map((p) => p.def.item))], models = new Map(await Promise.all(ids.map(async (i) => [i, await a.model(ITEMS[i].model)] as const)));
    const ringM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }); const u = (uv() as N).sub(0.5).length().mul(2) as N; ringM.colorNode = (vec4 as N)(color(0xffb53a).mul(2.2), smoothstep(1, 0.9, u).mul(smoothstep(0.72, 0.9, u)).mul((sin(uTime.mul(5)) as N).mul(0.2).add(0.75)));
    const beamM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }); beamM.colorNode = vec4(color(0xffb861), (smoothstep(1, 0, (uv() as N).y) as N).pow(1.6).mul(0.17)); const beam = new CylinderGeometry(0.85, 0.85, 3.4, 24, 1, true).translate(0, 1.7, 0), ring = new CircleGeometry(1.05, 40).rotateX(-Math.PI / 2), pal = new BoxGeometry(1.1, 0.12, 0.9).translate(0, 0.06, 0); const palM = new MeshStandardNodeMaterial({ color: new Color(0x8a6a45), roughness: 0.9 });
    for (const p of race.pickups) { const g = new Group(), d = ITEMS[p.def.item]; for (const q of models.get(p.def.item)!) { const m = new Mesh(q.geometry, q.material); m.castShadow = m.receiveShadow = true; m.position.y = 0.12; m.rotation.y = Math.PI; g.add(m); } const pm = new Mesh(pal, palM); pm.scale.set(Math.max(1, d.size[0] / 1.1), 1, 1); pm.castShadow = pm.receiveShadow = true; const rm = new Mesh(ring, ringM), bm = new Mesh(beam, beamM); rm.position.y = 0.05; this.rings.push(rm); g.add(pm, rm, bm); g.position.copy(p.p); const br = p.id >= PICKUPS.length, pt = br ? this.track.cut.at(p.def.s) : this.track.main.at(p.def.s); g.quaternion.setFromAxisAngle(UP, pt.h).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), Math.atan(pt.slope))); this.pickupMeshes.push(g); this.near.add(g); }
  }
  async buildCrowd(a: Assets) {
    const t = this.track, r = rng(31), names = ['p_tourist', 'p_photographer', 'p_waiter', 'p_chef', 'p_oldman', 'p_redhead', 'p_youngman'], lists = names.map(() => [] as { s: number; m: Matrix4 }[]);
    const add = (s: number, d: number, face: number, k = Math.floor(r() * names.length)) => lists[k].push({ s, m: this.at(s, d, face + (r() - 0.5) * 0.7, 0.95 + r() * 0.09) }), inn = (d: number) => (d > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let s = 24; s < 1130; s += (7 + r() * 11) / this.q.crowd) { const z = t.main.at(s).zone; if (z === 'stairs' || (z === 'lane' && this.nearCut(s, 1)) || (z === 'lane' && this.nearCut(s, -1))) continue; const sd = r() < 0.5 ? 1 : -1, d = sd * (t.main.at(s).hw - 0.55 - r() * 0.4); if (this.decor.taken.some((q) => q[1] === sd && Math.abs(q[0] - s - 0.4) < q[2] + 0.8)) continue; add(s, d, inn(d)); if (r() < 0.4) add(s + 0.9, d * 0.985, inn(d)); }
    for (const sd of [1, -1]) for (let s = 1151; s < t.finish + 22; s += 0.85 / this.q.crowd) for (const row of [10.4, 11.3]) if (r() < 0.8) add(s + r() * 0.4, sd * (row + r() * 0.4), sd > 0 ? -Math.PI / 2 : Math.PI / 2);
    await Promise.all(names.map(async (n, i) => { const parts = await a.model(n); this.people = true; this.spread(parts, lists[i], this.q.name !== 'dev' && this.q.name !== 'light', (p) => { const m = new MeshStandardNodeMaterial(); m.map = p.material.map; m.normalMap = p.material.normalMap; m.roughnessMap = p.material.roughnessMap; m.roughness = 1; m.metalness = 0; const ph = attribute('ph', 'float') as N, b = (sin(uTime.mul(6.5).add(ph) as N) as N).abs().mul(0.09), sw = (sin(uTime.mul(3.1).add(ph) as N) as N).mul(0.012); void sw; m.positionNode = (positionLocal as N).add(vec3(0, b, 0)); return m; }); this.people = false; }));
    this.inst(await a.model('p_accordion'), [this.at(724, -4.5, Math.PI / 2), this.at(30, -7.4, Math.PI / 2)]); this.inst(await a.model('dog'), [this.at(131, 5.6, -1.9), this.at(727.5, -4.9, 1.4), this.at(1060, -6, 1.2)]);
    // pigeons that take off when the cart comes
    const parts = simpler(await a.model('pigeon'), 0.22), P: Vector3[] = []; for (const [s, d] of [[52, 0], [232, -1], [610, 2], [850, -2], [1150, 3]]) for (let i = 0; i < 9; i++) P.push(t.point(s + r() * 5, d + (r() - 0.5) * 5)); const mesh = this.inst(parts, P.map((p) => new Matrix4().makeTranslation(p.x, p.y, p.z)), false, undefined, this.near, true); for (const m of mesh) m.frustumCulled = false; this.pigeons = { mesh, p: P, v: P.map(() => V(0, 0, 0)), t: P.map(() => -1) };
  }

  // ---------------------------------------------------------------- per frame
  private mm = new Matrix4(); private qq = new Quaternion(); private one = V(1, 1, 1); private sv = V(1, 1, 1); private pp = V(0, 0, 0);
  syncProps(race: Race, all = false) {
    for (const { lod, list, off, sc } of this.props) { list.forEach((id, i) => { const p = race.props[id]; if (!all && !p.moved) return; const b = p.body.translation(), q = p.body.rotation(); this.qq.set(q.x, q.y, q.z, q.w); this.pp.set(0, -off, 0).applyQuaternion(this.qq).add(b as Vector3); lod.ms[i].compose(this.pp, this.qq, this.sv.setScalar(sc)); lod.dirty = true; }); }
  }
  update(dt: number, race: Race | null, focus: Vector3, time: number, eye = focus) {
    for (const l of this.lods) l.update(eye);
    if (race) { this.syncProps(race); race.pickups.forEach((p, i) => { const g = this.pickupMeshes[i]; if (g) g.visible = !p.taken && Math.abs(p.def.s - race.progress) < 190; }); this.setTram(race.tram.active, race.tram.p, race.tram.h); }
    if (this.balloon) { this.balloon.position.y += Math.sin(time * 0.3) * 0.004; this.balloon.rotation.y += dt * 0.03; }
    const g = this.pigeons; if (g) { let ch = false; const seen = g.p.some((p) => p.distanceToSquared(eye) < 12000); for (const m of g.mesh) m.visible = seen; g.p.forEach((p, i) => { if (g.t[i] < 0) { if (p.distanceToSquared(focus) < 110) { g.t[i] = 0; const a = i * 2.4; g.v[i].set(Math.cos(a) * 4, 4.5 + (i % 5) * 0.6, Math.sin(a) * 4); } return; } if (g.t[i] > 6) return; g.t[i] += dt; p.addScaledVector(g.v[i], dt); this.qq.setFromAxisAngle(UP, Math.atan2(g.v[i].x, g.v[i].z)); this.mm.compose(p, this.qq, this.one); this.mm.multiply(new Matrix4().makeRotationZ(Math.sin(g.t[i] * 34 + i) * 0.7)); for (const m of g.mesh) m.setMatrixAt(i, this.mm); ch = true; }); if (ch) for (const m of g.mesh) m.instanceMatrix.needsUpdate = true; }
  }
  setTram(on: boolean, p: Vector3, h: number) { this.tram.visible = on; if (on) { this.tram.position.copy(p); this.tram.rotation.y = h + Math.PI; } }
  /** Puts crates, barrels and cones back for the next race. */
  resetProps(race: Race) { this.syncProps(race, true); this.resetPickups(); this.setTram(false, new Vector3(), 0); }
  resetPickups() { for (const g of this.pickupMeshes) g.visible = true; }
}
void RingGeometry; void SphereGeometry; void Object3D;
