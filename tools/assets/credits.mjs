// Writes ASSETS.md from the notes saved next to every downloaded file. node tools/assets/credits.mjs
import fs from 'node:fs'; const b = fs.readFileSync('tools/assets/build.mjs', 'utf8'), S = 'assets-src', rows = [], J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ph = (dir, id, use) => { const i = J(`${S}/${dir}/${id}/info.json`); rows.push([i.name, use, Object.keys(i.authors).join(', '), 'CC0 1.0', `https://polyhaven.com/a/${id}`]); };
for (const m of b.matchAll(/\['([a-z0-9_]+)', '([a-z]+)', (?:2048|1024)/g)) ph('tex', m[1], `texture ${m[2]}`);
for (const m of b.matchAll(/\[([MP]) \+ '([a-z0-9_]+)', '([a-z0-9_]+)'/g)) if (m[1] === 'P') ph('model', m[2], `model ${m[3]}`); else { const i = J(`${S}/mint/${m[2]}.json`); rows.push([i.name, `model ${m[3]}`, 'Mint (mint.gg)', i.license.replace(/^Creative Commons.*$/, 'CC0 1.0'), i.pageUrl]); }
for (const id of ['tree_small_02', 'island_tree_02']) for (const d of ['model', 'impostor']) if (fs.existsSync(`${S}/${d}/${id}/info.json`)) { ph(d, id, 'tree pictures (rendered to cards)'); break; }
const hd = fs.readdirSync('tools/assets').includes('sky.py') ? fs.readFileSync('tools/assets/sky.py', 'utf8') : ''; for (const id of fs.readdirSync(`${S}/hdri2k`).concat(fs.readdirSync(`${S}/hdri`))) if (hd.includes(id) && !rows.some((r) => r[4].endsWith('/' + id))) for (const d of ['hdri2k', 'hdri']) if (fs.existsSync(`${S}/${d}/${id}/info.json`)) { ph(d, id, 'sky and light'); break; }
const av = fs.readFileSync('docs/avatar/SOURCES.md', 'utf8').split('\n').filter((l) => /^\| (?!Asset|---)/.test(l)).join('\n');
fs.writeFileSync('ASSETS.md', `# Assets

Everything in this game except the Home Credit logo may be used commercially. No ripped files. The logo (`public/brand/`) is a trademark of Home Credit, copied unchanged from the official files, and is **not** covered by any free licence. Regenerate the first table with \`node tools/assets/credits.mjs\`.

## Town, goods, people, sky

| Name | Used as | Author | Licence | Source |
|---|---|---|---|---|
${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}

## Avatars (parts and tools)

| Asset | Author | Licence | Source |
|---|---|---|---|
${av}

Made for this project: hair, beards, eyes, teeth, shirt prints, thief masks (\`tools/avatar\`).

## Font

| Name | Author | Licence | Source |
|---|---|---|---|
| Barlow Condensed | The Barlow Project Authors (Jeremy Tribby) | SIL Open Font License 1.1 | https://github.com/jpt/barlow (packaged by https://fontsource.org) |

## Made in code for this project

Houses, street, bridge, shopping cart, starter ghosts, icon, all sounds and the music (synthesised in the browser, no samples).

## Libraries

three.js (MIT), Rapier (Apache-2.0), qrcode (MIT), Vite (MIT), glTF Transform (MIT), meshoptimizer (MIT), Basis Universal transcoder (Apache-2.0).
`); console.log(rows.length, 'assets');
