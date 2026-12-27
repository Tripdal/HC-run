import { CatmullRomCurve3, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Track } from '../sim/Track.ts';
import { clamp, lerp, smooth } from '../sim/rng.ts';
import { SHORTCUT } from '../config/track.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const INTRO = 5.2;
export interface Subject { pos: Vector3; h: number; speed: number; vel: Vector3; towerH: number; crashed: boolean; branch: boolean; s: number; focus?: Vector3 | null; air: number }

export class CameraRig {
  cam: PerspectiveCamera; private track: Track; private look = V(); private yaw = 0; private trauma = 0; private t = 0; private dist = 5; private height = 2.4; private fov = 62; private init = false; focus = 4; private narrow = false; lift = 0;
  constructor(cam: PerspectiveCamera, track: Track) { this.cam = cam; this.track = track; }
  shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }
  onCut: () => void = () => {}; private phase = -1;
  cut() { this.init = false; this.phase = -1; this.onCut(); }
  private setFov(f: number) { if (Math.abs(this.cam.fov - f) > 0.02) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }
  private ground(p: Vector3, s: number, branch: boolean) { const m = this.track.main.project(p.x, p.z, s, 70); return { m, y: branch ? Math.max(this.track.cutY(this.track.cut.project(p.x, p.z).s, 0), -1e9) : this.track.mainY(m.s, m.d) }; }

  /** Behind the cart. Pulls back for tall towers and widens with speed. */
  chase(o: Subject, dt: number) {
    this.t += dt; const portrait = this.cam.aspect < 1 ? 1.35 : 1, wantYaw = o.speed > 2.5 && !o.crashed ? Math.atan2(o.vel.x, o.vel.z) : o.h; if (!this.init) { this.yaw = o.h; this.dist = 4.6; this.height = 2.3; this.fov = 62; }
    let dy = wantYaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); let db = o.h - wantYaw; db = Math.atan2(Math.sin(db), Math.cos(db)); this.yaw += (dy + db * 0.25) * Math.min(1, dt * (o.crashed ? 0.7 : 4.8));
    const e = (a: number, b: number, k: number) => lerp(a, b, Math.min(1, dt * k)), sp = clamp(o.speed / 22, 0, 1.3); this.dist = e(this.dist, (4.1 + o.towerH * 0.62 + (o.crashed ? 1.6 : 0) - sp * 0.5) * portrait, 2.6); this.height = e(this.height, 2.0 + o.towerH * 0.5 + o.air * 0.5 + (o.crashed ? 0.5 : 0), 2.6); this.fov = e(this.fov, 60 + sp * 19 + o.air * 3, 3.2);
    const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), p = o.pos.clone().addScaledVector(f, -this.dist); p.y += this.height; const target = (o.focus ?? o.pos).clone().addScaledVector(f, o.crashed ? 0.2 : 3.4); target.y += o.crashed ? 0.3 : 1.05 + o.towerH * 0.28;
    this.fit(p, o); if (!this.init) { this.look.copy(target); this.cam.position.copy(p); this.init = true; } this.look.lerp(target, Math.min(1, dt * (o.crashed ? 5 : 16))); this.cam.position.lerp(p, Math.min(1, dt * (o.crashed ? 5 : 22))); this.focus = this.cam.position.distanceTo(o.pos);
    this.finish(dt, sp * 0.05);
  }
  /** Keeps the camera inside the street and above the ground. */
  private fit(p: Vector3, o: Subject) {
    const br = o.branch || (o.s > SHORTCUT.from && o.s < SHORTCUT.to && Math.abs(this.track.cut.project(p.x, p.z).d) < SHORTCUT.hw); if (br) { const c = this.track.cut.project(p.x, p.z), q = this.track.point(c.s, clamp(c.d, -SHORTCUT.hw + 0.5, SHORTCUT.hw - 0.5), 0, true); p.x = q.x; p.z = q.z; p.y = Math.min(Math.max(p.y, q.y + 1.0), q.y + 3.0); this.narrow = true; return; } this.narrow = false; void this.narrow;
    const g = this.ground(p, o.s, false), hw = this.track.main.at(g.m.s).hw - 0.55; if (Math.abs(g.m.d) > hw) { const q = this.track.point(g.m.s, clamp(g.m.d, -hw, hw)); p.x = q.x; p.z = q.z; } p.y = Math.max(p.y, g.y + 0.9);
  }
  private finish(dt: number, rumble: number) { this.trauma = Math.max(0, this.trauma - dt * 1.5); const k = this.trauma ** 2 + rumble * 0.25, t = this.t * 34, n = (a: number) => Math.sin(t * a) * 0.6 + Math.sin(t * a * 2.17 + 1.3) * 0.4; this.cam.up.set(0, 1, 0); this.cam.lookAt(this.look); this.cam.rotateX(n(0.9) * k * 0.05); this.cam.rotateY(n(1.13) * k * 0.05); this.cam.rotateZ(n(0.77) * k * 0.06); this.setFov(this.fov + this.trauma * 4); }

  /** Five seconds: over the roofs, low through the market, then the player's face. Returns true for shots with shallow focus. */
  intro(t: number, cart: Vector3, h: number, head: Vector3, dt: number): boolean {
    const tr = this.track, P = (s: number, d: number, y: number) => tr.point(s, d, y); this.t += dt; let cine = false;
    if (t < 2.3) { const u = smooth(0, 1, t / 2.3) * 0.9 + (t / 2.3) * 0.1, c = new CatmullRomCurve3([P(900, 66, 52), P(800, 40, 34), P(700, 12, 26), P(610, 2, 20)]), l = new CatmullRomCurve3([P(640, 0, 6), P(560, 0, 4), P(500, 0, 0), P(430, 0, 0)]); this.cam.position.copy(c.getPoint(u)); this.look.copy(l.getPoint(u)); this.fov = 50; }
    else if (t < 3.5) { const u = (t - 2.3) / 1.2; this.cam.position.copy(P(150 - u * 34, -2.2 + u * 1.2, 1.1 + u * 1.6)); this.look.copy(P(120 - u * 60, 0.5, 2.2)); this.fov = 66; }
    else { const u = smooth(0, 1, (t - 3.5) / (INTRO - 3.5)), a = h + 0.62 - u * 0.34, d = 1.75 - u * 0.62; this.cam.position.copy(head).add(V(Math.sin(a) * d, 0.12 - u * 0.02, Math.cos(a) * d)); this.look.copy(head).add(V(0, 0.02, 0)); this.fov = 34; this.focus = d; cine = true; }
    void cart; const ph = t < 2.3 ? 0 : t < 3.5 ? 1 : 2; if (ph !== this.phase) { this.phase = ph; this.onCut(); } this.finish(dt, 0); return cine;
  }
  /** Slow orbit around the player in the menu. */
  menu(head: Vector3, h: number, time: number, dt: number) { this.t += dt; const portrait = this.cam.aspect < 1, a = h + 0.55 + Math.sin(time * 0.22) * 0.38, d = portrait ? 3.6 : 2.75; this.cam.position.copy(head).add(V(Math.sin(a) * d, 0.1 + Math.sin(time * 0.17) * 0.12, Math.cos(a) * d)); const side = V(Math.cos(a), 0, -Math.sin(a)); this.look.copy(head).addScaledVector(side, portrait ? 0 : -0.62).add(V(0, portrait ? -0.55 : -0.24, 0)); this.fov = 38; this.focus = d; this.finish(dt, 0); }
  /** Replay cameras: trackside, low chase, slow orbit around the wreck. */
  replay(o: Subject, u: number, shot: number, dt: number, anchor: Vector3) {
    this.t += dt; const f = V(Math.sin(o.h), 0, Math.cos(o.h)), l = V(Math.cos(o.h), 0, -Math.sin(o.h)), c = (o.focus ?? o.pos).clone(); if (shot === 0) { this.cam.position.copy(anchor); this.fov = clamp(64 - this.cam.position.distanceTo(c) * 1.5, 26, 60); } else if (shot === 1) { this.cam.position.copy(o.pos).addScaledVector(f, 3.4).addScaledVector(l, 1.7).add(V(0, 1.1, 0)); this.fov = 52; } else { const a = u * 1.7; this.cam.position.copy(c).add(V(Math.sin(a + o.h) * 3.4, 1.0 + u * 0.7, Math.cos(a + o.h) * 3.4)); this.fov = 46; }
    const q = this.cam.position.clone(); this.fit(q, { ...o, s: o.s }); this.cam.position.copy(q); const tgt = c.add(V(0, 0.55, 0)); if (!this.init) { this.look.copy(tgt); this.init = true; } this.look.lerp(tgt, Math.min(1, dt * 14)); this.focus = this.cam.position.distanceTo(c); this.finish(dt, 0);
  }
  podium(center: Vector3, h: number, time: number, dt: number, shift = 1.55) { this.t += dt; const a = h + Math.PI + Math.sin(time * 0.25) * 0.45, d = this.cam.aspect < 1 ? 7.5 : 4.9; this.cam.position.copy(center).add(V(Math.sin(a) * d, 1.95, Math.cos(a) * d)); this.look.copy(center).add(V(0, 1.45, 0)); if (this.cam.aspect > 1) this.look.add(V(-Math.cos(h) * shift, 0, Math.sin(h) * shift)); this.fov = 40; this.focus = d; this.finish(dt, 0); }
}
