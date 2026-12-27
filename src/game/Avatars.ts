import type { Group } from 'three/webgpu';
import type { Stage } from './Stage.ts';
import type { AvatarInfo } from '../net/api.ts';
/** Loads avatars once. Unknown ids fall back to the first default driver. */
export class Avatars {
  list: AvatarInfo[]; private stage: Stage; private cache = new Map<string, Promise<Group>>();
  constructor(stage: Stage, list: AvatarInfo[]) { this.stage = stage; this.list = list; }
  get drivers() { return this.list.filter((a) => a.role !== 'npc'); }
  get npcs() { const n = this.list.filter((a) => a.role === 'npc'); return n.length ? n : this.list.filter((a) => !a.photo).slice(-2); }
  private info(id: string) { return this.list.find((a) => a.id === id) ?? this.list.find((a) => !a.photo && a.role !== 'npc')!; }
  get(id: string, hero = true): Promise<Group> { const a = this.info(id), u = hero ? a.file : a.lod; let p = this.cache.get(u); if (!p) { p = this.stage.avatarScene(u).catch((e) => { this.cache.delete(u); if (hero) return this.get(id, false); const d = this.info(''); if (d.lod === u) throw e; return this.get(d.id, false); }); this.cache.set(u, p); } return p; }
}
