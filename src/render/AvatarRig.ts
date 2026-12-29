import { Matrix4, type Bone, type Group, Mesh, type Object3D, Quaternion, type SkinnedMesh, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ANIM } from '../sim/events.ts';
import { ease, hump, jump, runStep, Spring } from './motion.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), Y = V(0, 1, 0);
/** `acc`, `lat` and `jolt` are the forces on the body in m/s²: forwards, to the left and upwards. */
export interface PoseInput { anim: number; steer: number; panic: number; speed: number; lean: number; time: number; items: number; acc: number; lat: number; jolt: number }
/** `mood` makes neighbours different: 0 jumps, 1 pumps a fist, 2 claps, 3 waves. */
export interface StandInput { run: number; phase: number; reach: number; cheer: number; time: number; mood?: number; talk?: number; hold?: boolean; flail?: number }
type Side = 'Left' | 'Right';
const NEUTRAL: Record<string, number> = { eyeBlinkLeft: 0, eyeBlinkRight: 0, eyeWide: 0, jawOpen: 0, mouthSmile: 0, mouthFrown: 0, mouthFunnel: 0, browUp: 0, browDown: 0 };

/** Poses any avatar that follows docs/AVATAR_CONTRACT.md with inverse kinematics, so every body size fits the cart. */
export class AvatarRig {
  root: Group; bones: Record<string, Object3D> = {}; private rest = new Map<Object3D, { q: Quaternion; p: Vector3 }>(); private morphs: SkinnedMesh[] = []; private face = { ...NEUTRAL };
  private len: Record<string, number> = {}; hipRest = V(); private blink = 2; private swing = 9; private swingSide = 1; private last = -1; pan: Object3D | null = null; private soles: Record<string, Quaternion> = {};
  height = 1.78; private look = V();
  constructor(source: Group) {
    this.root = clone(source) as Group; this.root.traverse((o) => { if ((o as Bone).isBone || /^(Hips|Spine|Neck|Head|Left|Right)/.test(o.name)) { if (!this.bones[o.name] && !(o as Mesh).isMesh) this.bones[o.name] = o; } const m = o as SkinnedMesh; if (m.isMesh) { m.receiveShadow = true; m.castShadow = !m.userData.tips && !m.userData.noShadow; m.frustumCulled = false; if (m.morphTargetDictionary) this.morphs.push(m); } });
    for (const b of Object.values(this.bones)) this.rest.set(b, { q: b.quaternion.clone(), p: b.position.clone() }); this.root.updateMatrixWorld(true);
    const wp = (n: string) => this.bones[n].getWorldPosition(V()); this.hipRest = wp('Hips'); for (const s of ['Left', 'Right']) { this.len[s + 'Arm'] = wp(s + 'Arm').distanceTo(wp(s + 'ForeArm')); this.len[s + 'ForeArm'] = wp(s + 'ForeArm').distanceTo(wp(s + 'Hand')); this.len[s + 'UpLeg'] = wp(s + 'UpLeg').distanceTo(wp(s + 'Leg')); this.len[s + 'Leg'] = wp(s + 'Leg').distanceTo(wp(s + 'Foot')); this.soles[s] = this.root.getWorldQuaternion(new Quaternion()).invert().multiply(this.bones[s + 'Foot'].getWorldQuaternion(new Quaternion())); }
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

  // the body on springs: side, forwards, up; weights of the poses; hands
  private body = { lean: new Spring(1.5, 0.42), pitch: new Spring(1.7, 0.45), bounce: new Spring(2.5, 0.34), yaw: new Spring(1.6, 0.6), nod: new Spring(2.2, 0.4), tilt: new Spring(1.9, 0.5) }; private w = { air: 0, cheer: 0, panic: 0, push: 0, brake: 0, idle: 0 }; private reachS = { Left: [0.4, 1.06, 0.2].map((x) => new Spring(3.1, 0.62, x)), Right: [-0.4, 1.06, 0.2].map((x) => new Spring(3.1, 0.62, x)) };
  private slow = { lat: 0, acc: 0 };
  /** Every person has an own rhythm. */
  private seed = Math.random() * 40; private gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 0 };
  /** Eyes jump to a new point now and then, as real ones do. */
  private eyes(dt: number, calm: number, yaw: number, frame: Object3D) { const g = this.gaze; g.next -= dt; if (g.next < 0) { g.next = 0.5 + Math.random() * 2.2; const far = Math.random() < 0.4; g.tx = (Math.random() - 0.5) * (far ? 0.5 : 0.16) * calm; g.ty = (Math.random() - 0.5) * 0.14; } const k = Math.min(1, dt * 32); g.x += (g.tx + yaw - g.x) * k; g.y += (g.ty - g.y) * k; for (const n of ['LeftEye', 'RightEye']) { this.rot(n, Y, Math.max(-0.45, Math.min(0.45, g.x)), frame); this.rot(n, V(1, 0, 0), g.y, frame); } }
  /** The sole keeps its angle to the ground whatever the leg does. pitch > 0 = toes down. */
  private sole(s: Side, pitch: number, frame: Object3D, out = 0) { const b = this.bones[s + 'Foot'], q = this.soles[s]; if (!b || !q) return; const want = frame.getWorldQuaternion(new Quaternion()).multiply(new Quaternion().setFromAxisAngle(Y, out)).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), pitch)).multiply(q); b.quaternion.copy(b.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(want)); b.updateMatrixWorld(true); }
  /** Points the fingers, `k` = how strongly. */
  private wrist(s: Side, dir: Vector3, k: number, frame: Object3D) { const h = this.bones[s + 'Hand'], f = this.bones[s + 'Fingers']; if (!h || !f || k < 0.02) return; const now = f.getWorldPosition(V()).sub(h.getWorldPosition(V())).normalize(), to = dir.clone().normalize().transformDirection(frame.matrixWorld); this.turn(h, new Quaternion().slerp(new Quaternion().setFromUnitVectors(now, to), k)); }

  // a change between lying, sitting and standing takes a moment
  private from: Map<Object3D, Quaternion> | null = null; private fromPos = V(); private mix = 0; private mode = '';
  private enter(mode: string, soft: number) { if (this.mode === mode) return; if (this.mode && soft) { this.from = new Map(); for (const b of this.rest.keys()) this.from.set(b, b.quaternion.clone()); this.from.set(this.root, this.root.quaternion.clone()); this.fromPos.copy(this.root.position); this.mix = 1; this.soft = soft; } else { this.from = null; this.mix = 0; } this.mode = mode; }
  private soft = 0.4;
  private blend(dt: number, root: boolean) { if (!this.from) return; this.mix -= dt / this.soft; if (this.mix <= 0) { this.from = null; return; } const k = ease(this.mix); for (const [b, q] of this.from) if (b !== this.root) b.quaternion.slerp(q, k); if (root) { this.root.quaternion.slerp(this.from.get(this.root)!, k); this.root.position.lerp(this.fromPos, k); } }

  /** Sitting in the cart. The root must be a child of the cart group. */
  sit(cart: Object3D, i: PoseInput, dt: number, seat: Vector3) {
    this.enter('sit', 0.45); this.reset(); this.root.rotation.set(0, 0, 0); this.scale = 1; const B = this.body, w = this.w, T = i.time + this.seed, X = V(1, 0, 0), Z = V(0, 0, 1);
    if (i.anim !== this.last) { if (i.anim === ANIM.swingL || i.anim === ANIM.swingR) { this.swing = 0; this.swingSide = i.anim === ANIM.swingL ? 1 : -1; } this.last = i.anim; } this.swing += dt;
    const to = (k: keyof typeof w, on: number, r: number) => (w[k] += (on - w[k]) * Math.min(1, dt * r)), air = to('air', +(i.anim === ANIM.air), 10), cheer = to('cheer', +(i.anim === ANIM.cheer), 6), panic = to('panic', i.anim === ANIM.panic ? 1 : i.panic, 8), push = to('push', +(i.anim === ANIM.push), 6), brake = to('brake', +(i.anim === ANIM.brake), 9), idle = to('idle', +(i.speed < 0.6 && i.anim === ANIM.ride), 3), sw = this.swing < 0.62, u = this.swing / 0.45, fast = Math.min(1, i.speed / 16);
    // celebration changes every few seconds: both arms, a pumping fist, clapping
    const beat = T * 2.1, act = Math.floor(T / 2.6) % 3, pump = Math.abs(Math.sin(beat * Math.PI)), both = cheer * +(act === 0), fist = cheer * +(act === 1), clap = cheer * +(act === 2);
    // small things people do while they wait
    const wait = (T % 13) / 13, stroke = idle * hump(wait, 0.08, 0.14, 0.3, 0.36), wave = idle * hump(wait, 0.52, 0.57, 0.7, 0.75), drum = idle * hump(wait, 0.4, 0.42, 0.48, 0.5), stretch = idle * hump(wait, 0.82, 0.87, 0.92, 0.97);
    // twist of the pan: wind up, strike, swing out
    const twist = sw ? this.swingSide * (-0.34 * hump(u, 0, 0.2, 0.24, 0.42) + 0.72 * hump(u, 0.3, 0.52, 0.7, 1.35)) : 0;
    // a force throws the body for a moment, then the driver works against it
    const slow = this.slow, sk = Math.min(1, dt * 2.6); slow.lat += (i.lat - slow.lat) * sk; slow.acc += (i.acc - slow.acc) * sk;
    const lean = B.lean.step(i.steer * 0.46 - i.lean * 0.6 - push * 0.16, dt, (i.lat - slow.lat) * 3.2, 0.5), pitch = B.pitch.step(0.1 + fast * 0.12 - brake * 0.42 - air * 0.16 + push * (0.16 + 0.14 * Math.sin(i.time * 8)) - stretch * 0.24 - both * 0.06, dt, -(i.acc - slow.acc) * 4, 0.42), hop = both * 0.035 * pump + fist * 0.02 * pump;
    const bounce = Math.max(-0.055, Math.min(0.11, B.bounce.step(air * 0.1 + hop, dt, -i.jolt * 0.75))), rattle = Math.sin(i.time * 41) * 0.0035 * Math.min(1, i.speed / 7), breath = Math.sin(T * 1.7);
    const hip = seat.clone().add(V(Math.sin(i.time * 9) * 0.012 * panic - i.steer * 0.025 + Math.sin(T * 0.45) * 0.012 * idle, 0.05 + bounce + rattle, brake * -0.02)); this.root.position.copy(hip).sub(this.hipRest); this.root.updateMatrixWorld(true);
    this.rot('Hips', X, -0.2, cart); this.rot('Hips', Z, lean * 0.18, cart); for (const [n, k] of [['Spine', 0.4], ['Spine1', 0.4], ['Spine2', 0.3]] as const) { this.rot(n, X, (pitch + 0.14 - bounce * 1.3) * k, cart); this.rot(n, Z, lean * k, cart); this.rot(n, Y, (twist - i.steer * 0.16 + cheer * 0.1 * Math.sin(beat * Math.PI)) * k, cart); } this.rot('Spine2', X, -0.014 * breath, cart);
    // the head stays upright, looks into the bend, and nods after a bump
    const look = B.yaw.step(-i.steer * 0.42 + idle * (0.55 * Math.sin(T * 0.37) * ease(Math.sin(T * 0.23) * 2 + 0.4)) + (sw ? this.swingSide * 0.55 : 0) + panic * Math.sin(i.time * 6) * 0.22, dt), nod = B.nod.step(-0.07 - pitch * 0.62 - panic * 0.2 - air * 0.1 - both * 0.16 + stretch * -0.2, dt, i.jolt * 0.5), tilt = B.tilt.step(-lean * 0.72 + idle * 0.06 * Math.sin(T * 0.31) + clap * 0.08 * Math.sin(beat), dt);
    this.rot('Neck', X, nod * 0.45, cart); this.rot('Neck', Y, look * 0.35, cart); this.rot('Head', Z, tilt, cart); this.rot('Head', Y, look * 0.65, cart); this.rot('Head', X, nod * 0.55 + this.look.x, cart); this.eyes(dt, 1 - fast * 0.6, -i.steer * 0.12, cart);
    // feet brace against the basket: the outer leg presses in a bend, both kick in the air
    for (const [s, q] of [['Left', 1], ['Right', -1]] as const) { const kick = Math.sin(i.time * 12 + q * 1.6); this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', this.world(V(q * (0.27 + air * 0.08) - i.steer * 0.02, 0.665 + air * (0.2 + 0.08 * kick) + both * 0.03 * pump, 0.32 - air * (0.06 + 0.05 * kick) + brake * 0.05), cart), this.world(V(q * (0.46 + panic * 0.12) - i.steer * 0.22 - lean * 0.5, 1.9, 0.35), cart)); this.sole(s, -0.32 - brake * 0.25 + air * (0.5 + 0.3 * kick), cart, q * 0.28); }
    const headAt = cart.worldToLocal(this.bones.Head.getWorldPosition(V()));
    for (const [s, q] of [['Left', 1], ['Right', -1]] as const) {
      const right = s === 'Right', t = V(q * 0.385, 1.075, 0.2 - brake * 0.16 + (right ? 0.04 : 0)), pole = V(q * 0.95, 0.72, -0.55); let grip = 1, curl = 0.95; const go = (p: Vector3, k: number, bend?: Vector3, open = 1) => { if (k < 0.01) return; t.lerp(p, k); if (bend) pole.lerp(bend, k); grip *= 1 - k * open; };
      if (drum && !(right && this.pan)) t.y += drum * 0.05 * Math.max(0, Math.sin(i.time * 21 + q)); if (i.items) go(V(q * 0.34, 1.36 + 0.06 * Math.sin(i.time * 15 + q), 0.26), panic, V(q, 1, -0.2));
      go(V(q * (0.5 + 0.08 * Math.sin(i.time * 9 + q * 2)), 1.78 + 0.12 * Math.sin(i.time * 10 + q * 1.4), 0.06 + 0.12 * Math.cos(i.time * 10 + q)), air, V(q * 1.1, 1.2, -0.35)); go(V(q * (0.4 + 0.05 * pump), 1.74 + 0.16 * pump, 0.08), both, V(q, 1.25, -0.4));
      if (right) go(V(-0.36, 1.52 + 0.3 * pump, 0.2), fist, V(-0.9, 1, -0.1)); // with a pan in one hand nobody claps: the arms go up in turns
      const turn = 0.5 + 0.5 * Math.sin(beat * Math.PI + q * 1.57); go(this.pan ? V(q * 0.42, 1.34 + 0.44 * turn, 0.24 - 0.1 * turn) : V(q * (0.035 + 0.17 * Math.abs(Math.sin(beat * Math.PI * 1.5))), 1.3, 0.34), clap, V(q * (this.pan ? 0.95 : 0.6), this.pan ? 1 : 0.4, -0.1)); if (!right) { go(headAt.clone().add(V(0.05, -0.1 - 0.03 * Math.sin(T * 4), 0.17)), stroke, V(0.62, 0.7, 0.2)); go(V(0.44 + 0.1 * Math.sin(T * 8), 1.72, 0.22), wave, V(0.95, 1, -0.1)); go(V(0.62, 0.62 + 0.18 * Math.sin(i.time * 8), 0.15 + 0.3 * Math.cos(i.time * 8)), push); } else go(V(-0.52, 1.66, -0.1), stretch, V(-1, 1.2, -0.4));
      const S = this.reachS[s], use = V(S[0].step(t.x, dt), S[1].step(t.y, dt), S[2].step(t.z, dt));
      if (right && sw) { const c = ease((u - 0.24) / 0.42), k = hump(u, 0, 0.2, 0.86, 1.36), a = this.swingSide > 0 ? -1.95 + 3.6 * c : 1.45 - 3.5 * c; use.lerp(V(Math.sin(a) * 0.63, 1.46 - 0.2 * Math.sin(c * Math.PI), -0.12 + Math.cos(a) * 0.56), k); pole.lerp(V(-0.8, 0.9, -0.4), k); grip *= 1 - k; }
      this.shrug(s, this.world(use, cart)); this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', this.world(use, cart), this.world(pole, cart)); if (right && this.pan) curl = 1.3; else { this.wrist(s, V(q * 0.5, -0.62, 0.62), grip * 0.75, cart); const open = Math.min(1, both + clap + wave + air * 0.8 + stroke * 0.4); curl = curl * (1 - open) + 0.12 * open; if (wave > 0.05) this.wrist(s, V(0.35 * Math.sin(T * 8), 1, 0.1), wave * 0.8, cart); if (stroke > 0.05) this.wrist(s, V(-0.45, 0.9, -0.12), stroke, cart); } this.curl(s, curl);
    }
    this.blend(dt, true);
    const f = this.face; Object.assign(f, NEUTRAL); const add = (k: number, o: Partial<typeof f>) => { for (const n in o) f[n] += (o[n]! - f[n]) * Math.min(1, k); }; add(1, { mouthSmile: 0.6 + fast * 0.25, browUp: 0.22 - fast * 0.1, browDown: fast * 0.12 }); add(brake, { browDown: 0.6, mouthFrown: 0.8, eyeWide: 0.3, mouthSmile: 0 }); add(cheer, { mouthSmile: 1, jawOpen: 0.3 + 0.3 * pump, browUp: 0.5, browDown: 0 }); add(wave, { mouthSmile: 1.05, browUp: 0.5, jawOpen: 0.12 }); add(stroke, { browUp: 0.6, mouthSmile: 0.3 }); if (sw) add(hump(u, 0, 0.2, 0.8, 1.3), { browDown: 1, jawOpen: 0.4, mouthFrown: 0.6, mouthSmile: 0 }); add(air, { jawOpen: 0.6, mouthSmile: 0.8, eyeWide: 0.7, browUp: 0.8, browDown: 0 }); add(panic, { jawOpen: 0.75 + 0.2 * Math.sin(i.time * 15), eyeWide: 1, browUp: 1, mouthFunnel: 0.3, mouthSmile: 0, browDown: 0 }); this.applyFace(dt);
  }
  /** Standing or running on the ground, used for scammers and the podium. Root position is the feet. */
  stand(i: StandInput, dt: number) {
    this.enter('stand', 0.3); this.reset(); this.scale = 1; const r = this.root; r.updateMatrixWorld(true); const h = this.hipRest.y, leg = this.len.LeftUpLeg + this.len.LeftLeg, run = i.run, T = i.time + this.seed, X = V(1, 0, 0), Z = V(0, 0, 1), u = i.phase / (2 * Math.PI), mood = i.mood ?? 0, ch = i.cheer, fl = i.flail ?? 0;
    const J = jump(T / 1.25), jumps = ch * +(mood === 0), pump = Math.abs(Math.sin(T * 4.6)), still = (1 - run) * (1 - fl), shift = Math.sin(T * 0.55) * 0.03 * still * (1 - jumps), bob = run * (0.04 * Math.cos(4 * Math.PI * (u - 0.42)) - 0.022), sway = ch * +(mood > 0) * 0.02 * Math.sin(T * 4.6), hipY = bob + jumps * J.hip - still * 0.012 - Math.abs(sway) * 0.8;
    const H = this.bones.Hips; H.position.y += hipY; H.position.x += shift + sway; H.updateMatrixWorld(true); const stride = 0.37 * run, L = runStep(u, stride, 0.3 * run), R = runStep(u + 0.5, stride, 0.3 * run), turn = ((L.z - R.z) / 0.74) * run;
    this.rot('Hips', Y, -turn * 0.24, r); this.rot('Hips', Z, -shift * 1.6 + run * 0.05 * Math.sin(2 * Math.PI * u), r); this.rot('Hips', X, 0.06 * run, r); this.rot('Spine', X, 0.14 * run + i.reach * 0.2 - jumps * 0.12 * J.up + 0.012 * Math.sin(T * 1.6), r); this.rot('Spine', Z, shift * 2.2, r); this.rot('Spine1', Y, turn * 0.42 + ch * 0.1 * Math.sin(T * 4.6), r); this.rot('Spine2', Z, Math.sin(T * 7) * 0.12 * fl, r);
    this.rot('Neck', X, -0.16 * run - i.reach * 0.14 - jumps * 0.12 * J.up, r); this.rot('Head', Y, Math.sin(T * 0.7) * 0.28 * still * (1 - ch * 0.6) - turn * 0.14, r); this.rot('Head', Z, Math.sin(T * 0.43) * 0.05 * still - sway * 2, r); this.eyes(dt, still, 0, r);
    for (const [s, q, F] of [['Left', 1, L], ['Right', -1, R]] as const) {
      const flap = Math.sin(i.time * 13 + q * 1.5), y = Math.max(0.09, h - leg * 0.992) + F.y * run + jumps * J.feet + fl * (0.25 + 0.2 * flap); this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', this.world(V(q * (0.115 - 0.035 * run + fl * 0.12), y, F.z - 0.02 + fl * 0.2 * flap), r), this.world(V(q * (0.2 + 0.1 * jumps), h * 0.6, 2), r)); if (fl < 0.5) this.sole(s, F.pitch * run + jumps * 0.6 * ease(J.feet * 8), r, q * (0.16 - 0.1 * run));
      // arms: hanging loosely, bent and counter-swinging while running
      const o = q > 0 ? R : L, sw = o.z / 0.4, t = V(q * (0.27 - 0.05 * run), h - 0.13 + run * (0.27 + 0.1 * sw), 0.07 + run * (0.1 + 0.3 * sw) + shift), pole = V(q * (0.6 + 0.2 * run), h + 0.1, -1); let curl = 0.42 + 0.7 * run; const go = (p: Vector3, k: number, bend: Vector3) => { if (k > 0.01) { t.lerp(p, k); pole.lerp(bend, k); } };
      if (i.reach) go(V(q * 0.2 + 0.04 * Math.sin(T * 9 + q), h + 0.52 + 0.05 * Math.sin(T * 11 + q), 0.56), i.reach, V(q * 0.7, h, -0.4)); if (mood === 0) go(V(q * (0.34 + 0.08 * J.up), h + 0.3 + 0.78 * J.up, 0.2 - 0.06 * J.up), ch, V(q * 1.2, h + 0.4, -0.3)); else if (mood === 1) go(q < 0 ? V(-0.3, h + 0.62 + 0.36 * pump, 0.2) : V(0.27, h + 0.06, 0.02), ch, V(q * 1.1, h + 0.2, q < 0 ? -0.1 : -0.6)); else if (mood === 2) go(V(q * (0.035 + 0.15 * pump), h + 0.33, 0.34), ch, V(q * 0.55, h - 0.5, -0.1)); else go(q > 0 ? V(0.42 + 0.13 * Math.sin(T * 6.5), h + 0.86, 0.16) : V(-0.27, h - 0.1, 0.07), ch, V(q * 1.1, h + 0.3, -0.2));
      go(V(q * (0.55 + 0.1 * flap), h + 0.6 + 0.4 * flap, 0.1 * flap), fl, V(q * 1.2, h + 0.6, -0.2)); if (i.hold) { t.set(q * 0.24, h + 0.28 + bob * 0.5, 0.42); pole.set(q * 0.7, h, -1); } if (mood === 1 && q < 0) curl = curl * (1 - ch) + 1.35 * ch; else curl *= 1 - ch * 0.75; this.shrug(s, this.world(t, r)); this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', this.world(t, r), this.world(pole, r)); this.curl(s, curl);
    }
    this.blend(dt, false);
    const f = this.face; Object.assign(f, NEUTRAL); f.mouthSmile = 0.55 + 0.45 * ch; f.jawOpen = ch * (0.25 + 0.3 * pump) + (i.talk ?? 0) * (0.25 + 0.25 * Math.sin(i.time * 19)); f.browUp = 0.4 * ch + fl; f.eyeWide = fl; f.browDown = 0.5 * run * (1 - fl); this.applyFace(dt);
  }
  /** Tumbling body after a crash: bones follow the recorded physics parts. */
  ragdoll(parts: { p: Vector3; q: Quaternion }[], frame: Object3D, dt: number) {
    this.enter('doll', 0.12); this.reset(); this.scale = 1; const r = this.root, inv = frame.getWorldQuaternion(new Quaternion()).invert(), P0 = frame.worldToLocal(parts[0].p.clone()); r.quaternion.copy(inv.multiply(parts[0].q)); r.position.copy(P0).sub(this.hipRest.clone().applyQuaternion(r.quaternion)); r.updateMatrixWorld(true);
    const dir = (k: number, d: number) => V(0, d, 0).applyQuaternion(parts[k].q); const map: [string, string, number, number][] = [['Spine', 'Spine2', 1, 1], ['Neck', 'Head', 2, 1], ['LeftArm', 'LeftForeArm', 3, -1], ['LeftForeArm', 'LeftHand', 4, -1], ['RightArm', 'RightForeArm', 5, -1], ['RightForeArm', 'RightHand', 6, -1], ['LeftUpLeg', 'LeftLeg', 7, -1], ['LeftLeg', 'LeftFoot', 8, -1], ['RightUpLeg', 'RightLeg', 9, -1], ['RightLeg', 'RightFoot', 10, -1]];
    for (const [b, c, k, d] of map) this.aim(this.bones[b], this.bones[c], dir(k, d)); this.blend(dt, true); const f = this.face; Object.assign(f, NEUTRAL); f.jawOpen = 1; f.eyeWide = 1; f.browUp = 1; f.mouthFunnel = 0.4; this.applyFace(dt); this.last = -1;
  }
  private cur = { ...NEUTRAL };
  private applyFace(dt: number) {
    this.blink -= dt; const bl = this.blink < 0.14 && this.blink > 0 ? 1 : 0; if (this.blink < 0) this.blink = 1.6 + Math.random() * 3; if (this.face.eyeWide < 0.5) this.face.eyeBlinkLeft = this.face.eyeBlinkRight = bl;
    for (const k in this.cur) this.cur[k] += (this.face[k] - this.cur[k]) * Math.min(1, dt * (k.startsWith('eyeB') ? 40 : 13)); for (const m of this.morphs) for (const [k, v] of Object.entries(this.cur)) { const i = m.morphTargetDictionary![k]; if (i !== undefined) m.morphTargetInfluences![i] = v; }
  }
  /** Puts the frying pan into the right hand. The handle (origin of the pan, pan ahead on +z, inside up) lies across the palm and points past the thumb. */
  hold(pan: Object3D) {
    const H = this.bones.RightHand, h = this.bones.RightFingers ?? H, th = this.bones.RightThumb; this.pan = pan; this.root.updateMatrixWorld(true); const at = (b: Object3D) => b.getWorldPosition(V()), a = at(H), f = at(h).sub(a), side = th ? at(th).sub(a) : V(0, 0, 1), d = f.clone().normalize(), palm = side.clone().cross(d).normalize(); side.addScaledVector(d, -side.dot(d)).normalize();
    const z = side.multiplyScalar(0.8).addScaledVector(d, 0.6).normalize(), y = palm.clone().negate().addScaledVector(z, palm.dot(z)).normalize(), x = y.clone().cross(z), q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)), to = h.parent === H ? H : h; to.add(pan);
    pan.quaternion.copy(to.getWorldQuaternion(new Quaternion()).invert().multiply(q)); pan.scale.setScalar(1 / to.getWorldScale(V()).x); pan.position.copy(to.worldToLocal(a.addScaledVector(f, 0.78).addScaledVector(palm, 0.028)));
  }
  headPos(o = V()) { return this.bones.Head.getWorldPosition(o); }
  setLook(x: number) { this.look.x = x; }
}
