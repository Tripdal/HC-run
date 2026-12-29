import { AdditiveBlending, Color, Group, type Material, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, type MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { cameraPosition, clamp, dot, float, normalWorld, positionWorld, uniform, vec4, color, mix } from 'three/tsl';
import { ITEMS, type ItemId } from '../config/items.ts';
import { towerPoses, type Pose } from '../sim/Tower.ts';
import { SEAT } from '../sim/Race.ts';
import { ANIM } from '../sim/events.ts';
import type { Frame } from '../sim/Recording.ts';
import type { Part } from './assets.ts';
import { AvatarRig } from './AvatarRig.ts';
import { CartModel } from './CartModel.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
export interface ItemModels { get(id: ItemId): Part[] | undefined }

/** Cart, player, tower and flying goods. The live game, ghosts and replays all use this one class. */
export class CartView {
  root = new Group(); cart = new CartModel(); rig: AvatarRig | null = null; loose = new Group(); items: Group[] = []; private itemIds: ItemId[] = []; private poses: Pose[] = []; private flying = new Map<number, Group>(); private models: ItemModels;
  ghost: { fade: ReturnType<typeof uniform>; tint: Color } | null; private ghostMats = new Map<Material, Material>(); private lastPos = new Vector3(); private panic = 0; wheelY: number[] | null = null; drop: number[] | null = null; time = 0;
  constructor(models: ItemModels, ghostTint?: number) { this.models = models; this.ghost = ghostTint === undefined ? null : { fade: uniform(0.5), tint: new Color(ghostTint) }; this.root.add(this.cart); if (this.ghost) this.ghostify(this.cart); }
  addTo(parent: Object3D) { parent.add(this.root, this.loose); return this; }
  dispose() { this.root.removeFromParent(); this.loose.removeFromParent(); }
  setAvatar(src: Group, pan?: Part[]) {
    if (this.rig) this.rig.root.removeFromParent(); this.rig = new AvatarRig(src); this.cart.add(this.rig.root);
    if (pan) { const g = new Group(); for (const p of pan) { const m = new Mesh(p.geometry, p.material); m.castShadow = true; g.add(m); } const o = new Object3D(); g.position.set(0, -0.074, 0.205); g.scale.setScalar(1.18); o.add(g); this.rig.hold(o); }
    if (this.ghost) this.ghostify(this.rig.root);
  }
  /** Replaces materials with a see-through, softly glowing version. */
  private ghostify(o: Object3D) { const gh = this.ghost!; o.traverse((x) => { const m = x as Mesh; if (!m.isMesh) return; m.castShadow = false; m.receiveShadow = false; const src = m.material as MeshStandardMaterial; let g = this.ghostMats.get(src); if (!g) { const n = new MeshStandardNodeMaterial(); n.map = src.map ?? null; n.color.copy(src.color ?? new Color(1, 1, 1)).lerp(gh.tint, 0.3); n.roughness = 0.7; n.metalness = 0; const v = (cameraPosition as N).sub(positionWorld).normalize(), rim = (float(1) as N).sub(clamp(dot(normalWorld as N, v), 0, 1)).pow(2.2); n.transparent = true; n.depthWrite = true; n.opacityNode = (gh.fade as N).mul(mix(0.75, 1.5, rim)).clamp(0, 1); n.emissiveNode = (color(gh.tint) as N).mul(rim.mul(0.9).add(0.05)); g = n; this.ghostMats.set(src, g); } m.material = g; m.renderOrder = 5; }); }
  private make(id: ItemId): Group { const g = new Group(), parts = this.models.get(id); if (parts) for (const p of parts) { const m = new Mesh(p.geometry, p.material); m.castShadow = m.receiveShadow = true; m.position.y = -ITEMS[id].size[1] / 2; m.rotation.y = Math.PI; g.add(m); } if (this.ghost) this.ghostify(g); return g; }

  apply(f: Frame, dt: number) {
    this.time += dt; const r = this.root; r.position.copy(f.p); r.quaternion.copy(f.q); r.updateMatrixWorld(true);
    this.cart.animate(dt, f.speed, f.steer, this.wheelY, this.time);
    // tower
    if (f.items.length !== this.items.length || f.items.some((q, i) => q !== this.itemIds[i])) { let k = 0; while (k < f.items.length && k < this.items.length && f.items[k] === this.itemIds[k]) k++; for (const g of this.items.splice(k)) g.removeFromParent(); for (let i = k; i < f.items.length; i++) { const g = this.make(f.items[i]); this.cart.add(g); this.items.push(g); } this.itemIds = [...f.items]; }
    towerPoses(f.items, f.lean, this.drop, this.poses); this.poses.forEach((p, i) => { this.items[i].position.copy(p.p); this.items[i].quaternion.copy(p.q); });
    // goods in the air and on the road
    const seen = new Set<number>(); for (const l of f.loose) { seen.add(l.id); let g = this.flying.get(l.id); if (!g) { g = this.make(l.item); this.loose.add(g); this.flying.set(l.id, g); } g.position.copy(l.p); g.quaternion.copy(l.q); } for (const [id, g] of this.flying) if (!seen.has(id)) { g.removeFromParent(); this.flying.delete(id); }
    if (this.rig) { const st = Math.min(1, f.lean.reduce((a, v, i) => a + (i % 2 ? 0 : Math.abs(v)), 0) * 3); this.panic += ((f.anim === ANIM.panic ? 1 : 0) - this.panic) * Math.min(1, dt * 6); if (f.doll.length) this.rig.ragdoll(f.doll, this.cart, dt); else this.rig.sit(this.cart, { anim: f.anim, steer: f.steer, panic: this.panic, speed: f.speed, lean: (f.lean[0] ?? 0) * 0.6, time: this.time, items: f.items.length, ...this.forces(f, dt) }, dt, SEAT); void st; }
    this.lastPos.copy(f.p);
  }
  private was = { v: 0, h: 0, vy: 0, quiet: 0.6 }; private felt = { acc: 0, lat: 0, jolt: 0 };
  /** What the driver feels, from the movement of the cart alone, so ghosts and replays move like the live race. */
  private forces(f: Frame, dt: number) {
    const w = this.was, o = this.felt, h = 2 * Math.atan2(f.q.y, f.q.w), jump = f.p.distanceToSquared(this.lastPos) > 9; if (dt < 1e-4) return o; let dh = h - w.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const vy = (f.p.y - this.lastPos.y) / dt, lim = (x: number, m: number) => Math.max(-m, Math.min(m, x)), k = Math.min(1, dt * 22);
    if (jump) w.quiet = 0.3; w.quiet -= dt; if (w.quiet > 0) { // the cart was just put on the ground
      o.acc = o.lat = o.jolt = 0; w.vy = 0; } else { const smooth = w.vy + (vy - w.vy) * Math.min(1, dt * 30); o.acc += (lim((f.speed - w.v) / dt, 16) - o.acc) * k; o.lat += (lim((dh / dt) * f.speed, 14) - o.lat) * k; o.jolt += (lim((smooth - w.vy) / dt, 45) - o.jolt) * Math.min(1, dt * 40); w.vy = smooth; } w.v = f.speed; w.h = h; return o;
  }
}
void Quaternion; void MeshBasicNodeMaterial; void AdditiveBlending; void vec4;
