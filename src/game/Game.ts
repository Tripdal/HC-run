import { Quaternion, Vector3 } from 'three/webgpu';
import { Stage } from './Stage.ts';
import { Avatars } from './Avatars.ts';
import { Ghosts } from './Ghosts.ts';
import { ScammerView } from './ScammerView.ts';
import { Podium } from './Podium.ts';
import { heading, Replay, towerHeight } from './Replay.ts';
import { effect } from './Effects.ts';
import { pickQuality, qualityFor } from '../render/quality.ts';
import { lastProblem, rescued } from '../render/rescue.ts';
import { CartView } from '../render/CartView.ts';
import { INTRO } from '../render/CameraRig.ts';
import { DT, initPhysics, Race } from '../sim/Race.ts';
import { bestCrash, decodeRun, emptyFrame, encodeRun, Recorder, type Frame, type Run } from '../sim/Recording.ts';
import { TRACK_VERSION } from '../config/track.ts';
import { ANIM } from '../sim/events.ts';
import { cleanNick } from '../sim/validate.ts';
import { Bot } from '../sim/Bot.ts';
import { clamp, smooth } from '../sim/rng.ts';
import { Controls, vibrate } from '../input/Input.ts';
import { Sound } from '../audio/Sound.ts';
import { Hud } from '../ui/Hud.ts';
import { boardList, challengeDialog, dialog, menu, result, settingsDialog, title } from '../ui/Menus.ts';
import { h, icon } from '../ui/dom.ts';
import { monthAt } from '../config/year.ts';
import { getLang, line, setLang, t, type Lang, type LineKey } from '../config/texts.ts';
import * as api from '../net/api.ts';
import { UploadQueue, type SendResult } from '../net/queue.ts';
import { cacheGet, cachePut, idbOutbox } from '../net/store.ts';

type State = 'load' | 'menu' | 'wait' | 'intro' | 'count' | 'race' | 'replay' | 'result';
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const LS = { get: (k: string, d = '') => localStorage.getItem('cc.' + k) ?? d, set: (k: string, v: string) => localStorage.setItem('cc.' + k, v) };

export class Game {
  stage: Stage; state: State = 'load'; race!: Race; private rec!: Recorder; private view!: CartView; private ghosts!: Ghosts; private avs!: Avatars; private scam: ScammerView | null = null; private podium!: Podium; private ctl = new Controls(); private sound = new Sound(); private hud: Hud; private host: HTMLElement; private ui: HTMLElement | null = null; private icons!: HTMLElement;
  private t = 0; private acc = 0; private frame: Frame = emptyFrame(); private pend = false; private evI = 0; private after = 0; private counted = 9; private run: Run | null = null; private runId: string | null = null; private rep: Replay | null = null; private repDone: (() => void) | null = null; private queue = new UploadQueue(idbOutbox, api.sendRun); private rows: api.BoardRow[] = []; private online = false; private rival = LS.get('rival'); private nick = LS.get('nick'); private avatar = LS.get('avatar'); private challenge: { id: string; nick: string } | null = null; private ghostKey = ''; private ghostJob: Promise<void> | null = null; private ownBest: Run | null = null; private snap = new Map<number, { p: Vector3; q: Quaternion }>(); private leanPrev: number[] = []; private itemsPrev = ''; private introUi: HTMLElement | null = null; private res: ReturnType<typeof result> | null = null; bot: Bot | null = null; private headTmp = V(); private q = new URLSearchParams(location.search); private crowd = 0; private setRes: ((r: SendResult) => void) | null = null; private tabHidden = false;

  constructor(host: HTMLElement) { this.host = host; this.stage = new Stage(qualityFor(pickQuality()), host); this.hud = new Hud(host, this.ctl); if (this.q.has('bot')) this.bot = new Bot({ seed: +(this.q.get('bot') || 5), want: 5, pick: 5, skill: 0.92, maxSpeed: 18.5, shortcut: false, pan: 0.8 }); }

  async boot() {
    const l = this.q.get('lang') ?? LS.get('lang'); if (l === 'en' || l === 'cs') setLang(l); document.documentElement.lang = getLang(); const bar = h('i'), load = h('div#load', null, title(), h('p', { style: 'margin:0' }, t('loading')), h('div.bar', null, bar)); this.host.append(load, h('div.rotate', null, icon('phone'), t('rotate')));
    try {
      const st = this.stage; st.onDead = () => this.dead(); await Promise.all([initPhysics(), st.init()]); st.assets.onProgress = (a, b) => { bar.style.width = `${Math.min(100, (a / Math.max(b, 58)) * 100)}%`; }; const race = (this.race = new Race(st.track)); this.avs = new Avatars(st, await api.avatars()); if (!this.avs.drivers.some((a) => a.id === this.avatar)) this.avatar = this.avs.drivers[0].id; const me = this.q.get('me'); if (me && this.avs.drivers.some((a) => a.id === me)) this.avatar = me;
      const mine = this.avs.get(this.avatar), pan = st.assets.model('pan'); await st.loadFirst(race); this.view = new CartView(st.models).addTo(st.scene as never); this.view.setAvatar(await mine, await pan); this.ghosts = new Ghosts(st.world.root, this.host); this.podium = new Podium(st.track, st.world.root); this.rec = new Recorder(race);
      const saved = await cacheGet('best-' + TRACK_VERSION); if (saved) try { this.ownBest = decodeRun(saved); } catch { /* broken cache */ } const ch = this.q.get('challenge'); if (ch) try { const r = await api.fetchRun(ch); if (r.header.track === TRACK_VERSION) { this.challenge = { id: ch, nick: r.header.nick }; this.rival = ch; } } catch { /* unknown or offline: normal race */ }
      this.queue.onDone = (k, r) => { if (k === this.key) this.uploaded(r); }; addEventListener('online', () => void this.queue.flush()); void this.queue.flush(); this.toolbar(); this.ctl.onAny = () => { this.sound.unlock(); if (this.state === 'intro' || this.state === 'replay') this.skip(); }; this.host.addEventListener('pointerdown', () => { this.sound.unlock(); if (this.state === 'intro' || this.state === 'replay') this.skip(); }); document.addEventListener('visibilitychange', () => { this.tabHidden = document.hidden; });
      this.toMenu(); this.step(0.016); this.step(0.016); load.style.opacity = '0'; load.style.pointerEvents = 'none'; setTimeout(() => load.remove(), 600); (window as unknown as Record<string, unknown>).game = this; let last = performance.now(); st.renderer.setAnimationLoop((now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!this.tabHidden && !this.paused) { if (this.state !== this.seen) { this.seen = this.state; st.lookSoon(); } this.step(dt); st.look(dt); this.adapt(dt); } });
      void st.loadRest().then(async () => { this.scam = new ScammerView(st.world.root, st.models, await Promise.all(this.avs.npcs.slice(0, 2).map((a) => this.avs.get(a.id, false)))); this.restReady = true; if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined); }).catch((e) => console.warn('streaming', e));
    } catch (e) { console.error(e); load.replaceChildren(title(), h('p', null, t('loadError'))); }
  }
  private seen: State = 'load'; private saved = rescued(); private dead() { this.paused = true; this.host.append(h('div#load', null, title(), h('p', null, t('gfxError')), h('button.btn.main', { type: 'button', onclick: () => location.reload() }, h('span', null, t('retry'))))); }
  paused = false; restReady = false; private key = '';
  /** Lowers only the internal resolution when the device cannot keep up; no effect is switched off. */
  private adapt(dt: number) { if (!this.q.has('fixed') && this.state !== 'load' && this.restReady && this.stage.sharp.tick(dt)) this.stage.resize(); }

  // ------------------------------------------------------------ menu
  private toolbar() { const b = h('button.icon', { type: 'button', 'aria-label': t(this.sound.muted ? 'unmute' : 'mute'), onclick: () => { this.sound.unlock(); this.sound.setMuted(!this.sound.muted); this.syncMute(); } }, icon(this.sound.muted ? 'mute' : 'sound')), x = h('button.icon.hide', { type: 'button', 'aria-label': t('quit'), onclick: () => this.toMenu() }, icon('close')); this.icons?.remove(); this.icons = h('div.icons', null, x, b); this.host.append(this.icons); }
  private syncMute() { const b = this.icons.lastElementChild as HTMLElement; b.replaceChildren(icon(this.sound.muted ? 'mute' : 'sound')); b.setAttribute('aria-label', t(this.sound.muted ? 'unmute' : 'mute')); }
  private quitBtn(on: boolean) { this.icons.firstElementChild!.classList.toggle('hide', !on); }
  private setUi(e: HTMLElement | null) { this.ui?.remove(); this.ui = e; if (e) this.host.append(e); }
  toMenu() {
    this.fresh(); this.settle(); this.state = 'menu'; this.t = 0; this.quitBtn(false); this.hud.show(false); this.introUi?.remove(); if (this.sound.music) { this.sound.music.quiet = true; this.sound.music.energy = 0.05; } this.drawMenu(); void this.refresh(); void this.prepareGhosts();
  }
  private drawMenu() {
    if (this.state !== 'menu') return; const focus = document.activeElement instanceof HTMLInputElement, m = menu({ nick: this.nick, avatar: this.avatar, rival: this.rival, avatars: this.avs.drivers, rows: this.rows, challenge: this.challenge?.nick ?? null, note: this.saved ? t('gfxSaved') : null, help: t(this.ctl.last === 'touch' ? 'helpTouch' : this.ctl.last === 'pad' ? 'helpPad' : 'helpKeys') }, {
      start: () => { const n = cleanNick(this.nick); if (!n) { m.nick.focus(); m.nick.placeholder = t('nickHint'); m.nick.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 90, iterations: 3 }); return; } this.nick = n; LS.set('nick', n); this.sound.unlock(); this.sound.click(); void this.go(); },
      nick: (v) => { this.nick = v; }, avatar: (id) => void this.chooseAvatar(id), rival: (v) => { this.rival = v; if (v !== this.challenge?.id) this.challenge = null; LS.set('rival', v === 'off' ? v : ''); void this.prepareGhosts(); }, board: () => void this.host.append(dialog(t('board'), this.online ? boardList(this.rows, this.avs.list, null, 20) : h('div', { style: 'display:grid;gap:12px' }, h('p', null, t(api.STATIC ? 'boardLocal' : 'boardOffline')), boardList(this.localRows(), this.avs.list, 'own', 20))).root),
      settings: () => this.settings(),
    }); this.setUi(m.root); if (focus) m.nick.focus(); else if (!this.nick && this.ctl.last === 'keys') m.nick.focus();
  }
  private settings() { const d = settingsDialog({ info: [this.stage.backend, this.stage.q.name, this.stage.picture(), lastProblem()].filter(Boolean).join(' · '), quality: this.stage.q.name, tilt: this.ctl.tilt, muted: this.sound.muted, touch: matchMedia('(pointer: coarse)').matches }, { quality: (q) => { LS.set('quality', q); const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.href; }, tilt: async (on) => { const ok = await this.ctl.enableTilt(on); return ok || !on; }, mute: (m) => { this.sound.unlock(); this.sound.setMuted(m); this.syncMute(); }, lang: (l: Lang) => { setLang(l); LS.set('lang', l); document.documentElement.lang = l; d.close(); this.relang(); } }); this.host.append(d.root); }
  private relang() { this.hud.root.remove(); this.hud = new Hud(this.host, this.ctl); this.toolbar(); this.drawMenu(); this.stage.world.decor.relang(); }
  private async chooseAvatar(id: string) { this.avatar = id; LS.set('avatar', id); this.sound.click(); const src = await this.avs.get(id), pan = await this.stage.assets.model('pan'); if (this.avatar === id) this.view.setAvatar(src, pan); }
  private localRows(): api.BoardRow[] { const r = [...this.starters.map((g) => ({ id: g.id, run: g.run })), ...(this.ownBest ? [{ id: 'own', run: this.ownBest }] : [])]; return r.sort((a, b) => b.run.header.score - a.run.header.score).map((g, i) => ({ id: g.id, rank: i + 1, nick: g.run.header.nick, avatar: g.run.header.avatar, score: g.run.header.score, time: g.run.header.time, bot: !!g.run.header.bot })); }
  private starters: api.GhostRun[] = [];
  private async refresh() { const old = JSON.stringify(this.rows); if (!this.starters.length) this.starters = await api.starterGhosts().catch(() => []); try { this.rows = await api.board(20); this.online = true; } catch { this.online = false; this.rows = this.localRows(); } if (JSON.stringify(this.rows) !== old && this.state === 'menu' && !(document.activeElement instanceof HTMLSelectElement)) this.drawMenu(); }
  private prepareGhosts(): Promise<void> { const key = this.rival + '|' + (this.ownBest?.header.score ?? 0) + '|' + this.races; if (key === this.ghostKey && this.ghostJob) return this.ghostJob; this.ghostKey = key; return (this.ghostJob = (async () => { const runs = await api.ghosts(this.rival || null, this.ownBest).catch(() => []); if (this.ghostKey !== key) return; if (!runs.length && this.rival !== 'off') this.ghostKey = ''; /* try again at the start */ await this.ghosts.load(runs, this.stage.track, this.stage.models, (id) => this.avs.get(id, this.stage.q.heroGhosts && false), await this.stage.assets.model('pan')); this.ghosts.visible(false); })()); }
  private races = 0;

  // ------------------------------------------------------------ race
  /** The cart starts half a metre above the road. In the menu it must already stand there: the picture would jump with every bounce. This race is never recorded. */
  private settle() { const r = this.race, rest = { steer: 0, brake: false, push: false, hit: false }; for (let i = 0; i < 100; i++) r.step(rest); this.evI = r.events.length; this.capture(1); }
  /** Where the driver's head normally is. Cameras look here, so that they do not copy every nod and hop. */
  private seatHead() { return this.headTmp.set(0, 1.23, -0.31).applyQuaternion(this.frame.q).add(this.frame.p); }
  /** New simulation, same town. */
  private fresh() { const old = this.race; this.race = new Race(this.stage.track); if (old) old.dispose(); this.rec = new Recorder(this.race); this.evI = 0; this.acc = 0; this.after = 0; this.snap.clear(); this.leanPrev = []; this.run = null; this.runId = null; this.key = ''; this.rep = null; this.stage.fx.clear(); this.stage.world.resetProps(this.race); this.podium.clear(); this.scam?.hide(); this.ghosts.visible(false); this.ghosts.resetGaps(); this.view.root.visible = this.view.loose.visible = true; this.ctl.clear(); this.hud.reset(); this.hud.bare(false); this.month = 0; this.stage.post.useCine = false; this.setRes = null; this.res = null; this.capture(1); }
  async go() {
    this.state = 'wait'; this.setUi(null); await Promise.race([this.prepareGhosts(), new Promise((r) => setTimeout(r, 6000))]); this.fresh(); this.races++; this.state = 'intro'; this.t = this.q.has('nointro') ? INTRO : 0; this.stage.rig.cut(); if (this.sound.ctx) { this.sound.music.quiet = false; this.sound.music.energy = 0.2; this.sound.music.start(); } this.introUi = h('div.layer', { style: 'pointer-events:none' }, h('div.bars')); this.host.append(this.introUi);
  }
  private skip() { if (this.state === 'intro' && this.t > 0.4) this.t = INTRO; else if (this.state === 'replay' && this.t > 0.5) this.endReplay(); }
  private finishRace() {
    const r = this.race, run = (this.run = this.rec.finish(this.nick, this.avatar)); this.quitBtn(false); this.hud.show(false); if (run.header.finished) { const better = !this.ownBest || run.header.score > this.ownBest.header.score, data = encodeRun(run); this.best = better; if (better) { this.ownBest = run; void cachePut('best-' + TRACK_VERSION, data); } this.key = crypto.randomUUID?.() ?? String(Math.random()); void this.queue.add(this.key, data, api.playerKey()); } else this.best = false; void r; if (bestCrash(run)) this.playReplay(run, () => this.showResult()); else this.showResult();
  }
  private best = false;
  private uploaded(r: SendResult) { if (r.ok) { this.runId = r.id; this.setRes?.(r); void this.fillRows(); } else if (!r.retry) console.warn('Run refused:', r.reason); }
  private async fillRows() { await this.refresh(); if (!this.res || !this.run) return; const mine = this.online ? this.runId : 'own', at = this.rows.findIndex((q) => q.id === mine), a = Math.max(0, Math.min(at - 2, this.rows.length - 5)), rows = this.rows.slice(a, a + 5); this.res.rows.replaceChildren(boardList(rows, this.avs.list, mine, 5)); this.res.setRank(at >= 0 && this.best ? this.rows[at].rank : null); }
  private async showResult() {
    const run = this.run!, p = run.header.parts; this.state = 'result'; this.t = 0; this.rep = null; this.stage.post.useCine = false; this.view.root.visible = this.view.loose.visible = false; this.ghosts.visible(false); this.scam?.hide(); this.stage.rig.cut(); const lost = run.header.events.reduce((a, e) => a + (e.k === 'collapse' ? e.count : 0), 0), del = this.race.delivered.length, quip = line(!del && lost ? 'endLost' : !del ? 'endEmpty' : p.late < -200 ? 'endSlow' : lost > del ? 'endLost' : 'endGood');
    this.res = result({ parts: p, finished: run.header.finished, time: run.header.time, quip, best: this.best && this.races > 1, rank: null, crash: !!bestCrash(run) }, { again: () => { this.sound.unlock(); this.sound.click(); void this.go(); }, replay: () => this.playReplay(run, () => this.backToResult()), challenge: async () => { this.host.append((await challengeDialog(this.runId)).root); }, menu: () => this.toMenu(), board: () => undefined }); this.setUi(this.res.root); if (this.ctl.last !== 'touch') this.res.again.focus({ preventScroll: true }); if (this.sound.music) { this.sound.music.quiet = true; this.sound.music.energy = 0.25; }
    this.placePodium(); await this.fillRows(); this.placePodium();
  }
  private backToResult() { this.state = 'result'; this.t = 0; this.rep = null; this.stage.post.useCine = false; this.view.root.visible = this.view.loose.visible = false; this.stage.rig.cut(); this.podium.root.visible = true; if (this.res) this.setUi(this.res.root); }
  private podJob = 0;
  private async placePodium() { const job = ++this.podJob, mine = this.online ? this.runId : 'own', top = this.rows.slice(0, 3), inTop = top.findIndex((q) => q.id === mine), l = await Promise.all(top.map(async (q, i) => ({ src: await this.avs.get(i === inTop ? this.avatar : q.avatar, i === inTop), place: i + 1 })).concat(inTop < 0 ? [this.avs.get(this.avatar).then((src) => ({ src, place: 0 }))] : [])).catch(() => []); if (job === this.podJob && this.state === 'result') this.podium.fill(l); }
  playReplay(run: Run, done: () => void) { this.setUi(null); this.podium.root.visible = false; this.rep = new Replay(run, this.stage.track); this.repDone = done; this.state = 'replay'; this.t = 0; this.view.root.visible = this.view.loose.visible = true; this.ghosts.visible(false); this.scam?.hide(); this.stage.fx.clear(); this.stage.post.useCine = true; this.stage.rig.cut(); this.introUi?.remove(); this.introUi = h('div.layer', { style: 'pointer-events:none' }, h('div.bars'), h('div.name3d.small.fat', null, t('replay'))); this.host.append(this.introUi); this.hud.show(false); }
  private endReplay() { this.introUi?.remove(); this.introUi = null; const d = this.repDone; this.repDone = null; d?.(); }

  /** Copies the live race into a frame, interpolated between two physics steps. */
  private capture(a: number) {
    const r = this.race, f = this.frame; f.p.lerpVectors(r.prevPos, r.pos, a); f.q.slerpQuaternions(r.prevQuat, r.quat, a); f.speed = r.speed; f.steer = r.steer; f.anim = r.anim; f.items = r.tower.levels.map((l) => l.item); const lean = r.tower.levels.flatMap((l) => [l.ax, l.az]), key = f.items.join(); f.lean = key === this.itemsPrev && this.leanPrev.length === lean.length ? lean.map((v, i) => this.leanPrev[i] + (v - this.leanPrev[i]) * a) : lean; this.view.drop = r.tower.levels.map((l) => l.drop); this.view.wheelY = r.wheelY;
    const body = (id: number, b: Race['cart']) => { const p = b.translation(), q = b.rotation(), np = V(p.x, p.y, p.z), nq = new Quaternion(q.x, q.y, q.z, q.w), o = this.snap.get(id); if (o && o.p.distanceToSquared(np) < 4) { np.lerpVectors(o.p, np, a); nq.slerpQuaternions(o.q, nq, a); } return { p: np, q: nq }; }; f.loose = r.loose.map((l) => ({ id: l.id, item: l.item, ...body(l.body.handle, l.body) })); f.doll = r.doll.map((b) => body(b.handle, b)); return f;
  }
  private physics(dt: number) {
    const r = this.race, inp = this.bot && r.started ? this.bot.drive(r) : this.ctl.read(dt); if (inp.hit) this.pend = true; this.acc += dt * r.timeScale(); let n = 0;
    while (this.acc >= DT && n++ < 8) { this.acc -= DT; this.snap.clear(); for (const b of [...r.loose.map((l) => l.body), ...r.doll]) { const p = b.translation(), q = b.rotation(); this.snap.set(b.handle, { p: V(p.x, p.y, p.z), q: new Quaternion(q.x, q.y, q.z, q.w) }); } this.leanPrev = r.tower.levels.flatMap((l) => [l.ax, l.az]); this.itemsPrev = r.tower.levels.map((l) => l.item).join(); r.step({ ...inp, hit: this.pend }); this.pend = false; if (!r.finished || r.time - r.finishTime < 2.4) this.rec.step(); } if (n >= 8) this.acc = 0;
    while (this.evI < r.events.length) { const e = r.events[this.evI++], p = e.k === 'finish' ? this.stage.track.point(this.stage.track.finish + 4, 0) : r.pos.clone(); effect(e, p, r.vel, { fx: this.stage.fx, rig: this.stage.rig, sound: this.sound, say: this.hud, items: r.tower.levels.length }); if (e.k === 'finish') this.hud.counter(t('finish')); if (e.k === 'pickup' || e.k === 'collapse' || e.k === 'crash') this.crowd = 1; }
  }
  private month = 0; private wheels = [V(), V()];

  /** One picture. `render` false lets tests run faster than the screen. */
  step(dt: number, render = true) {
    const st = this.stage, rig = st.rig, r = this.race, vh = () => heading(this.frame); this.t += dt; let focus = this.frame.p;
    if (this.state === 'menu' || this.state === 'wait') { this.physics(dt); this.capture(clamp(this.acc / DT, 0, 1)); this.frame.anim = ANIM.cheer; if (Math.sin(this.t * 0.5) < 0.35) this.frame.anim = ANIM.ride; this.view.apply(this.frame, dt); rig.menu(this.seatHead(), vh(), this.t, dt); st.post.useCine = st.q.name !== 'dev'; }
    else if (this.state === 'intro') {
      this.physics(dt); this.capture(clamp(this.acc / DT, 0, 1)); this.frame.anim = this.t > INTRO - 1 ? ANIM.cheer : ANIM.ride; this.view.apply(this.frame, dt); const cine = rig.intro(this.t, this.frame.p, vh(), this.seatHead(), dt); st.post.useCine = cine; if (cine && !this.introUi?.querySelector('.name3d')) this.introUi?.append(h('div.name3d.fat', null, this.nick)); if (this.t < 2.4) focus = rig.cam.position.clone().setY(0);
      if (this.t >= INTRO) { this.state = 'count'; this.t = 0; this.counted = 4; rig.cut(); st.post.useCine = false; this.introUi?.remove(); this.introUi = null; this.hud.show(true, this.ctl.last === 'touch' || matchMedia('(pointer: coarse)').matches); this.quitBtn(true); this.ghosts.visible(true); this.ctl.recentre(); }
    } else if (this.state === 'count' || this.state === 'race') {
      if (this.state === 'count') { const c = 3 - Math.floor(this.t / 0.75); if (c < this.counted) { this.counted = c; if (c > 0) { this.hud.counter(String(c)); this.sound.tick(false); } else { this.hud.counter(t('go')); this.sound.tick(true); vibrate(60); this.state = 'race'; this.race.started = true; } } }
      this.physics(dt); this.capture(clamp(this.acc / DT, 0, 1)); this.view.apply(this.frame, dt * r.timeScale()); this.follow(dt); if (r.started) this.live(dt);
      if (r.finished || r.time > 188) { this.after += dt; if (this.after > 3 || r.time > 188) this.finishRace(); }
    } else if (this.state === 'replay' && this.rep) { const ev = this.rep.step(dt, rig); if (!ev) this.endReplay(); else { const f = this.rep.frame; this.view.wheelY = null; this.view.drop = null; this.view.apply(f, dt * this.rep.rate); focus = f.p; const v = V(Math.sin(heading(f)), 0, Math.cos(heading(f))).multiplyScalar(f.speed); for (const e of ev) effect(e, f.p, v, { fx: st.fx, rig, sound: this.sound, say: null, items: 0 }); this.sound.ride({ speed: f.speed * 0.8, ground: true, items: f.items.length, slip: 0, crowd: 0.4, tram: 0, slow: this.rep.rate, on: true }); } }
    else if (this.state === 'result') { this.podium.update(dt, this.t); rig.podium(this.podium.center, this.podium.h, this.t, dt); focus = this.podium.center; this.sound.ride({ speed: 0, ground: true, items: 0, slip: 0, crowd: 0.7, tram: 0, slow: 1, on: false }); if (this.t > 0.6 && Math.random() < dt * 0.7) st.fx.confetti(this.podium.center.clone().add(V(0, 4.4, 0)), 26, this.podium.center.y, 4); }
    if (this.state === 'menu' || this.state === 'intro' || this.state === 'wait') this.sound.ride({ speed: 0, ground: true, items: 0, slip: 0, crowd: 0.25, tram: 0, slow: 1, on: false });
    this.scamT += dt; if (this.state === 'race') this.scam?.update(r.scammers, rig.cam.position, dt * r.timeScale(), this.scamT); st.post.uFocus.value = rig.focus; st.post.uFocal.value = rig.focus * 0.9 + 0.6; if (render) st.render(dt * (this.state === 'race' ? r.timeScale() : this.state === 'replay' ? this.rep?.rate ?? 1 : 1), this.state === 'replay' ? null : r, focus);
  }
  private scamT = 0;
  private follow(dt: number) { const r = this.race, f = this.frame, crashed = f.doll.length > 0, h0 = heading(f); this.stage.rig.chase({ pos: f.p, h: h0, speed: r.speed, vel: r.vel, towerH: towerHeight(f), crashed, branch: r.branch, s: r.progress, focus: crashed ? f.doll[0].p : null, air: smooth(0.15, 0.5, r.airTime) }, dt); }
  private live(dt: number) {
    const r = this.race, z = r.track.main.at(r.progress).zone, fw = V(0, 0, 1).applyQuaternion(r.quat), lat = Math.abs(r.vel.dot(V(1, 0, 0).applyQuaternion(r.quat))), slip = clamp(lat / 3 + (r.braking && r.speed > 4 ? 0.5 : 0), 0, 1.4); void fw; const time = r.finished ? r.finishTime + this.after : r.time; this.ghosts.update(time, dt * r.timeScale(), this.stage.cam, this.frame.p); const gap = this.ghosts.gaps(Math.min(r.progress, r.track.finish), r.finished ? r.finishTime : r.time, (g, passed) => { if (!r.finished) this.hud.big(line(passed ? 'overtaken' : 'overtake', { name: g.g.run.header.nick }), passed ? 'bad' : 'good'); });
    const mon = monthAt(r.progress); if (mon !== this.month && !r.finished) { this.month = mon; if (r.time > 1) this.hud.big(line(('m' + mon) as LineKey), 'good'); }
    if (r.grounded > 1) { this.wheels[0].set(0.36, 0.05, -0.52).applyQuaternion(r.quat).add(r.pos); this.wheels[1].set(-0.36, 0.05, -0.52).applyQuaternion(r.quat).add(r.pos); this.stage.fx.trail(dt * r.timeScale(), this.wheels, r.vel, slip, Math.sin(r.progress * 0.19) > 0.72); }
    const nearTram = r.tram.active ? smooth(45, 5, r.tram.p.distanceTo(r.pos)) : 0; this.crowd = Math.max(0, this.crowd - dt * 0.6); this.sound.ride({ speed: r.speed, ground: r.grounded > 0, items: r.tower.levels.length, slip, crowd: clamp((z === 'square' ? 0.9 : z === 'market' ? 0.35 : 0.12) + this.crowd * 0.3, 0, 1), tram: nearTram, slow: r.timeScale(), on: true }); if (this.sound.music) this.sound.music.energy = r.finished ? 0.4 : clamp(r.speed / 21, 0.1, 1);
    this.hud.update({ points: r.tower.points, count: r.tower.levels.length, mass: r.tower.mass, stress: r.tower.stress, time: r.finished ? r.finishTime : r.time, speed: r.speed, s: r.progress, finish: r.track.finish, gap: gap ? { name: gap.g.g.run.header.nick, dt: gap.dt } : null, ghosts: this.ghosts.list.map((g) => ({ s: r.track.main.project(g.frame.p.x, g.frame.p.z).s, color: g.color })) });
  }
}
