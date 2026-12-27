import { Color, Matrix4, Path, Shape, Vector2, Vector3 } from 'three/webgpu';
import { rng } from '../sim/rng.ts';
import { archPath, MeshBuilder, rectPath } from './MeshBuilder.ts';
import type { Plot } from './townPlan.ts';

/** One builder per material. */
export class TownBuilders { wall = new MeshBuilder(); trim = new MeshBuilder(); stone = new MeshBuilder(); roof = new MeshBuilder(); wood = new MeshBuilder(); glass = new MeshBuilder(); cloth = new MeshBuilder(); all() { return { wall: this.wall, trim: this.trim, stone: this.stone, roof: this.roof, wood: this.wood, glass: this.glass, cloth: this.cloth }; } }

// typical Czech lime-wash colours
const PALETTE = [0xe3c084, 0xeadbb4, 0xd9a066, 0xc9cfa6, 0xe2b79a, 0xd98f78, 0xf0e6cf, 0xb9c7c4, 0xe6cf8f, 0xcf9d86, 0xd8d2c0, 0xc5b18a, 0xb7c4a0, 0xe8c9a8];
const DOORS = [0x3c2617, 0x23402f, 0x4a1f16, 0x2a3440, 0x5a3a1e], FRAMES = [0xf1ece0, 0xf1ece0, 0x4a3524, 0xe8e2d2, 0x2f4338], AWN = [0x9c2f28, 0x2f5a46, 0xc9a14a, 0x30466b];
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export function buildHouse(b: TownBuilders, p: Plot) {
  const r = rng(p.seed), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)], W = p.w, D = p.depth, lo = p.yLo - p.yHi - 1.2, hiDet = p.detail > 1;
  // local frame: x along the facade (left to right seen from the street), z towards the street
  const flip = p.uz * p.nx - p.ux * p.nz > 0, ux = flip ? -p.ux : p.ux, uz = flip ? -p.uz : p.uz, ox = flip ? p.x + p.ux * W : p.x, oz = flip ? p.z + p.uz * W : p.z;
  const m = new Matrix4().makeBasis(V(ux, 0, uz), V(0, 1, 0), V(p.nx, 0, p.nz)).setPosition(ox, p.yHi, oz);
  const hiLeft = p.hiAtStart !== flip;
  for (const q of Object.values(b.all())) { q.m.copy(m); q.useY = true; q.y0 = 0; }
  const col = new Color(pick(PALETTE)).offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.08, (r() - 0.5) * 0.05), light = new Color(0xf3ecdc).lerp(col, 0.18), stone = new Color(0xffffff);
  const grand = p.zone === 'square' || p.zone === 'castle', floors = p.zone === 'lane' ? 2 + Math.floor(r() * 2) : grand ? 3 + (r() < 0.35 ? 1 : 0) : 2 + Math.floor(r() * 2.6), g = p.zone === 'market' || grand ? 4.1 : 3.7, fh = grand ? 3.5 : 3.1 + r() * 0.3, H = g + (floors - 1) * fh;
  const gable = W < 10.8 && r() < (grand ? 0.72 : p.zone === 'castle' ? 0.2 : 0.42), bays = Math.max(2, Math.round(W / (grand ? 2.5 : 2.7))), bw = W / bays, margin = 0;
  b.wall.color(col); b.trim.color(light); b.stone.color(stone);

  if (!hiDet) { // background house: flat windows
    b.wall.box(0, lo - 6, -D, W, H - lo + 6, D, 'tb'); b.glass.color(0x6d6a62); b.trim.color(light);
    for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) { const x = (i + 0.5) * bw - 0.5, y = (f ? g + (f - 1) * fh : 0) + 1; b.glass.box(x, y, 0.0, 1, 1.5, 0.03, 'klrtb'); b.trim.box(x - 0.13, y - 0.14, 0, 1.26, 0.14, 0.08, 'kb'); b.trim.box(x - 0.13, y + 1.5, 0, 1.26, 0.16, 0.08, 'k'); }
    b.trim.box(-0.1, H - 0.3, 0, W + 0.2, 0.3, 0.3); roof(b, W, H, D, r, false, col, false); return;
  }
  // ---- openings
  const arcade = (p.zone === 'square' && r() < 0.8) || (p.zone === 'market' && r() < 0.45), shop = !arcade && r() < (p.zone === 'castle' ? 0.1 : 0.5), doorBay = hiLeft ? 0 : bays - 1;
  const wall = new Shape([new Vector2(0, lo), new Vector2(W, lo), new Vector2(W, H), new Vector2(0, H)]);
  const holes: { path: Path; x: number; y: number; w: number; h: number; kind: 'win' | 'door' | 'arch' | 'shop'; f: number }[] = [];
  const archTop = r() < 0.3, ww = 0.95 + r() * 0.25, slope = p.yHi - p.yLo;
  for (let i = 0; i < bays; i++) {
    const cx = (i + 0.5) * bw + margin, down = slope * (hiLeft ? (i + 0.5) / bays : 1 - (i + 0.5) / bays);
    if (arcade) { const w = Math.min(bw - 0.75, 2.5); holes.push({ path: archPath(cx - w / 2, -down - 0.02, w, 3.15 + down, w * 0.42), x: cx - w / 2, y: -down, w, h: 3.15 + down, kind: 'arch', f: 0 }); }
    else if (i === doorBay) { const w = grand ? 1.7 : 1.35; holes.push({ path: archPath(cx - w / 2, -down, w, 2.75 + down, w * 0.38), x: cx - w / 2, y: -down, w, h: 2.75 + down, kind: 'door', f: 0 }); }
    else if (shop) { const w = Math.min(bw - 0.5, 2.1); holes.push({ path: rectPath(cx - w / 2, 0.55, w, 2.15), x: cx - w / 2, y: 0.55, w, h: 2.15, kind: 'shop', f: 0 }); }
    else holes.push({ path: rectPath(cx - ww / 2, 1.05, ww, 1.55), x: cx - ww / 2, y: 1.05, w: ww, h: 1.55, kind: 'win', f: 0 });
    for (let f = 1; f < floors; f++) { const y = g + (f - 1) * fh + 0.75, h = f === floors - 1 && floors > 3 ? 1.35 : 1.75; holes.push({ path: archTop && f === 1 ? archPath(cx - ww / 2, y, ww, h, 0.2, 6) : rectPath(cx - ww / 2, y, ww, h), x: cx - ww / 2, y, w: ww, h, kind: 'win', f }); }
  }
  for (const h of holes) wall.holes.push(h.path);
  b.wall.shape(wall, 0, 8); b.wall.quad(V(0, lo, -D), V(0, lo, 0), V(0, H, 0), V(0, H, -D)); b.wall.quad(V(W, lo, 0), V(W, lo, -D), V(W, H, -D), V(W, H, 0)); b.wall.quad(V(W, lo, -D), V(0, lo, -D), V(0, H, -D), V(W, H, -D));
  // ---- windows, doors
  const frame = new Color(pick(FRAMES)), ornament = Math.floor(r() * 4), shutters = !grand && r() < 0.25, shCol = new Color(pick([0x3f5b45, 0x5a3b26, 0x4c6470]));
  for (const h of holes) {
    const pts = h.path.getPoints(8).filter((q, i, a) => !i || q.distanceTo(a[i - 1]) > 1e-4); if (pts[0].distanceTo(pts[pts.length - 1]) < 1e-3) pts.pop();
    if (h.kind === 'arch') { // arcade: vaulted walkway behind the wall
      b.wall.rim(pts, -0.55, 0, true); b.stone.box(h.x - 0.32, h.y - 0.4, 0, 0.32, h.h * 0.62 + 0.4, 0.09, 'kb'); b.stone.box(h.x + h.w, h.y - 0.4, 0, 0.32, h.h * 0.62 + 0.4, 0.09, 'kb'); b.trim.box(h.x - 0.4, h.y + h.h * 0.62, 0, 0.42, 0.16, 0.14); b.trim.box(h.x + h.w - 0.02, h.y + h.h * 0.62, 0, 0.42, 0.16, 0.14); continue; }
    const dz = h.kind === 'door' ? -0.38 : -0.2; b.wall.rim(pts, dz, 0, true);
    if (h.kind === 'door') {
      const sh = new Shape(pts); b.wood.color(pick(DOORS)).shape(sh, dz, 8); const mid = h.x + h.w / 2; b.wood.box(mid - 0.03, h.y, dz, 0.06, h.h - 0.1, 0.05, 'kb');
      for (const sx of [0, 1]) for (const [y0, hh] of [[0.18, 0.7], [1.05, 0.95]]) { const x = h.x + 0.1 + sx * (h.w / 2), w = h.w / 2 - 0.2; b.wood.box(x, h.y + y0, dz, w, hh, 0.045, 'kb'); }
      const outer = archPath(h.x - 0.24, h.y - 0.02, h.w + 0.48, h.h + 0.26, h.w * 0.38 + 0.2), s2 = new Shape(outer.getPoints(8)); s2.holes.push(h.path); b.stone.shape(s2, 0.1, 8); b.stone.rim(outer.getPoints(8), 0, 0.1, false); b.stone.rim(pts, 0, 0.1, true);
      b.stone.box(mid - 0.14, h.y + h.h - 0.05, 0, 0.28, 0.42, 0.18); b.stone.box(h.x - 0.35, h.y - 0.6, 0, h.w + 0.7, 0.62, 0.3, 'kb'); continue;
    }
    const lit = r() < 0.16, x = h.x, y = h.y, w = h.w, hh = h.h, z = dz;
    b.glass.useY = false; b.glass.a = lit ? 1 : 0; b.glass.color(lit ? 0xffc983 : new Color(0x5a5e60).multiplyScalar(0.55 + r() * 0.7)); { const i = b.glass.vert(x, y, z, 0, 0, 1, 0, 0); b.glass.vert(x + w, y, z, 0, 0, 1, 1, 0); b.glass.vert(x + w, y + hh, z, 0, 0, 1, 1, 1); b.glass.vert(x, y + hh, z, 0, 0, 1, 0, 1); b.glass.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    const fr = b.wood.color(h.kind === 'shop' ? pick(DOORS) : frame), t = 0.075; fr.box(x, y, z, t, hh, 0.07, 'klb'); fr.box(x + w - t, y, z, t, hh, 0.07, 'krb'); fr.box(x, y, z, w, t, 0.07, 'klrb'); fr.box(x, y + hh - t, z, w, t, 0.07, 'klrt');
    if (h.kind === 'win') { fr.box(x + w / 2 - 0.045, y, z, 0.09, hh, 0.09, 'ktb'); fr.box(x, y + hh * 0.66, z, w, 0.07, 0.08, 'klr'); fr.box(x, y + hh * 0.33, z, w, 0.035, 0.05, 'klr'); }
    else { fr.box(x + w / 2 - 0.03, y, z, 0.06, hh, 0.06, 'ktb'); fr.box(x - 0.12, y - 0.55, 0, w + 0.24, 0.55, 0.1); fr.box(x - 0.14, y + hh, 0, w + 0.28, 0.5, 0.14); awning(b, x - 0.1, y + hh + 0.02, w + 0.2, pick(AWN), r); }
    if (h.kind === 'win') {
      const tr = b.trim.color(light), sw = 0.15; tr.box(x - sw, y - 0.02, 0, sw, hh + 0.04, 0.055, 'kb'); tr.box(x + w, y - 0.02, 0, sw, hh + 0.04, 0.055, 'kb'); tr.box(x - sw, y + hh, 0, w + sw * 2, sw, 0.06, 'k'); tr.box(x - sw - 0.05, y - 0.14, 0, w + sw * 2 + 0.1, 0.13, 0.16);
      if (h.f >= 1 && ornament > 0 && h.f < (ornament === 3 ? 2 : 3)) { const cy = y + hh + 0.2; tr.box(x - sw - 0.06, cy, 0, w + sw * 2 + 0.12, 0.09, 0.2); if (ornament >= 2) { const tri = [new Vector2(x - sw - 0.06, cy + 0.09), new Vector2(x + w + sw + 0.06, cy + 0.09), new Vector2(x + w / 2, cy + 0.42)]; tr.shape(new Shape(tri), 0.09); tr.rim(tri, 0, 0.17, false); } }
      if (h.f >= 1) tr.box(x + 0.04, y - 0.42, 0, w - 0.08, 0.24, 0.035, 'k');
      if (shutters && h.f >= 1) { const sh = b.wood.color(shCol); for (const k of [-1, 1]) { const sx = k < 0 ? x - 0.55 : x + w + 0.07; sh.box(sx, y, 0.05, 0.48, hh, 0.045, 'k'); for (let q = 0; q < 7; q++) sh.box(sx + 0.05, y + 0.1 + (q * (hh - 0.2)) / 7, 0.09, 0.38, 0.06, 0.02, 'k'); } }
      if (h.f >= 1 && r() < 0.2) flowers(b, x, y, w, r);
    }
  }
  if (arcade) { // back wall and ceiling of the walkway
    const dk = col.clone().multiplyScalar(0.72); b.wall.color(dk).box(0, lo, -2.9, W, g - 0.3 - lo, 0.02, 'klrtb'); b.wall.quad(V(0, 3.4, -2.9), V(W, 3.4, -2.9), V(W, 3.4, -0.55), V(0, 3.4, -0.55)); b.stone.color(new Color(0x9a948a)).quad(V(0, -slope * (hiLeft ? 0 : 1) - 0.02, 0), V(W, -slope * (hiLeft ? 1 : 0) - 0.02, 0), V(W, -slope * (hiLeft ? 1 : 0), -2.9), V(0, -slope * (hiLeft ? 0 : 1), -2.9)); b.stone.color(stone);
    for (let i = 0; i < bays; i++) { b.glass.useY = false; b.glass.a = 1; b.glass.color(0xffb45e); const cx = (i + 0.5) * bw; b.glass.box(cx - 0.75, 0.6, -2.88, 1.5, 1.7, 0.02, 'klrtb'); b.wood.color(pick(DOORS)).box(cx - 0.85, 0.3, -2.88, 1.7, 0.3, 0.08); b.wood.box(cx - 0.85, 2.3, -2.88, 1.7, 0.4, 0.1); } b.wall.color(col); }
  // ---- plinth, cornices, corner stones
  b.stone.color(stone); const pl = arcade ? 0 : 0.55; if (!arcade) { const d0 = holes.find((h) => h.kind === 'door'); const a = d0 ? d0.x - 0.24 : 0, c = d0 ? d0.x + d0.w + 0.24 : 0; b.stone.box(0, lo, 0, a, pl - lo, 0.07, 'kb'); b.stone.box(c, lo, 0, W - c, pl - lo, 0.07, 'kb'); }
  b.trim.color(light); b.trim.box(0, g - 0.28, 0, W, 0.12, 0.1); b.trim.box(0, g - 0.16, 0, W, 0.12, 0.17);
  if (grand || r() < 0.4) for (let f = 2; f < floors; f++) b.trim.box(0, g + (f - 1) * fh - 0.05, 0, W, 0.12, 0.09);
  const eave = 0.42; b.trim.box(0, H - 0.5, 0, W, 0.18, 0.14); b.trim.box(0, H - 0.32, 0, W, 0.16, 0.27); b.trim.box(0, H - 0.16, 0, W, 0.16, eave);
  if (grand || r() < 0.4) for (const x0 of [0, W - 0.42]) for (let y = pl, k = 0; y < H - 0.75; y += 0.42, k++) { const w = k % 2 ? 0.42 : 0.3; b.trim.box(x0 ? W - w : 0, y, 0, w, 0.37, 0.05, 'k'); }
  if (r() < 0.75) { b.wood.color(0x5d6a5c); const x = r() < 0.5 ? 0.1 : W - 0.2; b.wood.box(x, lo + 1.4, 0.03, 0.1, H - lo - 1.6, 0.1); } // down pipe
  if (r() < 0.22) sign(b, r() < 0.5 ? 0.6 : W - 0.6, 3.1, r);
  if (gable) frontGable(b, W, H, D, r, col, light, grand); else roof(b, W, H, D, r, true, col, W > 8);
}

function awning(b: TownBuilders, x: number, y: number, w: number, color: number, r: () => number) {
  if (r() < 0.35) return; const n = Math.max(4, Math.round(w / 0.3)), c = b.cloth; c.useY = false;
  for (let i = 0; i < n; i++) { c.color(i % 2 ? 0xe9e2d0 : color); const a = x + (i * w) / n, e = x + ((i + 1) * w) / n; c.quad(V(a, y - 0.55, 1.15), V(e, y - 0.55, 1.15), V(e, y, 0.14), V(a, y, 0.14)); c.quad(V(a, y - 0.75, 1.15), V(e, y - 0.75, 1.15), V(e, y - 0.55, 1.15), V(a, y - 0.55, 1.15)); c.quad(V(e, y - 0.56, 1.14), V(a, y - 0.56, 1.14), V(a, y - 0.01, 0.13), V(e, y - 0.01, 0.13)); }
}
function flowers(b: TownBuilders, x: number, y: number, w: number, r: () => number) {
  b.wood.color(0x6b3f28).box(x, y - 0.02, 0.05, w, 0.18, 0.2, ''); const c = b.cloth; c.useY = false; const cols = [0xc4242c, 0xd9486e, 0xe9e4ea, 0xb01c24];
  for (let i = 0; i < 46; i++) { const px = x + r() * w, py = y + 0.12 + r() * 0.22 - (r() < 0.3 ? 0.3 : 0), pz = 0.08 + r() * 0.24, s = 0.045 + r() * 0.04, a = r() * 6, q = r(); c.color(i % 3 ? 0x3d5c26 : cols[Math.floor(r() * 4)]); c.quad(V(px - Math.cos(a) * s, py - s, pz - Math.sin(a) * s), V(px + Math.cos(a) * s, py - s * q, pz + Math.sin(a) * s), V(px + Math.cos(a) * s, py + s, pz + Math.sin(a) * s), V(px - Math.cos(a) * s, py + s * q, pz - Math.sin(a) * s)); }
}
function sign(b: TownBuilders, x: number, y: number, r: () => number) { b.wood.color(0x1c1a18).box(x - 0.02, y + 0.35, 0, 0.04, 0.04, 0.95, ''); b.wood.color([0x6b1d1a, 0x1f3d2c, 0x7a5a1c][Math.floor(r() * 3)]).box(x - 0.03, y - 0.3, 0.3, 0.06, 0.55, 0.55, ''); b.wood.color(0xc9a24a).box(x - 0.036, y - 0.16, 0.42, 0.072, 0.28, 0.3, ''); }

function roof(b: TownBuilders, W: number, H: number, D: number, r: () => number, det: boolean, col: Color, dorm: boolean) {
  const pitch = 0.95 + r() * 0.35, ov = 0.45, dd = Math.min(D, 10), rh = (dd / 2) * pitch, t = b.roof; t.useY = false; t.color(new Color(0xffffff).multiplyScalar(0.8 + r() * 0.35));
  const slab = (a: Vector3, c: Vector3, d: Vector3, e: Vector3) => t.quad(a, c, d, e, 1);
  slab(V(-0.05, H - 0.02 - ov * 0.25, ov), V(W + 0.05, H - 0.02 - ov * 0.25, ov), V(W + 0.05, H + rh, -dd / 2), V(-0.05, H + rh, -dd / 2)); slab(V(W + 0.05, H - 0.1, -dd - ov), V(-0.05, H - 0.1, -dd - ov), V(-0.05, H + rh, -dd / 2), V(W + 0.05, H + rh, -dd / 2));
  b.wall.color(col); for (const x of [0, W]) { const s = [V(x, H, 0), V(x, H, -dd), V(x, H + rh - 0.05, -dd / 2)]; if (x) s.reverse(); tri(b.wall, s[0], s[2], s[1]); }
  if (!det) return; t.color(0xcfa08c); for (let x = 0; x < W; x += 0.4) t.box(x, H + rh - 0.05, -dd / 2 - 0.12, 0.38, 0.14, 0.24, 'b');
  b.wood.color(0x55625a).box(-0.02, H - 0.17, ov - 0.02, W + 0.04, 0.12, 0.14, '');
  if (dorm && r() < 0.8) { const n = W > 10.5 ? 3 : 2; for (let i = 0; i < n; i++) dormer(b, ((i + 0.5) * W) / n, H + 0.75, -0.75 / pitch, pitch, r, col); }
  chimney(b, W * (0.15 + r() * 0.2), H + rh, -dd / 2 - 0.6, r); if (r() < 0.6) chimney(b, W * (0.65 + r() * 0.2), H + rh, -dd / 2 - 0.4, r);
}
function tri(b: MeshBuilder, a: Vector3, c: Vector3, d: Vector3) { const n = c.clone().sub(a).cross(d.clone().sub(a)).normalize(), i = b.vert(a.x, a.y, a.z, n.x, n.y, n.z, a.z, a.y); b.vert(c.x, c.y, c.z, n.x, n.y, n.z, c.z, c.y); b.vert(d.x, d.y, d.z, n.x, n.y, n.z, d.z, d.y); b.idx.push(i, i + 1, i + 2); }
function chimney(b: TownBuilders, x: number, y: number, z: number, r: () => number) { const h = 0.9 + r() * 0.7; b.wall.color(new Color(0xc8a58c).multiplyScalar(0.7 + r() * 0.3)).box(x, y - 1, z, 0.6, h + 1, 0.55, 'b'); b.trim.color(0xb8ab98).box(x - 0.06, y + h, z - 0.06, 0.72, 0.12, 0.67, 'b'); b.roof.color(0xb06a4a).box(x + 0.12, y + h + 0.12, z + 0.14, 0.14, 0.3, 0.14, 'b'); b.roof.box(x + 0.34, y + h + 0.12, z + 0.14, 0.14, 0.26, 0.14, 'b'); }
function dormer(b: TownBuilders, cx: number, y: number, z: number, pitch: number, r: () => number, col: Color) {
  const w = 1.25, h = 1.15, zf = z + 0.35, back = h / pitch + 0.4; b.wall.color(col); b.wall.quad(V(cx - w / 2, y - 0.4, zf), V(cx + w / 2, y - 0.4, zf), V(cx + w / 2, y + h, zf), V(cx - w / 2, y + h, zf)); b.wall.quad(V(cx - w / 2, y - 0.4, zf - back), V(cx - w / 2, y - 0.4, zf), V(cx - w / 2, y + h, zf), V(cx - w / 2, y + h, zf - back)); b.wall.quad(V(cx + w / 2, y - 0.4, zf), V(cx + w / 2, y - 0.4, zf - back), V(cx + w / 2, y + h, zf - back), V(cx + w / 2, y + h, zf)); tri(b.wall, V(cx - w / 2, y + h, zf), V(cx + w / 2, y + h, zf), V(cx, y + h + 0.6, zf));
  b.glass.useY = false; b.glass.a = r() < 0.2 ? 1 : 0; b.glass.color(b.glass.a ? 0xffc983 : 0x4c5052).box(cx - 0.38, y + 0.1, zf, 0.76, 0.9, 0.01, 'klrtb'); const f = b.wood.color(0xefe8d8); f.box(cx - 0.45, y + 0.04, zf, 0.08, 1.02, 0.05); f.box(cx + 0.37, y + 0.04, zf, 0.08, 1.02, 0.05); f.box(cx - 0.45, y + 0.98, zf, 0.9, 0.08, 0.05); f.box(cx - 0.5, y - 0.02, zf, 1, 0.08, 0.1); f.box(cx - 0.03, y + 0.1, zf, 0.06, 0.9, 0.04);
  const o = w / 2 + 0.18, t = b.roof; t.useY = false; const L = back + 0.7; t.quad(V(cx - o, y + h - 0.12, zf + 0.2), V(cx, y + h + 0.68, zf + 0.2), V(cx, y + h + 0.68, zf - L), V(cx - o, y + h - 0.12, zf - L)); t.quad(V(cx, y + h + 0.68, zf + 0.2), V(cx + o, y + h - 0.12, zf + 0.2), V(cx + o, y + h - 0.12, zf - L), V(cx, y + h + 0.68, zf - L));
}
/** Baroque or renaissance gable facing the street. */
function frontGable(b: TownBuilders, W: number, H: number, D: number, r: () => number, col: Color, light: Color, grand: boolean) {
  const gh = Math.min(W * 0.66, 6.2), style = Math.floor(r() * 3), half: Vector2[] = [new Vector2(W / 2, 0)];
  const c = (x0: number, y0: number, x1: number, y1: number, bulge: number) => { for (let i = 1; i <= 7; i++) { const t = i / 7, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, k = Math.sin(t * Math.PI) * bulge; half.push(new Vector2(x + k * (y1 - y0) / Math.hypot(x1 - x0, y1 - y0), y - (k * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0))); } };
  const w2 = W / 2;
  if (style === 0) { half.push(new Vector2(w2, 0.5)); c(w2, 0.5, w2 * 0.62, gh * 0.46, -0.42); half.push(new Vector2(w2 * 0.68, gh * 0.46), new Vector2(w2 * 0.68, gh * 0.52)); c(w2 * 0.6, gh * 0.52, w2 * 0.3, gh * 0.84, -0.3); half.push(new Vector2(w2 * 0.34, gh * 0.84)); c(w2 * 0.34, gh * 0.88, 0, gh * 1.06, 0.22); }
  else if (style === 1) { const n = 4; for (let i = 0; i < n; i++) { const x = w2 * (1 - i / n), y = (gh * i) / n; half.push(new Vector2(x, y + 0.35)); c(x, y + 0.35, x - w2 / n + 0.12, y + gh / n + 0.05, 0.16); half.push(new Vector2(x - w2 / n, y + gh / n + 0.05)); } half.push(new Vector2(0, gh + 0.55)); }
  else { half.push(new Vector2(w2, 0.3)); c(w2, 0.3, w2 * 0.36, gh * 0.74, -0.55); half.push(new Vector2(w2 * 0.42, gh * 0.74), new Vector2(w2 * 0.42, gh * 0.8)); c(w2 * 0.38, gh * 0.8, 0, gh * 1.1, 0.4); }
  const pts = half.map((q) => new Vector2(w2 + q.x, H + q.y)); for (let i = half.length - 1; i >= 0; i--) if (half[i].x > 0.02) pts.push(new Vector2(w2 - half[i].x, H + half[i].y));
  const s = new Shape(pts), hole = archPath(w2 - 0.45, H + gh * 0.2, 0.9, 1.35, 0.45), hp = hole.getPoints(8); hp.pop(); s.holes.push(hole); b.wall.color(col); b.wall.shape(s, 0, 8); b.wall.rim(hp, -0.2, 0, true);
  const bk = new Shape(pts); b.trim.color(light); b.trim.rim(pts, -0.45, 0.13, false); void bk;
  // raised border following the outline
  const inner = pts.map((q) => new Vector2(w2 + (q.x - w2) * 0.93, H + (q.y - H) * 0.95 - 0.02)); const border = new Shape(pts); border.holes.push(new Path(inner)); b.trim.shape(border, 0.13, 8); b.trim.rim(inner, 0, 0.13, true);
  b.glass.useY = false; b.glass.a = 0; b.glass.color(0x54585a).box(w2 - 0.45, H + gh * 0.2, -0.2, 0.9, 1.35, 0.01, 'klrtb'); b.wood.color(0xefe8d8).box(w2 - 0.03, H + gh * 0.2, -0.19, 0.06, 1.3, 0.05); b.wood.box(w2 - 0.45, H + gh * 0.2 + 0.7, -0.19, 0.9, 0.06, 0.05);
  b.trim.box(w2 - W * 0.31, H + gh * 0.48, 0, W * 0.62, 0.1, 0.13); if (grand) { b.trim.box(w2 - 0.16, H + gh * 1.05, -0.3, 0.32, 0.5, 0.32, 'b'); for (const x of [0.16, W - 0.46]) { b.trim.box(x, H, -0.18, 0.3, 0.9, 0.3, 'b'); b.trim.box(x - 0.06, H + 0.9, -0.24, 0.42, 0.1, 0.42, ''); } }
  // roof running away from the street
  const t = b.roof; t.useY = false; t.color(new Color(0xffffff).multiplyScalar(0.8 + r() * 0.35)); const rh = gh * 0.93; t.quad(V(-0.1, H - 0.05, -D), V(-0.1, H - 0.05, -0.3), V(w2, H + rh, -0.3), V(w2, H + rh, -D)); t.quad(V(W + 0.1, H - 0.05, -0.3), V(W + 0.1, H - 0.05, -D), V(w2, H + rh, -D), V(w2, H + rh, -0.3)); tri(b.wall.color(col), V(W, H, -D), V(0, H, -D), V(w2, H + rh, -D)); chimney(b, W * 0.72, H + rh * 0.6, -D * 0.6, r);
}
