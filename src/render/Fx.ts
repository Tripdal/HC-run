import { AdditiveBlending, BoxGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardNodeMaterial, NormalBlending, Quaternion, Sprite, SpriteNodeMaterial, Vector3, DoubleSide, type Texture } from 'three/webgpu';
import { instancedDynamicBufferAttribute, smoothstep, texture, uv, vec2, vec4 } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
interface P { p: Vector3; v: Vector3; life: number; max: number; s0: number; s1: number; a: number; c: Color; g: number; drag: number }

/** Soft, camera-facing particles in one draw call. */
class Soft {
  sprite: Sprite; list: P[] = []; private a: InstancedBufferAttribute; private b: InstancedBufferAttribute; max: number;
  constructor(max: number, add: boolean, noise: Texture) {
    this.max = max; this.a = new InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new InstancedBufferAttribute(new Float32Array(max * 4), 4); this.a.setUsage(DynamicDrawUsage); this.b.setUsage(DynamicDrawUsage);
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: add ? AdditiveBlending : NormalBlending }), a = instancedDynamicBufferAttribute(this.a as N, 'vec4') as N, b = instancedDynamicBufferAttribute(this.b as N, 'vec4') as N; m.positionNode = a.xyz; m.scaleNode = a.w; const r = (uv() as N).sub(0.5).length().mul(2);
    const puff = add ? (smoothstep(1, 0, r) as N).pow(2) : (smoothstep(1, 0.15, r.add((texture(noise, (uv() as N).mul(0.5).add(vec2(a.w, b.w).mul(0.13))) as N).r.sub(0.5).mul(0.9))) as N); m.colorNode = vec4(b.rgb, b.a.mul(puff)); this.sprite = new Sprite(m); this.sprite.count = max; this.sprite.frustumCulled = false; this.sprite.renderOrder = add ? 8 : 7;
  }
  add(q: P) { if (this.list.length >= this.max) this.list.shift(); this.list.push(q); }
  step(dt: number) {
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array; let n = 0; const keep: P[] = [];
    for (const q of this.list) { q.life += dt; if (q.life >= q.max) continue; keep.push(q); q.v.y -= q.g * dt; q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.p.addScaledVector(q.v, dt); const u = q.life / q.max; A.set([q.p.x, q.p.y, q.p.z, q.s0 + (q.s1 - q.s0) * Math.sqrt(u)], n * 4); B.set([q.c.r, q.c.g, q.c.b, q.a * Math.min(1, u * 8) * (1 - u) * (1 - u * 0.3)], n * 4); n++; }
    this.list = keep; for (let i = n; i < this.last; i++) A.set([0, -999, 0, 0], i * 4); this.last = n; this.sprite.count = Math.max(1, n); if (!n) A.set([0, -999, 0, 0], 0); this.a.needsUpdate = this.b.needsUpdate = true; this.sprite.visible = n > 0;
  }
  private last = 0;
}
interface C { p: Vector3; v: Vector3; ax: Vector3; w: number; r: number; life: number; max: number; s: Vector3; c: Color; g: number; drag: number; floor: number }
/** Solid chips: splinters, broken plastic, confetti. */
class Chips {
  mesh: InstancedMesh; list: C[] = []; max: number; private m = new Matrix4(); private q = new Quaternion();
  constructor(max: number) { this.max = max; this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardNodeMaterial({ roughness: 0.6, side: DoubleSide }), max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.setColorAt(0, new Color(1, 1, 1)); this.mesh.castShadow = true; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); }
  add(c: C) { if (this.list.length >= this.max) this.list.shift(); this.list.push(c); }
  step(dt: number) { let n = 0; const keep: C[] = []; for (const c of this.list) { c.life += dt; if (c.life >= c.max) continue; keep.push(c); c.v.y -= c.g * dt; c.v.multiplyScalar(Math.exp(-c.drag * dt)); c.p.addScaledVector(c.v, dt); if (c.p.y < c.floor) { c.p.y = c.floor; c.v.y *= -0.35; c.v.x *= 0.6; c.v.z *= 0.6; c.w *= 0.5; } c.r += c.w * dt; const k = Math.min(1, (c.max - c.life) * 3); this.m.compose(c.p, this.q.setFromAxisAngle(c.ax, c.r), c.s.clone().multiplyScalar(k)); this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, c.c); n++; } this.list = keep; this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}
const R = (a = 1) => (Math.random() - 0.5) * 2 * a, V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export class Fx {
  root = new Group(); private soft: Soft; private glow: Soft; private chips: Chips; private k: number; private acc = 0;
  constructor(noise: Texture, k: number) { this.k = k; this.soft = new Soft(Math.round(380 * k) + 30, false, noise); this.glow = new Soft(Math.round(300 * k) + 30, true, noise); this.chips = new Chips(Math.round(420 * k) + 40); this.root.add(this.soft.sprite, this.glow.sprite, this.chips.mesh); }
  private n(c: number) { return Math.max(1, Math.round(c * this.k)); }
  dust(p: Vector3, v: Vector3, size = 0.5, amount = 1, hex = 0xb7a184) { for (let i = 0; i < this.n(amount); i++) this.soft.add({ p: p.clone().add(V(R(0.12), 0.05, R(0.12))), v: v.clone().multiplyScalar(0.2 + Math.random() * 0.25).add(V(R(0.5), 0.5 + Math.random() * 0.7, R(0.5))), life: 0, max: 0.7 + Math.random() * 0.8, s0: size * 0.35, s1: size * (1.6 + Math.random()), a: 0.34, c: new Color(hex), g: -0.2, drag: 1.7 }); }
  sparks(p: Vector3, v: Vector3, amount = 14) { for (let i = 0; i < this.n(amount); i++) this.glow.add({ p: p.clone(), v: v.clone().multiplyScalar(0.5 + Math.random() * 0.4).add(V(R(2.6), 1 + Math.random() * 3.4, R(2.6))), life: 0, max: 0.25 + Math.random() * 0.5, s0: 0.05, s1: 0.015, a: 1, c: new Color(9, 4.2, 1.1), g: 12, drag: 0.6 }); }
  splash(p: Vector3, v: Vector3, amount = 8) { for (let i = 0; i < this.n(amount); i++) this.soft.add({ p: p.clone().add(V(R(0.1), 0.04, R(0.1))), v: v.clone().multiplyScalar(0.3 + Math.random() * 0.3).add(V(R(1.6), 1.4 + Math.random() * 1.8, R(1.6))), life: 0, max: 0.3 + Math.random() * 0.3, s0: 0.03, s1: 0.09, a: 0.65, c: new Color(0.75, 0.78, 0.8), g: 11, drag: 0.5 }); }
  debris(p: Vector3, v: Vector3, hex: number[], amount = 18, floor = -1e9) { for (let i = 0; i < this.n(amount); i++) { const s = 0.02 + Math.random() * 0.05; this.chips.add({ p: p.clone().add(V(R(0.3), R(0.3), R(0.3))), v: v.clone().multiplyScalar(0.6).add(V(R(3.4), 1.5 + Math.random() * 3.6, R(3.4))), ax: V(R(), R(), R()).normalize(), w: R(18), r: 0, life: 0, max: 2.2 + Math.random() * 1.6, s: V(s * (1 + Math.random() * 3), s * 0.5, s), c: new Color(hex[i % hex.length]), g: 13, drag: 0.3, floor }); } }
  confetti(p: Vector3, amount = 120, floor = -1e9, spread = 5) { const cs = [0xe4572e, 0xf2b84b, 0x2f8f9d, 0xf7f1e3, 0x7bb661, 0xd6456f]; for (let i = 0; i < this.n(amount); i++) this.chips.add({ p: p.clone().add(V(R(spread), R(0.6), R(spread))), v: V(R(3), 3 + Math.random() * 6, R(3)), ax: V(R(), R(), R()).normalize(), w: 6 + R(9), r: Math.random() * 6, life: 0, max: 4 + Math.random() * 3, s: V(0.075, 0.004, 0.045), c: new Color(cs[i % cs.length]), g: 4.6, drag: 1.5, floor }); }
  /** Continuous dust and sparks behind the wheels. */
  trail(dt: number, wheels: Vector3[], vel: Vector3, slip: number, wet: boolean) { const sp = vel.length(); if (sp < 5) return; this.acc += dt * (sp * 0.5 + slip * 26) * this.k; while (this.acc > 1) { this.acc--; const w = wheels[Math.floor(Math.random() * wheels.length)]; if (wet) this.splash(w, vel, 1 / this.k); else this.dust(w, vel, 0.28 + slip * 0.35, 1 / this.k); if (slip > 0.7 && Math.random() < 0.35) this.sparks(w, vel, 2 / this.k); } }
  update(dt: number) { this.soft.step(dt); this.glow.step(dt); this.chips.step(dt); }
  clear() { this.soft.list = []; this.glow.list = []; this.chips.list = []; }
}
