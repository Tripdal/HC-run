import { expect, it } from 'vitest'; import { Race, initPhysics } from '../src/sim/Race.ts'; import { Recorder } from '../src/sim/Recording.ts'; import { track } from './helper.ts';
it('a hard crash throws the driver out for more than two seconds, then the race goes on', async () => {
  await initPhysics(); const r = new Race(track), rec = new Recorder(r); r.started = true; const step = (n: number) => { for (let i = 0; i < n; i++) { r.step({ steer: 0, brake: false, push: true, hit: false }); rec.step(); } }; step(60 * 8); const s0 = r.progress;
  (r as unknown as { crash(v: number): void }).crash(14); step(30); expect(r.doll.length).toBeGreaterThan(6); step(60 * 1.5); expect(r.doll.length).toBeGreaterThan(6); expect(r.doll[0].translation().y).toBeGreaterThan(track.point(s0, 0).y - 30); step(60 * 2); expect(r.doll.length).toBe(0); step(60 * 4); expect(r.progress).toBeGreaterThan(s0);
});
it('a real head-on collision triggers it', async () => {
  await initPhysics(); const r = new Race(track); r.started = true; for (let i = 0; i < 600; i++) r.step({ steer: 0, brake: false, push: true, hit: false });
  const s = r.progress + 8, q = track.main.at(s), p = track.point(s, 0); r.cart.setLinvel({ x: Math.sin(q.h) * 15, y: 0, z: Math.cos(q.h) * 15 }, true); const RAPIER = (await import('@dimforge/rapier3d-compat')).default; const b = r.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y + 1, p.z)); r.world.createCollider(RAPIER.ColliderDesc.ball(1.6), b); let seen = 0; for (let i = 0; i < 120; i++) { r.step({ steer: 0, brake: false, push: true, hit: false }); if (r.doll.length) seen++; } expect(r.events.some((e) => e.k === 'crash')).toBe(true); expect(seen).toBeGreaterThan(30);
});
