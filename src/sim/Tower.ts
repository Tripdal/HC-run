import { Quaternion, Vector3 } from 'three';
import { ITEMS, type ItemId } from '../config/items.ts';
import { clamp } from './rng.ts';

/** One stacked item. (ax, az) is its lean against the item below, in radians, sideways and forward. */
export interface Level { item: ItemId; ax: number; az: number; vx: number; vz: number; drop: number }
export interface Pose { p: Vector3; q: Quaternion }

const G = 9.81, STIFF = 84, DAMP = 0.2, LIMIT = 0.178;

/**
 * The tower is a chain of coupled inverted pendulums. Every joint carries everything above it:
 * more height means a softer joint, a narrow base means a lower tipping limit.
 */
export class Tower {
  levels: Level[] = [];
  /** 0 = calm, 1 = about to fall. */
  stress = 0;
  get mass() { let m = 0; for (const l of this.levels) m += ITEMS[l.item].mass; return m; }
  get points() { let m = 0; for (const l of this.levels) m += ITEMS[l.item].points; return m; }
  get height() { let m = 0; for (const l of this.levels) m += ITEMS[l.item].size[1]; return m; }

  add(item: ItemId, rnd: () => number) {
    this.levels.push({ item, ax: (rnd() - 0.5) * 0.05, az: (rnd() - 0.5) * 0.04, vx: (rnd() - 0.5) * 0.5, vz: 0, drop: 0.7 });
    for (const l of this.levels) { l.vx += (rnd() - 0.5) * 0.16; l.vz += (rnd() - 0.5) * 0.12; }
  }
  /** Mass and centre-of-mass height above joint i. */
  above(i: number) {
    let m = 0, mh = 0, h = 0;
    for (let j = i; j < this.levels.length; j++) { const d = ITEMS[this.levels[j].item]; m += d.mass; mh += d.mass * (h + d.size[1] / 2); h += d.size[1]; }
    return { m, h: mh / m, total: h };
  }
  limit(i: number, axis: 0 | 2) {
    const d = ITEMS[this.levels[i].item], b = i ? ITEMS[this.levels[i - 1].item] : null;
    const base = Math.min(d.size[axis], b ? b.size[axis] : 0.95, 1.0);
    return LIMIT * clamp(base / 0.6, 0.6, 1.45);
  }
  /** ax/az: acceleration of the cart in its own frame. Returns the joint that broke, or -1. */
  step(dt: number, accX: number, accZ: number, tiltX: number, tiltZ: number): number {
    let cx = tiltX, cz = tiltZ, broke = -1, stress = 0;
    for (let i = 0; i < this.levels.length; i++) {
      const l = this.levels[i], { h } = this.above(i), hh = Math.max(h, 0.25), w2 = STIFF / Math.pow(hh, 1.5), c = 2 * DAMP * Math.sqrt(w2);
      l.vx += dt * ((-accX + G * cx * 0.35) / Math.max(hh, 0.45) - w2 * l.ax - c * l.vx);
      l.vz += dt * ((-accZ + G * cz * 0.35) / Math.max(hh, 0.45) - w2 * l.az - c * l.vz);
      l.ax += l.vx * dt; l.az += l.vz * dt; cx += l.ax; cz += l.az;
      l.drop = Math.max(0, l.drop - dt * (1.5 + (0.7 - l.drop) * 9));
      const q = Math.max(Math.abs(l.ax) / this.limit(i, 0), Math.abs(l.az) / (this.limit(i, 2) * 1.35));
      if (q > stress) stress = q;
      if (q > 1 && broke < 0) broke = i;
    }
    this.stress += (clamp(stress, 0, 1.2) - this.stress) * Math.min(1, dt * (stress > this.stress ? 14 : 3));
    return broke;
  }
  kick(x: number, z: number) { for (let i = 0; i < this.levels.length; i++) { this.levels[i].vx += x / (1 + i * 0.3); this.levels[i].vz += z / (1 + i * 0.3); } }
}

const ex = new Quaternion(), ez = new Quaternion(), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), up = new Vector3();
/** Local anchor of the tower in the cart frame. */
export const TOWER_BASE = new Vector3(0, 0.62, 0.36);

/** Poses of all items in the cart frame. Shared by the live game, ghosts and replays. */
export function towerPoses(items: ItemId[], lean: ArrayLike<number>, drop: ArrayLike<number> | null, out: Pose[]): Pose[] {
  const q = new Quaternion(), p = TOWER_BASE.clone();
  for (let i = 0; i < items.length; i++) {
    const d = ITEMS[items[i]];
    q.multiply(ez.setFromAxisAngle(Z, -lean[i * 2])).multiply(ex.setFromAxisAngle(X, lean[i * 2 + 1]));
    const o = out[i] ?? (out[i] = { p: new Vector3(), q: new Quaternion() });
    up.set(0, 1, 0).applyQuaternion(q);
    o.p.copy(p).addScaledVector(up, d.size[1] / 2 + (drop ? drop[i] : 0)); o.q.copy(q);
    p.addScaledVector(up, d.size[1]);
  }
  out.length = items.length;
  return out;
}
