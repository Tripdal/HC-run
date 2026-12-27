import type { Input } from '../sim/Race.ts';
import { clamp } from '../sim/rng.ts';

/** Keyboard, touch, tilt and gamepad merged into one state. */
export class Controls {
  private keys = new Set<string>(); touchSteer: number | null = null; touchBrake = false; private hitEdge = false; private kb = 0; tilt = false; private tiltV = 0; private tiltZero: number | null = null; last: 'keys' | 'touch' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; onAny: () => void = () => {}; private padHit = false; private padAny = false;
  constructor() {
    addEventListener('keydown', (e) => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code) && !(e.target instanceof HTMLButtonElement)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.last = 'keys'; if (e.code === 'KeyF') this.hitEdge = true; this.onAny(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.touchSteer = null; this.touchBrake = false; });
  }
  hit() { this.hitEdge = true; }
  /** iOS shows a permission question; it must be called from a tap. */
  async enableTilt(on: boolean): Promise<boolean> {
    if (!on) { this.tilt = false; removeEventListener('deviceorientation', this.onTilt); return true; } const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; if (!D) return false; try { if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false; } catch { return false; }
    this.tilt = true; this.tiltZero = null; addEventListener('deviceorientation', this.onTilt); return true;
  }
  recentre() { this.tiltZero = null; }
  private onTilt = (e: DeviceOrientationEvent) => { const a = (screen.orientation?.angle ?? 0) as number, v = a === 90 ? (e.beta ?? 0) : a === 270 ? -(e.beta ?? 0) : (e.gamma ?? 0); if (this.tiltZero === null) this.tiltZero = clamp(v, -15, 15); const q = v - this.tiltZero, dead = 1.5; this.tiltV = clamp((Math.abs(q) < dead ? 0 : q - Math.sign(q) * dead) / 24, -1, 1); };
  read(dt: number): Input {
    const k = this.keys, dir = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0); this.kb += clamp(dir - this.kb, -dt * (dir ? 6 : 9), dt * (dir ? 6 : 9)); let steer = this.kb, brake = k.has('Space') || k.has('ArrowDown') || k.has('KeyS') || this.touchBrake, push = k.has('ArrowUp') || k.has('KeyW');
    if (this.touchSteer !== null) steer = this.touchSteer; else if (this.tilt && !dir && Math.abs(this.kb) < 0.05) steer = this.tiltV;
    const g = navigator.getGamepads?.().find((p) => p && p.connected); if (g) { const x = g.axes[0] ?? 0, dz = 0.12, pad = (g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0); if (Math.abs(x) > dz) { steer = Math.sign(x) * ((Math.abs(x) - dz) / (1 - dz)) ** 1.4; this.last = 'pad'; } else if (pad) steer = pad; if (g.buttons[1]?.pressed || (g.buttons[6]?.value ?? 0) > 0.3) { brake = true; this.last = 'pad'; } if ((g.buttons[7]?.value ?? 0) > 0.3) push = true; const h = !!(g.buttons[0]?.pressed || g.buttons[2]?.pressed); if (h && !this.padHit) { this.hitEdge = true; this.last = 'pad'; } this.padHit = h; const any = g.buttons.some((b) => b.pressed); if (any && !this.padAny) this.onAny(); this.padAny = any; }
    const hit = this.hitEdge; this.hitEdge = false; return { steer: clamp(steer, -1, 1), brake, push: push || true, hit };
  }
  clear() { this.hitEdge = false; this.kb = 0; this.touchSteer = null; this.touchBrake = false; }
}
export const vibrate = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
