import { h, icon } from './dom.ts';
import { getLang, num, secs, t, texts } from '../config/texts.ts';
import { FINISH_FROM_END, SEGMENTS } from '../config/track.ts';
import type { Controls } from '../input/Input.ts';
import type { Say } from '../game/Effects.ts';
import { monthAt, YEAR } from '../config/year.ts';
import { clamp } from '../sim/rng.ts';

export interface HudState { points: number; count: number; mass: number; stress: number; time: number; speed: number; s: number; finish: number; gap: { name: string; dt: number } | null; ghosts: { s: number; color: number }[] }
/** Race display. Writes to the page only when a value really changed. */
export class Hud implements Say {
  root: HTMLElement; private last: Record<string, string> = {}; private pts = h('span.v.fat.num'); private info = h('small.num'); private stTxt = h('span'); private stBar = h('i'); private time = h('div.t.fat.num'); private gap = h('span.gap.num'); private spd = h('div.v.fat.num'); private sayBox = h('div.say', { 'aria-live': 'polite' }); private pops = h('div.pops'); private prog = h('div.prog'); private me = h('i.me'); private dots: HTMLElement[] = []; private leaf = h('div.leaf'); private cargo: HTMLElement; private touch: HTMLElement; private stick: HTMLElement; private count = h('div.count.fat');
  constructor(host: HTMLElement, ctl: Controls) {
    this.cargo = h('div.cargo', null, h('div.tag', null, this.pts, this.info), h('div.steady', null, h('div.m', null, this.stBar), this.stTxt)); const pad = h('div.pad'), brake = h('button.tb.brake', { type: 'button' }, icon('brake'), t('brake')), pan = h('button.tb.pan', { type: 'button' }, icon('pan'), t('pan')), knob = h('i'); this.stick = h('div.stick.hide', null, knob); this.touch = h('div.touch', null, pad, this.stick, pan, brake);
    this.prog.append(this.me); const fin = SEGMENTS.reduce((a, g) => a + g.len, 0) - FINISH_FROM_END; for (const m of YEAR.slice(1)) this.prog.append(h('u', { style: `left:${(m.s / fin) * 100}%` })); this.root = h('div.layer.hud.hide', null, this.cargo, h('div.clock', null, this.time, this.gap), h('div.speed', null, this.spd, h('small', null, t('kmh'))), this.prog, this.leaf, this.sayBox, this.pops, this.count, this.touch); host.append(this.root);
    // left thumb: the stick appears where the finger lands
    let id = -1, x0 = 0; const R = 58, end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; ctl.touchSteer = null; this.stick.classList.add('hide'); };
    pad.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; try { pad.setPointerCapture(id); } catch { /* synthetic event */ } x0 = e.clientX; ctl.touchSteer = 0; ctl.last = 'touch'; this.stick.classList.remove('hide'); this.stick.style.left = x0 + 'px'; this.stick.style.top = e.clientY + 'px'; knob.style.transform = ''; });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const d = clamp((e.clientX - x0) / R, -1, 1); if (Math.abs(e.clientX - x0) > R * 1.5) x0 = e.clientX - Math.sign(d) * R * 1.5; ctl.touchSteer = Math.sign(d) * Math.abs(d) ** 1.25; knob.style.transform = `translateX(${d * 44}px)`; }); pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    const hold = (b: HTMLElement, f: (on: boolean) => void) => { b.addEventListener('pointerdown', (e) => { e.preventDefault(); ctl.last = 'touch'; b.classList.add('on'); f(true); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { b.classList.remove('on'); f(false); }); }; hold(brake, (on) => { ctl.touchBrake = on; }); hold(pan, (on) => { if (on) ctl.hit(); }); this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  show(on: boolean, touch = false) { this.root.classList.toggle('hide', !on); this.touch.classList.toggle('hide', !touch); if (!on) { this.sayBox.replaceChildren(); this.pops.replaceChildren(); this.count.replaceChildren(); } }
  /** replay: only jokes, no numbers. */
  bare(on: boolean) { for (const e of [this.cargo, this.time.parentElement!, this.spd.parentElement!, this.prog, this.leaf]) e.classList.toggle('hide', on); }
  private set(k: string, v: string, f: (v: string) => void) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }
  update(o: HudState) {
    this.set('p', num(o.points), (v) => { this.pts.textContent = v; }); this.set('i', o.count ? `${num(o.mass)} ${t('kg')}` : t('points'), (v) => { this.info.textContent = v; }); const st = clamp(o.stress, 0, 1); this.set('b', st.toFixed(2), (v) => { this.stBar.style.transform = `scaleX(${v})`; this.stBar.style.background = st < 0.5 ? '#8fd460' : st < 0.78 ? '#ffb52e' : '#ff5232'; }); this.set('s', !o.count ? '' : st < 0.5 ? t('stable') : st < 0.78 ? t('wobbly') : t('falling'), (v) => { this.stTxt.textContent = v; this.stTxt.parentElement!.style.visibility = v ? '' : 'hidden'; });
    this.set('t', secs(o.time), (v) => { this.time.textContent = v; }); this.set('v', String(Math.round(o.speed * 3.6)), (v) => { this.spd.textContent = v; }); const g = o.gap; this.set('g', g ? t(g.dt >= 0 ? 'gapAhead' : 'gapLead', { t: secs(Math.abs(g.dt)), name: g.name }) : '', (v) => { this.gap.textContent = v; this.gap.style.display = v ? '' : 'none'; }); this.set('m', ((o.s / o.finish) * 100).toFixed(1), (v) => { this.me.style.left = v + '%'; });
    this.set('y', String(monthAt(o.s)), (v) => { const m = YEAR[+v], l = getLang(), c = m.cols[0], dark = (c >> 16) * 0.3 + ((c >> 8) & 255) * 0.6 + (c & 255) * 0.1 < 150; this.leaf.style.setProperty('--c', '#' + c.toString(16).padStart(6, '0')); this.leaf.style.setProperty('--i', dark ? '#fff' : '#202020'); this.leaf.replaceChildren(h('b', null, m.name[l]), h('span', null, m.motto[l])); this.leaf.classList.remove('flip'); void this.leaf.offsetWidth; this.leaf.classList.add('flip'); });
    while (this.dots.length < o.ghosts.length) { const d = h('i'); this.dots.push(d); this.prog.prepend(d); } while (this.dots.length > o.ghosts.length) this.dots.pop()!.remove(); o.ghosts.forEach((q, i) => this.set('d' + i, (clamp(q.s / o.finish, 0, 1) * 100).toFixed(1) + '|' + q.color, () => { this.dots[i].style.left = clamp(q.s / o.finish, 0, 1) * 100 + '%'; this.dots[i].style.setProperty('--c', '#' + q.color.toString(16).padStart(6, '0')); }));
  }
  big(s: string, kind?: 'good' | 'bad') { const p = h(('p' + (kind ? '.' + kind : '')) as 'p', null, s); this.sayBox.replaceChildren(p); setTimeout(() => p.remove(), 2350); }
  tag(name: string, points: string, mass: string) { const e = h('div.tag', null, h('b', null, points), h('small', null, `${name}, ${mass}`)); this.pops.replaceChildren(e); setTimeout(() => e.remove(), 1300); }
  counter(s: string) { this.count.replaceChildren(h('span', null, s)); }
  reset() { this.last = {}; this.sayBox.replaceChildren(); this.pops.replaceChildren(); this.count.replaceChildren(); }
}
void texts;
