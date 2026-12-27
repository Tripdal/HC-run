import { ITEMS } from '../config/items.ts';
import { PICKUPS, SCAMMERS, SHORTCUT, SHORTCUT_PICKUPS, TRACK_VERSION } from '../config/track.ts';
import { FRAME_DT, type Run } from './Recording.ts';
import { MAX_AIR, score } from './scoring.ts';
import type { Track } from './Track.ts';

const all = [...PICKUPS, ...SHORTCUT_PICKUPS];
export const cleanNick = (v: unknown) => String(v ?? '').normalize('NFC').replace(/[\p{C}<>&"'`]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

/** Returns null for a plausible run, otherwise the reason for the rejection. Used by the server. */
export function validateRun(run: Run, track: Track): string | null {
  const h = run.header, f = run.frames, num = (v: unknown, a: number, b: number) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  if (h.track !== TRACK_VERSION) return 'old track version';
  if (!cleanNick(h.nick) || typeof h.avatar !== 'string' || !/^[\w-]{1,40}$/.test(h.avatar)) return 'bad name or avatar';
  if (h.finished !== true) return 'not finished';
  if (!num(h.time, 50, 200)) return 'impossible time';
  if (!Array.isArray(h.events) || h.events.length > 600) return 'bad events';
  if (Math.abs(f.length * FRAME_DT - h.time) > 6 || f.length * FRAME_DT < h.time - 0.2) return 'recording length does not match time';
  // items
  const seen = new Set<number>(); let hits = 0, stolen = 0, lost = 0, prev = 0, air = 0; const jumps: number[] = [];
  for (const e of h.events) {
    if (!num(e.t, 0, 220) || e.t < prev - 0.02) return 'events out of order'; prev = e.t;
    if (e.k === 'pickup') { const d = all[e.id]; if (!d || d.item !== e.item || seen.has(e.id)) return 'impossible pickup'; seen.add(e.id); }
    if (e.k === 'hit') hits++; if (e.k === 'steal') stolen++; if (e.k === 'collapse') { if (!num(e.count, 1, 12)) return 'bad collapse'; lost += e.count; }
    if (e.k === 'jump') { if (!num(e.air, 0, 4)) return 'impossible jump'; if (e.t <= h.time) air += e.air; } if (e.k === 'respawn' || e.k === 'crash') jumps.push(e.t);
  }
  if (hits !== h.hits || hits > SCAMMERS.length) return 'impossible hits';
  if (seen.size !== h.collected || !num(h.air, 0, MAX_AIR * 2) || Math.abs(air - h.air) > 0.6) return 'numbers do not add up';
  const last = f[Math.min(f.length - 1, Math.max(0, Math.round(h.time / FRAME_DT)))], delivered = last.items;
  if (delivered.length > seen.size - lost || delivered.length < seen.size - lost - stolen) return 'delivered items do not match';
  const bag = [...seen].map((i) => all[i].item); for (const d of delivered) { const k = bag.indexOf(d); if (k < 0 || !ITEMS[d]) return 'delivered an item that was never collected'; bag.splice(k, 1); }
  if (score({ delivered, time: h.time, hits, air: h.air, finished: true }, h.collected).total !== h.score) return 'wrong score';
  // path
  let hint = 0; const start = track.point(8, 0); if (f[0].p.distanceTo(start) > 6) return 'wrong start';
  for (let i = 0; i < f.length; i++) {
    const p = f[i].p, t = i * FRAME_DT, m = track.main.project(p.x, p.z, hint, 60), w = track.main.at(m.s).hw + 2.5;
    if (Math.abs(m.d) > w && !(m.s > SHORTCUT.from - 25 && m.s < SHORTCUT.to + 25 && Math.abs(track.cut.project(p.x, p.z).d) < 6)) return 'left the track';
    if (i) { const v = f[i - 1].p.distanceTo(p) / FRAME_DT; if (v > 34 && !jumps.some((j) => Math.abs(j - t) < 3.2)) return 'impossible speed'; if (m.s - hint > 45 ) return 'skipped part of the track'; }
    hint = m.s;
  }
  if (hint < track.finish - 4) return 'did not reach the finish';
  return null;
}
