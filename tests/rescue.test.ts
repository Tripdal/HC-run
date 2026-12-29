import { expect, it, vi } from 'vitest';
vi.stubGlobal('document', { addEventListener: () => {} });
const { easier } = await import('../src/render/rescue.ts');
it('steps down to an easier picture and stops at the end', () => {
  expect(easier({ q: 'ultra', gl: false }, false)).toEqual({ q: 'ultra', gl: true }); expect(easier({ q: 'high', gl: false }, true)).toEqual({ q: 'light', gl: true });
  let m = easier({ q: 'ultra', gl: true }, false), seen = ''; while (m) { seen += m.q + ' '; m = easier(m, false); } expect(seen).toBe('high light dev ');
});
