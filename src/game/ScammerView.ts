import { Group, Mesh, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { ScammerState } from '../sim/Race.ts';
import { ITEMS } from '../config/items.ts';
import { AvatarRig } from '../render/AvatarRig.ts';
import type { ItemModels } from '../render/CartView.ts';

/** Running, grabbing and flying thieves. Three bodies are enough: no more than two are ever close. */
export class ScammerView {
  private pool: { rig: AvatarRig; root: Group; id: number; phase: number; loot: Object3D | null; roll: number }[] = []; private parent: Group; private models: ItemModels;
  constructor(parent: Group, models: ItemModels, sources: Group[]) { this.parent = parent; this.models = models; for (let i = 0; i < 3 && sources.length; i++) { const rig = new AvatarRig(sources[i % sources.length]), root = new Group(); root.add(rig.root); root.visible = false; this.parent.add(root); this.pool.push({ rig, root, id: -1, phase: 0, loot: null, roll: 0 }); } }
  hide() { for (const p of this.pool) { p.root.visible = false; p.id = -1; this.drop(p); } }
  private drop(p: (typeof this.pool)[0]) { p.loot?.removeFromParent(); p.loot = null; }
  update(list: ScammerState[], cam: Vector3, dt: number, time: number) {
    const act = list.filter((q) => q.state !== 'idle' && q.state !== 'gone' && q.p.distanceTo(cam) < 90); for (const p of this.pool) if (p.id >= 0 && !act.some((q) => q.id === p.id)) { p.id = -1; p.root.visible = false; this.drop(p); }
    for (const q of act) { let p = this.pool.find((x) => x.id === q.id); if (!p) { p = this.pool.find((x) => x.id < 0); if (!p) continue; p.id = q.id; p.roll = 0; p.root.visible = true; } const sp = Math.hypot(q.v.x, q.v.z); p.root.position.copy(q.p); p.phase += dt * (4 + sp * 1.15);
      if (q.state === 'hit') { p.roll += q.spin * dt; p.root.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), q.h).multiply(new Quaternion().setFromAxisAngle(new Vector3(-1, 0, 0), Math.abs(q.spin) > 0.4 ? p.roll : Math.PI / 2)); p.root.position.y += Math.abs(q.spin) > 0.4 ? 0.9 * Math.abs(Math.sin(p.roll)) + 0.12 : 0.14; p.root.updateMatrixWorld(true); p.rig.stand({ run: 0.4, phase: time * 16, reach: 0, cheer: 1, time, talk: 1 }, dt); this.drop(p); continue; }
      p.root.rotation.set(0, q.h, 0); p.root.updateMatrixWorld(true); const flee = q.state === 'flee', grab = q.state === 'grab'; if (q.item && !p.loot) { const g = new Group(); for (const part of this.models.get(q.item) ?? []) { const m = new Mesh(part.geometry, part.material); m.castShadow = true; g.add(m); } g.position.set(0, 1.02, 0.36 + ITEMS[q.item].size[2] / 2); p.root.add(g); p.loot = g; } else if (!q.item) this.drop(p);
      p.rig.stand({ run: Math.min(1, sp / 6), phase: p.phase, reach: grab ? 1 : flee ? 0 : 0.55, cheer: 0, time, talk: grab ? 1 : 0.4, hold: !!q.item }, dt); }
  }
}
