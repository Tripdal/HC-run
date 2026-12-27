import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, RepeatWrapping, RGBAFormat, type Texture } from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, color, dot, float, Fn, fract, mix, normalMap, normalWorld, positionWorld, pow, smoothstep, texture, uv, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import type { TexSet } from './assets.ts';
import { uTime, uWet } from './uniforms.ts';
import { rng } from '../sim/rng.ts';
import { lampPools, SeasonMap, SNOW, uDusk } from './season.ts';
import type { Track } from '../sim/Track.ts';

/* TSL node types are too deep for the compiler to follow here, so nodes are loosely typed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Tiling value noise, four octaves in the four channels. */
export function noiseTexture(size = 256): DataTexture {
  const d = new Uint8Array(size * size * 4), r = rng(5);
  [4, 8, 16, 48].forEach((f, ch) => { const g = Array.from({ length: f * f }, r); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0, a = 0; for (let o = 0; o < (ch < 3 ? 3 : 1); o++) { const q = f * 2 ** o, fx = (x / size) * q, fy = (y / size) * q, ix = Math.floor(fx), iy = Math.floor(fy), s = (t: number) => t * t * (3 - 2 * t), tx = s(fx - ix), ty = s(fy - iy), at = (i: number, j: number) => g[(((iy + j) % q) * 7 * (o + 1) + ((ix + i) % q) + o * 13) % g.length], w = 0.5 ** o; v += w * ((at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty); a += w; } d[(y * size + x) * 4 + ch] = (v / a) * 255; } });
  const t = new DataTexture(d, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export { uTime, uWet };

export class Materials {
  noise = noiseTexture(); season!: SeasonMap;
  road!: MeshStandardNodeMaterial; walk!: MeshStandardNodeMaterial; curb!: MeshStandardNodeMaterial; wall!: MeshStandardNodeMaterial; trim!: MeshStandardNodeMaterial; stone!: MeshStandardNodeMaterial; roof!: MeshStandardNodeMaterial; wood!: MeshStandardNodeMaterial; glass!: MeshPhysicalNodeMaterial; cloth!: MeshStandardNodeMaterial; planks!: MeshStandardNodeMaterial; rail!: MeshStandardNodeMaterial; water!: MeshStandardNodeMaterial; groove = new MeshStandardNodeMaterial({ color: 0x1d1a17, roughness: 0.7 }); lowWall!: MeshStandardNodeMaterial;
  private n(scale: number): N { return texture(this.noise as Texture, (positionWorld.xz as N).mul(scale)) as N; }

  constructor(track: Track) { this.season = new SeasonMap(track, this.noise); }
  /** Snow on everything that faces up: roofs, ledges, walls. */
  private capped(m: MeshStandardNodeMaterial) { const k = this.season.cap(); m.colorNode = mix(m.colorNode as N, SNOW, k); m.roughnessNode = mix(m.roughnessNode as N, float(0.85), k); }
  /** Lays snow and leaves over a finished ground material. */
  private winter(m: MeshStandardNodeMaterial, bare: N, edge: N, lamp = 0) {
    const S = this.season, sn = S.snow(bare), li = S.litter(edge), wet = S.at().r as N; m.colorNode = mix(mix((m.colorNode as N).mul(mix(float(1), float(0.8), wet)), li.rgb, li.a), SNOW, sn); m.roughnessNode = mix(mix(m.roughnessNode as N, float(0.8), li.a), float(0.82), sn);
    if (lamp) m.emissiveNode = (m.colorNode as N).mul(lampPools(lamp)).mul(0.62);
  }
  build(t: { road: TexSet; square: TexSet; mosaic: TexSet; roof: TexSet; stone: TexSet; plaster: TexSet; damaged: TexSet; planks: TexSet }) {
    const P = positionWorld as N, tx = (q: Texture, u: N) => texture(q, u) as N;
    // ---- road: two paving patterns, worn wheel lines, puddles between and over the stones
    {
      const m = (this.road = new MeshStandardNodeMaterial()), a = attribute('mixq', 'float') as N, u1 = (uv() as N).mul(1 / 2.3), u2 = (uv() as N).mul(1 / 3.1), big = this.n(1 / 46), mid = this.n(1 / 9);
      const o1 = tx(t.road.o, u1), o2 = tx(t.square.o, u2), k = smoothstep(0.35, 0.65, a.add(mid.r.sub(0.5).mul(0.5))) as N;
      const orh = mix(o1, o2, k) as N, base = mix(tx(t.road.d, u1).rgb, tx(t.square.d, u2).rgb, k) as N;
      const h = orh.b, pud = smoothstep(0.50, 0.66, big.r.mul(0.7).add(mid.g.mul(0.34)).add((uWet as N).sub(0.5).mul(0.5))) as N, level = mix(0.12, 1.15, pud) as N;
      const under = smoothstep(-0.1, 0.16, level.sub(h)) as N, damp = clamp(pud.mul(1.3).add(uWet).mul(0.7), 0, 1) as N, water = under.mul(smoothstep(0.02, 0.4, pud)) as N;
      const dirt = smoothstep(0.42, 0.8, mid.b) as N, tint = mix(vec3(1.04, 0.98, 0.9), vec3(0.78, 0.8, 0.86), big.g) as N;
      m.colorNode = base.mul(tint).mul(mix(1.12, 0.82, dirt)).mul(mix(float(1), float(0.56), damp)).mul(mix(0.5, 1, orh.r)).mul(mix(0.7, 0.36, water));
      m.roughnessNode = mix(clamp(orh.g.mul(1.08).add(0.08).sub(damp.mul(0.4)), 0.3, 1), float(0.085), water);
      const nn = mix(tx(t.road.n, u1).xyz, tx(t.square.n, u2).xyz, k) as N, ripple = tx(this.noise as Texture, P.xz.mul(0.9).add(vec2(uTime.mul(0.03), uTime.mul(0.021)))).a.sub(0.5).mul(0.02) as N;
      m.normalNode = normalMap(mix(nn, vec3(ripple.add(0.5), ripple.add(0.5), 1), water.mul(0.94)), vec2(1.25, 1.25)); m.aoNode = mix(orh.r, float(1), water); m.metalness = 0; m.envMapIntensity = 1;
      const dx = abs((uv() as N).x) as N; this.winter(m, smoothstep(4.6, 2.2, dx).mul(0.62), smoothstep(2, 6, dx), 5);
    }
    { const m = (this.walk = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.9), o = tx(t.mosaic.o, u), mid = this.n(1 / 7), damp = smoothstep(0.45, 0.75, mid.r) as N; m.colorNode = tx(t.mosaic.d, u).rgb.mul(vec3(1.1, 1.04, 0.95)).mul(mix(1.1, 0.72, mid.g)).mul(mix(1, 0.62, damp)); m.roughnessNode = clamp(o.g.sub(damp.mul(0.4)), 0.22, 1); m.normalNode = normalMap(tx(t.mosaic.n, u)); m.aoNode = o.r; this.winter(m, float(0.05), float(1), 5); }
    { const m = (this.curb = new MeshStandardNodeMaterial()), u = (uv() as N).mul(vec2(0.5, 0.9)), joint = smoothstep(0, 0.03, abs(fract((uv() as N).x.mul(0.9)).sub(0.5)).mul(-1).add(0.5)) as N; m.colorNode = tx(t.plaster.d, u).rgb.mul(vec3(0.62, 0.6, 0.57)).mul(mix(0.45, 1, joint)).mul(mix(0.75, 1.1, this.n(0.4).b)); m.roughness = 0.75; }
    // ---- facades: tinted plaster, dirt splash at the bottom, rain streaks, crumbled patches
    const facade = (tintOnly: boolean) => {
      const m = new MeshStandardNodeMaterial(), u = (uv() as N).mul(1 / 3.2), hh = attribute('aux', 'float') as N, vc = vertexColor() as N, d = tx(t.plaster.d, u).rgb, streak = tx(this.noise as Texture, (uv() as N).mul(vec2(0.22, 0.018))).g as N, blot = tx(this.noise as Texture, (uv() as N).mul(0.055)) as N;
      const splash = smoothstep(1.7, -0.3, hh.add(blot.g.sub(0.5).mul(1.8))) as N, grime = clamp(splash.mul(0.5).add(smoothstep(0.5, 0.85, streak).mul(0.3)), 0, 0.8) as N;
      let c: N = vc.rgb.mul(d.mul(1.5)).mul(mix(0.88, 1.08, blot.r)), rgh: N = tx(t.plaster.o, u).g, nn: N = tx(t.plaster.n, u).xyz;
      if (!tintOnly) { const ud = (uv() as N).mul(1 / 3), broken = smoothstep(0.64, 0.68, blot.b.add(splash.mul(0.16)).add(blot.a.mul(0.06))) as N; c = mix(c, tx(t.damaged.d, ud).rgb.mul(1.25), broken); rgh = mix(rgh, tx(t.damaged.o, ud).g, broken); nn = mix(nn, tx(t.damaged.n, ud).xyz, broken); }
      m.colorNode = mix(c, c.mul(vec3(0.42, 0.38, 0.33)), grime); m.roughnessNode = clamp(rgh.add(0.08), 0.5, 1); m.normalNode = normalMap(nn, vec2(0.8, 0.8)); if (tintOnly) this.capped(m); return m;
    };
    this.wall = facade(false); this.trim = facade(true); this.lowWall = this.trim;
    { const m = (this.stone = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 2.2), o = tx(t.stone.o, u); m.colorNode = tx(t.stone.d, u).rgb.mul(vertexColor() as N).mul(mix(1.0, 1.55, this.n(0.2).r)); m.roughnessNode = o.g; m.normalNode = normalMap(tx(t.stone.n, u)); m.aoNode = o.r; this.capped(m); }
    { const m = (this.roof = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 2.4), o = tx(t.roof.o, u), q = this.n(1 / 17); m.colorNode = tx(t.roof.d, u).rgb.mul(vertexColor() as N).mul(mix(vec3(0.62, 0.55, 0.5), vec3(1.12, 1.02, 0.95), q.r)).mul(mix(vec3(0.78, 0.86, 0.66), vec3(1, 1, 1), smoothstep(0.3, 0.55, q.b))); m.roughnessNode = o.g; m.normalNode = normalMap(tx(t.roof.n, u), vec2(1.3, 1.3)); m.aoNode = o.r; this.capped(m); }
    { const m = (this.wood = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.4), d = tx(t.planks.d, u).rgb, l = dot(d, vec3(0.33)) as N; m.colorNode = (vertexColor() as N).mul(mix(0.72, 1.35, l.mul(2.2))); m.roughness = 0.58; m.normalNode = normalMap(tx(t.planks.n, u), vec2(0.5, 0.5)); }
    { const m = (this.planks = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.6); m.colorNode = tx(t.planks.d, u).rgb.mul(1.25); m.roughnessNode = tx(t.planks.o, u).g; m.normalNode = normalMap(tx(t.planks.n, u)); m.colorNode = mix(m.colorNode as N, SNOW, this.season.snow(float(0.45)).mul(0.9)); }
    // ---- window glass: sky reflection, curtains, a few rooms with the light on
    {
      const m = (this.glass = new MeshPhysicalNodeMaterial()), lit = attribute('aux', 'float') as N, u = uv() as N, vc = vertexColor() as N, wav = tx(this.noise as Texture, (positionWorld as N).xy.mul(0.11).add((positionWorld as N).zz.mul(0.07))) as N, side = smoothstep(0.22, 0.32, abs(fract(u.x).sub(0.5))) as N, folds = (fract(u.x.mul(9)).sub(0.5).abs() as N).mul(0.35).add(0.8) as N;
      const room = mix(vc.mul(0.16), vec3(0.62, 0.58, 0.5).mul(folds).mul(0.42), side) as N; m.colorNode = room; m.roughness = 0.06; m.metalness = 0; m.ior = 1.9; m.specularIntensity = 1;
      m.normalNode = normalMap(vec3(wav.r.sub(0.5).mul(0.035).add(0.5), wav.g.sub(0.5).mul(0.035).add(0.5), 1)); m.emissiveNode = mix(vc, vec3(1, 0.62, 0.3), uDusk.mul(0.5)).mul(lit.add(uDusk.mul(0.35))).mul(mix(1, 1.7, uDusk)).mul(mix(1.5, 0.5, side)).mul(mix(0.5, 1.2, u.y.clamp(0, 1)));
    }
    { const m = (this.cloth = new MeshStandardNodeMaterial({ side: DoubleSide })), v = pow(clamp(dot(normalWorld as N, (cameraPosition as N).sub(P).normalize()).mul(-1), 0, 1), 1) as N; m.colorNode = (vertexColor() as N).mul(mix(0.85, 1.05, this.n(1.3).b)); m.emissiveNode = (vertexColor() as N).mul(v).mul(0.12); m.roughness = 0.9; }
    { const m = (this.rail = new MeshStandardNodeMaterial()); m.colorNode = mix(vec3(0.42, 0.4, 0.38), vec3(0.75, 0.74, 0.72), this.n(0.7).r); m.metalness = 1; m.roughnessNode = mix(0.16, 0.42, this.n(2.1).g); }
    { const m = (this.water = new MeshStandardNodeMaterial()), q = P.xz as N, f = Fn(() => { const a = tx(this.noise as Texture, q.mul(0.045).add(vec2(uTime.mul(0.012), uTime.mul(0.02)))), b = tx(this.noise as Texture, q.mul(0.13).sub(vec2(uTime.mul(0.03), uTime.mul(0.012)))); return vec3(a.r.sub(0.5).mul(0.32).add(b.g.sub(0.5).mul(0.24)).add(0.5), a.g.sub(0.5).mul(0.32).add(b.b.sub(0.5).mul(0.24)).add(0.5), 1); }); m.colorNode = color(0x1d2a26); m.roughness = 0.07; m.normalNode = normalMap((f as N)(), vec2(0.6, 0.6)); }
    void vec4; void Color;
  }
}
