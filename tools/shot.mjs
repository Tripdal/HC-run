// node tools/shot.mjs <url|file> <out.png> [w] [h] – plain page screenshot
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, url, out, w = 1280, h = 720] = process.argv;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto(url); await p.screenshot({ path: out }); await b.close();
