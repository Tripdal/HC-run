import { Quaternion, Vector3 } from 'three';
import { ITEM_IDS, itemIndex, type ItemId } from '../config/items.ts';
import { TRACK_VERSION } from '../config/track.ts';
import type { SimEvent } from './events.ts';
import { DOLL, type Race } from './Race.ts';
import { clamp } from './rng.ts';
import type { ScoreParts } from './scoring.ts';

/** 20 frames per second. */
export const FRAME_STEPS = 3, FRAME_DT = 1 / 20;
const LEAN = 300, MAGIC = 0x31474343; // "CCG1"

export interface RunHeader {
  nick: string; avatar: string; score: number; parts: ScoreParts; time: number; track: number;
  finished: boolean; collected: number; hits: number; air: number; bot?: boolean; events: SimEvent[];
}
export interface LooseFrame { id: number; item: ItemId; p: Vector3; q: Quaternion }
export interface Frame {
  p: Vector3; q: Quaternion; speed: number; steer: number; anim: number; items: ItemId[]; lean: number[];
  loose: LooseFrame[]; doll: { p: Vector3; q: Quaternion }[];
}
export interface Run { header: RunHeader; frames: Frame[] }

class Writer {
  buf = new Uint8Array(1 << 16); view = new DataView(this.buf.buffer); n = 0;
  private need(k: number) { if (this.n + k > this.buf.length) { const b = new Uint8Array((this.n + k) * 2); b.set(this.buf); this.buf = b; this.view = new DataView(b.buffer); } }
  u8(v: number) { this.need(1); this.view.setUint8(this.n, v); this.n += 1; }
  i8(v: number) { this.need(1); this.view.setInt8(this.n, clamp(Math.round(v), -127, 127)); this.n += 1; }
  i16(v: number) { this.need(2); this.view.setInt16(this.n, clamp(Math.round(v), -32767, 32767), true); this.n += 2; }
  u32(v: number) { this.need(4); this.view.setUint32(this.n, v >>> 0, true); this.n += 4; }
  i24(v: number) { const q = clamp(Math.round(v), -8388607, 8388607) & 0xffffff; this.u8(q & 255); this.u8((q >> 8) & 255); this.u8(q >> 16); }
  bytes(b: Uint8Array) { this.need(b.length); this.buf.set(b, this.n); this.n += b.length; }
  /** Smallest-three quaternion in 32 bits. */
  quat(q: Quaternion) {
    const a = [q.x, q.y, q.z, q.w]; let m = 0; for (let i = 1; i < 4; i++) if (Math.abs(a[i]) > Math.abs(a[m])) m = i;
    const s = a[m] < 0 ? -1 : 1; let out = m; for (let i = 0; i < 4; i++) if (i !== m) out = out * 1024 + clamp(Math.round((a[i] * s * Math.SQRT2 * 0.5 + 0.5) * 1023), 0, 1023);
    this.u32(out);
  }
}
class Reader {
  view: DataView; n = 0; len: number;
  constructor(b: Uint8Array) { this.view = new DataView(b.buffer, b.byteOffset, b.byteLength); this.len = b.byteLength; }
  u8() { return this.view.getUint8(this.n++); }
  i8() { return this.view.getInt8(this.n++); }
  i16() { this.n += 2; return this.view.getInt16(this.n - 2, true); }
  u32() { this.n += 4; return this.view.getUint32(this.n - 4, true); }
  i24() { const v = this.u8() | (this.u8() << 8) | (this.u8() << 16); return v & 0x800000 ? v - 0x1000000 : v; }
  quat() {
    let v = this.u32(); const c = [0, 0, 0]; for (let i = 2; i >= 0; i--) { c[i] = ((v % 1024) / 1023 - 0.5) * Math.SQRT2; v = Math.floor(v / 1024); }
    const a = [0, 0, 0, 0]; let k = 0, s = 0; for (let i = 0; i < 4; i++) if (i !== v) { a[i] = c[k++]; s += a[i] * a[i]; } a[v] = Math.sqrt(Math.max(0, 1 - s));
    return new Quaternion(a[0], a[1], a[2], a[3]).normalize();
  }
}

export function encodeRun(run: Run): Uint8Array {
  const w = new Writer(), head = new TextEncoder().encode(JSON.stringify(run.header));
  w.u32(MAGIC); w.u32(head.length); w.bytes(head); w.u32(run.frames.length);
  for (const f of run.frames) {
    w.i24(f.p.x * 100); w.i24(f.p.y * 100); w.i24(f.p.z * 100); w.quat(f.q); w.u8(clamp(Math.round(f.speed * 6), 0, 255)); w.i8(f.steer * 127);
    w.u8(f.anim | (f.doll.length ? 0x80 : 0)); w.u8(f.items.length | (Math.min(f.loose.length, 15) << 4));
    f.items.forEach((it, i) => { w.u8(itemIndex(it)); w.i8(f.lean[i * 2] * LEAN); w.i8(f.lean[i * 2 + 1] * LEAN); });
    for (const l of f.loose.slice(0, 15)) { w.u8(l.id & 255); w.u8(itemIndex(l.item)); w.i16((l.p.x - f.p.x) * 100); w.i16((l.p.y - f.p.y) * 100); w.i16((l.p.z - f.p.z) * 100); w.quat(l.q); }
    for (const l of f.doll) { w.i16((l.p.x - f.p.x) * 100); w.i16((l.p.y - f.p.y) * 100); w.i16((l.p.z - f.p.z) * 100); w.quat(l.q); }
  }
  return w.buf.slice(0, w.n);
}
export function decodeRun(b: Uint8Array): Run {
  const r = new Reader(b); if (r.len < 16 || r.u32() !== MAGIC) throw new Error('not a recording');
  const hl = r.u32(); if (hl > r.len - 12) throw new Error('truncated header');
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(b.buffer, b.byteOffset + 8, hl))) as RunHeader; r.n = 8 + hl;
  const n = r.u32(); if (n > 20 * 400) throw new Error('too long'); const frames: Frame[] = [];
  const it = () => { const v = ITEM_IDS[r.u8()]; if (!v) throw new Error('unknown item'); return v; };
  for (let i = 0; i < n; i++) {
    const p = new Vector3(r.i24() / 100, r.i24() / 100, r.i24() / 100), q = r.quat(), speed = r.u8() / 6, steer = r.i8() / 127, an = r.u8(), c = r.u8();
    const items: ItemId[] = [], lean: number[] = [], loose: LooseFrame[] = [], doll: Frame['doll'] = [];
    for (let k = 0; k < (c & 15); k++) { items.push(it()); lean.push(r.i8() / LEAN, r.i8() / LEAN); }
    const rel = () => new Vector3(p.x + r.i16() / 100, p.y + r.i16() / 100, p.z + r.i16() / 100);
    for (let k = 0; k < c >> 4; k++) { const id = r.u8(), item = it(); loose.push({ id, item, p: rel(), q: r.quat() }); }
    if (an & 0x80) for (let k = 0; k < DOLL.length; k++) doll.push({ p: rel(), q: r.quat() });
    frames.push({ p, q, speed, steer, anim: an & 0x7f, items, lean, loose, doll });
  }
  if (r.n !== r.len) throw new Error('trailing data');
  return { header, frames };
}

/** Collects frames from a running race. Call once per simulation step. */
export class Recorder {
  frames: Frame[] = []; private n = 0; race: Race;
  constructor(race: Race) { this.race = race; }
  step() {
    const r = this.race; if (!r.started || this.frames.length >= 20 * 200) return; if (this.n++ % FRAME_STEPS) return;
    const vq = (b: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } }) => { const t = b.translation(), q = b.rotation(); return { p: new Vector3(t.x, t.y, t.z), q: new Quaternion(q.x, q.y, q.z, q.w) }; };
    this.frames.push({
      p: r.pos.clone(), q: r.quat.clone(), speed: r.speed, steer: r.steer, anim: r.anim,
      items: r.tower.levels.map((l) => l.item), lean: r.tower.levels.flatMap((l) => [l.ax, l.az]),
      loose: r.loose.filter((l) => r.time - l.born < 3.6).slice(-15).map((l) => ({ id: l.id & 255, item: l.item, ...vq(l.body) })), doll: r.doll.map(vq),
    });
  }
  finish(nick: string, avatar: string, bot = false): Run {
    const r = this.race, parts = r.result();
    return { header: { nick, avatar, score: parts.total, parts, time: +(r.finishTime || r.time).toFixed(3), track: TRACK_VERSION, finished: r.finished, collected: r.collected, hits: r.hits, air: +r.airTotal.toFixed(3), ...(bot ? { bot } : {}), events: r.events.map((e) => ({ ...e, t: +e.t.toFixed(2) })) }, frames: this.frames };
  }
}

/** Smooth playback at any time. Never touches physics. */
export function sampleRun(run: Run, time: number, out: Frame): Frame {
  const n = run.frames.length, x = clamp(time / FRAME_DT, 0, n - 1), i = Math.min(Math.floor(x), n - 2 < 0 ? 0 : n - 2), a = run.frames[i], b = run.frames[Math.min(i + 1, n - 1)], t = x - i;
  const jump = a.p.distanceToSquared(b.p) > 9, u = jump ? (t < 0.5 ? 0 : 1) : t;
  if (!jump) { // Catmull-Rom through neighbouring frames
    const z = run.frames[Math.max(0, i - 1)].p, c = run.frames[Math.min(n - 1, i + 2)].p, f = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3);
    const ok = z.distanceToSquared(a.p) < 9 && c.distanceToSquared(b.p) < 9;
    if (ok) out.p.set(f(z.x, a.p.x, b.p.x, c.x), f(z.y, a.p.y, b.p.y, c.y), f(z.z, a.p.z, b.p.z, c.z)); else out.p.lerpVectors(a.p, b.p, u);
  } else out.p.copy(u ? b.p : a.p);
  out.q.slerpQuaternions(a.q, b.q, u); out.speed = a.speed + (b.speed - a.speed) * u; out.steer = a.steer + (b.steer - a.steer) * u; out.anim = u < 0.5 ? a.anim : b.anim;
  const s = u < 0.5 ? a : b, o = s === a ? b : a; out.items = s.items; out.lean = s.lean.map((v, k) => (o.items[k >> 1] === s.items[k >> 1] ? (s === a ? v + (o.lean[k] - v) * u : o.lean[k] + (v - o.lean[k]) * u) : v));
  out.loose = s.loose.map((l) => { const m = o.loose.find((q) => q.id === l.id); if (!m) return l; const w = s === a ? u : 1 - u; return { id: l.id, item: l.item, p: l.p.clone().lerp(m.p, w), q: l.q.clone().slerp(m.q, w) }; });
  out.doll = s.doll.map((l, k) => { const m = o.doll[k]; if (!m || jump) return l; const w = s === a ? u : 1 - u; return { p: l.p.clone().lerp(m.p, w), q: l.q.clone().slerp(m.q, w) }; });
  return out;
}
export const emptyFrame = (): Frame => ({ p: new Vector3(), q: new Quaternion(), speed: 0, steer: 0, anim: 0, items: [], lean: [], loose: [], doll: [] });

/** The most spectacular moment: a crash beats a collapse, more items beat fewer. */
export function bestCrash(run: Run): { from: number; to: number; at: number } | null {
  let best = 0, at = -1;
  for (const e of run.header.events) { const v = e.k === 'crash' ? 6 + e.v * 0.2 : e.k === 'collapse' ? 1 + e.count : 0; if (v > best) { best = v; at = e.t; } }
  return at < 0 ? null : { from: Math.max(0, at - 1.8), to: at + 3.4, at };
}
