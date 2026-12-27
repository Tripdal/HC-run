import { Vector3, type Group, type PerspectiveCamera } from 'three/webgpu';
import { CartView, type ItemModels } from '../render/CartView.ts';
import { emptyFrame, sampleRun, type Frame } from '../sim/Recording.ts';
import type { GhostRun } from '../net/api.ts';
import type { Track } from '../sim/Track.ts';
import type { Part } from '../render/assets.ts';
import { ProgressTable } from './progress.ts';
import { clamp, smooth } from '../sim/rng.ts';

export const GHOST_COLORS = [0xffc24a, 0x58d0e8, 0xff7a9c, 0x9be36b, 0xc59bff];
export interface Ghost { g: GhostRun; view: CartView; table: ProgressTable; frame: Frame; color: number; label: HTMLElement; ahead: boolean | null; }
/** Recorded rivals. They follow their recording exactly and touch nothing. */
export class Ghosts {
  list: Ghost[] = []; private parent: Group; private host: HTMLElement; private v = new Vector3();
  constructor(parent: Group, host: HTMLElement) { this.parent = parent; this.host = host; }
  async load(runs: GhostRun[], track: Track, models: ItemModels, avatar: (id: string) => Promise<Group>, pan: Part[]) {
    this.clear(); const made = await Promise.all(runs.map(async (g, i) => { const view = new CartView(models, GHOST_COLORS[i % 5]); try { view.setAvatar(await avatar(g.run.header.avatar), pan); } catch { /* cart without a driver is still a rival */ } const label = document.createElement('div'); label.className = 'ghost-label'; label.style.setProperty('--c', '#' + GHOST_COLORS[i % 5].toString(16).padStart(6, '0')); label.textContent = g.run.header.nick; return { g, view, table: new ProgressTable(g.run, track), frame: emptyFrame(), color: GHOST_COLORS[i % 5], label, ahead: null }; }));
    for (const g of made) { g.view.addTo(this.parent); this.host.append(g.label); } this.list = made;
  }
  clear() { for (const g of this.list) { g.view.dispose(); g.label.remove(); } this.list = []; }
  visible(on: boolean) { for (const g of this.list) { g.view.root.visible = g.view.loose.visible = on; if (!on) g.label.style.opacity = '0'; } }
  update(time: number, dt: number, cam: PerspectiveCamera, me: Vector3) {
    const far = 160, shown: { g: Ghost; x: number; y: number; d: number }[] = []; for (const g of this.list) {
      sampleRun(g.g.run, time, g.frame); const d = g.frame.p.distanceTo(cam.position), on = d < far; g.view.root.visible = g.view.loose.visible = on; if (!on) { g.label.style.opacity = '0'; continue; } g.view.apply(g.frame, dt);
      // fade when close to the camera or standing between camera and player
      const toMe = this.v.copy(me).sub(cam.position), L = toMe.length(), rel = g.frame.p.clone().sub(cam.position), along = rel.dot(toMe) / L, off = rel.addScaledVector(toMe, -along / L).length(), block = along > 0 && along < L + 1.2 ? 1 - smooth(0.7, 2.4, off) : 0, near = smooth(4.2, 7.5, d) * smooth(0.6, 2.6, g.frame.p.distanceTo(me)), f = near * (1 - block * 0.9) * 0.55 * (1 - smooth(110, far, d)); g.view.ghost!.fade.value = f; if (f < 0.012) g.view.root.visible = false;
      this.v.copy(g.frame.p); this.v.y += 2.05; const q = this.v.project(cam), vis = q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.2; g.label.style.opacity = vis ? String(clamp(near * (1 - block) * (1 - smooth(70, 130, d)), 0, 1)) : '0'; if (vis) shown.push({ g, x: (q.x * 0.5 + 0.5) * this.host.clientWidth, y: (0.5 - q.y * 0.5) * this.host.clientHeight, d });
    }
    // names never cover each other: the nearer ghost keeps its place, the next one moves up
    shown.sort((a, b) => a.d - b.d); shown.forEach((a, i) => { for (const b of shown.slice(0, i)) if (Math.abs(a.x - b.x) < 120 && Math.abs(a.y - b.y) < 26) a.y = b.y - 27; a.g.label.style.transform = `translate(-50%,-100%) translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px) scale(${clamp(9 / a.d, 0.66, 1).toFixed(2)})`; });
  }
  /** Time gap to the next rival in front, or to the closest one behind when leading. Also reports overtaking. */
  gaps(s: number, time: number, on: (g: Ghost, passed: boolean) => void): { g: Ghost; dt: number } | null {
    let ahead: { g: Ghost; dt: number } | null = null, behind: { g: Ghost; dt: number } | null = null; for (const g of this.list) { const dt = time - g.table.at(s); if (g.ahead === null) { if (time > 5) g.ahead = dt < 0; } else if (g.ahead ? dt > 0.25 : dt < -0.25) { g.ahead = !g.ahead; on(g, g.ahead); } if (dt >= 0) { if (!ahead || dt < ahead.dt) ahead = { g, dt }; } else if (!behind || dt > behind.dt) behind = { g, dt }; } return ahead ?? behind;
  }
  resetGaps() { for (const g of this.list) g.ahead = null; }
}
