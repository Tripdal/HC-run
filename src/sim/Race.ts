import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { ITEMS, MAX_ITEMS, type ItemId } from '../config/items.ts';
import { OBSTACLES, PICKUPS, SCAMMERS, SHORTCUT_PICKUPS, TRAM, type ObstacleKind, type Pickup } from '../config/track.ts';
import { buildStatic, GROUP, groups } from './collision.ts';
import { ANIM, type Anim, type SimEvent } from './events.ts';
import { clamp, rng, smooth } from './rng.ts';
import { score, type ScoreParts } from './scoring.ts';
import { Tower, towerPoses, type Pose } from './Tower.ts';
import type { Track } from './Track.ts';

export const DT = 1 / 60;
const GRAVITY = 13.5, CART_MASS = 135, WHEEL_R = 0.1;
export const WHEELS = [new Vector3(0.36, 0.34, 0.58), new Vector3(-0.36, 0.34, 0.58), new Vector3(0.36, 0.34, -0.52), new Vector3(-0.36, 0.34, -0.52)];
const REST = 0.34;
export interface Input { steer: number; brake: boolean; push: boolean; hit: boolean }

/** Half sizes and mass of street objects. Mass 0 = immovable. */
export const OBSTACLE_SHAPES: Record<ObstacleKind, { half: [number, number, number]; mass: number }> = {
  stall: { half: [1.25, 1.2, 1.0], mass: 0 }, crate: { half: [0.36, 0.28, 0.28], mass: 9 }, barrel: { half: [0.3, 0.42, 0.3], mass: 16 },
  bollard: { half: [0.14, 0.45, 0.14], mass: 0 }, table: { half: [0.75, 0.42, 0.75], mass: 14 }, planter: { half: [0.45, 0.35, 0.45], mass: 0 },
  cone: { half: [0.17, 0.32, 0.17], mass: 2.5 }, parkedTram: { half: [1.15, 1.6, 4.4], mass: 0 }, fountain: { half: [2.2, 1.2, 2.2], mass: 0 },
  basket: { half: [0.26, 0.2, 0.26], mass: 4 }, bicycle: { half: [0.18, 0.5, 0.85], mass: 13 }, statue: { half: [0.8, 2, 0.8], mass: 0 }, lamp: { half: [0.1, 2, 0.1], mass: 0 },
  truck: { half: [0.9, 1.2, 1.45], mass: 0 }, van: { half: [1.08, 1.15, 2.55], mass: 0 }, bus: { half: [1.06, 1.3, 3.5], mass: 0 },
};
export interface PropBody { kind: ObstacleKind; body: RAPIER.RigidBody; moved: boolean; p0: Vector3 }
export interface Loose { item: ItemId; body: RAPIER.RigidBody; born: number; id: number }
export interface ScammerState { id: number; state: 'idle' | 'run' | 'grab' | 'flee' | 'hit' | 'gone'; p: Vector3; v: Vector3; h: number; t: number; side: number; item: ItemId | null; spin: number }
export interface PickupState { def: Pickup; id: number; p: Vector3; taken: boolean }

/** Ragdoll parts: half height, radius, start offset from the hips, parent, joint position from the hips. */
export const DOLL = [
  { n: 'Hips', hh: 0.07, r: 0.15, o: [0, 0, 0], j: null, par: -1, m: 14 },
  { n: 'Spine1', hh: 0.14, r: 0.16, o: [0, 0.32, 0], j: [0, 0.14, 0], par: 0, m: 24 },
  { n: 'Head', hh: 0.04, r: 0.12, o: [0, 0.72, 0], j: [0, 0.57, 0], par: 1, m: 6 },
  { n: 'LeftArm', hh: 0.11, r: 0.05, o: [0.24, 0.34, 0], j: [0.22, 0.48, 0], par: 1, m: 3 },
  { n: 'LeftForeArm', hh: 0.11, r: 0.045, o: [0.24, 0.07, 0], j: [0.24, 0.2, 0], par: 3, m: 2 },
  { n: 'RightArm', hh: 0.11, r: 0.05, o: [-0.24, 0.34, 0], j: [-0.22, 0.48, 0], par: 1, m: 3 },
  { n: 'RightForeArm', hh: 0.11, r: 0.045, o: [-0.24, 0.07, 0], j: [-0.24, 0.2, 0], par: 5, m: 2 },
  { n: 'LeftUpLeg', hh: 0.16, r: 0.075, o: [0.1, -0.26, 0], j: [0.1, -0.05, 0], par: 0, m: 8 },
  { n: 'LeftLeg', hh: 0.16, r: 0.06, o: [0.1, -0.68, 0], j: [0.1, -0.48, 0], par: 7, m: 5 },
  { n: 'RightUpLeg', hh: 0.16, r: 0.075, o: [-0.1, -0.26, 0], j: [-0.1, -0.05, 0], par: 0, m: 8 },
  { n: 'RightLeg', hh: 0.16, r: 0.06, o: [-0.1, -0.68, 0], j: [-0.1, -0.48, 0], par: 9, m: 5 },
] as const;
export const SEAT = new Vector3(0, 0.62, -0.3);

const UP = new Vector3(0, 1, 0);
const v3 = (v: { x: number; y: number; z: number }, o = new Vector3()) => o.set(v.x, v.y, v.z);

export class Race {
  world: RAPIER.World; track: Track; cart: RAPIER.RigidBody; tower = new Tower();
  time = 0; started = false; finished = false; finishTime = 0;
  pos = new Vector3(); quat = new Quaternion(); vel = new Vector3(); speed = 0; steer = 0;
  prevPos = new Vector3(); prevQuat = new Quaternion();
  wheelY = [0, 0, 0, 0]; grounded = 4; airTime = 0; airTotal = 0; braking = false;
  s = 0; d = 0; branch = false; progress = 0;
  pickups: PickupState[] = []; props: PropBody[] = []; loose: Loose[] = []; scammers: ScammerState[] = [];
  doll: RAPIER.RigidBody[] = []; dollUntil = 0;
  swingT = 9; swingSide = 1; hits = 0; collected = 0; stolen = 0; lost = 0;
  events: SimEvent[] = []; poses: Pose[] = [];
  delivered: ItemId[] = [];
  /** Slow motion requested by the simulation; the caller decides how to apply it. */
  slowUntil = -1; slowScale = 1;
  tram = { p: new Vector3(), h: 0, active: false, body: null as RAPIER.RigidBody | null };
  private rnd = rng(77); private lastVel = new Vector3(); private accX = 0; private accZ = 0; private stuck = 0; private lastS = 6; private safe = 0; private looseId = 0; private hitQueued = false;

  constructor(track: Track) {
    this.track = track;
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }); this.world.timestep = DT;
    buildStatic(this.world, track);
    const st = track.point(8, 0, 0.5), h = track.main.at(8).h;
    this.cart = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(st.x, st.y, st.z).setRotation(new Quaternion().setFromAxisAngle(UP, h)).setCcdEnabled(true).setCanSleep(false).setAngularDamping(0.6));
    this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(0.33, 0.2, 0.6, 0.08).setTranslation(0, 0.62, 0).setDensity(0).setFriction(0.05).setRestitution(0.25).setCollisionGroups(groups(GROUP.CART, GROUP.STATIC | GROUP.PROP | GROUP.LOOSE)), this.cart);
    this.massUpdate();
    const add = (def: Pickup, id: number, br: boolean) => this.pickups.push({ def, id, p: track.point(def.s, def.d, 0, br), taken: false });
    PICKUPS.forEach((p, i) => add(p, i, false)); SHORTCUT_PICKUPS.forEach((p, i) => add(p, PICKUPS.length + i, true));
    for (const o of OBSTACLES) this.addProp(o.kind, track.point(o.s, o.d), track.main.at(o.s).h + (o.rot ? (o.rot * Math.PI) / 2 : 0));
    SCAMMERS.forEach((q, i) => { const p = track.main.at(q.s); this.scammers.push({ id: i, state: 'idle', p: track.point(q.s, q.side * (p.hw - 0.5)), v: new Vector3(), h: p.h - q.side * Math.PI / 2, t: 0, side: q.side, item: null, spin: 0 }); });
    this.tram.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(1.15, 1.6, 4.2).setTranslation(0, 1.7, 0).setFriction(0.05).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), this.tram.body);
    this.moveTram(); this.readCart(); this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
  }

  private addProp(kind: ObstacleKind, p: Vector3, h: number) {
    const sh = OBSTACLE_SHAPES[kind], q = new Quaternion().setFromAxisAngle(UP, h);
    const d = sh.mass ? RAPIER.RigidBodyDesc.dynamic().setSleeping(true).setLinearDamping(0.25).setAngularDamping(0.5) : RAPIER.RigidBodyDesc.fixed();
    const body = this.world.createRigidBody(d.setTranslation(p.x, p.y + sh.half[1] + 0.01, p.z).setRotation(q));
    const c = kind === 'barrel' ? RAPIER.ColliderDesc.cylinder(sh.half[1], sh.half[0]) : RAPIER.ColliderDesc.cuboid(...sh.half);
    this.world.createCollider(c.setMass(Math.max(sh.mass, 0.001)).setFriction(sh.mass ? 0.6 : 0.05).setRestitution(0.3).setCollisionGroups(groups(sh.mass ? GROUP.PROP : GROUP.STATIC, 0xffff)), body);
    this.props.push({ kind, body, moved: false, p0: v3(body.translation()) });
  }
  private massUpdate() {
    const m = CART_MASS + this.tower.mass;
    this.cart.setAdditionalMassProperties(m, { x: 0, y: 0.34, z: 0 }, { x: m * 0.24, y: m * 0.22, z: m * 0.13 }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }
  get load() { return this.tower.mass; }
  get anim(): Anim {
    if (this.dollUntil > this.time) return ANIM.ragdoll;
    if (this.swingT < 0.45) return this.swingSide > 0 ? ANIM.swingL : ANIM.swingR;
    if (this.finished) return ANIM.cheer;
    if (this.airTime > 0.22) return ANIM.air;
    if (this.tower.levels.length && this.tower.stress > 0.72) return ANIM.panic;
    if (this.braking) return ANIM.brake;
    if (this.speed < 3 && this.started) return ANIM.push;
    return ANIM.ride;
  }
  emit(e: SimEvent) { this.events.push(e); }

  private readCart() { v3(this.cart.translation(), this.pos); const r = this.cart.rotation(); this.quat.set(r.x, r.y, r.z, r.w); v3(this.cart.linvel(), this.vel); }

  step(inp: Input) {
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    if (this.started) this.time += DT;
    const crashed = this.dollUntil > this.time;
    this.steer += clamp((crashed ? 0 : inp.steer) - this.steer, -DT * 7, DT * 7);
    this.braking = (inp.brake || this.finished || !this.started) && !crashed;
    this.drive(this.started && inp.push && !crashed && !this.finished, crashed);
    this.lastVel.copy(this.vel);
    this.moveTram();
    this.world.step();
    this.readCart();
    this.impacts(crashed);
    this.where();
    if (this.started) { this.pickup(crashed); this.swing(inp.hit && !crashed); this.scam(crashed); }
    this.stack();
    this.cleanup(this.dollUntil > this.time, inp); // not `crashed`: a crash may have started in this very step
  }

  private moveTram() {
    const s = TRAM.s0 - Math.max(0, this.time - TRAM.start) * TRAM.speed, on = this.started && this.time > TRAM.start - 2 && s > TRAM.s1;
    this.tram.active = on; const b = this.tram.body!;
    if (!on) { b.setNextKinematicTranslation({ x: 0, y: -50, z: 0 }); this.tram.p.set(0, -50, 0); return; }
    this.track.point(s, TRAM.d, 0, false, this.tram.p); this.tram.h = this.track.main.at(s).h;
    b.setNextKinematicTranslation(this.tram.p); b.setNextKinematicRotation(new Quaternion().setFromAxisAngle(UP, this.tram.h));
  }

  private drive(push: boolean, crashed: boolean) {
    const c = this.cart, m = CART_MASS + this.load, heavy = this.load / CART_MASS;
    const fwd = new Vector3(0, 0, 1).applyQuaternion(this.quat), upv = new Vector3(0, 1, 0).applyQuaternion(this.quat), left = new Vector3(1, 0, 0).applyQuaternion(this.quat);
    const ang = v3(c.angvel()), k = (m / 4) * GRAVITY / 0.075, damp = 2 * 0.42 * Math.sqrt((k * m) / 4), n = new Vector3(), o = new Vector3(), pv = new Vector3(), r = new Vector3();
    const imp = new Vector3(), tq = new Vector3(), com = this.pos.clone().addScaledVector(upv, 0.34); let on = 0;
    const down = { x: -upv.x, y: -upv.y, z: -upv.z };
    for (let i = 0; i < 4; i++) {
      o.copy(WHEELS[i]).applyQuaternion(this.quat).add(this.pos);
      const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(o, down), REST + 0.12, true, undefined, groups(GROUP.CART, GROUP.STATIC), undefined, c);
      if (!hit) { this.wheelY[i] += (-(REST - WHEEL_R + 0.06) - this.wheelY[i]) * 0.3; continue; }
      const d = hit.timeOfImpact; this.wheelY[i] = -(d - WHEEL_R);
      if (d > REST + 0.02 || hit.normal.y < 0.3) continue;
      on++; n.add(v3(hit.normal, r)); r.copy(o).sub(com); pv.copy(ang).cross(r).add(this.vel);
      const f = clamp(k * (REST - d) - damp * pv.dot(upv), 0, m * 60) * DT, j = upv.clone().multiplyScalar(f);
      imp.add(j); tq.add(r.cross(j));
    }
    this.grounded = on;
    if (on) {
      n.normalize(); const f = fwd.clone().addScaledVector(n, -fwd.dot(n)).normalize(), l = left.clone().addScaledVector(n, -left.dot(n)).normalize(), g = on / 4;
      const vf = this.vel.dot(f), vl = this.vel.dot(l), va = Math.abs(vf);
      const muLat = (12.5 / (1 + heavy * 0.42)) * g, brake = (10.5 / Math.pow(1 + heavy, 0.85)) * g;
      let a = -(0.14 + 0.0034 * va * va * (CART_MASS / m)) * Math.sign(vf) * Math.min(1, va);
      if (this.braking) a -= Math.sign(vf) * Math.min(brake, va / DT);
      if (push && vf < 7) a += 4.2 * (1 - vf / 7) / (1 + heavy * 0.25);
      if (crashed) a -= Math.sign(vf) * Math.min(3, va / DT);
      imp.addScaledVector(f, a * m * DT); imp.addScaledVector(l, clamp(-vl / 0.1, -muLat, muLat) * m * DT);
      const dir = vf < -0.5 ? -1 : 1, curv = Math.min(0.3, (10.6 / (1 + heavy * 0.42)) / Math.max(va * va, 1));
      const want = -this.steer * curv * Math.max(va, 1.2) * dir * (this.braking ? 1.12 : 1), have = ang.dot(n), blend = 1 - Math.exp(-DT * (11 / (1 + heavy * 0.6)));
      // yaw is set directly for crisp steering; roll and pitch stay physical
      ang.addScaledVector(n, (want - have) * blend * g);
    }
    // keep the cart upright: strong on the ground, gentle in the air
    const ref = on ? n : UP, ax = upv.clone().cross(ref), rate = on ? 9 : 3.2;
    const spin = ang.dot(upv); ang.addScaledVector(upv, -spin); ang.multiplyScalar(on ? 0.93 : 0.985).addScaledVector(ax, rate * DT * (on ? 3 : 2)); ang.addScaledVector(upv, on ? spin : spin * 0.99 - this.steer * DT * 1.2);
    c.setAngvel(ang, true); c.applyImpulse(imp, true); c.applyTorqueImpulse(tq, true);
    if (!on) { this.airTime += DT; } else { if (this.airTime > 0.3 && this.started) { this.airTotal += this.airTime; this.emit({ t: this.time, k: 'jump', air: this.airTime }); } this.airTime = 0; }
  }

  private impacts(crashed: boolean) {
    const dv = this.vel.clone().sub(this.lastVel); dv.y += GRAVITY * DT; const flat = Math.hypot(dv.x, dv.z);
    this.speed = this.vel.length();
    const inv = this.quat.clone().invert(), a = dv.clone().applyQuaternion(inv).divideScalar(DT), w = 0.18;
    this.accX += (clamp(a.x, -45, 45) - this.accX) * w; this.accZ += (clamp(a.z, -45, 45) - this.accZ) * w;
    if (dv.y > 3 && this.started) { const j = Math.min(dv.y, 9) * 0.032; this.tower.kick((this.rnd() - 0.5) * j * 6, (this.rnd() - 0.3) * j * 4); }
    if (crashed || !this.started) return;
    if (flat > 6.8 && this.time > 1) this.crash(flat);
    else if (flat > 2.2) { this.emit({ t: this.time, k: 'bump', v: flat }); const b = dv.applyQuaternion(inv); this.tower.kick(-b.x * 0.1, -b.z * 0.1); }
  }
  private crash(v: number) {
    this.emit({ t: this.time, k: 'crash', v }); this.dollUntil = this.time + 2.7; this.slow(1.5, 0.3);
    if (this.tower.levels.length) this.collapse(0, this.lastVel);
    const hq = this.quat, base = SEAT.clone().applyQuaternion(hq).add(this.pos); base.y += 0.25;
    this.doll = DOLL.map((b) => {
      const p = new Vector3(b.o[0], b.o[1], b.o[2]).applyQuaternion(hq).add(base);
      const rb = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(hq).setLinvel(this.lastVel.x * 0.92, Math.max(this.lastVel.y, 0) + 3.4 + v * 0.16, this.lastVel.z * 0.92).setAngvel({ x: (this.rnd() - 0.2) * 5, y: (this.rnd() - 0.5) * 4, z: (this.rnd() - 0.5) * 4 }).setAngularDamping(1.4).setLinearDamping(0.15));
      this.world.createCollider(RAPIER.ColliderDesc.capsule(b.hh, b.r).setMass(b.m).setFriction(0.8).setRestitution(0.35).setCollisionGroups(groups(GROUP.DOLL, GROUP.STATIC | GROUP.PROP)), rb);
      return rb;
    });
    DOLL.forEach((b, i) => { if (b.par < 0) return; const j = b.j as unknown as number[], pa = DOLL[b.par as 0].o, me = b.o; this.world.createImpulseJoint(RAPIER.JointData.spherical({ x: j[0] - pa[0], y: j[1] - pa[1], z: j[2] - pa[2] }, { x: j[0] - me[0], y: j[1] - me[1], z: j[2] - me[2] }), this.doll[b.par], this.doll[i], true); });
  }
  private slow(d: number, k: number) { this.slowUntil = this.time + d * k; this.slowScale = k; }

  private collapse(from: number, vel: Vector3) {
    this.updatePoses(); const n = this.tower.levels.length;
    for (let i = from; i < n; i++) {
      const it = this.tower.levels[i], d = ITEMS[it.item], ps = this.poses[i], p = ps.p.clone().applyQuaternion(this.quat).add(this.pos), q = this.quat.clone().multiply(ps.q);
      const rel = new Vector3((it.ax * 5 + it.vx) * (i - from + 1) * 0.45, 1.1 + 0.35 * (i - from), (it.az * 4 + it.vz) * 0.5).applyQuaternion(this.quat);
      this.addLoose(it.item, p, q, vel.clone().multiplyScalar(0.9).add(rel), d.mass);
    }
    this.tower.levels.length = from; this.lost += n - from; this.emit({ t: this.time, k: 'collapse', from, count: n - from }); this.massUpdate();
  }
  private addLoose(item: ItemId, p: Vector3, q: Quaternion, v: Vector3, mass: number) {
    const d = ITEMS[item];
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x, v.y, v.z).setAngvel({ x: (this.rnd() - 0.5) * 4, y: (this.rnd() - 0.5) * 3, z: (this.rnd() - 0.5) * 4 }).setAngularDamping(0.3));
    this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(d.size[0] / 2 - 0.03, d.size[1] / 2 - 0.03, d.size[2] / 2 - 0.03, 0.03).setMass(mass).setFriction(0.55).setRestitution(0.28).setCollisionGroups(groups(GROUP.LOOSE, GROUP.STATIC | GROUP.PROP | GROUP.LOOSE)), body);
    this.loose.push({ item, body, born: this.time, id: this.looseId++ });
  }

  private where() {
    const l = this.track.locate(this.pos.x, this.pos.z, this.progress, this.branch);
    this.s = l.s; this.d = l.d; this.branch = l.branch; if (l.main > this.progress - 60) this.progress = l.main;
    if (!this.finished && this.started && this.progress >= this.track.finish) {
      this.finished = true; this.finishTime = this.time; this.delivered = this.tower.levels.map((q) => q.item); this.emit({ t: this.time, k: 'finish', delivered: this.delivered.length });
    }
  }
  private pickup(crashed: boolean) {
    if (crashed || this.finished) return;
    for (const p of this.pickups) if (!p.taken && Math.abs(p.p.x - this.pos.x) < 3 && Math.hypot(p.p.x - this.pos.x, p.p.z - this.pos.z) < 1.35 && Math.abs(p.p.y - this.pos.y) < 1.8 && this.tower.levels.length < MAX_ITEMS) {
      p.taken = true; this.collected++; this.tower.add(p.def.item, this.rnd); this.massUpdate(); this.emit({ t: this.time, k: 'pickup', item: p.def.item, id: p.id });
    }
  }
  private swing(hit: boolean) {
    const before = this.swingT; this.swingT += DT;
    if (hit) this.hitQueued = true;
    if (this.hitQueued && this.swingT > 0.55) {
      this.hitQueued = false; this.swingT = 0; const t = this.nearestScammer(6);
      if (t) { const l = t.p.clone().sub(this.pos).applyQuaternion(this.quat.clone().invert()); this.swingSide = l.x > 0 ? 1 : -1; } else this.swingSide = -this.swingSide as 1 | -1;
      this.emit({ t: this.time, k: 'swing', side: this.swingSide });
    }
    if (before < 0.16 && this.swingT >= 0.16) {
      for (const sc of this.scammers) if ((sc.state === 'run' || sc.state === 'grab' || (sc.state === 'flee' && sc.item)) && sc.p.distanceTo(this.pos) < 3.3) {
        if (sc.item) { this.tower.add(sc.item, this.rnd); this.stolen--; this.massUpdate(); sc.item = null; }
        const away = sc.p.clone().sub(this.pos).setY(0).normalize(); sc.state = 'hit'; sc.t = 0; sc.spin = 9 + this.rnd() * 6;
        sc.v.copy(this.vel).multiplyScalar(0.55).addScaledVector(away, 7); sc.v.y = 6.5; this.hits++; this.emit({ t: this.time, k: 'hit' }); this.slow(0.55, 0.4);
      }
    }
  }
  private nearestScammer(r: number) { let b: ScammerState | null = null; for (const q of this.scammers) if (q.state === 'run' || q.state === 'grab' || q.state === 'flee') { const d = q.p.distanceTo(this.pos); if (d < r) { r = d; b = q; } } return b; }

  private scam(crashed: boolean) {
    for (const q of this.scammers) {
      if (q.state === 'gone') continue;
      if (q.state === 'idle') { const ds = SCAMMERS[q.id].s - this.progress; if (ds < 15 + this.speed * 0.45 && ds > -5 && this.tower.levels.length && !crashed && !this.finished) { q.state = 'run'; q.t = 0; this.emit({ t: this.time, k: 'scammer', id: q.id }); } continue; }
      q.t += DT;
      const loc = () => { const l = this.track.main.project(q.p.x, q.p.z, SCAMMERS[q.id].s, 90); const hw = this.track.main.at(l.s).hw - 0.35, d = clamp(l.d, -hw, hw), on = this.track.point(l.s, d); q.p.x = on.x; q.p.z = on.z; return on.y; };
      if (q.state === 'run' || q.state === 'grab') {
        const tgt = new Vector3(q.side * 1.05, 0, 0.5).applyQuaternion(this.quat).add(this.pos), to = tgt.clone().addScaledVector(this.vel, q.state === 'run' ? 0.22 : 0).sub(q.p).setY(0), dist = to.length();
        if (q.state === 'run') {
          const sp = Math.min(this.speed + 5.5, 19); q.v.lerp(to.normalize().multiplyScalar(Math.min(sp, dist * 7)), 0.14); q.p.addScaledVector(q.v, DT);
          if (tgt.setY(q.p.y).distanceTo(q.p) < 0.85) { q.state = 'grab'; q.t = 0; } else if (q.t > 4.5 || !this.tower.levels.length || crashed) { q.state = 'flee'; q.t = 0; }
        } else {
          q.p.x = tgt.x; q.p.z = tgt.z; q.v.copy(this.vel); this.tower.kick(q.side * DT * 0.55 * Math.sin(q.t * 11), 0);
          if (!this.tower.levels.length || crashed) { q.state = 'flee'; q.t = 0; }
          else if (q.t > 1.25) { const it = this.tower.levels.pop()!; q.item = it.item; this.stolen++; this.massUpdate(); this.emit({ t: this.time, k: 'steal', item: it.item }); q.state = 'flee'; q.t = 0; }
        }
        q.p.y = loc(); if (q.v.lengthSq() > 0.2) q.h = Math.atan2(q.v.x, q.v.z);
      } else if (q.state === 'flee') {
        const m = this.track.main.project(q.p.x, q.p.z, SCAMMERS[q.id].s, 120), p = this.track.main.at(m.s), out = new Vector3(q.side * Math.cos(p.h), 0, -q.side * Math.sin(p.h));
        q.v.lerp(out.multiplyScalar(4.5).add(new Vector3(Math.sin(p.h), 0, Math.cos(p.h)).multiplyScalar(2.2)), 0.07); q.p.addScaledVector(q.v, DT); q.p.y = loc(); q.h = Math.atan2(q.v.x, q.v.z); if (q.t > 5) q.state = 'gone';
      } else if (q.state === 'hit') {
        q.v.y -= GRAVITY * DT; q.p.addScaledVector(q.v, DT); const y = loc();
        if (q.p.y < y) { q.p.y = y; q.v.y = Math.abs(q.v.y) > 2 ? -q.v.y * 0.35 : 0; q.v.x *= 0.6; q.v.z *= 0.6; q.spin *= 0.45; } if (q.t > 6) q.state = 'gone';
      }
    }
  }
  updatePoses() { const l = this.tower.levels; towerPoses(l.map((q) => q.item), l.flatMap((q) => [q.ax, q.az]), l.map((q) => q.drop), this.poses); }

  private stack() {
    const upv = new Vector3(0, 1, 0).applyQuaternion(this.quat), left = new Vector3(1, 0, 0).applyQuaternion(this.quat), fwd = new Vector3(0, 0, 1).applyQuaternion(this.quat); void upv;
    const soft = this.finished ? 0.5 : 1;
    const j = this.tower.step(DT, this.accX * soft, this.accZ * 0.8 * soft, clamp(-left.y, -0.5, 0.5), clamp(-fwd.y, -0.5, 0.5) * 0.5);
    if (j >= 0 && this.started && !this.finished) { this.collapse(j, this.vel); this.slow(1.3, 0.28); }
    this.updatePoses();
  }
  private cleanup(crashed: boolean, inp: Input) {
    for (let i = this.loose.length - 1; i >= 0; i--) if (this.time - this.loose[i].born > 9) { this.world.removeRigidBody(this.loose[i].body); this.loose.splice(i, 1); }
    for (const p of this.props) if (!p.moved && p.body.isDynamic() && !p.body.isSleeping() && v3(p.body.translation()).distanceToSquared(p.p0) > 0.02) p.moved = true;
    if (!crashed && this.doll.length) { for (const b of this.doll) this.world.removeRigidBody(b); this.doll = []; this.respawn(); }
    if (!this.started || this.finished) return;
    if (this.progress > this.lastS + 1.2) { this.lastS = this.progress; this.stuck = 0; } else if (!inp.brake) this.stuck += DT;
    const y = this.branch ? this.track.cutY(this.s, this.d) : this.track.mainY(this.s, clamp(this.d, -12, 12)), p = this.track.main.at(this.progress);
    if (this.grounded > 2 && Math.abs(this.d) < p.hw - 1) this.safe = this.progress;
    const upy = 1 - 2 * (this.quat.x ** 2 + this.quat.z ** 2);
    if (!crashed && (this.stuck > 5 || this.pos.y < y - 2.5 || (upy < 0.25 && this.grounded === 0 && this.speed < 2))) this.respawn();
  }
  respawn() {
    const s = Math.max(6, this.safe + 1), inCut = false, free = (d: number) => this.props.every((q) => q.body.isDynamic() || v3(q.body.translation()).distanceTo(this.track.point(s, d, 1)) > 3.2 + (q.kind === 'parkedTram' ? 3 : 0)); void inCut;
    const d = [0, 2, -2, 3.5, -3.5].find(free) ?? 0, p = this.track.point(s, d, 0.35), q = this.track.main.at(s), rot = new Quaternion().setFromAxisAngle(UP, q.h);
    this.cart.setTranslation(p, true); this.cart.setRotation(rot, true); this.cart.setLinvel({ x: Math.sin(q.h) * 5, y: 0, z: Math.cos(q.h) * 5 }, true); this.cart.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.readCart(); this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.lastVel.copy(this.vel); this.accX = this.accZ = 0; this.stuck = 0; this.branch = false; this.progress = s; this.lastS = s; this.airTime = 0;
    this.emit({ t: this.time, k: 'respawn' });
  }
  result(): ScoreParts { return score({ delivered: this.delivered, time: this.finishTime || this.time, hits: this.hits, air: this.airTotal, finished: this.finished }, this.collected); }
  /** 0..1, how much slow motion right now. */
  timeScale() { return this.time < this.slowUntil ? this.slowScale : smooth(0, 0.25, this.time - this.slowUntil) * (1 - this.slowScale) + this.slowScale; }
  dispose() { this.world.free(); }
}
let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());
