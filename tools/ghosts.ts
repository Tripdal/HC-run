// Records the five starter ghosts by letting bots drive the real game. node tools/ghosts.ts
import fs from 'node:fs'; import { Track } from '../src/sim/Track.ts'; import { Race, initPhysics } from '../src/sim/Race.ts'; import { Bot, type BotStyle } from '../src/sim/Bot.ts'; import { Recorder, encodeRun } from '../src/sim/Recording.ts'; import { validateRun } from '../src/sim/validate.ts';
await initPhysics(); const track = new Track(), dir = 'public/ghosts'; fs.mkdirSync(dir, { recursive: true });
const list: [string, string, string, BotStyle][] = [
  ['sroubek', 'Robot Šroubek', 'default_m1', { seed: 3, want: 6, pick: 7, skill: 0.95, maxSpeed: 16, shortcut: true, pan: 0.5 }], ['belatrix', 'Robotka Běta', 'default_w1', { seed: 2, want: 4, pick: 8, skill: 0.95, maxSpeed: 17, shortcut: true, pan: 0.6 }],
  ['kolecko', 'Robot Kolečko', 'default_m2', { seed: 409, want: 7, pick: 0, skill: 0.37, maxSpeed: 20, shortcut: true, pan: 0.6 }], ['hamoun', 'Robot Hamoun', 'default_m3', { seed: 4, want: 12, pick: 0, skill: 0.95, maxSpeed: 17, shortcut: false, pan: 0.3 }], ['babi', 'Robobabi', 'default_w3', { seed: 9, want: 3, pick: 0, skill: 0.75, maxSpeed: 14, shortcut: false, pan: 0.9 }],
];
const names: string[] = [];
for (const [id, nick, av, st] of list) {
  const r = new Race(track), b = new Bot(st), rec = new Recorder(r); r.started = true; while ((!r.finished && r.time < 170) || r.time < r.finishTime + 2.4) { r.step(b.drive(r)); rec.step(); }
  const run = rec.finish(nick, av, true), data = encodeRun(run), bad = validateRun(run, track); fs.writeFileSync(`${dir}/${id}.ccg`, data); names.push(id); console.log(nick.padEnd(16), 'score', run.header.score, 'time', run.header.time, 'delivered', r.delivered.length, `${(data.length / 1024).toFixed(0)} KB`, bad ?? 'valid', run.header.events.filter((e) => e.k === 'crash' || e.k === 'collapse').map((e) => e.k + '@' + e.t.toFixed(0)).join(' '));
}
fs.writeFileSync(`${dir}/index.json`, JSON.stringify(names));
