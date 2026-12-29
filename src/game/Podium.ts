import { BoxGeometry, Color, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, CanvasTexture, SRGBColorSpace, Vector3 } from 'three/webgpu';
import type { Material } from 'three/webgpu';
import { dot, materialColor, max, normalWorld, vec3, vertexColor } from 'three/tsl';
import type { Track } from '../sim/Track.ts';
import { AvatarRig } from '../render/AvatarRig.ts';
import { brand } from '../config/brand.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Winners' podium in front of the church. */
export class Podium {
  root = new Group(); center: Vector3; h: number; private rigs: { rig: AvatarRig; place: number; seed: number }[] = [];
  constructor(track: Track, parent: Group) {
    const s = track.finish + 19; this.h = track.main.at(s).h; this.center = track.point(s, 0); this.root.position.copy(this.center); this.root.rotation.y = this.h + Math.PI; parent.add(this.root); this.root.visible = false; const side = new MeshStandardNodeMaterial({ color: 0xf3ead8, roughness: 0.55 }), top = new MeshStandardNodeMaterial({ color: new Color(brand.accentHex), roughness: 0.5 });
    for (const [x, h, n] of [[0, 0.95, 1], [1.22, 0.62, 2], [-1.22, 0.4, 3]] as const) { const b = new Mesh(new BoxGeometry(1.2, h, 1.1), side); b.position.set(x, h / 2, 0); const c = new Mesh(new BoxGeometry(1.24, 0.05, 1.14), top); c.position.set(x, h + 0.01, 0); for (const m of [b, c]) { m.castShadow = m.receiveShadow = true; this.root.add(m); } const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d')!; g.fillStyle = brand.accentDark; g.font = "italic 800 118px 'Barlow Condensed', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 60, 70); const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; const m = new MeshStandardNodeMaterial({ map: t, transparent: true, roughness: 0.6 }), p = new Mesh(new PlaneGeometry(Math.min(0.5, h * 0.8), Math.min(0.5, h * 0.8)), m); p.position.set(x, h * 0.48, 0.556); this.root.add(p); }
  }
  private made = new Map<Material, Material>();
  /** Copy of a material with a warm stage light from the front, because the finish is at dusk. A real lamp would make every other material in the town slower. */
  private lit(m: Material): Material {
    let o = this.made.get(m) as N; if (o) return o; o = m.clone(); this.made.set(m, o); const f = this.h + Math.PI, key = max(dot(normalWorld, vec3(Math.sin(f + 0.5) * 0.8, 0.6, Math.cos(f + 0.5) * 0.8)), 0).mul(0.42) as N;
    const own = (m as N).emissiveNode; let base = vec3(((m as N).colorNode ?? materialColor).rgb) as N; if (m.vertexColors) base = base.mul(vertexColor().rgb); const col = base.mul(vec3(1, 0.86, 0.7)).mul(key) as N; o.emissiveNode = own ? own.add(col) : col; return o;
  }
  /** place 0 = standing next to the podium. */
  fill(list: { src: Group; place: number }[]) { this.clear(); for (const q of list) { const rig = new AvatarRig(q.src); rig.root.traverse((o) => { const m = o as Mesh; if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((k) => this.lit(k)) : this.lit(m.material); }); const [x, y, z] = [[0.62, 0, 1.75], [0, 0.98, 0], [1.22, 0.65, 0], [-1.22, 0.43, 0]][q.place]; rig.root.position.set(x, y, z); this.root.add(rig.root); this.rigs.push({ rig, place: q.place, seed: q.place * 1.7 }); } this.root.visible = true; }
  clear() { for (const r of this.rigs) r.rig.root.removeFromParent(); this.rigs = []; this.root.visible = false; }
  update(dt: number, time: number) { if (this.root.visible) for (const r of this.rigs) { // the winner jumps, second place pumps a fist and claps, third waves, the rest applaud now and then
      const t = time + r.seed, part = Math.floor(t / 5) % 2, wave = Math.sin((t * Math.PI) / 2.5) ** 2, k = r.place === 1 ? 1 : Math.min(1, wave * 2.2) * (r.place || part ? 1 : 0); r.rig.stand({ run: 0, phase: 0, reach: 0, cheer: k, mood: r.place === 1 ? 0 : r.place === 2 ? 1 + part : r.place === 3 ? 3 - part : 2, time: t }, dt); } }
}
