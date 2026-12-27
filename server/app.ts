import http from 'node:http'; import https from 'node:https'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { Store } from './db.ts';
import { decodeRun, type Run } from '../src/sim/Recording.ts';
import { cleanNick, validateRun } from '../src/sim/validate.ts';
import { Track } from '../src/sim/Track.ts';

export interface Options { db: string; dist: string; data: string; photoAvatars?: boolean; tls?: { key: Buffer; cert: Buffer }; trustProxy?: boolean; perMinute?: number }
const LIMIT = 300 * 1024, TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream', '.ccg': 'application/octet-stream', '.webmanifest': 'application/manifest+json' };
const ZIP = new Set(['.html', '.js', '.css', '.json', '.svg', '.wasm', '.hdr', '.ccg', '.glb', '.webmanifest']);
class Refused extends Error { code: number; constructor(code: number, m: string) { super(m); this.code = code; } }

export function createApp(o: Options) {
  const store = new Store(o.db), track = new Track(), avatarDir = path.join(o.data, 'avatars'), zipped = new Map<string, Buffer>(), hits = new Map<string, number[]>();
  const photoAvatars = () => { if (o.photoAvatars === false || !fs.existsSync(avatarDir)) return []; return fs.readdirSync(avatarDir).filter((f) => /^[\w-]+\.glb$/.test(f)).map((f) => f.slice(0, -4)).map((id) => ({ id, name: id === 'player' ? undefined : id, file: `/api/avatars/${id}.glb`, lod: `/api/avatars/${id}.lod.glb`, thumb: `/api/avatars/${id}.thumb.webp`, photo: true })); };
  const builtIn = (() => { for (const d of [path.join(o.dist, 'avatars/index.json'), 'public/avatars/index.json']) try { return new Set((JSON.parse(fs.readFileSync(d, 'utf8')) as { id: string }[]).map((a) => a.id)); } catch { /* next */ } return new Set<string>(); })();
  // The starter ghosts take part in the leaderboard, clearly marked as bots.
  for (const d of [path.join(o.dist, 'ghosts'), 'public/ghosts']) try { for (const f of JSON.parse(fs.readFileSync(path.join(d, 'index.json'), 'utf8')) as string[]) { const run = decodeRun(new Uint8Array(fs.readFileSync(path.join(d, f + '.ccg')))); if (!validateRun(run, track)) store.save('bot-' + f, run, true); } break; } catch { /* next */ }

  const limited = (who: string, factor = 1) => { const now = Date.now(), l = (hits.get(who) ?? []).filter((t) => now - t < 60000); if (hits.size > 5000) hits.clear(); l.push(now); hits.set(who, l); return l.length > (o.perMinute ?? 30) * factor; };
  const json = (res: http.ServerResponse, v: unknown, code = 200) => { res.writeHead(code, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
  const body = (req: http.IncomingMessage) => new Promise<Uint8Array>((ok, no) => { const c: Buffer[] = []; let n = 0; if (Number(req.headers['content-length'] ?? 0) > LIMIT) return no(new Refused(413, 'too large')); req.on('data', (b: Buffer) => { n += b.length; if (n > LIMIT) { no(new Refused(413, 'too large')); req.pause(); } else c.push(b); }); req.on('end', () => ok(new Uint8Array(Buffer.concat(c)))); req.on('error', no); });
  const keyOf = (v: unknown) => (typeof v === 'string' && /^[\w-]{16,64}$/.test(v) ? Store.hash(v) : null);

  function file(req: http.IncomingMessage, res: http.ServerResponse, root: string, rel: string, cache: string): boolean {
    const f = path.resolve(root, '.' + path.posix.normalize('/' + rel)); if (!f.startsWith(path.resolve(root) + path.sep)) return false; let st: fs.Stats; try { st = fs.statSync(f); } catch { return false; } if (!st.isFile()) return false;
    const ext = path.extname(f), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, head: http.OutgoingHttpHeaders = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': cache, etag: tag, vary: 'accept-encoding' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); res.end(); return true; } const enc = String(req.headers['accept-encoding'] ?? ''), kind = ZIP.has(ext) ? (/\bbr\b/.test(enc) ? 'br' : /\bgzip\b/.test(enc) ? 'gzip' : '') : '';
    if (kind) { const k = kind + f + tag; let b = zipped.get(k); if (!b) { const raw = fs.readFileSync(f); b = kind === 'br' ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: raw.length > 2e6 ? 5 : 9 } }) : zlib.gzipSync(raw); if (!f.startsWith(path.resolve(o.data))) zipped.set(k, b); } res.writeHead(200, { ...head, 'content-encoding': kind, 'content-length': b.length }); res.end(req.method === 'HEAD' ? undefined : b); }
    else { res.writeHead(200, { ...head, 'content-length': st.size }); if (req.method === 'HEAD') res.end(); else fs.createReadStream(f).pipe(res); } return true;
  }

  async function api(req: http.IncomingMessage, res: http.ServerResponse, u: URL) {
    const p = u.pathname.slice(5), q = u.searchParams;
    if (req.method === 'POST' && p === 'runs') {
      const player = keyOf(req.headers['x-player']); if (!player) throw new Refused(400, 'missing player key'); const ip = (o.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim()) || req.socket.remoteAddress || '?'; /* a whole office can share one address */ if (limited(player) || limited('ip' + ip, 10)) throw new Refused(429, 'slow down');
      let run: Run; try { run = decodeRun(await body(req)); } catch (e) { if (e instanceof Refused) throw e; throw new Refused(400, 'broken recording'); } let bad: string | null; try { bad = validateRun(run, track); } catch { bad = 'broken recording'; } if (bad) throw new Refused(422, bad);
      const h = run.header; if (!builtIn.has(h.avatar) && !photoAvatars().some((a) => a.id === h.avatar)) h.avatar = [...builtIn][0] ?? 'default_m1';
      // keep only known header fields
      run.header = { nick: cleanNick(h.nick), avatar: h.avatar, score: h.score, parts: h.parts, time: h.time, track: h.track, finished: true, collected: h.collected, hits: h.hits, air: h.air, events: h.events }; return json(res, store.save(player, run), 201);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refused(405, 'method not allowed');
    if (p === 'health') return json(res, { ok: true }); if (p === 'board') return json(res, store.board(Math.min(100, Math.max(1, Number(q.get('limit')) || 10)))); if (p === 'ghosts') return json(res, store.ghosts(keyOf(q.get('player')), q.get('rival'))); if (p === 'highlights') return json(res, store.highlights()); if (p === 'avatars') return json(res, photoAvatars());
    let m = /^runs\/([\w-]{1,40})$/.exec(p); if (m) { const d = store.data(m[1]); if (!d) throw new Refused(404, 'not found'); res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }); return void res.end(d); }
    m = /^avatars\/([\w-]+\.(?:lod\.glb|thumb\.webp|glb))$/.exec(p); if (m && o.photoAvatars !== false && file(req, res, avatarDir, m[1], 'no-cache')) return; throw new Refused(404, 'not found');
  }
  const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer');
    try {
      const u = new URL(req.url ?? '/', 'http://x'); if (u.pathname.startsWith('/api/')) return await api(req, res, u); if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refused(405, 'method not allowed');
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, ''), hashed = rel.startsWith('assets/'); if (rel && rel !== 'screen' && rel !== 'screen/' && file(req, res, o.dist, rel, hashed ? 'public, max-age=31536000, immutable' : 'no-cache')) return; if (path.extname(rel)) throw new Refused(404, 'not found');
      if (rel === 'screen/') { res.writeHead(302, { location: '/screen' }); return void res.end(); } if (!file(req, res, o.dist, 'index.html', 'no-cache')) throw new Refused(503, 'run "npm run build" first');
    } catch (e) { const code = e instanceof Refused ? e.code : e instanceof URIError ? 400 : 500; if (code === 500) console.error(e); if (!res.headersSent) res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', ...(code === 413 ? { connection: 'close' } : {}) }); res.end(code === 500 ? 'server error' : (e as Error).message); }
  };
  const server = o.tls ? https.createServer(o.tls, handler) : http.createServer(handler); server.on('close', () => store.close()); return { server, store };
}
