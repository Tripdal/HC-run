import { Track } from '/home/user/HC-run/src/sim/Track.ts';
import fs from 'node:fs';
const t = new Track(); const S = t.main.samples;
console.log('len', t.main.length, 'drop', S[0].y, 'finish', t.finish, 'cut', t.cut.length, t.cutOpen, 'zones', t.zones.map(z=>z.zone+z.from).join(' '));
const xs = S.map(p=>p.x), zs = S.map(p=>p.z), x0=Math.min(...xs)-40, z0=Math.min(...zs)-40, W=Math.max(...xs)-x0+40,H=Math.max(...zs)-z0+40;
const pts=(P:any[],k:number)=>P.map((p:any)=>`${(p.x+k*p.hw*Math.cos(p.h)-x0).toFixed(1)},${(p.z-k*p.hw*Math.sin(p.h)-z0).toFixed(1)}`).join(' ');
let g=''; for(const k of [-1,1]) g+=`<polyline points="${pts(S,k)}" fill="none" stroke="black"/><polyline points="${pts(t.cut.samples,k)}" fill="none" stroke="red" stroke-width=".7"/>`;
for(let i=0;i<S.length;i+=50) g+=`<text x="${S[i].x-x0}" y="${S[i].z-z0}" font-size="12" fill="blue">${i}</text>`;
fs.writeFileSync(process.argv[2],`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="white"/>${g}</svg>`);
