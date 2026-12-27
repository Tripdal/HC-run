import type { Outbox } from './queue.ts';
/** Small IndexedDB wrapper: `outbox` for uploads, `runs` for ghosts seen so far (offline play). */
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open('cart-chaos', 1); r.onupgradeneeded = () => { r.result.createObjectStore('outbox', { keyPath: 'key' }); r.result.createObjectStore('runs'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const tx = async <T>(s: string, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await open(); return new Promise((ok, no) => { const q = f(d.transaction(s, mode).objectStore(s)); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
export const idbOutbox: Outbox = { all: () => tx('outbox', 'readonly', (o) => o.getAll()), put: async (i) => { await tx('outbox', 'readwrite', (o) => o.put(i)); }, remove: async (k) => { await tx('outbox', 'readwrite', (o) => o.delete(k)); } };
export const cacheGet = (k: string) => tx<Uint8Array | undefined>('runs', 'readonly', (o) => o.get(k)).catch(() => undefined);
export const cachePut = (k: string, v: Uint8Array) => tx('runs', 'readwrite', (o) => o.put(v, k)).catch(() => undefined);
