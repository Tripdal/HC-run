// node tools/lab.mjs out.png "s=60&want=4" [w] [h] [steps…]  – renders one moment of the game with software WebGL
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, out, query, w = 1280, h = 720, extra = 0] = process.argv;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => { if (m.type() !== 'debug' && !/vite/.test(m.text())) console.log(m.type(), m.text().slice(0, 700)); }); let bad = false; p.on('pageerror', (e) => { bad = true; console.log('PAGEERROR', e.message.slice(0, 900), e.stack?.slice(0, 1600)); });
const t = Date.now(); await p.goto(`http://localhost:5173/?${query.includes("models=") ? "" : "lab&"}${query}`); while (!bad && Date.now() - t < 100000 && !(await p.evaluate('!!window.ready'))) await new Promise((r) => setTimeout(r, 300)); console.log('ready', Date.now() - t);
for (let i = 0; i < +extra; i++) await p.evaluate('frame(1)'); await p.screenshot({ path: out, timeout: 120000 }); console.log('shot', Date.now() - t); await b.close();
