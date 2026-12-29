import { Stage } from './game/Stage.ts';
import { Race, initPhysics, DT } from './sim/Race.ts';
import { Bot } from './sim/Bot.ts';
import { CartView } from './render/CartView.ts';
import { pickQuality, qualityFor } from './render/quality.ts';
import { emptyFrame } from './sim/Recording.ts';
import { towerPoses } from './sim/Tower.ts';
import { ITEMS } from './config/items.ts';
/** Test bench: ?s=<metres>&items=a,b&avatar=id renders one moment. Used for screenshots only. */
export async function lab(host: HTMLElement) {
  const q = new URLSearchParams(location.search), stage = new Stage(qualityFor(pickQuality()), host); await initPhysics(); await stage.init(); const race = new Race(stage.track); await stage.loadFirst(race); if (q.get('rest') !== '0') await stage.loadRest();
  const view = new CartView(stage.models).addTo(stage.scene); view.setAvatar(await stage.avatarScene(`/avatars/${q.get('avatar') ?? 'default_m1'}.glb`), await stage.assets.model('pan'));
  const f = emptyFrame(), bot = new Bot({ seed: 3, want: +(q.get('want') ?? 4), pick: 5, skill: 0.95, maxSpeed: 19, shortcut: q.has('cut'), pan: 0.9 }); race.started = true; let n = 0; const until = +(q.get('s') ?? 60);
  while (race.progress < until && n++ < 9000) { race.step(bot.drive(race)); race.events.length = 0; }
  const w = window as unknown as Record<string, unknown>; w.stage = stage; w.race = race; w.view = view;
  const fill = () => { f.p.copy(race.pos); f.q.copy(race.quat); f.speed = race.speed; f.steer = race.steer; f.anim = race.anim; f.items = race.tower.levels.map((l) => l.item); f.lean = race.tower.levels.flatMap((l) => [l.ax, l.az]); f.loose = race.loose.map((l) => { const t = l.body.translation(), r = l.body.rotation(); return { id: l.id, item: l.item, p: f.p.clone().set(t.x, t.y, t.z), q: f.q.clone().set(r.x, r.y, r.z, r.w) }; }); f.doll = race.doll.map((b) => { const t = b.translation(), r = b.rotation(); return { p: f.p.clone().set(t.x, t.y, t.z), q: f.q.clone().set(r.x, r.y, r.z, r.w) }; }); };
  void towerPoses; void ITEMS; view.wheelY = race.wheelY;
  w.frame = (steps = 1) => { for (let i = 0; i < steps; i++) { race.step(bot.drive(race)); fill(); view.apply(f, DT); const h = Math.atan2(2 * (f.q.x * f.q.z + f.q.w * f.q.y), 1 - 2 * (f.q.x ** 2 + f.q.y ** 2)); const cam = q.get('cam'); if (cam === 'face') { const hd = view.rig!.headPos(), a = h + +(q.get('a') ?? 0.4), d = +(q.get('d') ?? 1.2); stage.cam.position.copy(hd).add({ x: Math.sin(a) * d, y: 0.1, z: Math.cos(a) * d } as never); stage.cam.fov = 36; stage.cam.updateProjectionMatrix(); stage.cam.lookAt(hd); } else stage.rig.chase({ pos: race.pos, h, speed: race.speed, vel: race.vel, towerH: race.tower.height, crashed: race.doll.length > 0, branch: race.branch, s: race.progress, air: race.airTime > 0.2 ? 1 : 0 }, DT); if (i < steps - 1) stage.fx.update(DT); } stage.render(DT, race, race.pos); };
  (w.frame as (n: number) => void)(30); (w.frame as (n: number) => void)(1); w.ready = true;
}
