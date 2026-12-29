import { decodeRun, type Run } from '../sim/Recording.ts';
import { TRACK_VERSION } from '../config/track.ts';
import type { SendResult } from './queue.ts';
import { cacheGet, cachePut } from './store.ts';

export interface BoardRow { id: string; rank: number; nick: string; avatar: string; score: number; time: number; bot: boolean; crash?: number | null }
export interface AvatarInfo { id: string; nameKey?: string; name?: string; file: string; lod: string; thumb: string; photo?: boolean; role?: string }
export interface GhostRun { id: string; run: Run; role: string }
const BASE = import.meta.env.BASE_URL;
/** Built as a plain web page without the game server (`npm run build:pages`): results stay on the device, no challenges. */
export const STATIC = import.meta.env.VITE_STATIC === '1';
const get = async (u: string, ms = 12000) => { if (STATIC && u.startsWith('/api')) throw new Error('no server'); const r = await fetch(u, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(String(r.status)); return r; };

/** Random key of this browser. It proves which best run belongs to this player; it contains no personal data. */
export function playerKey() { let k = localStorage.getItem('cc.player'); if (!k) { k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('cc.player', k); } return k; }

export async function sendRun(data: Uint8Array, player: string): Promise<SendResult> {
  if (STATIC) return { ok: false, retry: false, reason: 'no server' };
  const r = await fetch('/api/runs', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-player': player }, body: data as BodyInit, signal: AbortSignal.timeout(15000) });
  if (r.ok) return { ok: true, ...(await r.json()) }; const reason = await r.text().catch(() => ''); return { ok: false, retry: r.status >= 500 || r.status === 429 || r.status === 404 || r.status === 408, reason: `${r.status} ${reason.slice(0, 120)}` };
}
export const board = async (limit = 10): Promise<BoardRow[]> => (await get(`/api/board?limit=${limit}&player=${playerKey()}`)).json();
export const highlights = async (): Promise<{ best: BoardRow[]; crashes: BoardRow[] }> => (await get('/api/highlights')).json();
export async function fetchRun(id: string): Promise<Run> { const c = await cacheGet(id); if (c) return decodeRun(c); const b = new Uint8Array(await (await get(`/api/runs/${encodeURIComponent(id)}`, 8000)).arrayBuffer()), run = decodeRun(b); void cachePut(id, b); return run; }
export async function starterGhosts(): Promise<GhostRun[]> { const list = (await (await get(`${BASE}ghosts/index.json`)).json()) as string[]; const out = await Promise.all(list.map(async (f) => { const run = decodeRun(new Uint8Array(await (await get(`${BASE}ghosts/${f}.ccg`, 15000)).arrayBuffer())); return { id: 'starter-' + f, run, role: 'bot' }; })); return out.filter((g) => g.run.header.track === TRACK_VERSION); }
/** Up to five rivals from the server; the starter ghosts when there is no connection. */
export async function ghosts(rival: string | null, ownBest: Run | null): Promise<GhostRun[]> {
  if (rival === 'off') return []; let out: GhostRun[] = [];
  try { const l = (await (await get(`/api/ghosts?player=${playerKey()}${rival ? `&rival=${encodeURIComponent(rival)}` : ''}`)).json()) as { id: string; role: string }[]; out = (await Promise.all(l.map(async (g) => ({ id: g.id, role: g.role, run: await fetchRun(g.id) })).map((p) => p.catch(() => null)))).filter((g): g is GhostRun => !!g && g.run.header.track === TRACK_VERSION); } catch { /* offline */ }
  if (rival) { const s = out.length ? out : (await starterGhosts().catch(() => [])).filter((g) => g.id === rival); return s.slice(0, 1); }
  if (out.length < 5) { if (ownBest && !out.some((g) => g.role === 'own')) out.push({ id: 'own', role: 'own', run: ownBest }); const have = new Set(out.map((g) => g.run.header.nick + g.run.header.score)); for (const g of await starterGhosts().catch(() => [])) if (out.length < 5 && !have.has(g.run.header.nick + g.run.header.score)) out.push(g); }
  return out.slice(0, 5);
}
export async function avatars(): Promise<AvatarInfo[]> {
  const def = ((await (await get(`${BASE}avatars/index.json`)).json()) as AvatarInfo[]).map((a) => ({ ...a, file: `${BASE}avatars/${a.file}`, lod: `${BASE}avatars/${a.lod}`, thumb: `${BASE}avatars/${a.thumb}` }));
  // photo avatars come first; one that is also published in public/avatars is listed once, the server's copy wins
  const own = await get('/api/avatars', 6000).then((r) => r.json() as Promise<AvatarInfo[]>).catch(() => [] as AvatarInfo[]), rest = def.filter((a) => !own.some((o) => o.id === a.id));
  return [...own.map((a) => ({ ...a, photo: true })), ...rest.filter((a) => a.photo), ...rest.filter((a) => !a.photo)];
}
