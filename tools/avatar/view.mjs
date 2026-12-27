// Renders avatars with the game's renderer and hair shader. usage: node view.mjs spec.json   (needs the dev server: BASE=http://localhost:5199/)
// spec: [{file, out, res:[w,h], light:'photo'|'game', cam:[y,height] + yaw | K + V, pose, morph, mask}]
import { createRequire } from 'node:module'; import { readFile, writeFile } from 'node:fs/promises';
let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const spec = JSON.parse(await readFile(process.argv[2], 'utf8')), files = [...new Set(spec.map((s) => s.file))], b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 1000 } }); p.on('console', (m) => { if (/error|warning/.test(m.type()) && !/GL Driver|WebGPU is not|404|500/.test(m.text())) console.log('[page]', m.text().slice(0, 400)); }); p.on('pageerror', (e) => console.log('[page error]', (e.stack ?? e.message).slice(0, 700)));
  await p.route(/\/avatarfile\/\d+\.glb/, async (r) => r.fulfill({ body: await readFile(files[+r.request().url().match(/(\d+)\.glb/)[1]]), contentType: 'model/gltf-binary' }));
  await p.goto((process.env.BASE ?? 'http://localhost:5199/') + 'tools/avatar/view.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 });
  for (const s of spec) { const u = await p.evaluate((q) => window.shot(q), { ...s, file: `/avatarfile/${files.indexOf(s.file)}.glb` }); await writeFile(s.out, Buffer.from(u.split(',')[1], 'base64')); }
} finally { await b.close(); }
