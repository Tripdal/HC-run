import { Track } from '../src/sim/Track.ts'; import { Race, initPhysics } from '../src/sim/Race.ts'; import { Bot, type BotStyle } from '../src/sim/Bot.ts';
await initPhysics(); const track = new Track();
const styles: Record<string, BotStyle> = {
  empty: { seed: 1, want: 0, pick: 0, skill: 0.95, maxSpeed: 22, shortcut: false, pan: 0.3 }, smart4: { seed: 2, want: 4, pick: 8, skill: 0.95, maxSpeed: 17, shortcut: true, pan: 0.3 }, smart6: { seed: 3, want: 6, pick: 7, skill: 0.95, maxSpeed: 16, shortcut: false, pan: 0.3 },
  greedy: { seed: 4, want: 12, pick: 0, skill: 0.95, maxSpeed: 17, shortcut: false, pan: 0.3 }, greedyslow: { seed: 5, want: 12, pick: 0, skill: 0.95, maxSpeed: 11, shortcut: false, pan: 0.3 }, sloppy: { seed: 6, want: 5, pick: 0, skill: 0.6, maxSpeed: 19, shortcut: false, pan: 0.05 },
};
for (const [n, st] of Object.entries(styles)) {
  const r = new Race(track), b = new Bot(st); r.started = true; let vm = 0; const t0 = performance.now();
  while (!r.finished && r.time < 170) { r.step(b.drive(r)); vm = Math.max(vm, r.speed); }
  const c: Record<string, number> = {}; for (const e of r.events) c[e.k] = (c[e.k] ?? 0) + 1;
  console.log(n.padEnd(10), 'time', r.time.toFixed(1), 'prog', r.progress.toFixed(0), 'vmax', vm.toFixed(1), 'coll', r.collected, 'deliv', r.delivered.length, JSON.stringify(r.result()), JSON.stringify(c), `${((performance.now() - t0) / 1000).toFixed(1)}s`);
  if (process.argv[2] === n) for (const e of r.events) if (e.k !== 'pickup') console.log(JSON.stringify(e));
}
import { Recorder, encodeRun, decodeRun } from '../src/sim/Recording.ts'; import { validateRun } from '../src/sim/validate.ts';
if (process.argv[2] === 'rec') for (const n of Object.keys(styles)) { const r = new Race(track), b = new Bot(styles[n]), rec = new Recorder(r); r.started = true; while (!r.finished && r.time < 170 || r.time < r.finishTime + 2) { r.step(b.drive(r)); rec.step(); } const run = rec.finish(n, 'default_m1', true), e = encodeRun(run); console.log(n, (e.length / 1024).toFixed(0) + ' KB', 'valid:', validateRun(decodeRun(e), track)); }
if (process.argv[2] === 'prof') { const r = new Race(track), b = new Bot(styles.empty); r.started = true; let z = ''; let t = 0; while (!r.finished && r.time < 170) { r.step(b.drive(r)); const q = track.main.at(r.progress).zone; if (q !== z) { console.log(z, (r.time - t).toFixed(1), 'v', r.speed.toFixed(1)); z = q; t = r.time; } } }
