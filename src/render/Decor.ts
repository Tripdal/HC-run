import { BoxGeometry, BufferAttribute, CanvasTexture, Color, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three/webgpu';
import { attribute, instanceColor, materialColor, mix, positionLocal, sin, smoothstep, texture, uv, vec3, vec4 } from 'three/tsl';
import type { Assets } from './assets.ts';
import type { World } from './World.ts';
import { uTime } from './materials.ts';
import { uDusk } from './season.ts';
import { monthAt, YEAR } from '../config/year.ts';
import { OBSTACLES, RAMPS, SHORTCUT, TRAM } from '../config/track.ts';
import { getLang, texts } from '../config/texts.ts';
import { rng } from '../sim/rng.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), UP = V(0, 1, 0), hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
/** model, distance of its middle from the wall, scale; `tree` = photoscanned tree in the colours of the season */
type Thing = [model: string, gap: number, scale?: number, up?: number];
/** What stands along the pavements in each month, in turn. */
const STREET: Thing[][] = [
  [['snowman', 0.6], ['champagne', 0.5], ['spruce', 0.7, 0.72], ['skis', 0.35], ['snowman', 0.55, 0.8], ['sled', 0.6, 1.3], ['spruce', 0.6, 0.55]],
  [['hearts', 0.6], ['roses', 0.55, 1.25], ['teddy', 0.65, 1.5], ['hearts', 0.6, 0.9], ['roses', 0.5], ['snowman', 0.55, 0.7]],
  [['daffodils', 0.45, 1.15], ['can', 0.5, 1.3], ['tulips', 0.45], ['barrow', 0.75], ['daffodils', 0.45], ['tree', 0.5, 5.4]],
  [['bunny', 0.7], ['egg', 0.55, 1.3], ['tree', 0.5, 5.6], ['tulips', 0.45, 1.15], ['lamb', 0.6, 1.1], ['egg', 0.5, 1], ['daffodils', 0.45], ['tree', 0.5, 6]],
  [['tree', 0.5, 6.2], ['gnome', 0.5], ['gerbera', 0.45, 1.2], ['tree', 0.5, 5.6], ['barrow', 0.75], ['tulips', 0.45, 1.1], ['gnome', 0.5, 0.8]],
  [['balloons', 0.6], ['sunflower', 0.5], ['gerbera', 0.45, 1.15], ['balloons', 0.55, 0.85], ['flamingo', 0.55, 0.9]],
  [['palm', 0.55], ['lounger', 0.7], ['flamingo', 0.5], ['buoy', 0.3], ['surfboard', 0.32, 1.15], ['palm', 0.5, 0.85], ['suitcase', 0.45, 1.2]],
  [['tent', 1.05, 0.8], ['sunflower', 0.5], ['melon', 0.45, 1.5], ['hay', 0.65], ['sunflower', 0.45, 1.15], ['cooler', 0.5]],
  [['pencil', 0.5], ['globe', 0.6], ['books', 0.55, 1.15], ['chalkboard', 0.6], ['backpack', 0.5, 1.2], ['pencil', 0.5, 0.85]],
  [['scarecrow', 0.6], ['pumpkin', 0.55, 1.25], ['tree', 0.5, 6.2], ['jack', 0.5, 1.3], ['ghost', 0.5], ['hay', 0.65], ['pumpkin', 0.5, 0.9], ['tree', 0.5, 5.6]],
  [['carton', 0.5, 1.25], ['bag', 0.45, 1.3], ['tree', 0.5, 6], ['carton', 0.5], ['tv', 0.4], ['bag', 0.4], ['jack', 0.45]],
  [['xtree', 0.9, 0.6], ['nutcracker', 0.45], ['candycane', 0.4], ['santa', 0.6], ['presents', 0.6, 1.3], ['reindeer', 0.65], ['spruce', 0.6, 0.62], ['candycane', 0.4]],
];
export const BULBS = [0xff3a2a, 0xffc23a, 0x36d35a, 0x3a7bff, 0xff7ad0, 0xfff0c8];

/** Everything that tells which month it is: gates with the name of the month, pavement decoration, lights and the Christmas market. */
export class Decor {
  private w: World; private banners: { i: number; cv: HTMLCanvasElement; t: CanvasTexture }[] = []; /** places already taken: metre, side, half length */ taken: [number, number, number][] = [];
  /** trees along the street: position, height, colour variant */ trees: { p: Vector3; h: number }[] = [];
  constructor(w: World) { this.w = w; }

  // ------------------------------------------------------------ gates
  gates() {
    const t = this.w.track, wood = new MeshStandardNodeMaterial({ roughness: 0.5 }), box = new BoxGeometry(1, 1, 1), ms: [Matrix4, number][] = []; wood.colorNode = instanceColor as N;
    [...YEAR, null].forEach((y, i) => {
      const m = y ?? YEAR[11], s = !y ? t.finish + 0.2 : i ? m.s + 1 : 46, at = t.main.at(s), side = y ? t.main.at(s).hw - 0.35 : 8.4, q = new Quaternion().setFromAxisAngle(UP, at.h), base = t.point(s, 0), put = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number) => ms.push([new Matrix4().compose(V(x, y, z).applyQuaternion(q).add(base), q, V(sx, sy, sz)), c]);
      const y0 = Math.min(t.point(s, side).y, t.point(s, -side).y) - base.y - 0.2, W = Math.min(side * 2 - 0.5, 12.6), H = W / 8, top = 4.75 + H;
      if (y) for (const sd of [1, -1]) { for (let k = 0; k < 7; k++) { const h = (top + 0.35 - y0) / 7; put(sd * side, y0 + h * (k + 0.5), 0, 0.24, h, 0.24, m.cols[k % 2 ? 1 : 2]); } put(sd * side, top + 0.5, 0, 0.4, 0.3, 0.4, m.cols[0] === 0x17181a ? m.cols[1] : m.cols[0]); }
      put(0, top + 0.16, 0, side * 2, 0.13, 0.13, 0x3a332c); put(0, 4.62, 0, side * 2, 0.07, 0.07, 0x3a332c);
      const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 192; const tx = new CanvasTexture(cv); tx.colorSpace = SRGBColorSpace; tx.anisotropy = 8; const bm = new MeshStandardNodeMaterial({ roughness: 0.85, side: DoubleSide }), c = texture(tx) as N; bm.colorNode = c; bm.emissiveNode = c.rgb.mul(mix(0.1, 0.55, uDusk));
      for (const f of [0, Math.PI]) { const p = new Mesh(new PlaneGeometry(W, H), bm); p.position.copy(V(0, 4.7 + H / 2, f ? -0.05 : 0.05).applyQuaternion(q).add(base)); p.quaternion.copy(q).multiply(new Quaternion().setFromAxisAngle(UP, f)); p.castShadow = !f; this.w.near.add(p); }
      this.banners.push({ i, cv, t: tx }); for (const sd of [1, -1]) this.taken.push([s, sd, 1]);
    });
    const im = new InstancedMesh(box, wood, ms.length); ms.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, new Color(c)); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.w.near.add(im); this.relang(); void document.fonts?.load("italic 800 100px 'Barlow Condensed'").then(() => this.relang());
  }
  /** Draws the banners again, for example after a change of language. */
  relang() {
    for (const b of this.banners) { const m = YEAR[b.i] ?? { ...YEAR[11], cols: [0xe11931, 0xffffff, 0xffdf43], name: texts.finish, motto: texts.tagline }, g = b.cv.getContext('2d')!, W = b.cv.width, H = b.cv.height, l = getLang(), light = (c: number) => ((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.6 + (c & 255) * 0.1) > 150, ink = light(m.cols[0]) ? '#1b1917' : '#ffffff';
      g.fillStyle = hex(m.cols[0]); g.fillRect(0, 0, W, H); for (let k = 0; k < 5; k++) for (const e of [0, 1]) { g.fillStyle = hex(m.cols[k % 2 ? 1 : 2]); const x = e ? W - k * 26 : k * 26, d = e ? -1 : 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + d * 26, 0); g.lineTo(x + d * 66, H); g.lineTo(x + d * 40, H); g.fill(); }
      g.textBaseline = 'middle'; g.fillStyle = ink; g.font = "italic 800 178px 'Barlow Condensed', 'Arial Narrow', sans-serif"; const a = m.name[l].toLocaleUpperCase(l), wa = g.measureText(a).width; g.font = "italic 800 86px 'Barlow Condensed', 'Arial Narrow', sans-serif"; const wb = g.measureText(m.motto[l]).width, k = Math.min(1, (W - 420) / (wa + 46 + wb)), x = (W - (wa + 46 + wb) * k) / 2;
      g.save(); g.translate(x, H / 2 + 8); g.scale(k, k); g.fillText(m.motto[l], wa + 46, 6); g.font = "italic 800 178px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.fillText(a, 0, 0); g.restore(); b.t.needsUpdate = true; }
  }

  // ------------------------------------------------------------ pavements
  /** Chooses the places first, so that people and trees can keep clear of them. */
  plan(): Map<string, { s: number; m: Matrix4 }[]> {
    const w = this.w, t = w.track, r = rng(512), out = new Map<string, { s: number; m: Matrix4 }[]>(), add = (n: string, s: number, m: Matrix4) => (out.get(n) ?? out.set(n, []).get(n)!).push({ s, m }), step = w.q.name === 'dev' ? 11 : w.q.name === 'light' ? 8 : 5.6;
    const busy = (s: number, sd: number, l: number) => this.taken.some((q) => q[1] === sd && Math.abs(q[0] - s) < q[2] + l) || OBSTACLES.some((o) => Math.sign(o.d) === sd && Math.abs(o.d) > t.main.at(o.s).hw - 3.4 && Math.abs(o.s - s) < 1.6 + l) || Math.abs(((s - 14) % 23) - (sd > 0 ? 0 : 0)) < 0.9 || RAMPS.some((q) => s > q.s - 1 && s < q.s + q.len + 1 && Math.abs(q.d) + q.w / 2 > t.main.at(s).hw - 2.5);
    const n = [0, 0]; for (const sd of [1, -1]) for (let s = 24 + (sd > 0 ? 0 : step / 2); s < 1132; s += step * (0.8 + r() * 0.4)) {
      const k = monthAt(s), z = t.main.at(s), list = STREET[k]; if (s > SHORTCUT.from - 8 && s < SHORTCUT.to + 6 && w.nearCut(s, sd)) continue; const j = sd > 0 ? 0 : 1, th = list[(n[j]++ + j * 3) % list.length], [name, gap, sc = 1] = th; if (busy(s, sd, 0.7 * (name === 'tree' ? 1 : sc))) continue;
      const d = sd * (z.hw - gap - (z.zone === 'castle' ? 0.8 : 0)), face = (sd > 0 ? -Math.PI / 2 - 0.55 : Math.PI / 2 + 0.55) + (r() - 0.5) * 0.5; this.taken.push([s, sd, name === 'tree' ? 0.5 : 0.8 * sc]);
      if (name === 'tree') { this.trees.push({ p: t.point(s, d), h: sc + r() * 0.6 }); continue; }
      const m = w.at(s, d, name === 'barrow' || name === 'lounger' ? face + 1.1 : face, sc); const lie = ({ buoy: 0.42, surfboard: 0.86 } as Record<string, number>)[name]; if (lie) m.copy(w.at(s, d, sd > 0 ? -Math.PI / 2 : Math.PI / 2, sc)).multiply(new Matrix4().makeRotationX(-1.42).setPosition(0, lie, 0)); add(name, s, m); if (name === 'melon') for (const [a, b, c] of [[0.5, 0.1, 0], [0.25, 0.42, 0], [0.26, 0.18, 0.44]]) add('melon', s, w.at(s + a, d - sd * b, r() * 6, sc, c)); if (name === 'carton' && sc > 1) add('carton', s, w.at(s, d, face + 0.4, 0.85, 0.72)); if (name === 'pumpkin' && sc > 1) add('jack', s, w.at(s + 0.95, d, face, 0.9));
    }
    // Christmas market on the square, behind the crowd
    const e = t.finish, sq = (name: string, s: number, d: number, rot: number, sc = 1, up = 0) => add(name, s, w.at(s, d, rot, sc, up)), L = -Math.PI / 2, R = Math.PI / 2;
    for (const sd of [1, -1]) { for (let s = 1156, i = 0; s < e + 34; s += 7.4, i++) sq('stall', s, sd * 15.2, sd > 0 ? L : R); for (let s = 1152.4, i = 0; s < e + 34; s += 7.4, i++) sq(['xtree', 'spruce', 'nutcracker', 'spruce'][i % 4], s, sd * (13.6 + (i % 2)), sd > 0 ? L - 0.4 : R + 0.4, [0.62, 0.8, 1.1, 0.7][i % 4]); }
    sq('ginger', 1149, 13, L - 0.5, 1.5); sq('ginger', 1149, -13, R + 0.5, 1.5); sq('sleigh', e + 30, 6.4, Math.PI + 0.5, 1.35); sq('reindeer', e + 26.6, 8.2, Math.PI + 0.5, 1); sq('reindeer', e + 26.2, 6.9, Math.PI + 0.5, 1); sq('santa', e + 30.4, 4.3, Math.PI, 1.1); sq('presents', e + 22, -4.4, 2.6, 1.6); sq('presents', e + 23.4, -5.8, 2.1, 1.2); sq('snowman', e + 25, -7.6, 2.5, 1.15); sq('carousel', e + 4, 21.5, L, 1);
    for (const x of [-4.6, 4.6]) { sq('candycane', e - 2, x * 2.02, Math.PI, 1.6); sq('nutcracker', e + 17, x, Math.PI, 1); }
    return out;
  }
  async build(a: Assets, plan: Map<string, { s: number; m: Matrix4 }[]>) {
    const w = this.w; await Promise.all([...plan].map(async ([n, list]) => w.spread(await a.model(n), list)));
    const big = await a.model('xtree'), e = w.track.finish + 44, p = w.track.point(e, 0), g = new Group(); for (const q of big) { const mat = (q.material as N).clone() as N, c = (q.material as N).colorNode ?? materialColor, l = c.r.add(c.g).add(c.b) as N; /* the brown baubles become red ones */ mat.colorNode = vec4((mix as N)(c.rgb, vec3(0.62, 0.02, 0.03).mul(l.mul(2.2).add(0.25)), smoothstep(1.05, 1.3, c.r.div(c.g.add(0.002))).mul(smoothstep(0.75, 0.9, positionLocal.y)).mul(smoothstep(0.9, 0.5, c.b.div(c.r.add(0.002))))), 1); const m = new Mesh(q.geometry, mat); m.castShadow = m.receiveShadow = true; g.add(m); } g.scale.setScalar(2.9); g.position.copy(p); w.near.add(g); this.lights(p);
  }
  // ------------------------------------------------------------ Christmas lights
  private lights(tree: Vector3) {
    const t = this.w.track, pts: Vector3[] = [], cols: number[] = [], add = (p: Vector3, c: number) => { pts.push(p); cols.push(c); }, dev = this.w.q.name === 'dev' ? 2 : this.w.q.name === 'light' ? 1.5 : 1;
    const wire = (a: Vector3, b: Vector3, sag: number, gap: number, warm = false) => { const n = Math.round(a.distanceTo(b) / (gap * dev)); for (let i = 1; i < n; i++) { const u = i / n, p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * sag; add(p, warm ? 5 : (i + pts.length) % 5); } };
    for (let s = 1104, k = 0; s < 1136; s += 6, k++) wire(t.point(s, t.main.at(s).hw, 6.4), t.point(s + 3, -t.main.at(s + 3).hw, 6.4), 0.9, 0.5, k % 2 > 0);
    for (let s = 40, k = 0; s < 112; s += 18, k++) wire(t.point(s + 8, Math.min(8, t.main.at(s).hw), 6.2), t.point(s + 10, -Math.min(8, t.main.at(s).hw), 6.2), 0.9, 0.6, k % 2 > 0);
    for (const sd of [1, -1]) for (let s = 1152; s < t.finish + 30; s += 7.4) { wire(t.point(s, sd * 13.4, 3.4), t.point(s + 7.4, sd * 13.4, 3.4), 0.5, 0.45); }
    const top = tree.clone().add(V(0, 14.2, 0)); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, q = tree.clone().add(V(Math.sin(a) * 17, 5.2, Math.cos(a) * 17)); wire(top.clone().add(V(0, -0.6, 0)), q, 1.6, 0.62, k % 2 > 0); }
    for (let i = 0; i < 320 / dev; i++) { const u = i / (320 / dev), a = u * 6.283 * 11, rr = 4.7 * (1 - u) * 0.98 + 0.15; add(tree.clone().add(V(Math.sin(a) * rr, 2 + u * 11.4, Math.cos(a) * rr)), i % 6); }
    const g = new IcosahedronGeometry(0.062, 1), ph = new Float32Array(pts.length).map((_, i) => i * 2.4); g.setAttribute('ph', new InstancedBufferAttribute(ph, 1)); void BufferAttribute; const m = new MeshBasicNodeMaterial(); m.colorNode = vec4((instanceColor as N).rgb.mul(mix(1.1, 4.2, uDusk)).mul((sin((uTime as N).mul(2.2).add(attribute('ph', 'float') as N)) as N).mul(0.35).add(0.8)), 1);
    const im = new InstancedMesh(g, m, pts.length), o = new Matrix4(); pts.forEach((p, i) => { im.setMatrixAt(i, o.makeTranslation(p.x, p.y, p.z)); im.setColorAt(i, new Color(BULBS[cols[i]])); }); im.frustumCulled = false; this.w.near.add(im); this.w.glow([top.clone().add(V(0, 0.2, 0))], 3.4, 0xffd98a, 3); this.w.glow([0, 1, 2, 3, 4, 5].flatMap((k) => [1, -1].map((sd) => t.point(1156 + k * 14.8, sd * 14.4, 2.3))), 3.2, 0xffa04a, 0.7); void uv; void TRAM;
  }
}
