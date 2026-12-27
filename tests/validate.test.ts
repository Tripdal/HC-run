import { describe, expect, it } from 'vitest'; import { copy, starter, track } from './helper.ts'; import { cleanNick, validateRun } from '../src/sim/validate.ts'; import type { Run } from '../src/sim/Recording.ts';
const good = starter('sroubek'), bad = (f: (r: Run) => void) => { const r = copy(good); f(r); return validateRun(r, track); };
describe('upload validation', () => {
  it('accepts a real run', () => { expect(validateRun(good, track)).toBeNull(); });
  it('refuses a changed score', () => { expect(bad((r) => { r.header.score += 1; })).toBe('wrong score'); });
  it('refuses impossible times', () => { expect(bad((r) => { r.header.time = 12; })).toBe('impossible time'); expect(bad((r) => { r.header.time -= 15; })).toMatch(/length/); });
  it('refuses other track versions', () => { expect(bad((r) => { r.header.track = 0; })).toBe('old track version'); });
  it('refuses teleporting and shortcuts through houses', () => { expect(bad((r) => { r.frames.splice(400, 400); })).not.toBeNull(); expect(bad((r) => { r.frames[600].p.x += 40; })).not.toBeNull(); });
  it('refuses goods that were never collected', () => { expect(bad((r) => { for (const f of r.frames) if (f.items.length) f.items = [...f.items.slice(1), 'fridge2']; })).not.toBeNull(); expect(bad((r) => { r.header.events = r.header.events.filter((e) => e.k !== 'pickup'); })).not.toBeNull(); });
  it('refuses an unfinished run and an empty name', () => { expect(bad((r) => { r.header.finished = false; })).toBe('not finished'); expect(bad((r) => { r.header.nick = ' <> '; })).toMatch(/name/); });
  it('cleans names', () => { expect(cleanNick('  <b>Žofie  Křížová\u0007 dlouhé jméno')).toBe('bŽofie Křížová d'); });
});
