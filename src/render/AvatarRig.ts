import { type Bone, type Group, Mesh, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ANIM } from '../sim/events.ts';
import { DOLL } from '../sim/Race.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), Y = V(0, 1, 0);
export interface PoseInput { anim: number; steer: number; brake: number; panic: number; speed: number; lean: number; time: number; pitch: number; items: number }
type Side = 'Left' | 'Right';
const NEUTRAL: Record<string, number> = { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWide: 0, jawOpen: 0, mouthSmile: 0, mouthFrown: 0, mouthFunnel: 0, browUp: 0, browDown: 0 };

/** Poses any avatar that follows docs/AVATAR_CONTRACT.md with inverse kinematics, so every body size fits the cart. */
export class AvatarRig {
  root: Group; bones: Record<string, Object3D> = {}; private rest = new Map<Object3D, { q: Quaternion; p: Vector3 }>(); private morphs: SkinnedMesh[] = []; private face = { ...NEUTRAL };
  private len: Record<string, number> = {}; hipRest = V(); private blink = 2; private swing = 9; private swingSide = 1; private last = -1; pan: Object3D | null = null; private smooth = { lean: 0, pitch: 0, crouch: 0, arms: 0 }; private hand = { Left: V(0.42, 1.05, 0.2), Right: V(-0.42, 1.05, 0.2) };
  height = 1.78; private look = V();
  constructor(source: Group) {
    this.root = clone(source) as Group; this.root.traverse((o) => { if ((o as Bone).isBone || /^(Hips|Spine|Neck|Head|Left|Right)/.test(o.name)) { if (!this.bones[o.name] && !(o as Mesh).isMesh) this.bones[o.name] = o; } const m = o as SkinnedMesh; if (m.isMesh) { m.receiveShadow = true; m.castShadow = !m.userData.tips; m.frustumCulled = false; if (m.morphTargetDictionary) this.morphs.push(m); } });
    for (const b of Object.values(this.bones)) this.rest.set(b, { q: b.quaternion.clone(), p: b.position.clone() }); this.root.updateMatrixWorld(true);
    const wp = (n: string) => this.bones[n].getWorldPosition(V()); this.hipRest = wp('Hips'); for (const s of ['Left', 'Right']) { this.len[s + 'Arm'] = wp(s + 'Arm').distanceTo(wp(s + 'ForeArm')); this.len[s + 'ForeArm'] = wp(s + 'ForeArm').distanceTo(wp(s + 'Hand')); this.len[s + 'UpLeg'] = wp(s + 'UpLeg').distanceTo(wp(s + 'Leg')); this.len[s + 'Leg'] = wp(s + 'Leg').distanceTo(wp(s + 'Foot')); }
  }
  reset() { for (const [b, r] of this.rest) { b.quaternion.copy(r.q); b.position.copy(r.p); } }
  /** Rotates a bone in world space. */
  private turn(b: Object3D, q: Quaternion) { const pq = b.parent!.getWorldQuaternion(new Quaternion()); b.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq)); b.updateMatrixWorld(true); }
  private aim(b: Object3D, child: Object3D, dir: Vector3) { const a = b.getWorldPosition(V()), c = child.getWorldPosition(V()).sub(a).normalize(); this.turn(b, new Quaternion().setFromUnitVectors(c, dir.clone().normalize())); }
  /** Two-bone IK in world space. */
  private limb(up: string, lo: string, end: string, target: Vector3, pole: Vector3) {
    const A = this.bones[up], B = this.bones[lo], C = this.bones[end], a = A.getWorldPosition(V()), l1 = this.len[up] * this.scale, l2 = this.len[lo] * this.scale, d = target.clone().sub(a), L = Math.min(d.length(), (l1 + l2) * 0.999); d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().sub(a); p.addScaledVector(d, -p.dot(d)).normalize(); const J = a.clone().addScaledVector(d, x).addScaledVector(p, h);
    this.aim(A, B, J.clone().sub(a)); this.aim(B, C, a.clone().addScaledVector(d, L).sub(J));
  }
  /** Raised arms lift the shoulder blade too, otherwise the chest stretches like rubber. */
  private shrug(s: Side, target: Vector3) {
    const b = this.bones[s + 'Shoulder'], arm = this.bones[s + 'Arm']; if (!b) return; const a = arm.getWorldPosition(V()), up = Math.max(0, target.clone().sub(a).normalize().y + 0.1), d = a.sub(b.getWorldPosition(V())).normalize(), ax = d.clone().cross(Y).normalize(); this.turn(b, new Quaternion().setFromAxisAngle(ax, up * 0.42));
  }
  private scale = 1;
  private world(p: Vector3, frame: Object3D) { return p.clone().applyMatrix4(frame.matrixWorld); }
  private rot(n: string, axis: Vector3, a: number, frame: Object3D) { const b = this.bones[n]; if (b) this.turn(b, new Quaternion().setFromAxisAngle(axis.clone().transformDirection(frame.matrixWorld), a)); }
  private curl(s: Side, a: number) { for (const n of ['Fingers', 'Fingers2']) { const f = this.bones[s + n]; if (!f) continue; const ax = f.getWorldPosition(V()).sub(this.bones[s + 'ForeArm'].getWorldPosition(V())).normalize().cross(Y).normalize(); this.turn(f, new Quaternion().setFromAxisAngle(ax, -a)); } }

  /** Sitting in the cart. The root must be a child of the cart group. */
  sit(cart: Object3D, i: PoseInput, dt: number, seat: Vector3) {
    this.reset(); const k = this.smooth, e = (v: number, t: number, r: number) => v + (t - v) * Math.min(1, dt * r); this.root.rotation.set(0, 0, 0); this.scale = 1;
    if (i.anim !== this.last) { if (i.anim === ANIM.swingL || i.anim === ANIM.swingR) { this.swing = 0; this.swingSide = i.anim === ANIM.swingL ? 1 : -1; } this.last = i.anim; } this.swing += dt;
    const air = i.anim === ANIM.air ? 1 : 0, cheer = i.anim === ANIM.cheer ? 1 : 0, panic = i.anim === ANIM.panic ? 1 : i.panic, push = i.anim === ANIM.push ? 1 : 0, sw = this.swing < 0.45;
    k.lean = e(k.lean, i.steer * 0.34 - i.lean * 0.7, 7); k.pitch = e(k.pitch, (i.anim === ANIM.brake ? -0.24 : 0.12 + i.speed * 0.006) - air * 0.12 + push * 0.24, 6); k.crouch = e(k.crouch, air ? 0.09 : 0, 8);
    const jit = Math.sin(i.time * 41) * 0.004 * Math.min(1, i.speed / 7), hip = seat.clone().add(V(Math.sin(i.time * 9) * 0.01 * panic, 0.05 + k.crouch + jit, 0)); this.root.position.copy(hip).sub(this.hipRest); this.root.updateMatrixWorld(true);
    const X = V(1, 0, 0), Z = V(0, 0, 1); this.rot('Hips', X, -0.2, cart); for (const [n, w] of [['Spine', 0.4], ['Spine1', 0.4], ['Spine2', 0.3]] as const) { this.rot(n, X, (k.pitch + 0.14) * w, cart); this.rot(n, Z, k.lean * w, cart); if (sw) this.rot(n, Y, Math.sin((this.swing / 0.45) * Math.PI) * this.swingSide * 0.55 * w, cart); }
    this.rot('Neck', X, -k.pitch * 0.35, cart); this.rot('Head', Z, -k.lean * 0.6, cart); this.rot('Head', Y, i.steer * -0.35 + (panic > 0.5 ? Math.sin(i.time * 11) * 0.24 : 0) + (sw ? this.swingSide * 0.5 : 0), cart); this.rot('Head', X, -k.pitch * 0.35 - (panic > 0.5 ? 0.22 : 0) + this.look.x, cart);
    const spread = 0.16 + air * 0.06; for (const [s, q] of [['Left', 1], ['Right', -1]] as const) { this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', this.world(V(q * (0.29 + air * 0.1), 0.66 + air * (0.2 + 0.07 * Math.sin(i.time * 13 + q)), 0.3 - air * 0.1), cart), this.world(V(q * (spread + 0.32), 1.9, 0.35), cart)); const f = this.bones[s + 'Foot']; void f; }
    // hands: rim, tower, brake lever, wave or frying pan
    for (const [s, q] of [['Left', 1], ['Right', -1]] as const) {
      let t = V(q * 0.4, 1.06, 0.2), pole = V(q * 0.95, 0.75, -0.55); const wob = Math.sin(i.time * 17 + q);
      if (i.items && panic > 0.4) { t = V(q * 0.36, 1.34 + 0.08 * wob, 0.24); pole = V(q * 1, 1.0, -0.2); } if (i.anim === ANIM.brake) t = V(q * 0.42, 1.08, -0.02); if (air || cheer) { t = V(q * (0.42 + 0.06 * wob), 1.86 + 0.08 * Math.sin(i.time * 12 + q * 2), 0.02); pole = V(q * 1, 1.3, -0.35); } if (push && s === 'Left') t = V(0.62, 0.62 + 0.18 * Math.sin(i.time * 8), 0.15 + 0.3 * Math.cos(i.time * 8));
      const h = this.hand[s]; h.lerp(t, Math.min(1, dt * 12)); let use = h;
      if (s === 'Right' && sw) { const u = this.swing / 0.45, w = u < 0.3 ? u / 0.3 : 1, c = Math.min(1, Math.max(0, (u - 0.3) / 0.4)), a = this.swingSide > 0 ? -1.9 + 3.5 * c : 1.4 - 3.4 * c, arc = V(Math.sin(a) * 0.62 * (this.swingSide > 0 ? 1 : 1), 1.42 - 0.16 * Math.sin(c * Math.PI), -0.12 + Math.cos(a) * 0.55); use = h.clone().lerp(arc, u > 0.85 ? (1 - u) / 0.15 : w); pole = V(-0.8, 0.9, -0.4); }
      this.shrug(s, this.world(use, cart)); this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', this.world(use, cart), this.world(pole, cart)); const fist = s === 'Right' && this.pan; this.curl(s, cheer && s === 'Left' ? 0.2 : fist ? 1.3 : 0.75);
    }
    const f = this.face; Object.assign(f, NEUTRAL); if (panic > 0.5) { f.jawOpen = 0.75 + 0.2 * Math.sin(i.time * 15); f.eyeWide = 1; f.browUp = 1; f.mouthFunnel = 0.3; } else if (air) { f.jawOpen = 0.6; f.mouthSmile = 0.8; f.eyeWide = 0.7; f.browUp = 0.8; } else if (cheer) { f.mouthSmile = 1; f.jawOpen = 0.45; f.browUp = 0.5; } else if (sw) { f.browDown = 1; f.jawOpen = 0.35; f.mouthFrown = 0.6; } else if (i.anim === ANIM.brake) { f.browDown = 0.6; f.mouthFrown = 0.8; f.eyeWide = 0.3; } else { f.mouthSmile = 0.25 + Math.min(0.5, i.speed / 40); f.browDown = 0.15; } this.applyFace(dt);
  }
  /** Standing or running on the ground, used for scammers, the start and the podium. Root position is the feet. */
  stand(i: { run: number; phase: number; reach: number; cheer: number; time: number; talk?: number; hold?: boolean }, dt: number) {
    this.reset(); this.scale = 1; const r = this.root; r.updateMatrixWorld(true); const h = this.hipRest.y, leg = this.len.LeftUpLeg + this.len.LeftLeg, run = i.run, bob = Math.abs(Math.sin(i.phase)) * 0.05 * run; this.bones.Hips.position.y += (-0.05 * run + bob) * (this.bones.Hips.parent === r ? 1 : 1); this.bones.Hips.updateMatrixWorld(true); const X = V(1, 0, 0), Z = V(0, 0, 1);
    this.rot('Spine', X, 0.22 * run + 0.02 * Math.sin(i.time * 1.6), r); this.rot('Spine1', Y, Math.sin(i.phase) * 0.2 * run, r); this.rot('Hips', Y, -Math.sin(i.phase) * 0.12 * run, r); this.rot('Head', Y, Math.sin(i.time * 0.7) * 0.2 * (1 - run), r); this.rot('Spine2', Z, Math.sin(i.time * 9) * 0.05 * i.cheer, r);
    for (const [s, q] of [['Left', 1], ['Right', -1]] as const) { const p = i.phase + (q > 0 ? 0 : Math.PI), fw = Math.sin(p) * 0.42 * run, up = Math.max(0, Math.cos(p)) * 0.34 * run, x = q * (0.1 + 0.02 * (1 - run)); this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', this.world(V(x, Math.max(0.09, h - leg * 0.985) + up, fw - 0.02), r), this.world(V(q * 0.16, h * 0.6, 2), r));
      let t = V(q * 0.3, h - 0.02 + 0.22 * run, 0.05 - Math.sin(p) * 0.34 * run), pole = V(q * 0.7, h + 0.1, -1); if (i.reach) t = t.lerp(V(q * 0.2, h + 0.62, 0.55), i.reach); if (i.cheer) { t.lerp(V(q * (0.4 + 0.07 * Math.sin(i.time * 11)), h + 1.02 + 0.08 * Math.sin(i.time * 9 + q), 0.12), i.cheer); pole = V(q * 1.2, h + 0.6, -0.2); } if (i.hold) t = V(q * 0.24, h + 0.28, 0.42); this.shrug(s, this.world(t, r)); this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', this.world(t, r), this.world(pole, r)); this.curl(s, 0.5); }
    const f = this.face; Object.assign(f, NEUTRAL); f.mouthSmile = 0.35 + 0.65 * i.cheer; f.jawOpen = 0.4 * i.cheer + (i.talk ?? 0) * (0.25 + 0.25 * Math.sin(i.time * 19)); f.browUp = 0.4 * i.cheer; f.browDown = 0.5 * run; this.applyFace(dt);
  }
  /** Tumbling body after a crash: bones follow the recorded physics parts. */
  ragdoll(parts: { p: Vector3; q: Quaternion }[], frame: Object3D, dt: number) {
    this.reset(); this.scale = 1; const r = this.root, inv = frame.getWorldQuaternion(new Quaternion()).invert(), P0 = frame.worldToLocal(parts[0].p.clone()); r.quaternion.copy(inv.multiply(parts[0].q)); r.position.copy(P0).sub(this.hipRest.clone().applyQuaternion(r.quaternion)); r.updateMatrixWorld(true);
    const dir = (k: number, d: number) => V(0, d, 0).applyQuaternion(parts[k].q); const map: [string, string, number, number][] = [['Spine', 'Spine2', 1, 1], ['Neck', 'Head', 2, 1], ['LeftArm', 'LeftForeArm', 3, -1], ['LeftForeArm', 'LeftHand', 4, -1], ['RightArm', 'RightForeArm', 5, -1], ['RightForeArm', 'RightHand', 6, -1], ['LeftUpLeg', 'LeftLeg', 7, -1], ['LeftLeg', 'LeftFoot', 8, -1], ['RightUpLeg', 'RightLeg', 9, -1], ['RightLeg', 'RightFoot', 10, -1]];
    for (const [b, c, k, d] of map) this.aim(this.bones[b], this.bones[c], dir(k, d)); const f = this.face; Object.assign(f, NEUTRAL); f.jawOpen = 1; f.eyeWide = 1; f.browUp = 1; f.mouthFunnel = 0.4; this.applyFace(dt); this.last = -1;
  }
  private cur = { ...NEUTRAL };
  private applyFace(dt: number) {
    this.blink -= dt; const bl = this.blink < 0.14 && this.blink > 0 ? 1 : 0; if (this.blink < 0) this.blink = 1.6 + Math.random() * 3; if (this.face.eyeWide < 0.5) this.face.eyeBlinkLeft = this.face.eyeBlinkRight = bl;
    for (const k in this.cur) this.cur[k] += (this.face[k] - this.cur[k]) * Math.min(1, dt * (k.startsWith('eyeB') ? 40 : 13)); for (const m of this.morphs) for (const [k, v] of Object.entries(this.cur)) { const i = m.morphTargetDictionary![k]; if (i !== undefined) m.morphTargetInfluences![i] = v; }
  }
  /** Puts the frying pan into the right hand. */
  hold(pan: Object3D) { const h = this.bones.RightFingers ?? this.bones.RightHand; this.pan = pan; this.root.updateMatrixWorld(true); h.add(pan); const w = h.getWorldQuaternion(new Quaternion()), wp = h.getWorldPosition(V()), el = this.bones.RightForeArm.getWorldPosition(V()), d = wp.clone().sub(el).normalize(); // handle continues the forearm
    const q = new Quaternion().setFromUnitVectors(V(0, 0, 1), d); pan.quaternion.copy(w.invert().multiply(q)); const s = h.getWorldScale(V()); pan.scale.setScalar(1 / s.x); pan.position.copy(h.worldToLocal(wp.addScaledVector(d, 0.02))); }
  headPos(o = V()) { return this.bones.Head.getWorldPosition(o); }
  setLook(x: number) { this.look.x = x; }
}
void DOLL;
