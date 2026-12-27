import { Vector3 } from 'three';
import { SEGMENTS, SHORTCUT, FINISH_FROM_END, type Zone } from '../config/track.ts';
import { clamp, lerp, smooth } from './rng.ts';

export interface Sample { x: number; y: number; z: number; h: number; hw: number; slope: number; curv: number; zone: Zone }
export interface TrackPos { s: number; d: number; branch: boolean }

export const STEP_LEN = 0.9;
const STAIR_FLIGHTS = 3;

/** One corridor: a centre line sampled every metre. Heading h: forward = (sin h, cos h), left = (cos h, -sin h). */
export class Path {
  samples: Sample[]; length: number;
  constructor(samples: Sample[]) { this.samples = samples; this.length = samples.length - 1; }
  at(s: number, out: Sample = {} as Sample): Sample {
    s = clamp(s, 0, this.length - 1e-6);
    const i = Math.floor(s), t = s - i, a = this.samples[i], b = this.samples[i + 1];
    out.x = lerp(a.x, b.x, t); out.y = lerp(a.y, b.y, t); out.z = lerp(a.z, b.z, t);
    out.h = lerp(a.h, b.h, t); out.hw = lerp(a.hw, b.hw, t); out.slope = lerp(a.slope, b.slope, t); out.curv = lerp(a.curv, b.curv, t);
    out.zone = a.zone;
    return out;
  }
  /** Nearest point on the centre line. With a hint only the neighbourhood is searched. */
  project(x: number, z: number, hint = -1, range = 40): { s: number; d: number; dist: number } {
    let i0 = 0, i1 = this.length, best = Infinity, bi = 0;
    if (hint >= 0) { i0 = Math.max(0, Math.floor(hint - range)); i1 = Math.min(this.length, Math.ceil(hint + range)); }
    for (let i = i0; i <= i1; i++) { const p = this.samples[i], q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < best) { best = q; bi = i; } }
    let s = bi;
    for (let k = 0; k < 3; k++) { const p = this.at(s, tmp); s = clamp(s + (x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h), 0, this.length); }
    const p = this.at(s, tmp);
    return { s, d: (x - p.x) * Math.cos(p.h) - (z - p.z) * Math.sin(p.h), dist: Math.sqrt(best) };
  }
}
const tmp = {} as Sample;

function box(a: number[], r: number): number[] {
  const n = a.length, out = new Array<number>(n);
  for (let i = 0; i < n; i++) { let q = 0, c = 0; for (let k = -r; k <= r; k++) { q += a[clamp(i + k, 0, n - 1)]; c++; } out[i] = q / c; }
  return out;
}

function buildMain(): Path {
  const curv: number[] = [], slope: number[] = [], hw: number[] = [], zone: Zone[] = [];
  for (const g of SEGMENTS) for (let i = 0; i < g.len; i++) { curv.push(((g.turn * Math.PI) / 180) / g.len); slope.push(g.slope); hw.push(g.hw); zone.push(g.zone); }
  const c = box(box(curv, 8), 5), sl = box(slope, 7), w = box(hw, 5);
  const out: Sample[] = []; let x = 0, z = 0, h = 0, y = 0;
  for (let i = 0; i <= c.length; i++) {
    const k = Math.min(i, c.length - 1);
    out.push({ x, y, z, h, hw: w[k], slope: sl[k], curv: c[k], zone: zone[k] });
    h += c[k]; x += Math.sin(h - c[k] / 2); z += Math.cos(h - c[k] / 2); y -= sl[k];
  }
  const end = out[out.length - 1].y; for (const p of out) p.y -= end;
  return new Path(out);
}

/** Hermite curve between two points of the main line; height matches both ends. */
function buildShortcut(main: Path): Path {
  const a = main.at(SHORTCUT.from), b = main.at(SHORTCUT.to), n0 = Math.hypot(b.x - a.x, b.z - a.z), k = n0 * 0.55;
  const raw: { x: number; z: number }[] = [];
  for (let i = 0; i <= 400; i++) {
    const t = i / 400, t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    raw.push({ x: h00 * a.x + h10 * k * Math.sin(a.h) + h01 * b.x + h11 * k * Math.sin(b.h), z: h00 * a.z + h10 * k * Math.cos(a.h) + h01 * b.z + h11 * k * Math.cos(b.h) });
  }
  const cum = [0]; for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  const L = Math.floor(cum[cum.length - 1]), out: Sample[] = [];
  for (let s = 0, j = 0; s <= L; s++) {
    const q = (s / L) * cum[cum.length - 1]; while (j < raw.length - 2 && cum[j + 1] < q) j++;
    const t = (q - cum[j]) / (cum[j + 1] - cum[j]);
    out.push({ x: lerp(raw[j].x, raw[j + 1].x, t), z: lerp(raw[j].z, raw[j + 1].z, t), y: 0, h: Math.atan2(raw[j + 1].x - raw[j].x, raw[j + 1].z - raw[j].z), hw: SHORTCUT.hw, slope: 0, curv: 0, zone: 'lane' });
  }
  const sa = a.slope, sb = b.slope, dy = a.y - b.y;
  for (let s = 0; s <= L; s++) {
    const t = s / L, t2 = t * t, t3 = t2 * t;
    out[s].y = (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * -sa * L + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * -sb * L; void dy;
    if (s) { out[s - 1].slope = out[s - 1].y - out[s].y; let dh = out[s].h - out[s - 1].h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); out[s].h = out[s - 1].h + dh; out[s - 1].curv = dh; }
  }
  out[L].slope = out[L - 1].slope;
  return new Path(out);
}

export class Track {
  main = buildMain();
  cut = buildShortcut(this.main);
  finish = this.main.length - FINISH_FROM_END;
  /** Part of the shortcut that is really outside the main road. */
  cutOpen: [number, number];
  zones: { zone: Zone; from: number; to: number }[] = [];
  constructor() {
    let s = 0; for (const g of SEGMENTS) { this.zones.push({ zone: g.zone, from: s, to: s + g.len }); s += g.len; }
    let a = 0, b = this.cut.length;
    for (let i = 0; i <= this.cut.length; i++) { const p = this.cut.samples[i], m = this.main.project(p.x, p.z, SHORTCUT.from + i, 80); if (Math.abs(m.d) > this.main.at(m.s).hw) { a = i; break; } }
    for (let i = this.cut.length; i >= 0; i--) { const p = this.cut.samples[i], m = this.main.project(p.x, p.z, SHORTCUT.to - (this.cut.length - i), 80); if (Math.abs(m.d) > this.main.at(m.s).hw) { b = i; break; } }
    this.cutOpen = [a, b];
  }
  stairs(): [number, number] { const z = this.zones.find((q) => q.zone === 'stairs')!; return [z.from + 5, z.to - 5]; }

  /** Road height on the main line, including steps, kerbs and pavement. */
  mainY(s: number, d: number): number {
    const p = this.main.at(s, tmp); let y = p.y; const hw = p.hw, slope = p.slope, zone = p.zone;
    const [a, b] = this.stairs();
    if (s > a && s < b) {
      const fl = (b - a) / STAIR_FLIGHTS, q = (s - a) % fl;
      if (q > 2 && q < fl - 1.2) { const f = (q - 2) % STEP_LEN; y += (f - 0) * slope - (f > STEP_LEN - 0.04 ? ((f - STEP_LEN + 0.04) / 0.04) * STEP_LEN * slope : 0); }
    }
    if (zone !== 'square' && zone !== 'castle') { const e = Math.abs(d) - (hw - this.sidewalk(s)); y += 0.11 * smooth(-0.05, 0.13, e); }
    return y - 0.012 * Math.min(Math.abs(d), hw - 2);
  }
  sidewalk(s: number) { const z = this.main.at(s, tmp).zone; return z === 'square' || z === 'castle' ? 0 : z === 'bridge' || z === 'lane' ? 1.2 : z === 'stairs' ? 0 : 1.7; }

  cutY(s: number, d: number): number {
    const p = this.cut.at(s), x = p.x + d * Math.cos(p.h), z = p.z - d * Math.sin(p.h), y = p.y;
    const m = this.main.project(x, z, s < this.cut.length / 2 ? SHORTCUT.from + s : SHORTCUT.to - (this.cut.length - s), 60);
    const out = Math.abs(m.d) - this.main.at(m.s).hw;
    return lerp(this.mainY(m.s, clamp(m.d, -this.main.at(m.s).hw, this.main.at(m.s).hw)), y, smooth(0, 9, out)) + (out > 0 ? 0 : -0.03);
  }
  point(s: number, d: number, up = 0, branch = false, out = new Vector3()): Vector3 {
    const p = (branch ? this.cut : this.main).at(s), y = branch ? this.cutY(s, d) : this.mainY(s, d);
    return out.set(p.x + d * Math.cos(p.h), y + up, p.z - d * Math.sin(p.h));
  }
  /** Where is this world position? Prefers the shortcut only when really inside it. */
  locate(x: number, z: number, hint: number, wasBranch = false): TrackPos & { main: number } {
    const m = this.main.project(x, z, hint, 45), hw = this.main.at(m.s, tmp).hw;
    if (hint > SHORTCUT.from - 10 && hint < SHORTCUT.to + 10 && (Math.abs(m.d) > hw || wasBranch)) {
      const c = this.cut.project(x, z);
      if (Math.abs(c.d) < SHORTCUT.hw + 0.8 && c.s > this.cutOpen[0] - 2 && c.s < this.cutOpen[1] + 2 && Math.abs(m.d) > hw - 0.5)
        return { s: c.s, d: c.d, branch: true, main: lerp(SHORTCUT.from, SHORTCUT.to, c.s / this.cut.length) };
    }
    return { s: m.s, d: m.d, branch: false, main: m.s };
  }
}
