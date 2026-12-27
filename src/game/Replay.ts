import type { Vector3 } from 'three/webgpu';
import { bestCrash, emptyFrame, sampleRun, type Frame, type Run } from '../sim/Recording.ts';
import type { Track } from '../sim/Track.ts';
import type { CameraRig } from '../render/CameraRig.ts';
import type { SimEvent } from '../sim/events.ts';
import { towerPoses } from '../sim/Tower.ts';
import { ITEMS } from '../config/items.ts';
import { clamp } from '../sim/rng.ts';

export const heading = (f: Frame) => Math.atan2(2 * (f.q.x * f.q.z + f.q.w * f.q.y), 1 - 2 * (f.q.x ** 2 + f.q.y ** 2));
export const towerHeight = (f: Frame) => f.items.reduce((a, i) => a + ITEMS[i].size[1], 0);
/** Plays part of a recording with film cameras and slow motion around the crash. */
export class Replay {
  run: Run; t: number; to: number; at: number; frame = emptyFrame(); private prev = -1; private anchor!: Vector3; private track: Track; private shot = -1; rate = 1; private full: boolean; private whole = false; private cutAt = 0; private s = 0;
  constructor(run: Run, track: Track, part?: { from: number; to: number; at: number }, wholeRun = false) {
    this.run = run; this.track = track; this.whole = wholeRun; const b = part ?? (wholeRun ? { from: run.header.time - 17, to: run.header.time + 1.6, at: 1e9 } : bestCrash(run)) ?? { from: Math.max(0, run.header.time - 6), to: run.header.time + 1.5, at: 1e9 }; this.full = b.at > 1e8; this.t = b.from; this.to = Math.min(b.to, run.frames.length / 20 - 0.05); this.at = b.at; this.moveAnchor(Math.min(this.full ? (b.from + this.to) / 2 : b.at + 0.25, this.to));
  }
  /** Puts the film camera at the side of the street near the place where the cart will be at this time. */
  private moveAnchor(time: number) { const track = this.track, f = sampleRun(this.run, time, emptyFrame()), l = track.main.project(f.p.x, f.p.z), hw = track.main.at(l.s).hw, side = l.d > 0 ? -1 : 1; this.s = l.s; this.anchor = track.point(clamp(l.s + 7.5, 0, track.main.length - 2), side * Math.min(hw - 0.8, 5), 1.0);
  }
  /** Returns the events that happened during this step; null when finished. */
  step(dt: number, rig: CameraRig): SimEvent[] | null {
    if (this.whole && this.t > this.cutAt) { this.cutAt = this.t + 5; this.moveAnchor(Math.min(this.t + 2.6, this.to)); rig.cut(); }
    const near = this.t > this.at - 0.12 && this.t < this.at + 1.15; this.rate = this.full ? 0.85 : near ? 0.3 : this.t > this.at ? 0.7 : 1; this.prev = this.t; this.t += dt * this.rate; if (this.t >= this.to) return null; sampleRun(this.run, this.t, this.frame); const f = this.frame, l = this.track.main.project(f.p.x, f.p.z, this.s, 90), shot = this.full ? 0 : this.t > this.at + 0.75 ? 2 : 0; if (shot !== this.shot) { this.shot = shot; rig.cut(); }
    const poses = towerPoses(f.items, f.lean, null, []), focus = f.doll.length ? f.doll[0].p : f.loose.length && this.t > this.at ? f.loose[0].p.clone().lerp(f.p, 0.6) : f.p.clone().add({ x: 0, y: 0.5 + (poses.length ? towerHeight(f) * 0.35 : 0), z: 0 } as Vector3); rig.replay({ pos: f.p, h: heading(f), speed: f.speed, vel: f.p, towerH: towerHeight(f), crashed: f.doll.length > 0, branch: this.track.locate(f.p.x, f.p.z, l.s, true).branch, s: l.s, focus, air: 0 }, Math.max(0, this.t - this.at), shot, dt, this.anchor);
    return this.run.header.events.filter((e) => e.t > this.prev && e.t <= this.t);
  }
}
