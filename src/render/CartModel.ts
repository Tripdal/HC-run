import { CatmullRomCurve3, Color, CylinderGeometry, Group, Mesh, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, BoxGeometry, type BufferGeometry } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHEELS } from '../sim/Race.ts';
import { brand } from '../config/brand.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
let cache: { wire: BufferGeometry; frame: BufferGeometry; plastic: BufferGeometry; rubber: BufferGeometry; hub: BufferGeometry; fork: BufferGeometry } | null = null;

/** A supermarket trolley, extra large. Built from real wires so that it holds up in close-ups. */
function build() {
  if (cache) return cache;
  const wire: BufferGeometry[] = [], frame: BufferGeometry[] = [], plastic: BufferGeometry[] = [];
  const tube = (list: BufferGeometry[], pts: Vector3[], r: number, seg = 0, rad = 6, closed = false) => { const c = new CatmullRomCurve3(pts, closed, 'catmullrom', 0.08); list.push(new TubeGeometry(c, seg || Math.max(2, pts.length * 6), r, rad, closed)); };
  const rod = (list: BufferGeometry[], a: Vector3, b: Vector3, r: number, rad = 5) => { const l = a.distanceTo(b), g = new CylinderGeometry(r, r, l, rad, 1, true); g.translate(0, l / 2, 0); const m = new Mesh(g); m.position.copy(a); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); m.updateMatrix(); g.applyMatrix4(m.matrix); list.push(g); };
  // basket: floor at 0.58, rim at 1.04, flares outwards to the top and tapers to the front
  const y0 = 0.58, y1 = 1.04, zb = -0.68, zf = 0.7, hw = (y: number, z: number) => 0.335 + (y - y0) * 0.16 - (z - zb) * 0.022, zfr = (y: number) => zf + (y - y0) * 0.2, zba = (y: number) => zb - (y - y0) * 0.06;
  const ring = (y: number) => { const a = zba(y), b = zfr(y), c = 0.05; const w = (z: number) => hw(y, z); return [V(w(a), y, a + c), V(w(b), y, b - c), V(w(b) - c, y, b), V(-w(b) + c, y, b), V(-w(b), y, b - c), V(-w(a), y, a + c), V(-w(a) + c, y, a), V(w(a) - c, y, a)]; };
  for (const [y, r] of [[y0, 0.006], [y0 + 0.13, 0.0035], [y0 + 0.24, 0.0035], [y0 + 0.35, 0.0035], [y1, 0.0095]] as const) tube(wire, ring(y), r, 72, 6, true);
  for (let i = 0; i <= 26; i++) { const u = i / 26; for (const s of [-1, 1]) { const za = zb + 0.03 + u * (zf - zb - 0.06), zt = zba(y1) + 0.04 + u * (zfr(y1) - zba(y1) - 0.08); rod(wire, V(s * hw(y0, za), y0, za), V(s * hw(y1, zt), y1, zt), 0.0032); } }
  for (let i = 0; i <= 14; i++) { const u = (i / 14) * 2 - 1, a = 0.95; rod(wire, V(u * a * hw(y0, zf), y0, zf), V(u * a * hw(y1, zfr(y1)), y1, zfr(y1)), 0.0032); rod(wire, V(u * a * hw(y0, zb), y0, zb), V(u * a * hw(y1, zba(y1)), y1, zba(y1)), 0.0032); rod(wire, V(u * a * hw(y0, zb), y0, zb), V(u * a * hw(y0, zf), y0, zf), 0.0034); }
  for (let i = 1; i < 11; i++) { const z = zb + (i / 11) * (zf - zb); rod(wire, V(-hw(y0, z), y0 - 0.004, z), V(hw(y0, z), y0 - 0.004, z), i % 3 ? 0.0034 : 0.0055); }
  // chassis
  for (const s of [-1, 1]) { tube(frame, [V(s * 0.4, 1.13, -0.82), V(s * 0.395, 1.02, -0.79), V(s * 0.37, 0.62, -0.64), V(s * 0.36, 0.3, -0.56), V(s * 0.36, 0.255, -0.48), V(s * 0.36, 0.25, 0.1), V(s * 0.35, 0.27, 0.6), V(s * 0.31, 0.3, 0.68)], 0.0135, 40, 8); rod(frame, V(s * 0.35, 0.27, 0.42), V(s * 0.32, 0.57, 0.3), 0.011, 8); rod(frame, V(s * 0.36, 0.26, -0.2), V(s * 0.33, 0.57, -0.12), 0.011, 8); }
  for (const z of [-0.5, -0.12, 0.3, 0.6]) rod(frame, V(-0.36, 0.255, z), V(0.36, 0.255, z), 0.008, 8); for (let i = 1; i < 7; i++) rod(wire, V(-0.33 + i * 0.094, 0.262, -0.5), V(-0.33 + i * 0.094, 0.262, 0.6), 0.0036);
  rod(frame, V(-0.4, 1.13, -0.82), V(0.4, 1.13, -0.82), 0.013, 10);
  const grip = new CylinderGeometry(0.021, 0.021, 0.7, 14); grip.rotateZ(Math.PI / 2).translate(0, 1.13, -0.82); plastic.push(grip); for (const s of [-1, 1]) { const e = new BoxGeometry(0.06, 0.075, 0.075); e.translate(s * 0.385, 1.13, -0.82); plastic.push(e); const c = new SphereGeometry(0.032, 10, 8); c.scale(1.2, 1, 1.4).translate(s * hw(y1, zfr(y1)), y1, zfr(y1) - 0.02); plastic.push(c); }
  const coin = new BoxGeometry(0.1, 0.07, 0.09); coin.translate(0.2, 1.13, -0.82); plastic.push(coin); const plate = new BoxGeometry(0.34, 0.12, 0.012); plate.translate(0, 0.93, zfr(0.93) + 0.012); plastic.push(plate);
  const tyre = new TorusGeometry(0.066, 0.034, 10, 24); tyre.scale(1, 1, 0.75).rotateY(Math.PI / 2); const hubs = [new CylinderGeometry(0.055, 0.055, 0.034, 18).rotateZ(Math.PI / 2), ...[0, 1, 2, 3, 4].map((i) => { const b = new BoxGeometry(0.038, 0.014, 0.05); b.translate(0, 0, 0.03).rotateX((i * Math.PI * 2) / 5); return b; })];
  const fk = [-1, 1].map((s) => { const b = new BoxGeometry(0.007, 0.15, 0.042); b.translate(s * 0.036, 0.06, 0); return b; }); const cap = new BoxGeometry(0.08, 0.012, 0.055); cap.translate(0, 0.135, 0); const pin = new CylinderGeometry(0.014, 0.014, 0.07, 10); pin.translate(0, 0.17, 0);
  const M = (l: BufferGeometry[]) => mergeGeometries(l.map((g) => { const k = g.index ? g.toNonIndexed() : g; k.deleteAttribute('uv'); return k; }))!;
  return (cache = { wire: M(wire), frame: M(frame), plastic: M(plastic), rubber: M([tyre]), hub: M(hubs), fork: M([...fk, cap, pin]) });
}
export const cartMaterials = () => ({
  chrome: new MeshStandardNodeMaterial({ color: 0xd4d6d8, metalness: 1, roughness: 0.2 }), steel: new MeshStandardNodeMaterial({ color: 0xaab0b5, metalness: 1, roughness: 0.32 }),
  plastic: new MeshStandardNodeMaterial({ color: new Color(brand.accentHex), roughness: 0.38 }), rubber: new MeshStandardNodeMaterial({ color: 0x1b1b1c, roughness: 0.85 }),
});
let shared: ReturnType<typeof cartMaterials> | null = null;

export class CartModel extends Group {
  wheels: Group[] = []; private spin = 0; private yaw = [0, 0, 0, 0];
  constructor() {
    super(); const g = build(), m = (shared ??= cartMaterials()); const add = (geo: BufferGeometry, mat: MeshStandardNodeMaterial, to: Group = this) => { const k = new Mesh(geo, mat); k.castShadow = k.receiveShadow = true; to.add(k); return k; };
    add(g.wire, m.chrome); add(g.frame, m.steel); add(g.plastic, m.plastic);
    for (const w of WHEELS) { const c = new Group(), s = new Group(); c.position.copy(w); add(g.fork, m.steel, c); add(g.rubber, m.rubber, s); add(g.hub, m.steel, s); c.add(s); this.add(c); this.wheels.push(c); }
  }
  /** wheelY: wheel centre relative to its mount. */
  animate(dt: number, speed: number, steer: number, wheelY: number[] | null, time: number) {
    this.spin += (speed * dt) / 0.1; this.wheels.forEach((w, i) => { const front = i < 2; w.position.y += ((wheelY ? WHEELS[i].y + wheelY[i] : 0.175) - w.position.y) * Math.min(1, dt * 30); const flutter = Math.sin(time * 31 + i * 2) * 0.05 * Math.min(1, speed / 8); this.yaw[i] += ((front ? -steer * 0.5 : steer * 0.16) + flutter - this.yaw[i]) * Math.min(1, dt * 14); w.rotation.y = this.yaw[i]; w.children[w.children.length - 1].rotation.x = this.spin * (1 + i * 0.013); });
  }
}
