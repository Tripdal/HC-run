import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, RepeatWrapping, RGBAFormat, type Texture } from 'three/webgpu';
import { abs, attribute, cameraPosition, clamp, color, dot, float, Fn, fract, fwidth, hash as hash1, max, min, mix, normalMap, normalWorld, positionWorld, pow, smoothstep, step, texture, uv, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import type { TexSet } from './assets.ts';
import { uTime, uWet } from './uniforms.ts';
import { rng } from '../sim/rng.ts';
import { lampPools, SeasonMap, SNOW, uDusk } from './season.ts';
import { COLOR_SCALE } from './MeshBuilder.ts';
import { ATLAS_W } from './atlas.ts';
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

const hash = (v: N): N => hash1(v.x.add(v.y.mul(157.3)));
/** Colour of a MeshBuilder vertex; the fourth value picks the pattern. */
const tint = (): N => (vertexColor() as N).rgb.mul(1 / COLOR_SCALE);
/** Pattern on a facade: which one, and how worn the plaster is (0 to 0.9). */
export const wallCode = (kind: number, wear = 0) => (kind + 0.04 + wear) / 8;
export const PLAIN = 0, SGRAFFITO = 1, BLOCKS = 2, BRICK = 3, BANDS = 4;
/** Window drawn on one quad: 1 cross bar, 2 two wings with a top light, 3 small panes on top, 4 leaded glass, 5 many small panes, 0 plain glass. */
export const paneCode = (kind: number) => (kind + 0.5) / 8;

export class Materials {
  noise = noiseTexture(); season!: SeasonMap;
  road!: MeshStandardNodeMaterial; walk!: MeshStandardNodeMaterial; curb!: MeshStandardNodeMaterial; wall!: MeshStandardNodeMaterial; trim!: MeshStandardNodeMaterial; stone!: MeshStandardNodeMaterial; roof!: MeshStandardNodeMaterial; wood!: MeshStandardNodeMaterial; glass!: MeshStandardNodeMaterial; art!: MeshStandardNodeMaterial; cloth!: MeshStandardNodeMaterial; planks!: MeshStandardNodeMaterial; rail!: MeshStandardNodeMaterial; water!: MeshStandardNodeMaterial; groove = new MeshStandardNodeMaterial({ color: 0x1d1a17, roughness: 0.7 }); lowWall!: MeshStandardNodeMaterial;
  private n(scale: number): N { return texture(this.noise as Texture, (positionWorld.xz as N).mul(scale)) as N; }

  constructor(track: Track) { this.season = new SeasonMap(track, this.noise); }
  /** Snow on everything that faces up: roofs, ledges, walls. */
  private capped(m: MeshStandardNodeMaterial) { const k = this.season.cap(); m.colorNode = mix(m.colorNode as N, SNOW, k); m.roughnessNode = mix(m.roughnessNode as N, float(0.85), k); }
  /** Lays snow and leaves over a finished ground material: drifts, wheel ruts, footprints, slush where it melts. `nrm` is the bare ground's normal map value. */
  private winter(m: MeshStandardNodeMaterial, bare: N, edge: N, nrm: N, scale: number, lamp = 0) {
    const S = this.season, d = (uv() as N).x as N, s = (uv() as N).y as N, v = S.depth(bare) as N, sn = smoothstep(0, 0.045, v) as N, slush = (smoothstep(-0.1, 0.01, v) as N).mul(sn.oneMinus()) as N, li = S.litter(edge), wet = S.at().r as N, wander = (texture(this.noise as Texture, vec2(s.mul(1 / 90), 0.37)) as N).r.sub(0.5).mul(2.6) as N;
    const rut = (at: number) => { const q = abs(abs(d.add(wander)).sub(at)) as N; return smoothstep(0.13, 0.05, q) as N; }, ruts = max(max(rut(4.1), rut(4.75)), max(rut(6.9), rut(7.55))) as N;
    const trail = (at: number, off: number) => { const x = d.sub(at).sub(wander.mul(off)) as N, k = s.div(0.38) as N, sd = fract(k.floor().mul(0.5)).mul(4).sub(1) as N, a = x.sub(sd.mul(0.1)).div(0.062) as N, b = fract(k).sub(0.5).mul(0.38).div(0.145) as N; return smoothstep(1.15, 0.55, a.mul(a).add(b.mul(b))) as N; }, feet = max(max(trail(5.6, 0.5), trail(-5.9, -0.4)), max(trail(8.3, 1.1), trail(-7.8, 0.8))) as N;
    const dent = max(ruts.mul(0.75), feet) as N, thin = smoothstep(0.3, 0.02, v) as N, big = S.n(3.7).g as N, blue = vec3(0.5, 0.58, 0.74) as N; const snow = mix(mix(SNOW.mul(mix(0.86, 1.1, big)), blue, thin.mul(0.35)), blue.mul(0.8), dent.mul(0.8)) as N;
    m.colorNode = mix(mix(mix((m.colorNode as N).mul(mix(float(1), float(0.92), wet)), li.rgb, li.a), vec3(0.3, 0.33, 0.38), slush.mul(0.55)), snow, sn); m.roughnessNode = mix(mix(mix(m.roughnessNode as N, float(0.8), li.a), float(0.28), slush), float(0.8), sn);
    let nn: N = vec3(0.5, 0.5, 1); if (this.rich) { const h = (o: N): N => { const p = (positionWorld as N).xz.add(o) as N, a = texture(this.noise as Texture, p.mul(1 / 5.3)) as N, b = texture(this.noise as Texture, p.mul(1 / 2.1)) as N; return a.g.mul(0.62).add(b.g.mul(0.1)); }, h0 = h(vec2(0, 0)); nn = vec3(h0.sub(h(vec2(0.15, 0))).mul(1.5).add(0.5), h0.sub(h(vec2(0, 0.15))).mul(1.5).add(0.5), 1) as N; }
    m.normalNode = normalMap(mix(nrm, nn, sn), mix(vec2(scale, scale), vec2(1, 1), sn) as N);
    let glow: N = vec3(0, 0, 0); if (this.rich) { const cell = (positionWorld as N).xz.mul(38).floor() as N, eye = (cameraPosition as N).sub(positionWorld).normalize() as N, tw = eye.x.add(eye.z.mul(1.7)).add(eye.y).mul(26).floor() as N, near = smoothstep(16, 3, (cameraPosition as N).sub(positionWorld).length()) as N; glow = vec3(1, 0.97, 0.9).mul((step(0.9965, hash1(cell.x.add(cell.y.mul(311.7)).add(tw.mul(71)))) as N).mul(sn).mul(dent.oneMinus()).mul(near).mul(1.5)); }
    m.emissiveNode = lamp ? (m.colorNode as N).mul(lampPools(lamp)).mul(0.62).add(glow) : glow;
  }
  private rich = true;
  build(t: { road: TexSet; square: TexSet; mosaic: TexSet; roof: TexSet; stone: TexSet; plaster: TexSet; damaged: TexSet; planks: TexSet }, atlas: Texture, atlasK: number) { this.rich = atlasK === 1;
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
      const road = mix(nn, vec3(ripple.add(0.5), ripple.add(0.5), 1), water.mul(0.94)) as N; m.aoNode = mix(orh.r, float(1), water); m.metalness = 0; m.envMapIntensity = 1;
      const dx = abs((uv() as N).x) as N; this.winter(m, smoothstep(4.8, 2.4, dx).mul(0.62), smoothstep(2, 6, dx), road, 1.25, 5);
    }
    { const m = (this.walk = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.9), o = tx(t.mosaic.o, u), mid = this.n(1 / 7), damp = smoothstep(0.45, 0.75, mid.r) as N; m.colorNode = tx(t.mosaic.d, u).rgb.mul(vec3(1.1, 1.04, 0.95)).mul(mix(1.1, 0.72, mid.g)).mul(mix(1, 0.62, damp)); m.roughnessNode = clamp(o.g.sub(damp.mul(0.4)), 0.22, 1); const wallSide = attribute('mixq', 'float') as N; m.colorNode = (m.colorNode as N).mul(mix(1, 0.55, wallSide)); m.aoNode = o.r.mul(mix(1, 0.6, wallSide)); this.winter(m, float(0.05), float(1), tx(t.mosaic.n, u).xyz, 1, 5); }
    { const m = (this.curb = new MeshStandardNodeMaterial()), u = (uv() as N).mul(vec2(0.5, 0.9)), joint = smoothstep(0, 0.03, abs(fract((uv() as N).x.mul(0.9)).sub(0.5)).mul(-1).add(0.5)) as N; m.colorNode = tx(t.plaster.d, u).rgb.mul(vec3(0.62, 0.6, 0.57)).mul(mix(0.45, 1, joint)).mul(mix(0.75, 1.1, this.n(0.4).b)); m.roughness = 0.75; }
    // ---- facades: tinted plaster with an optional pattern, dirt splash at the bottom, rain streaks, crumbled patches on worn houses
    const facade = (trim: boolean) => {
      const m = new MeshStandardNodeMaterial(), w = uv() as N, u = w.mul(1 / 3.2), hh = attribute('aux', 'float') as N, vc = tint(), code = (vertexColor() as N).a.mul(8) as N, kind = code.floor() as N, wear = code.fract() as N, d = tx(t.plaster.d, u).rgb, streak = tx(this.noise as Texture, w.mul(vec2(0.3, 0.02))).g as N, blot = tx(this.noise as Texture, w.mul(0.055)) as N;
      const is = (k: number) => (step(k - 0.5, kind) as N).mul(step(kind, k + 0.5)) as N, px = fwidth(w).length().clamp(0.0005, 1) as N, far = smoothstep(0.05, 0.16, px) as N;
      const splash = smoothstep(1.5, -0.3, hh.add(blot.g.sub(0.5).mul(1.8))) as N, grime = clamp(splash.mul(0.4).add(smoothstep(0.55, 0.9, streak).mul(wear.mul(0.35).add(0.12))), 0, 0.75) as N;
      let c: N = vc.mul(d.mul(1.34)).mul(mix(0.92, 1.06, blot.r)), nn: N = tx(t.plaster.n, u).xyz, rgh: N = tx(t.plaster.o, u).g;
      // sgraffito: letters folded into diamonds, scratched through a light coat
      const e = w.div(vec2(0.62, 0.44)) as N, q = e.add(vec2(e.y.floor().mul(0.5), 0)).fract().sub(0.5) as N, ed = max(abs(q.x), abs(q.y)) as N, gapE = smoothstep(0.43, 0.46, ed) as N, tri = mix(float(0.36), float(1.02), step(abs(q.x), q.y)) as N, face = mix(tri, float(0.66), step(q.y.abs(), abs(q.x))) as N, sg = mix(mix(face, float(1), gapE), float(0.76), far) as N;
      // stone blocks, bricks and bands: joints in the plaster
      const joint = (sx: number, sy: number, jw: number, stag: boolean): N => { const row = w.y.div(sy).floor() as N, x = stag ? w.x.div(sx).add(row.mul(0.5)) : w.x.div(sx), fx = (x as N).fract().sub(0.5).abs().mul(-1).add(0.5).mul(sx) as N, fy = w.y.div(sy).fract().sub(0.5).abs().mul(-1).add(0.5).mul(sy) as N; return smoothstep(float(jw).add(px), float(jw * 0.4), stag ? min(fx, fy) : fy) as N; };
      const jb = joint(0.92, 0.42, 0.035, true).mul(is(2)).add(joint(1, 0.36, 0.04, false).mul(is(4))) as N, br = is(3), bj = joint(0.29, 0.085, 0.009, true).mul(far.oneMinus()) as N;
      c = c.mul(mix(float(1), sg, is(1))).mul(float(1).sub(jb.mul(0.52).mul(far.mul(0.6).oneMinus()))); c = mix(c, mix(c.mul(mix(0.75, 1.15, hash(w.div(vec2(0.29, 0.085)).floor()))), vec3(0.62, 0.57, 0.5).mul(d.mul(1.2)), bj), br);
      if (!trim) { const ud = w.mul(1 / 3), broken = (smoothstep(0.02, 0.06, blot.b.add(splash.mul(0.16)).add(blot.a.mul(0.05)).add(wear.mul(0.34)).sub(0.9)) as N).mul(step(0.1, wear)) as N; c = mix(c, tx(t.damaged.d, ud).rgb.mul(1.25), broken); rgh = mix(rgh, tx(t.damaged.o, ud).g, broken); nn = mix(nn, tx(t.damaged.n, ud).xyz, broken); }
      m.colorNode = mix(c, c.mul(vec3(0.45, 0.4, 0.34)), grime); m.roughnessNode = clamp(rgh.add(0.08), 0.5, 1); m.normalNode = normalMap(nn, vec2(0.8, 0.8)); if (trim) this.capped(m); return m;
    };
    this.wall = facade(false); this.trim = facade(true); this.lowWall = this.trim;
    { const m = (this.stone = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 2.2), o = tx(t.stone.o, u); m.colorNode = tx(t.stone.d, u).rgb.mul(tint()).mul(mix(1.0, 1.55, this.n(0.2).r)); m.roughnessNode = o.g; m.normalNode = normalMap(tx(t.stone.n, u)); m.aoNode = o.r; this.capped(m); }
    { const m = (this.roof = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 2.4), o = tx(t.roof.o, u), q = this.n(1 / 17); m.colorNode = mix(tx(t.roof.d, u).rgb, vec3(dot(tx(t.roof.d, u).rgb, vec3(0.4, 0.4, 0.2)).mul(1.15)), (vertexColor() as N).a).mul(tint()).mul(mix(vec3(0.62, 0.55, 0.5), vec3(1.12, 1.02, 0.95), q.r)).mul(mix(vec3(0.78, 0.86, 0.66), vec3(1, 1, 1), smoothstep(0.3, 0.55, q.b))); m.roughnessNode = o.g; m.normalNode = normalMap(tx(t.roof.n, u), vec2(1.3, 1.3)); m.aoNode = o.r; this.capped(m); }
    { const m = (this.wood = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.4), d = tx(t.planks.d, u).rgb, l = dot(d, vec3(0.33)) as N; m.colorNode = tint().mul(mix(0.72, 1.35, l.mul(2.2))); m.roughness = 0.58; m.normalNode = normalMap(tx(t.planks.n, u), vec2(0.5, 0.5)); }
    { const m = (this.planks = new MeshStandardNodeMaterial()), u = (uv() as N).mul(1 / 1.6); m.colorNode = tx(t.planks.d, u).rgb.mul(1.25); m.roughnessNode = tx(t.planks.o, u).g; m.normalNode = normalMap(tx(t.planks.n, u)); m.colorNode = mix(m.colorNode as N, SNOW, this.season.snow(float(0.45)).mul(0.9)); }
    // ---- windows: wooden frame, glass with the sky in it, curtains, and in the evening rooms with the light on
    {
      const m = (this.glass = new MeshStandardNodeMaterial()), rnd = attribute('aux', 'float') as N, u = uv() as N, x = u.x, y = u.y, frame = tint(), kind = (vertexColor() as N).a.mul(8).floor() as N, wav = tx(this.noise as Texture, (positionWorld as N).xy.mul(0.11).add((positionWorld as N).zz.mul(0.07))) as N, is = (k: number) => (step(k - 0.5, kind) as N).mul(step(kind, k + 0.5)) as N;
      const ax = fwidth(x).clamp(0.0005, 0.2) as N, ay = fwidth(y).clamp(0.0005, 0.2) as N, vb = (at: N | number, w: number): N => smoothstep(float(w).add(ax), float(w).sub(ax), abs(x.sub(at))) as N, hb = (at: N | number, w: number): N => smoothstep(float(w).add(ay), float(w).sub(ay), abs(y.sub(at))) as N, rep = (v: N, n: number, w: number, a: N): N => smoothstep(float(w).add(a.mul(n)), float(w).sub(a.mul(n)), v.mul(n).fract().sub(0.5).abs().mul(-1).add(0.5)) as N;
      const edge = max(max(vb(0, 0.075), vb(1, 0.075)), max(hb(0, 0.055), hb(1, 0.055))) as N, mid = vb(0.5, 0.05) as N, k1 = max(max(mid, hb(0.66, 0.026)), max(hb(0.33, 0.012), hb(0.84, 0.012))) as N, k2 = max(mid, hb(0.7, 0.03)) as N, k3 = max(max(mid.mul(step(y, 0.68)), hb(0.68, 0.028)), rep(x, 6, 0.055, ax).mul(step(0.68, y))) as N, k5 = max(mid, max(rep(x, 4, 0.05, ax), rep(y, 5, 0.05, ay))) as N;
      const dl = x.mul(5) as N, dm = y.mul(7.5) as N, k4 = max(rep(dl.add(dm).mul(0.5), 1, 0.05, ax.mul(5)), rep(dl.sub(dm).mul(0.5).add(9), 1, 0.05, ax.mul(5))) as N;
      const wood = clamp(max(edge.mul(step(0.5, kind)), k1.mul(is(1)).add(k2.mul(is(2))).add(k3.mul(is(3))).add(k5.mul(is(5)))), 0, 1) as N, lead = k4.mul(is(4)).mul(0.85) as N;
      const r2 = rnd.mul(7.13).fract() as N, r3 = rnd.mul(23.7).fract() as N, open = mix(0.16, 0.46, r2) as N, curtain = (smoothstep(open, open.add(0.03), abs(x.sub(0.5))) as N).mul(step(0.22, r3)) as N, folds = (fract(x.mul(9)).sub(0.5).abs() as N).mul(0.4).add(0.75) as N, valance = (smoothstep(0.8, 0.83, y.add(x.mul(28).sin().mul(0.012))) as N).mul(step(0.6, r3)) as N, cloth = mix(vec3(0.72, 0.68, 0.6), mix(vec3(0.5, 0.2, 0.16), vec3(0.3, 0.4, 0.46), step(0.5, r2)), step(0.86, r3)) as N;
      const veil = clamp(curtain.add(valance), 0, 1) as N, room = mix(vec3(0.05, 0.052, 0.055).mul(y.mul(0.8).add(0.6)), cloth.mul(folds).mul(0.4), veil) as N, shade = (smoothstep(0.0, 0.16, y.oneMinus()) as N).mul(smoothstep(0.0, 0.1, x).mul(0.4).add(0.6)).mul(0.6).add(0.4) as N;
      m.colorNode = mix(room, frame, wood).mul(shade).mul(lead.oneMinus()); m.roughnessNode = mix(float(0.07), float(0.6), max(wood, lead)); m.metalnessNode = mix(float(0.22), float(0), wood);
      m.normalNode = normalMap(vec3(wav.r.sub(0.5).mul(0.05).add(0.5), wav.g.sub(0.5).mul(0.05).add(0.5), 1)); const on = step(rnd, mix(0.05, 0.62, uDusk)) as N, warm = mix(vec3(1, 0.6, 0.25), vec3(1, 0.74, 0.42), r2) as N;
      m.emissiveNode = warm.mul(on).mul(mix(0.6, 1.5, uDusk)).mul(mix(float(1.1), cloth.mul(0.9), veil)).mul(mix(0.55, 1.1, y)).mul(max(wood, lead).oneMinus());
    }
    // ---- painted things: shop names, displays, doors, signs, stucco, railings, flowers. Pattern value: 0 matt, 0.5 behind glass and lit, 1 fairy lights
    { const m = (this.art = new MeshStandardNodeMaterial()), s = tx(atlas, uv() as N), k = (vertexColor() as N).a as N, lod = fwidth((uv() as N).x.mul(ATLAS_W * atlasK)).max(1).log2() as N, show = (step(0.3, k) as N).mul(step(k, 0.7)) as N, glow = step(0.7, k) as N; m.colorNode = vec4(s.rgb.mul(tint()), 1); m.opacityNode = s.a.mul(lod.mul(0.3).add(1)).clamp(0, 1); m.alphaTest = 0.45; m.roughnessNode = mix(float(0.78), float(0.12), show); m.emissiveNode = s.rgb.mul(show.mul(mix(0.22, 1.05, uDusk)).add(glow.mul(smoothstep(0.55, 0.9, s.r)).mul(mix(1.2, 3.4, uDusk)))); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
    { const m = (this.cloth = new MeshStandardNodeMaterial({ side: DoubleSide })), v = pow(clamp(dot(normalWorld as N, (cameraPosition as N).sub(P).normalize()).mul(-1), 0, 1), 1) as N; m.colorNode = tint().mul(mix(0.85, 1.05, this.n(1.3).b)); m.emissiveNode = tint().mul(v).mul(0.12); m.roughness = 0.9; }
    { const m = (this.rail = new MeshStandardNodeMaterial()); m.colorNode = mix(vec3(0.42, 0.4, 0.38), vec3(0.75, 0.74, 0.72), this.n(0.7).r); m.metalness = 1; m.roughnessNode = mix(0.16, 0.42, this.n(2.1).g); }
    { const m = (this.water = new MeshStandardNodeMaterial()), q = P.xz as N, f = Fn(() => { const a = tx(this.noise as Texture, q.mul(0.085).add(vec2(uTime.mul(0.012), uTime.mul(0.02)))), b = tx(this.noise as Texture, q.mul(0.31).sub(vec2(uTime.mul(0.03), uTime.mul(0.012)))); return vec3(a.r.sub(0.5).mul(0.32).add(b.g.sub(0.5).mul(0.24)).add(0.5), a.g.sub(0.5).mul(0.32).add(b.b.sub(0.5).mul(0.24)).add(0.5), 1); }); // its own sky colour instead of the bright surroundings: dark where you look down, pale and rippled towards the far side, sparks towards the sun
      const nr = (f as N)().sub(0.5).mul(2) as N, up = vec3(nr.x.mul(0.5), 1, nr.y.mul(0.5)).normalize() as N, eye = (cameraPosition as N).sub(positionWorld).normalize() as N, fr = dot(eye, up).clamp(0, 1).oneMinus().pow(3.2) as N, ref = eye.negate().reflect(up) as N, sun = dot(ref, vec3(0.746, 0.389, 0.543)).clamp(0, 1) as N, sky = mix(vec3(0.62, 0.52, 0.42), vec3(0.2, 0.34, 0.44), smoothstep(0.02, 0.4, ref.y)) as N;
      m.colorNode = color(0x0c1614); m.roughness = 0.9; m.emissiveNode = mix(vec3(0.022, 0.062, 0.06), sky, fr.mul(0.8).add(0.06)).add(vec3(1, 0.72, 0.42).mul(sun.pow(90).mul(2.2).add(sun.pow(9).mul(0.16)))).mul(uDusk.mul(0.7).oneMinus()); }
    void vec4; void Color;
  }
}
