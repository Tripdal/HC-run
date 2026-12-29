import fs from 'node:fs'; import path from 'node:path'; import { Store } from './db.ts';
/** Deletes everything that belongs to one person: photo, avatar, work files and ghost recordings. */
export function deletePerson(name: string, o: { input: string; data: string; pub?: string; nick?: string }) {
  if (!/^[\w-]{1,40}$/.test(name)) throw new Error('Name may contain only letters, digits, - and _'); const removed: string[] = [], rm = (f: string) => { fs.rmSync(f, { recursive: true, force: true }); removed.push(f); };
  const mine = (f: string) => f === name || f.startsWith(name + '.'); const walk = (d: string) => { if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (mine(f.name)) rm(p); else if (f.isDirectory()) walk(p); } };
  walk(o.input); walk(path.join(o.data, 'avatars')); walk(path.join(o.data, 'work')); 
  // a photo avatar published with the game: its files and its line in the list; built-in characters are never touched
  const list = o.pub && path.join(o.pub, 'index.json'); if (o.pub && list && fs.existsSync(list)) { const all = JSON.parse(fs.readFileSync(list, 'utf8')) as { id: string; photo?: boolean }[], rest = all.filter((a) => !(a.photo && a.id === name)); if (rest.length < all.length) { for (const f of fs.readdirSync(o.pub)) if (mine(f)) rm(path.join(o.pub, f)); fs.writeFileSync(list, JSON.stringify(rest, null, 1) + '\n'); } }
  // side-by-side pictures show the photo and are not named after the person, so all of them go
  const cmp = path.join(o.data, 'avatars/compare'); if (removed.length && fs.existsSync(cmp)) rm(cmp); let runs = 0; const db = path.join(o.data, 'game.sqlite'); if (fs.existsSync(db)) { const s = new Store(db); runs = s.deleteAvatar(name) + (o.nick ? s.deleteNick(o.nick) : 0); s.close(); } return { removed, runs };
}
