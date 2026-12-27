/** Finished runs wait here until the server has them. Works with any storage, so tests need no browser. */
export interface Outbox { all(): Promise<{ key: string; data: Uint8Array; player: string }[]>; put(i: { key: string; data: Uint8Array; player: string }): Promise<void>; remove(key: string): Promise<void> }
export type SendResult = { ok: true; id: string; rank: number; best: boolean } | { ok: false; retry: boolean; reason: string };
export class UploadQueue {
  private busy: Promise<void> | null = null; private box: Outbox; private send: (d: Uint8Array, player: string) => Promise<SendResult>; onDone: (key: string, r: SendResult) => void = () => {}; private delay = 0; private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(box: Outbox, send: (d: Uint8Array, player: string) => Promise<SendResult>) { this.box = box; this.send = send; }
  async add(key: string, data: Uint8Array, player: string) { await this.box.put({ key, data, player }); await this.flush(); }
  /** Sends everything that waits. A network error keeps the run and tries again later; a refusal drops it. */
  flush(): Promise<void> {
    return (this.busy ??= (async () => { try { let failed = false; for (const i of await this.box.all()) { let r: SendResult; try { r = await this.send(i.data, i.player); } catch (e) { r = { ok: false, retry: true, reason: String(e) }; } if (r.ok || !r.retry) await this.box.remove(i.key); else failed = true; this.onDone(i.key, r); if (failed) break; } this.schedule(failed); } finally { this.busy = null; } })());
  }
  private schedule(failed: boolean) { if (this.timer) clearTimeout(this.timer); this.timer = null; if (!failed) { this.delay = 0; return; } this.delay = Math.min(Math.max(this.delay * 2, 4000), 120000); this.timer = setTimeout(() => void this.flush(), this.delay); (this.timer as unknown as { unref?: () => void }).unref?.(); }
  async waiting() { return (await this.box.all()).length; }
  stop() { if (this.timer) clearTimeout(this.timer); }
}
export class MemoryOutbox implements Outbox { m = new Map<string, { key: string; data: Uint8Array; player: string }>(); async all() { return [...this.m.values()]; } async put(i: { key: string; data: Uint8Array; player: string }) { this.m.set(i.key, i); } async remove(k: string) { this.m.delete(k); } }
