import { Vector3 } from 'three';
import { ITEMS, type ItemId } from '../config/items.ts';
import { OBSTACLES, PICKUPS, RAMPS, SHORTCUT, TRAM } from '../config/track.ts';
import { clamp, rng } from './rng.ts';
import { OBSTACLE_SHAPES, type Input, type Race } from './Race.ts';

export interface BotStyle { seed: number; /** how many items it wants */ want: number; /** lowest points per kg it accepts */ pick: number; skill: number; maxSpeed: number; shortcut: boolean; pan: number; only?: ItemId[] }

/** Drives the real game through the same inputs as a person. Records the starter ghosts and runs the balance tests. */
export class Bot {
  style: BotStyle; private rnd: () => number; private wob = 0; private hold = 0;
  constructor(style: BotStyle) { this.style = style; this.rnd = rng(style.seed); }
  drive(r: Race): Input {
    const st = this.style, v = r.speed, look = 5 + v * 0.62, tr = r.track; let target = 0, best = Infinity;
    const s = r.progress;
    if (r.tower.levels.length < st.want) for (const p of r.pickups) {
      if (p.taken || p.id >= PICKUPS.length) continue; const ds = p.def.s - s; if (ds < 0.5 || ds > 30) continue;
      if (ITEMS[p.def.item].points / ITEMS[p.def.item].mass < st.pick || (st.only && !st.only.includes(p.def.item))) continue;
      if (ds < best) { best = ds; target = p.def.d; }
    }
    if (best > 30) target = clamp(r.d * 0.6, -2.5, 2.5);
    this.wob += (this.rnd() - 0.5) * (1 - st.skill) * 0.9; this.wob *= 0.97; target += this.wob;
    // keep clear of things that hurt
    const avoid = (os: number, od: number, w: number, l: number) => { const ds = os - s; if (ds > -l && ds < 14 + v * 0.9 + l && Math.abs(target - od) < w + 0.75) target = od + (target >= od ? 1 : -1) * (w + 0.8); };
    for (const o of OBSTACLES) { const h = OBSTACLE_SHAPES[o.kind].half; avoid(o.s, o.d, o.rot ? h[2] : h[0], o.rot ? h[0] : h[2]); }
    if (r.tram.active) { const l = tr.main.project(r.tram.p.x, r.tram.p.z, TRAM.s1 + 50, 80); avoid(l.s, TRAM.d, 1.3, 14); }
    for (const q of RAMPS) if (q.s < 1000 && r.tower.levels.length > 2) avoid(q.s, q.d, q.w / 2, 5);
    let p: Vector3; const useCut = st.shortcut && s > SHORTCUT.from - 16 && s < SHORTCUT.to - 6;
    if (useCut) { const c = tr.cut.project(r.pos.x, r.pos.z); p = s < SHORTCUT.from ? tr.point(Math.min(s + look, SHORTCUT.from + 4), -0.5) : tr.point(Math.min(c.s + look * 0.8, tr.cut.length), 0, 0, true); }
    else { const hw = tr.main.at(s + look).hw - 1.5; p = tr.point(Math.min(s + look, tr.main.length - 1), clamp(target, -hw, hw)); }
    const l = p.sub(r.pos).applyQuaternion(r.quat.clone().invert()), ang = Math.atan2(l.x, l.z), dist = Math.max(3, Math.hypot(l.x, l.z));
    const heavy = r.load / 135, need = (2 * Math.sin(ang)) / dist, curv = Math.min(0.3, 10.6 / (1 + heavy * 0.42) / Math.max(v * v, 1));
    let vmax = st.maxSpeed; if (!useCut) for (let q = 0; q < 42; q += 3) { const c = Math.abs(tr.main.at(s + q).curv); vmax = Math.min(vmax, Math.sqrt((5.4 * st.skill + 1.2) / (1 + heavy * 0.5) / Math.max(c, 0.004)) + q * 0.16); }
    vmax = Math.min(vmax, st.maxSpeed - r.tower.stress * 5 * st.skill);
    if (r.scammers.some((q) => (q.state === 'grab' || q.state === 'run' || q.state === 'flee') && q.p.distanceTo(r.pos) < 2.7) && this.rnd() < st.pan) this.hold = 2; else this.hold--;
    return { steer: clamp(-need / curv, -1, 1), brake: v > vmax + 0.4, push: v < 6, hit: this.hold > 0 };
  }
}
