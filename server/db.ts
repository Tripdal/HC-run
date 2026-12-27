import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path';
import { TRACK_VERSION } from '../src/config/track.ts';
import { bestCrash, encodeRun, type Run } from '../src/sim/Recording.ts';

export interface Row { id: string; rank: number; nick: string; avatar: string; score: number; time: number; bot: boolean; crash: number | null }
const COLS = 'id, nick, avatar, score, time, bot, crash';
/** Leaderboard: one row (the best run) per player and track version. */
export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file); this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, player TEXT NOT NULL, track INTEGER NOT NULL, nick TEXT NOT NULL, avatar TEXT NOT NULL, score INTEGER NOT NULL, time REAL NOT NULL, bot INTEGER NOT NULL DEFAULT 0, crash REAL, created INTEGER NOT NULL, data BLOB NOT NULL, UNIQUE (player, track));
      CREATE INDEX IF NOT EXISTS runs_board ON runs (track, score DESC, time ASC);`);
  }
  /** The browser's random key is stored only as a hash. */
  static hash(key: string) { return createHash('sha256').update('cart-chaos:' + key).digest('hex').slice(0, 32); }
  private order = 'score DESC, time ASC, created ASC';
  private row = (r: Record<string, unknown>, rank: number): Row => ({ id: r.id as string, rank, nick: r.nick as string, avatar: r.avatar as string, score: r.score as number, time: r.time as number, bot: !!r.bot, crash: r.crash as number | null });
  /** Saves the run when it beats the player's best. Returns the id of the player's best run in both cases. */
  save(player: string, run: Run, bot = false): { id: string; rank: number; best: boolean } {
    const h = run.header, old = this.db.prepare('SELECT id, score, time FROM runs WHERE player = ? AND track = ?').get(player, h.track) as { id: string; score: number; time: number } | undefined;
    if (old && (old.score > h.score || (old.score === h.score && old.time <= h.time))) return { id: old.id, rank: this.rank(old.id), best: false };
    const id = randomBytes(9).toString('base64url'), c = bestCrash(run), k = c ? run.header.events.reduce((a, e) => Math.max(a, e.k === 'crash' ? 6 + e.v * 0.2 : e.k === 'collapse' ? 1 + e.count : 0), 0) : null;
    this.db.exec('BEGIN IMMEDIATE'); try { this.db.prepare('DELETE FROM runs WHERE player = ? AND track = ?').run(player, h.track); this.db.prepare('INSERT INTO runs (id, player, track, nick, avatar, score, time, bot, crash, created, data) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id, player, h.track, h.nick, h.avatar, h.score, h.time, bot ? 1 : 0, k, Date.now(), encodeRun(run)); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return { id, rank: this.rank(id), best: true };
  }
  rank(id: string): number { const r = this.db.prepare('SELECT score, time, created, track FROM runs WHERE id = ?').get(id) as { score: number; time: number; created: number; track: number } | undefined; if (!r) return 0; return 1 + (this.db.prepare('SELECT COUNT(*) AS n FROM runs WHERE track = ? AND (score > ? OR (score = ? AND time < ?) OR (score = ? AND time = ? AND created < ?))').get(r.track, r.score, r.score, r.time, r.score, r.time, r.created) as { n: number }).n; }
  board(limit: number, offset = 0): Row[] { return this.db.prepare(`SELECT ${COLS} FROM runs WHERE track = ? ORDER BY ${this.order} LIMIT ? OFFSET ?`).all(TRACK_VERSION, limit, offset).map((r, i) => this.row(r, offset + i + 1)); }
  data(id: string): Uint8Array | null { return (this.db.prepare('SELECT data FROM runs WHERE id = ?').get(id) as { data: Uint8Array } | undefined)?.data ?? null; }
  own(player: string): Row | null { const r = this.db.prepare(`SELECT ${COLS} FROM runs WHERE player = ? AND track = ?`).get(player, TRACK_VERSION); return r ? this.row(r, this.rank(r.id as string)) : null; }
  /** Leader, own best and the players ranked just above; filled with the next best runs. */
  ghosts(player: string | null, rival: string | null, max = 5): { id: string; role: string }[] {
    if (rival) return this.db.prepare('SELECT id FROM runs WHERE id = ? AND track = ?').get(rival, TRACK_VERSION) ? [{ id: rival, role: 'rival' }] : [];
    const out: { id: string; role: string }[] = [], add = (id: string | undefined, role: string) => { if (id && out.length < max && !out.some((g) => g.id === id)) out.push({ id, role }); }, top = this.board(max), me = player ? this.own(player) : null;
    add(top[0]?.id, top[0]?.id === me?.id ? 'own' : 'leader'); add(me?.id, 'own'); if (me && me.rank > 1) for (const r of this.board(max, Math.max(0, me.rank - max)).filter((r) => r.rank < me.rank).reverse()) add(r.id, 'above'); for (const r of top) add(r.id, 'top'); return out;
  }
  highlights() { const crashes = this.db.prepare(`SELECT ${COLS} FROM runs WHERE track = ? AND crash IS NOT NULL ORDER BY crash DESC, created DESC LIMIT 5`).all(TRACK_VERSION).map((r) => this.row(r, this.rank(r.id as string))); return { best: this.board(3), crashes }; }
  deleteAvatar(avatar: string): number { const n = Number(this.db.prepare('DELETE FROM runs WHERE avatar = ?').run(avatar).changes); this.clean(); return n; }
  deleteNick(nick: string): number { const n = Number(this.db.prepare('DELETE FROM runs WHERE nick = ? COLLATE NOCASE AND bot = 0').run(nick).changes); this.clean(); return n; }
  /** Removes deleted data from the write-ahead log as well. */
  private clean() { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);'); }
  close() { this.db.close(); }
}
