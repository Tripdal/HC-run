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
    if (pan) { const g = new Group(); for (const p of pan) { const m = new Mesh(p.geometry, p.material); m.castShadow = true; g.add(m); } const o = new Object3D(); g.rotation.set(0, 0, Math.PI / 2); g.position.set(0.02, 0, 0.26); g.rotation.order = 'YXZ'; g.rotation.y = Math.PI; o.add(g); this.rig.hold(o); }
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
    if (this.rig) { const st = Math.min(1, f.lean.reduce((a, v, i) => a + (i % 2 ? 0 : Math.abs(v)), 0) * 3); this.panic += ((f.anim === ANIM.panic ? 1 : 0) - this.panic) * Math.min(1, dt * 6); if (f.doll.length) this.rig.ragdoll(f.doll, this.cart, dt); else this.rig.sit(this.cart, { anim: f.anim, steer: f.steer, brake: 0, panic: this.panic, speed: f.speed, lean: (f.lean[0] ?? 0) * 0.6, time: this.time, pitch: 0, items: f.items.length }, dt, SEAT); void st; }
    this.lastPos.copy(f.p);
  }
}
void Quaternion; void MeshBasicNodeMaterial; void AdditiveBlending; void vec4;
