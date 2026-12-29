import { Vector3 } from 'three/webgpu';
import QRCode from 'qrcode';
import { Stage } from './Stage.ts';
import { Avatars } from './Avatars.ts';
import { Podium } from './Podium.ts';
import { heading, Replay } from './Replay.ts';
import { effect } from './Effects.ts';
import { pickQuality, qualityFor } from '../render/quality.ts';
import { CartView } from '../render/CartView.ts';
import { initPhysics, Race } from '../sim/Race.ts';
import { bestCrash } from '../sim/Recording.ts';
import { Sound } from '../audio/Sound.ts';
import { boardList, title } from '../ui/Menus.ts';
import { h } from '../ui/dom.ts';
import { getLang, num, setLang, t } from '../config/texts.ts';
import * as api from '../net/api.ts';

/** /screen: QR code, live leaderboard, replays of the best runs and crashes, podium. Runs unattended. */
export class BigScreen {
  stage: Stage; private avs!: Avatars; private podium!: Podium; private view!: CartView; private race!: Race; private rep: Replay | null = null; private t = 0; private show: 'podium' | 'replay' = 'podium'; private host: HTMLElement; private list = h('div'); private cap = h('div.cap.fat'); private rows: api.BoardRow[] = []; private turn = 0; private busy = false; private podKey = ''; private sound = new Sound(); paused = false; restReady = false; state = 'load'; private off = h('p.notice.hide', null, t('boardOffline'));
  constructor(host: HTMLElement) { this.host = host; const q = new URLSearchParams(location.search), l = q.get('lang') ?? localStorage.getItem('cc.lang'); if (l === 'en' || l === 'cs') setLang(l); document.documentElement.lang = getLang(); document.body.classList.add('big'); this.stage = new Stage(qualityFor(pickQuality()), host); }
  async boot() {
    const load = h('div#load', null, title(), h('p', { style: 'margin:0' }, t('loading'))); this.host.append(load); const st = this.stage; await Promise.all([initPhysics(), st.init()]); this.race = new Race(st.track); this.avs = new Avatars(st, await api.avatars()); await st.loadFirst(this.race); this.view = new CartView(st.models).addTo(st.world.root); this.podium = new Podium(st.track, st.world.root);
    const url = location.origin + location.pathname.replace(/screen\/?$/, ''), img = await QRCode.toDataURL(url, { margin: 1, scale: 10, color: { dark: '#1d1a17', light: '#ffffff' } }); this.host.append(h('div.layer.screen', null, h('aside', null, title(), this.list, this.off, h('div.scan', null, h('img', { src: img, alt: 'QR' }), h('div', null, h('h2', null, t('screenTitle')), h('p', null, t('screenSub')), h('p.url', null, url.replace(/^https?:\/\//, '').replace(/\/$/, ''))))), this.cap));
    await this.refresh(); this.next(); setInterval(() => void this.refresh(), 4000); this.host.addEventListener('pointerdown', () => this.sound.unlock()); load.remove(); this.state = 'screen'; let last = performance.now(); (window as unknown as Record<string, unknown>).game = this; st.renderer.setAnimationLoop((now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!this.paused && !document.hidden) { this.step(dt); st.look(dt); } }); await st.loadRest(); this.restReady = true;
  }
  private local: api.GhostRun[] | null = null;
  private async refresh() { let rows: api.BoardRow[]; try { rows = await api.board(8); this.off.classList.add('hide'); } catch { this.off.classList.remove('hide'); if (this.rows.length) return; this.local ??= await api.starterGhosts().catch(() => []); rows = [...this.local].sort((a, b) => b.run.header.score - a.run.header.score).map((g, i) => ({ id: g.id, rank: i + 1, nick: g.run.header.nick, avatar: g.run.header.avatar, score: g.run.header.score, time: g.run.header.time, bot: true })); }
    if (JSON.stringify(rows) === JSON.stringify(this.rows)) return; const old = new Set(this.rows.map((r) => r.id)), fresh = this.rows.length ? rows.find((r) => !old.has(r.id)) : undefined; this.rows = rows; if (rows.some((r) => !this.avs.list.some((a) => a.id === r.avatar))) this.avs.list = await api.avatars().catch(() => this.avs.list); this.list.replaceChildren(boardList(rows, this.avs.list, fresh?.id ?? null, 8)); void this.fillPodium(); }
  private async fillPodium() { const top = this.rows.slice(0, 3), key = top.map((r) => r.id).join(); if (key === this.podKey) return; this.podKey = key; const l = await Promise.all(top.map(async (r, i) => ({ src: await this.avs.get(r.avatar), place: i + 1 }))).catch(() => []); if (key === this.podKey) { this.podium.fill(l); this.podium.root.visible = this.show === 'podium'; } }
  private podiumShot() { this.show = 'podium'; this.t = 0; this.rep = null; this.stage.post.useCine = false; this.view.root.visible = this.view.loose.visible = false; this.podium.root.visible = true; this.stage.rig.cut(); this.cap.replaceChildren(t('screenPodium')); }
  /** podium -> crash -> podium -> best run ... */
  private async next() {
    if (this.busy) return; this.busy = true; const k = this.turn++ % 4; try { if (k % 2 === 0) { this.podiumShot(); return; } let row: api.BoardRow | undefined, run; try { const hi = await api.highlights(); row = k === 1 ? hi.crashes[Math.floor(this.turn / 4) % Math.max(1, hi.crashes.length)] : hi.best[Math.floor(this.turn / 4) % Math.max(1, hi.best.length)]; if (row) run = await api.fetchRun(row.id); } catch { const g = this.local?.[this.turn % (this.local.length || 1)]; if (g) { run = g.run; row = this.rows.find((r) => r.id === g.id); } } if (!run || !row) { this.podiumShot(); return; }
      const crash = k === 1 && bestCrash(run); this.view.setAvatar(await this.avs.get(row.avatar), await this.stage.assets.model('pan')); this.rep = new Replay(run, this.stage.track, crash || undefined, !crash); this.show = 'replay'; this.t = 0; this.podium.root.visible = false; this.view.root.visible = this.view.loose.visible = true; this.stage.post.useCine = true; this.stage.fx.clear(); this.stage.rig.cut(); this.cap.replaceChildren(t(crash ? 'screenCrash' : 'screenBest'), h('small', null, `${row.nick}${row.bot ? ` (${t('bot')})` : ''}, ${num(row.score)}`));
    } finally { this.busy = false; }
  }
  step(dt: number, render = true) {
    const st = this.stage, rig = st.rig; this.t += dt; let focus = this.podium.center, rate = 1; if (this.rep) { const ev = this.rep.step(dt, rig); rate = this.rep.rate; const f = this.rep.frame; if (ev) { this.view.apply(f, dt * rate); focus = f.p; const v = new Vector3(Math.sin(heading(f)), 0, Math.cos(heading(f))).multiplyScalar(f.speed); for (const e of ev) effect(e, f.p, v, { fx: st.fx, rig, sound: this.sound, say: null, items: 0 }); } else void this.next(); }
    else { this.podium.update(dt, this.t); rig.podium(this.podium.center, this.podium.h, this.t, dt, 1.5); if (Math.random() < dt * 0.8) st.fx.confetti(this.podium.center.clone().add(new Vector3(0, 4.4, 0)), 30, this.podium.center.y, 4); if (this.t > 13) void this.next(); }
    st.post.uFocus.value = rig.focus; st.post.uFocal.value = rig.focus * 0.9 + 0.6; if (render) st.render(dt * rate, null, focus);
  }
}
