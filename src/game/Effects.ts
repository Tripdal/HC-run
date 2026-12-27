import { Vector3 } from 'three/webgpu';
import { ITEMS } from '../config/items.ts';
import type { SimEvent } from '../sim/events.ts';
import type { Fx } from '../render/Fx.ts';
import type { CameraRig } from '../render/CameraRig.ts';
import type { Sound } from '../audio/Sound.ts';
import { line, num, t, type TextKey } from '../config/texts.ts';
import { vibrate } from '../input/Input.ts';

export interface Say { big(s: string, kind?: 'good' | 'bad'): void; tag(name: string, points: string, mass: string): void }
const UP = new Vector3(0, 1, 0);
/** One place that turns simulation events into sparks, sounds, shakes and jokes – live and in replays. */
export function effect(e: SimEvent, p: Vector3, v: Vector3, o: { fx: Fx; rig: CameraRig; sound: Sound; say: Say | null; items: number }) {
  const { fx, rig, sound, say } = o, fl = p.y - 0.02, live = !!say, buzz = (x: number | number[]) => { if (live) vibrate(x); };
  switch (e.k) {
    case 'pickup': { const d = ITEMS[e.item]; sound.pickup(d.points); fx.dust(p, v, 0.5, 5); rig.shake(0.1 + d.mass / 400); buzz(20); say?.tag(t(('i_' + e.item) as TextKey), '+' + num(d.points), `${d.mass} ${t('kg')}`); if (o.items === 6 || o.items === 9) say?.big(line('heavy')); break; }
    case 'collapse': sound.collapse(e.count); sound.crowd(true, Math.min(1, 0.4 + e.count * 0.15)); fx.dust(p.clone().addScaledVector(UP, 1), v, 1.1, 22); fx.debris(p.clone().addScaledVector(UP, 1.6), v, [0xd8d4cc, 0x3a3a3c, 0x8a5a34, 0xb9c4c9], 12 + e.count * 7, fl); fx.sparks(p.clone().addScaledVector(UP, 0.9), v, 16); rig.shake(0.55); buzz([50, 40, 90]); say?.big(line('collapse'), 'bad'); break;
    case 'crash': sound.crash(e.v); sound.crowd(true); fx.sparks(p.clone().addScaledVector(UP, 0.6), v, 46); fx.dust(p.clone().addScaledVector(UP, 0.4), v, 1.2, 26); fx.debris(p.clone().addScaledVector(UP, 0.7), v, [0xc3c7ca, 0xb8351c, 0x6d6d70], 26, fl); rig.shake(1); buzz([120, 50, 160]); say?.big(line('crash'), 'bad'); break;
    case 'bump': sound.bump(e.v); fx.sparks(p.clone().addScaledVector(UP, 0.5), v, 4 + e.v * 3); rig.shake(e.v * 0.05); buzz(25); break;
    case 'steal': sound.steal(); say?.big(line('steal'), 'bad'); buzz([30, 30, 30]); break;
    case 'hit': sound.pan(); sound.crowd(false, 0.4); fx.sparks(p.clone().addScaledVector(UP, 1.3), v, 26); rig.shake(0.4); buzz(70); say?.big(line('hit'), 'good'); break;
    case 'swing': sound.swish(); break;
    case 'jump': sound.land(e.air); fx.dust(p, v, 0.9, 6 + e.air * 14); rig.shake(Math.min(0.7, e.air * 0.5)); buzz(40); if (e.air > 0.75) say?.big(line('jump'), 'good'); break;
    case 'scammer': sound.scammer(); if (Math.random() < 0.5) say?.big(line('scammer'), 'bad'); break;
    case 'finish': sound.fanfare(); sound.crowd(false); fx.confetti(p.clone().addScaledVector(UP, 4), 260, fl, 7); buzz([40, 40, 40, 40, 200]); break;
    case 'respawn': break;
  }
}
