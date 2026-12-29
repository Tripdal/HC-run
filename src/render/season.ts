import { Color, DataTexture, InstancedBufferAttribute, LinearFilter, MeshStandardNodeMaterial, RGBAFormat, Sprite, SpriteNodeMaterial, Vector3, type MeshStandardMaterial, type Texture } from 'three/webgpu';
import { abs, cameraPosition, color, float, fract, instancedBufferAttribute, materialColor, materialRoughness, mix, normalWorldGeometry, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Track } from '../sim/Track.ts';
import { uWet } from './uniforms.ts';
import { monthMix, YEAR, type Month } from '../config/year.ts';
import { lerp, rng } from '../sim/rng.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** 0 = day, 1 = Christmas evening. */
export const uDusk = uniform(0);
const EXT = [2000, 2400], SIZE = 256;
export const SNOW = vec3(0.74, 0.79, 0.88) as N;

/** Knows for every place in the world which season it is: a small map (snow, autumn, blossom) laid over the town. */
export class SeasonMap {
  private map: DataTexture; private noise: Texture; private mid: { x: number; z: number }; private made = new WeakMap<MeshStandardMaterial, MeshStandardNodeMaterial>();
  constructor(t: Track, noise: Texture) {
    this.noise = noise; const m = (this.mid = t.main.at(640)), d = new Uint8Array(SIZE * SIZE * 4), pts: [number, number, number[]][] = [];
    for (let s = 0; s <= t.main.length; s += 7) { const p = t.main.at(s), [a, b, k] = monthMix(s), f = (q: 'snow' | 'autumn' | 'spring') => lerp(a[q], b[q], k) * 255; pts.push([p.x, p.z, [f('snow'), f('autumn'), f('spring')]]); }
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const x = m.x + ((i + 0.5) / SIZE - 0.5) * EXT[0], z = m.z + ((j + 0.5) / SIZE - 0.5) * EXT[1]; let best = 1e18, bi = 0; for (let q = 0; q < pts.length; q++) { const e = (pts[q][0] - x) ** 2 + (pts[q][1] - z) ** 2; if (e < best) { best = e; bi = q; } }
      const o = (j * SIZE + i) * 4; for (let c = 0; c < 3; c++) d[o + c] = pts[bi][2][c]; d[o + 3] = 255;
    }
    this.map = new DataTexture(d, SIZE, SIZE, RGBAFormat); this.map.minFilter = this.map.magFilter = LinearFilter; this.map.needsUpdate = true;
  }
  /** (snow, autumn, blossom) at a world position. */
  at(xz: N = (positionWorld as N).xz): N { return (texture(this.map, xz.sub(vec2(this.mid.x, this.mid.z)).div(vec2(EXT[0], EXT[1])).add(0.5), float(0)) as N).rgb; }
  n(k: number): N { return texture(this.noise, (positionWorld as N).xz.mul(1 / k)) as N; }
  /** How deep the snow lies here, below 0 = none. `bare` keeps places free, for example wheel tracks. */
  depth(bare: N = float(0)): N { const h = this.n(13).r.mul(0.56).add(this.n(2.3).g.mul(0.34)).add(this.n(0.95).b.mul(0.1)) as N; return (this.at().r as N).mul(1.12).sub(bare).sub(h) as N; }
  /** The same as a cover from 0 to 1. */
  snow(bare: N = float(0)): N { return smoothstep(0, 0.08, this.depth(bare)) as N; }
  /** Snow that only lies on surfaces facing up. */
  cap(): N { const up = (normalWorldGeometry as N).y as N, n = this.n(0.9); return (smoothstep(0.32, 0.62, up.add(n.g.sub(0.5).mul(0.5))) as N).mul(smoothstep(0.12, 0.6, this.at().r)) as N; }
  /** Leaves in autumn and petals in spring on the ground: colour in rgb, cover in a. Every cell of the ground holds one leaf at a random place, turned at random. */
  litter(edge: N): N {
    const s = this.at() as N, P = (positionWorld as N).xz as N, big = this.n(7) as N, far = smoothstep(9, 34, (positionWorld as N).sub(cameraPosition).length()) as N;
    const amount = (k: N) => k.mul(big.g.mul(1.1).add(0.12)).mul(mix(0.36, 1, edge)).clamp(0, 1) as N, au = amount(s.g), sp = amount(s.b).mul(0.5) as N;
    const hash = (c: N, a: number, b: number) => fract(sin(c.x.mul(a).add(c.y.mul(b))).mul(4375.85)) as N;
    const layer = (cell: number, turn: number, len: number, k: N, shift: number): [N, N] => {
      const q = vec2(P.x.mul(Math.cos(turn)).sub(P.y.mul(Math.sin(turn))), P.x.mul(Math.sin(turn)).add(P.y.mul(Math.cos(turn)))).div(cell).add(shift) as N, c = q.floor().mod(512) as N, h1 = hash(c, 12.98, 78.23), h2 = hash(c, 39.34, 11.13), h3 = hash(c, 73.15, 52.23), h4 = hash(c, 26.65, 93.98);
      const f = q.fract().sub(vec2(h1.mul(0.5).add(0.25), h2.mul(0.5).add(0.25))) as N, ang = h3.mul(6.283) as N, cs = ang.cos() as N, sn = ang.sin() as N, u = f.x.mul(cs).sub(f.y.mul(sn)).div(len) as N, v = f.x.mul(sn).add(f.y.mul(cs)).div(len) as N;
      const shape = smoothstep(1, 0.8, abs(u).add(v.mul(v).mul(5)).add(abs(v).mul(0.5))) as N; return [shape.mul(smoothstep(0, 0.02, k.sub(h4))), fract(h4.mul(17.3).add(h1)) as N];
    };
    const [a, ac] = layer(0.2, 0.5, 0.36, au, 3.1), [b, bc] = layer(0.27, 1.9, 0.34, au, 7.7), [d, dc] = layer(0.12, 1.1, 0.24, sp, 1.3);
    const leaf = (h: N) => mix(mix(vec3(0.42, 0.1, 0.02), vec3(0.62, 0.27, 0.04), smoothstep(0, 0.5, h) as N) as N, vec3(0.7, 0.46, 0.08), smoothstep(0.5, 1, h) as N) as N;
    const blend = mix as N, near = (a.add(b).add(d) as N).clamp(0, 1) as N, c = blend(blend(blend(vec3(0.86, 0.5, 0.58), vec3(0.95, 0.78, 0.8), dc), leaf(bc), b), leaf(ac), a) as N, avg = blend(vec3(0.88, 0.6, 0.66), vec3(0.56, 0.27, 0.05), smoothstep(-0.05, 0.05, au.sub(sp) as N)) as N;
    return vec4(blend(c, avg, far), blend(near, (au.mul(0.42).add(sp.mul(0.12)) as N).clamp(0, 1), far)) as N;
  }
  /** Copy of a model's material that gets a snow cap where it is winter. */
  dress(m: MeshStandardMaterial): MeshStandardNodeMaterial {
    let o = this.made.get(m); if (o) return o; o = new MeshStandardNodeMaterial(); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'side', 'alphaTest', 'transparent', 'roughness', 'metalness', 'vertexColors', 'name'] as const) (o as N)[k] = m[k]; o.color.copy(m.color); o.emissive.copy(m.emissive); o.normalScale.copy(m.normalScale);
    const k = this.cap(); o.colorNode = vec4(mix((materialColor as N).rgb, SNOW, k), (materialColor as N).a); o.roughnessNode = mix(materialRoughness as N, float(0.85), k); this.made.set(m, o); return o;
  }
}
/** Warm pools of light under the street lamps, only visible in the evening. `u` = (sideways, along) in metres, as in the road's uv. */
export function lampPools(edge: number): N { const u = uv() as N, k = u.y.sub(14).div(23) as N, near = k.add(0.5).floor() as N, odd = fract(near.mul(0.5)).mul(2) as N, dx = u.x.sub(mix(float(edge), float(-edge), odd)) as N, dz = u.y.sub(near.mul(23).add(14)) as N; const q = dx.mul(dx).add(dz.mul(dz)) as N; return vec3(1, 0.56, 0.24).mul(float(1).div(q.mul(0.085).add(1)).pow(1.5)).mul(uDusk); }

const C = (h: number) => new Color(h);
/** Everything that changes with the time of the year: sun, sky, haze and falling snow, petals or leaves. */
export class Climate {
  sunK = 1; sunCol = new Color(1, 1, 1); env = 1; sky = uniform(new Color(1, 1, 1)); haze = uniform(1); glow = uniform(1); blue = uniform(0); s = 0; fall: Sprite; private uSize = uniform(0.03); private uCol = uniform(new Color(1, 1, 1)); private uAmt = uniform(0); private uVel = uniform(new Vector3()); private uFlat = uniform(0); private off = uniform(new Vector3()); private hint = 0; private track: Track;
  constructor(track: Track, density: number) {
    this.track = track; const n = Math.round(4200 * density) + 300, d = new Float32Array(n * 4), r = rng(77); for (let i = 0; i < n * 4; i++) d[i] = r();
    const sd = instancedBufferAttribute(new InstancedBufferAttribute(d, 4), 'vec4') as N, m = new SpriteNodeMaterial({ transparent: true, depthWrite: false }), B = vec3(30, 14, 30) as N, cam = cameraPosition as N;
    // every flake lives in a box that travels with the camera and wraps around
    const wob = vec3(sin(sd.w.mul(40).add(this.off.y.mul(1.7))), 0, sin(sd.x.mul(50).add(this.off.y.mul(1.3)))).mul(0.35) as N, p = fract(sd.xyz.add(this.off.div(B)).sub(cam.div(B))).sub(0.5).mul(B).add(cam).add(wob) as N;
    m.positionNode = p; const on = smoothstep(0, 0.02, this.uAmt.sub(sd.w)) as N, turn = abs(sin(sd.y.mul(60).add(this.off.y.mul(3.1)))).mul(0.85).add(0.15) as N; m.scaleNode = vec2(this.uSize, this.uSize.mul(mix(float(1), turn, this.uFlat))).mul(on).mul(sd.x.mul(0.7).add(0.65)); m.rotationNode = sd.z.mul(6.28).add(this.off.y.mul(sd.x.sub(0.5)).mul(this.uFlat).mul(3));
    const l = (uv() as N).sub(0.5) as N, soft = smoothstep(1, 0.25, l.length().mul(2)) as N, leaf = smoothstep(0.5, 0.42, abs(l.x).add(l.y.mul(l.y).mul(2.6))) as N, near = smoothstep(0.7, 2.2, p.sub(cam).length()) as N; const tint = mix(float(1), sd.y.mul(0.9).add(0.45), this.uFlat) as N; m.colorNode = vec4((this.uCol as N).mul(tint).mul(mix(float(1), float(0.5), uDusk)), mix(soft, leaf, this.uFlat).mul(near).mul(0.92)); void color;
    this.fall = new Sprite(m); this.fall.count = n; this.fall.frustumCulled = false; this.fall.renderOrder = 6; this.fall.visible = false;
  }
  /** Where in the year a point in the world is. */
  find(p: Vector3): number { let q = this.track.main.project(p.x, p.z, this.hint, 60); if (q.dist > 34) q = this.track.main.project(p.x, p.z); return (this.hint = q.s); }
  update(dt: number, s: number) {
    this.s = Math.abs(s - this.s) > 45 ? s : this.s + (s - this.s) * Math.min(1, dt * 4); const [a, b, k] = monthMix(this.s), f = (q: 'sun' | 'env' | 'haze' | 'dusk' | 'blue' | 'wet') => lerp(a[q], b[q], k); this.sunK = f('sun'); this.env = f('env'); this.haze.value = f('haze'); this.blue.value = f('blue'); uWet.value = f('wet'); uDusk.value = f('dusk'); this.glow.value = Math.min(1.2, this.sunK) * (1 - uDusk.value * 0.9); this.sunCol.copy(C(a.sunCol)).lerp(C(b.sunCol), k); this.sky.value.copy(C(a.sky)).lerp(C(b.sky), k);
    const kind = (k < 0.5 ? a.fall ?? b.fall : b.fall ?? a.fall) as Month['fall'], amt = (m: Month) => (m.fall === kind ? m.amount : 0), v = lerp(amt(a), amt(b), k); this.uAmt.value = v; this.fall.visible = v > 0.01; if (!kind) return;
    const [size, col, vel, flat] = ({ snow: [0.055, 0xf4f8ff, [0.7, -1.7, 0.4], 0], petal: [0.06, 0xffb3c8, [0.9, -0.8, 0.5], 1], leaf: [0.13, 0xc9731c, [1.6, -1.3, 0.7], 1] } as const)[kind]; this.uSize.value = size; this.uCol.value.set(col); this.uFlat.value = flat; this.uVel.value.set(vel[0], vel[1], vel[2]); this.off.value.addScaledVector(this.uVel.value, dt);
  }
}
export { YEAR };
