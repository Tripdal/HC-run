import { Color, Shape, type Path, type Vector2 } from 'three/webgpu';
import { SHOPS, SIGNS } from './atlas.ts';
import { archPath, pointPath, rectPath } from './MeshBuilder.ts';
import { paneCode, PLAIN, wallCode } from './materials.ts';
import { art, artQuad, band, outline, P2, pane, pick, ribbon, tri, V, type House } from './houseKit.ts';

export type Top = 'flat' | 'arch' | 'segment' | 'point';
export interface Hole { x: number; y: number; w: number; h: number; f: number; top: Top; kind: 'win' | 'door' | 'arch' }
export const path = (h: Hole): Path => (h.top === 'flat' ? rectPath(h.x, h.y, h.w, h.h) : h.top === 'point' ? pointPath(h.x, h.y, h.w, h.h) : archPath(h.x, h.y, h.w, h.h, h.top === 'arch' ? h.w / 2 : h.w * 0.2, h.top === 'arch' ? 7 : 5));
export interface WinStyle { /** band around the window, 0 = none */ band: number; crown: 'none' | 'ledge' | 'tri' | 'curve' | 'bloom' | 'shell' | 'hood'; apron: boolean; shutters: Color | null; flowers: number; stone: boolean }

/** Real opening in the wall: reveal, window, surround, sill and what stands above it. */
export function window_(c: House, h: Hole, s: WinStyle, z = 0) {
  const { b } = c, { x, y, w, h: hh } = h, m = s.stone ? b.stone.color(0xd8cfc0) : b.trim.color(c.trim, wallCode(PLAIN)), pts = outline(path(h)), t = s.band; b.wall.color(c.wall, wallCode(PLAIN)).rim(pts, z - 0.22, z, true); if (s.stone) b.stone.useY = false;
  pane(b, V(x, y, z - 0.2), V(x + w, y, z - 0.2), V(x + w, y + hh, z - 0.2), V(x, y + hh, z - 0.2), c.frame, paneCode(c.pane), c.r());
  if (t) { if (h.top === 'flat') band(m, x, y, w, hh, t, z, z + 0.06, !c.lite); else { const up = pts.slice(1), k = (hh + t) / hh, cx = x + w / 2, sx = (w + 2 * t) / w; up.push(P2(x, y)); ribbon(m, up.map((q) => P2(cx + (q.x - cx) * sx, y + (q.y - y) * k)), up, z, z + 0.06); } }
  m.box(x - t - 0.06, y - 0.13, z, w + t * 2 + 0.12, 0.13, 0.17, c.lite ? 'kblr' : 'kb');
  const tx = x - t - 0.08, tw = w + t * 2 + 0.16, ty = y + hh + t + 0.06;
  if (s.crown === 'ledge') m.box(tx, ty, z, tw, 0.11, 0.2, 'k'); else if (s.crown === 'hood') { m.box(tx, ty - 0.02, z, tw, 0.12, 0.2, 'k'); for (const q of [tx, tx + tw - 0.14]) m.box(q, ty - 0.42, z, 0.14, 0.4, 0.13, 'kt'); }
  else if (s.crown === 'tri' || s.crown === 'curve') { m.box(tx, ty, z, tw, 0.1, 0.2, 'kb'); const o: Vector2[] = []; for (let i = 0; i <= (s.crown === 'tri' ? 2 : 6); i++) { const u = i / (s.crown === 'tri' ? 2 : 6), v = s.crown === 'tri' ? 1 - Math.abs(u * 2 - 1) : Math.sin(u * Math.PI); o.push(P2(tx + u * tw, ty + 0.1 + v * 0.4)); } const inn = o.map((q) => P2(tx + tw / 2 + (q.x - tx - tw / 2) * 0.8, Math.max(ty + 0.1, q.y - 0.11))); ribbon(m, o, inn, z, z + 0.2); }
  else if (s.crown === 'bloom') art(b, 'bloom', x - w * 0.22, y + hh - w * 0.12, z + 0.075, w * 1.44, w * 0.72, c.trim); else if (s.crown === 'shell') art(b, 'shell', x - 0.06, ty - 0.08, z + 0.02, w + 0.12, (w + 0.12) / 2, c.trim);
  if (s.apron && !c.lite) m.quad(V(x, y - 0.62, z + 0.035), V(x + w, y - 0.62, z + 0.035), V(x + w, y - 0.2, z + 0.035), V(x, y - 0.2, z + 0.035));
  if (s.shutters) { const sw = w * 0.5; for (const sx of [x - t - sw - 0.02, x + w + t + 0.02]) { art(b, 'shutter', sx, y, z + 0.09, sw, hh, s.shutters); if (!c.lite) b.wood.color(s.shutters.clone().multiplyScalar(0.7)).box(sx, y, z + 0.03, sw, hh, 0.055, 'kfb'); } }
  if (s.flowers >= 0) flowerBox(c, x - 0.05, y, w + 0.1, z, s.flowers);
}
export function flowerBox(c: House, x: number, y: number, w: number, z: number, kind: number) { const n = 'box' + kind, h = w * 0.42; artQuad(c.b, n, V(x, y - 0.16, z + 0.24), V(x + w, y - 0.16, z + 0.24), V(x + w, y - 0.16 + h, z + 0.33), V(x, y - 0.16 + h, z + 0.33)); if (!c.lite) artQuad(c.b, n, V(x + w * 0.05, y - 0.2 + h * 0.55, z + 0.38), V(x + w * 0.95, y - 0.2 + h * 0.55, z + 0.38), V(x + w * 0.95, y - 0.05 + h, z + 0.12), V(x + w * 0.05, y - 0.05 + h, z + 0.12), 0xffffff, 0, 0.92, 0.08); }

export type Portal = 'arch' | 'columns' | 'gothic' | 'plain' | 'bloom';
export const doorTop = (p: Portal): Top => (p === 'gothic' ? 'point' : p === 'plain' || p === 'columns' ? 'flat' : p === 'bloom' ? 'arch' : 'segment');
export function door(c: House, h: Hole, portal: Portal, kind: number, col: number) {
  const { b } = c, { x, y, w, h: hh } = h, pts = outline(path(h)), st = b.stone.color(0xf0e8da), mid = x + w / 2; b.wall.color(c.wall, wallCode(PLAIN)).rim(pts, -0.34, 0, true); art(b, 'door' + kind, x, y, -0.32, w, hh, new Color(col).multiplyScalar(1.5));
  st.box(x - 0.3, y - 0.7, 0, w + 0.6, 0.74, 0.23, 'kb'); if (!c.lite) st.box(x - 0.1, y, 0, w + 0.2, 0.15, -0.3, 'b');
  if (portal === 'plain') { band(b.trim.color(c.trim, wallCode(PLAIN)), x, y, w, hh, 0.2, 0, 0.09); b.trim.box(x - 0.32, y + hh + 0.26, 0, w + 0.64, 0.13, 0.3, 'k'); }
  else if (portal === 'columns') { const m = b.trim.color(c.trim, wallCode(PLAIN)); for (const q of [x - 0.42, x + w + 0.08]) { m.box(q, y, 0, 0.34, hh + 0.1, 0.18, 'kbt'); m.box(q - 0.05, y + hh + 0.1, 0, 0.44, 0.14, 0.23, 'k'); m.box(q - 0.05, y, 0, 0.44, 0.4, 0.23, 'kb'); } m.box(x - 0.5, y + hh + 0.24, 0, w + 1, 0.28, 0.3, 'k'); m.box(x - 0.6, y + hh + 0.52, 0, w + 1.2, 0.12, 0.42, 'k'); const t = [P2(x - 0.55, y + hh + 0.64), P2(x + w + 0.55, y + hh + 0.64), P2(mid, y + hh + 1.2)]; m.shape(new Shape(t), 0.2); m.rim(t, 0, 0.38, false); }
  else { const up = pts.slice(1), t = 0.26, cx = mid, sx = (w + 2 * t) / w, k = (hh + t) / hh; up.push(P2(x, y)); ribbon(st, up.map((q) => P2(cx + (q.x - cx) * sx, y + (q.y - y) * k)), up, 0, 0.12); st.rim(pts, 0, 0.12, true); if (portal === 'arch') st.box(mid - 0.15, y + hh - 0.04, 0, 0.3, 0.44, 0.2, 'k'); if (portal === 'bloom') art(b, 'bloom', mid - w * 0.95, y + hh - 0.18, 0.13, w * 1.9, w * 0.95, c.trim); }
}

/** Wooden shop front standing in front of the wall: base, display windows, name board, awning and a sign on an iron arm. */
export function shopFront(c: House, x0: number, x1: number, id: number) {
  const { b, r } = c, s = SHOPS[id], w = x1 - x0, n = Math.max(1, Math.round(w / 2.1)), lowY = Math.min(c.gy(x0), c.gy(x1)) - 0.3, wd = b.wood.color(s.wood); wd.useY = false; const top = 2.62, y0 = 0.62, cw = (w - 0.16) / n;
  wd.box(x0, lowY, 0, w, y0 - lowY, 0.2, 'kb'); wd.box(x0, top, 0, w, 0.2, 0.2, 'k'); wd.box(x0 - 0.04, y0, 0, w + 0.08, 0.07, 0.27, 'kb'); for (let i = 0; i <= n; i++) wd.box(x0 + i * cw, y0, 0, 0.16, top - y0, 0.2, 'ktb');
  const sy = Math.max(lowY + 0.35, y0 - 0.62); b.stone.color(0xf0e8da).box(x0, lowY - 0.4, 0, w, sy - lowY + 0.4, 0.25, 'kb'); for (let i = 0; i < n; i++) { const px = x0 + 0.3 + i * cw, py = sy + 0.1, ph = y0 - sy - 0.17; if (ph > 0.12) { wd.color(new Color(s.wood).lerp(new Color(0xffffff), 0.2)).quad(V(px, py, 0.206), V(px + cw - 0.44, py, 0.206), V(px + cw - 0.44, py + ph, 0.206), V(px, py + ph, 0.206)); wd.color(new Color(s.wood).multiplyScalar(0.8)).quad(V(px + 0.05, py + 0.05, 0.21), V(px + cw - 0.49, py + 0.05, 0.21), V(px + cw - 0.49, py + ph - 0.05, 0.21), V(px + 0.05, py + ph - 0.05, 0.21)); } }
  for (let i = 0; i < n; i++) { const cut = Math.max(0, 1 - (cw * 1.02) / 2.62) / 2, sh = (i % 2) * cut * 0.8; art(b, s.show, x0 + 0.1 + i * cw, y0 + 0.05, 0.07, cw - 0.02, top - y0 - 0.02, 0xffffff, 0.5, cut + sh * 0.5, 1 - cut + sh * 0.5); wd.color(s.wood).box(x0 + 0.1 + i * cw, top - 0.48, 0.07, cw, 0.05, 0.06, 'klr'); }
  const bw = Math.min(w, 4.6), bh = bw / 8 + 0.02, bx = x0 + (w - bw) / 2; wd.color(s.wood).box(x0, top + 0.2, 0, w, bh + 0.06, 0.14, 'kt'); art(b, 'shop' + id, bx, top + 0.23, 0.155, bw, bh, 0xffffff); wd.box(x0 - 0.06, top + 0.26 + bh, 0, w + 0.12, 0.11, 0.3, 'k');
  if (r() < 0.62) awning(c, x0 + 0.02, top + 0.12, w - 0.04, pick(r, [0x9c2f28, 0x2f5a46, 0xb98a34, 0x30466b, s.wood]));
  hangingSign(c, c.gy(0) >= c.gy(c.W) ? x1 - 0.1 : x0 + 0.1, 3.5, s.sign);
}
function awning(c: House, x: number, y: number, w: number, color: number) {
  const m = c.b.cloth, n = Math.max(5, Math.round(w / 0.46)), z0 = 0.2, z1 = 1.25; m.useY = false; for (let i = 0; i < n; i++) { m.color(i % 2 ? 0xe9e2d0 : color); const a = x + (i * w) / n, e = x + ((i + 1) * w) / n; m.quad(V(a, y - 0.55, z1), V(e, y - 0.55, z1), V(e, y, z0), V(a, y, z0)); tri(m, V(a, y - 0.55, z1), V((a + e) / 2, y - 0.8, z1), V(e, y - 0.55, z1)); }
  m.color(color); tri(m, V(x, y - 0.55, z1), V(x, y, z0), V(x, y - 0.55, z0)); tri(m, V(x + w, y, z0), V(x + w, y - 0.55, z1), V(x + w, y - 0.55, z0));
}
export function hangingSign(c: House, x: number, y: number, name: string) {
  const { b } = c, q = 0.46; b.wood.color(0x1c1a18); b.wood.box(x - 0.02, y + 0.42, 0, 0.04, 0.05, 1.12, 'k'); b.wood.quad(V(x, y - 0.1, 0.02), V(x, y - 0.05, 0.05), V(x, y + 0.43, 0.62), V(x, y + 0.43, 0.55)); b.wood.quad(V(x, y + 0.43, 0.55), V(x, y + 0.43, 0.62), V(x, y - 0.05, 0.05), V(x, y - 0.1, 0.02));
  artQuad(b, name, V(x - 0.03, y - q, 0.3), V(x - 0.03, y - q, 0.3 + q * 1.8), V(x - 0.03, y + q * 0.85, 0.3 + q * 1.8), V(x - 0.03, y + q * 0.85, 0.3)); artQuad(b, name, V(x + 0.03, y - q, 0.3 + q * 1.8), V(x + 0.03, y - q, 0.3), V(x + 0.03, y + q * 0.85, 0.3), V(x + 0.03, y + q * 0.85, 0.3 + q * 1.8));
}
/** Covered walk behind the arches with lit shops. */
export function arcadeInside(c: House, shop: number, doorCol: number) {
  const { b, W, g, lo } = c, dk = c.wall.clone().multiplyScalar(0.62), y0 = c.gy(0), y1 = c.gy(W); b.wall.color(dk, wallCode(PLAIN)); b.wall.quad(V(0, lo, -2.9), V(W, lo, -2.9), V(W, g, -2.9), V(0, g, -2.9)); b.wall.quad(V(0, 3.45, -2.9), V(W, 3.45, -2.9), V(W, 3.45, -0.5), V(0, 3.45, -0.5)); b.stone.color(0x9a948a).quad(V(0, y0 - 0.02, 0), V(W, y1 - 0.02, 0), V(W, y1, -2.9), V(0, y0, -2.9));
  for (let i = 0; i < c.bays; i++) { const cx = (i + 0.5) * c.bw, s = SHOPS[(shop + (i >> 1) * 5) % SHOPS.length]; if (i % 3 === 1) art(b, 'door1', cx - 0.7, c.gy(cx), -2.86, 1.4, 2.6, new Color(doorCol).multiplyScalar(1.6)); else { b.wood.color(s.wood).box(cx - 0.98, c.gy(cx) - 0.2, -2.9, 1.96, 0.75 - c.gy(cx), 0.1, 'kb'); art(b, s.show, cx - 0.98, 0.5, -2.84, 1.96, 1.6, 0xffffff, 0.5, 0.12, 0.88); } }
}

/** Closed bay on brackets with its own little roof. */
export function oriel(c: House, cx: number, f0: number, f1: number, kind: 'box' | 'bay', col: Color) {
  const { b, g, fh, r } = c, w = Math.min(2.3, c.bw * 0.92), d = c.p.zone === 'lane' ? 0.65 : 0.85, y0 = g + (f0 - 1) * fh - 0.12, y1 = g + f1 * fh - (f1 >= c.floors - 1 ? 0.45 : 0), x0 = cx - w / 2, x1 = cx + w / 2, s = kind === 'bay' ? w * 0.24 : 0, code = wallCode(PLAIN), fr = [P2(x0, 0), P2(x0 + s, d), P2(x1 - s, d), P2(x1, 0)];
  const wall = (ya: number, yb: number, k = 1, m = b.wall) => { for (let i = 0; i < 3; i++) { const a = fr[i], e = fr[i + 1], A = (q: Vector2) => P2(cx + (q.x - cx) * k, q.y * k); const p = A(a), q = A(e); m.quad(V(p.x, ya, p.y), V(q.x, ya, q.y), V(e.x, yb, e.y), V(a.x, yb, a.y)); } };
  b.wall.color(col, code); wall(y0, y1); b.trim.color(c.trim, code); wall(y0 - 0.85, y0, 0.42, b.trim);
  const ring = (y: number, h: number, o: number) => { const p = [P2(x0 - o, 0), P2(x0 + s - o * 0.6, d + o), P2(x1 - s + o * 0.6, d + o), P2(x1 + o, 0)]; for (let i = 0; i < 3; i++) b.trim.quad(V(p[i].x, y, p[i].y), V(p[i + 1].x, y, p[i + 1].y), V(p[i + 1].x, y + h, p[i + 1].y), V(p[i].x, y + h, p[i].y)); b.trim.quad(V(p[1].x, y + h, p[1].y), V(p[2].x, y + h, p[2].y), V(p[3].x, y + h, 0), V(p[0].x, y + h, 0)); b.trim.quad(V(p[0].x, y, 0), V(p[3].x, y, 0), V(p[2].x, y, p[2].y), V(p[1].x, y, p[1].y)); return p; };
  b.trim.color(c.trim, code); ring(y0, 0.16, 0.09); for (let f = f0 + 1; f <= f1; f++) ring(g + (f - 1) * fh - 0.1, 0.14, 0.06); const e = ring(y1, 0.2, 0.16);
  for (let f = f0; f <= f1; f++) { const y = g + (f - 1) * fh + 0.85, h = fh - 1.35, fw = w - 2 * s - 0.44; pane(b, V(x0 + s + 0.22, y, d + 0.012), V(x0 + s + 0.22 + fw, y, d + 0.012), V(x0 + s + 0.22 + fw, y + h, d + 0.012), V(x0 + s + 0.22, y + h, d + 0.012), c.frame, paneCode(c.pane), r()); band(b.trim.color(c.trim, code), x0 + s + 0.22, y, fw, h, 0.1, d, d + 0.05, false); b.trim.box(x0 + s + 0.06, y - 0.12, d, fw + 0.32, 0.12, 0.12, 'kb');
    for (const [a, q] of [[fr[0], fr[1]], [fr[2], fr[3]]]) { const o = a === fr[0] ? -0.014 : 0.014, L = (u: number, yy: number) => V(a.x + (q.x - a.x) * u + o, yy, a.y + (q.y - a.y) * u + 0.008); pane(b, L(0.16, y), L(0.84, y), L(0.84, y + h), L(0.16, y + h), c.frame, paneCode(2), r()); } }
  const rf = b.roof, ry = y1 + 0.2, rh = kind === 'bay' ? 1.35 : 0.95, apex = V(cx, ry + rh, 0); rf.useY = false; rf.color(0xffffff, 0); tri(rf, V(e[0].x, ry, 0), V(e[1].x, ry, e[1].y), apex); tri(rf, V(e[1].x, ry, e[1].y), V(e[2].x, ry, e[2].y), apex); tri(rf, V(e[2].x, ry, e[2].y), V(e[3].x, ry, 0), apex);
}
/** Slab with iron railing in front of a tall window. */
export function balcony(c: House, x: number, y: number, w: number, d = 0.95, flowers = -1) {
  const { b } = c, m = b.stone.color(0xe8e0d2), n = 'rail' + (c.p.seed % 2), z = d - 0.05, h = 1.02; m.useY = false; m.box(x, y - 0.16, 0, w, 0.16, d, 'k'); for (const q of [x + 0.18, x + w - 0.42]) { m.box(q, y - 0.42, 0, 0.24, 0.26, d * 0.62, 'kt'); m.box(q, y - 0.72, 0, 0.24, 0.3, d * 0.3, 'kt'); }
  const u = Math.min(1, w / (2 * h)); artQuad(b, n, V(x + 0.03, y, z), V(x + w - 0.03, y, z), V(x + w - 0.03, y + h, z), V(x + 0.03, y + h, z), 0xffffff, 0, 0, Math.max(0.5, Math.round(u * 4) / 4)); const su = 0.5;
  artQuad(b, n, V(x + 0.03, y, 0), V(x + 0.03, y, z), V(x + 0.03, y + h, z), V(x + 0.03, y + h, 0), 0xffffff, 0, 0, su); artQuad(b, n, V(x + w - 0.03, y, z), V(x + w - 0.03, y, 0), V(x + w - 0.03, y + h, 0), V(x + w - 0.03, y + h, z), 0xffffff, 0, 0, su); if (flowers >= 0) flowerBox(c, x + 0.1, y + h - 0.15, w - 0.2 > 2.6 ? 2.5 : w - 0.2, z - 0.22, flowers);
}
/** Round tower on the corner, from the first floor to above the eaves, with a cone or a copper onion. */
export function turret(c: House, left: boolean, onion: boolean) {
  const { b, g, fh, H, r } = c, R = 1.22, cx = left ? R + 0.06 : c.W - R - 0.06, cz = -0.28, y0 = g - 0.1, y1 = H + 1.5, code = wallCode(PLAIN), N = 8, a = (i: number) => (i / N) * Math.PI * 2 + Math.PI / N, at = (i: number, q: number, y: number) => V(cx + Math.sin(a(i)) * q, y, cz + Math.cos(a(i)) * q), ids = [-3, -2, -1, 0, 1, 2];
  const ring = (m: typeof b.wall, ya: number, ra: number, yb: number, rb: number) => { for (const i of [...ids, 3, 4]) m.quad(at(i - 1, ra, ya), at(i, ra, ya), at(i, rb, yb), at(i - 1, rb, yb)); };
  b.wall.color(c.wall, code); ring(b.wall, y0, R, y1, R); b.trim.color(c.trim, code); ring(b.trim, y0 - 1.0, 0.3, y0, R); ring(b.trim, y0, R + 0.08, y0 + 0.2, R + 0.08); for (let f = 2; f <= c.floors; f++) { const y = g + (f - 1) * fh - 0.1; ring(b.trim, y, R + 0.06, y + 0.14, R + 0.06); } ring(b.trim, y1 - 0.1, R, y1 + 0.02, R + 0.24); ring(b.trim, y1 + 0.02, R + 0.24, y1 + 0.16, R + 0.24);
  for (let f = 1; f <= c.floors; f++) { const y = f === c.floors ? H + 0.35 : g + (f - 1) * fh + 0.8, h = f === c.floors ? 0.85 : fh - 1.4; for (const i of [-1, 0, 1, 2]) { const A = at(i - 1, R + 0.012, y), B = at(i, R + 0.012, y), q = (u: number, yy: number) => A.clone().lerp(B, u).setY(yy); pane(b, q(0.17, y), q(0.83, y), q(0.83, y + h), q(0.17, y + h), c.frame, paneCode(2), r()); } }
  const m = b.roof; m.useY = false; if (onion) { m.color(0x86b59c, 1); let [pr, py] = [R + 0.22, y1 + 0.16]; for (const [q, y] of [[1.52, 0.55], [1.38, 1.05], [0.72, 1.6], [0.34, 1.95], [0.42, 2.3], [0.06, 3.3]]) { ring(m, py, pr, y1 + 0.16 + y, q); pr = q; py = y1 + 0.16 + y; } } else { m.color(c.p.seed % 3 ? 0xf2e0d8 : 0x6d7480, c.p.seed % 3 ? 0 : 1); ring(m, y1 + 0.1, R + 0.34, y1 + 1.0, R * 0.74); ring(m, y1 + 1.0, R * 0.74, y1 + 4.0, 0.03); } b.wood.color(0xd9b24a).box(cx - 0.03, y1 + 3.2, cz - 0.03, 0.06, 1.35, 0.06, 'b');
}
/** Painted emblem above the door, as houses had before they got numbers. */
export function houseSign(c: House, x: number, y: number, id: number) { const b = c.b, n = SIGNS[id % SIGNS.length]; b.trim.color(c.trim, wallCode(PLAIN)).box(x - 0.55, y - 0.12, 0, 1.1, 0.12, 0.16, 'k'); art(b, n, x - 0.52, y, 0.05, 1.04, 1.04); }
/** Dark beams over light plaster. */
export function beams(c: House, f: number, z: number, wins: Hole[], col: number) {
  const { b, W, r } = c, y0 = c.g + (f - 1) * c.fh, y1 = y0 + c.fh, m = b.wood.color(col), t = 0.17; m.useY = false; const H_ = (y: number) => m.box(0, y, z, W, t, 0.05, 'klr'), S = (x: number, a: number, e: number) => m.box(x, a, z, t, e - a, 0.045, 'ktb');
  H_(y0); const sill = wins[0].y - 0.12 - t; H_(sill); H_(wins[0].y + wins[0].h); const xs = [0, W - t]; for (const h of wins) xs.push(h.x - t, h.x + h.w); xs.sort((p, q) => p - q); for (const x of xs) S(x, y0 + t, y1);
  const cross = (x0: number, x1: number, a: number, e: number, up: boolean) => { const d = 0.13, A = up ? a : e, B = up ? e : a; const q = [V(x0, A - d, z + 0.035), V(x1, B - d, z + 0.035), V(x1, B + d, z + 0.035), V(x0, A + d, z + 0.035)]; m.quad(q[0], q[1], q[2], q[3]); };
  for (let i = 0; i < xs.length - 1; i++) { const a = xs[i] + t, e = xs[i + 1], w = e - a; if (w < 0.5) continue; const win = wins.some((h) => Math.abs(h.x - a) < 0.05); if (win) { cross(a, e, y0 + t + 0.1, sill - 0.02, true); cross(a, e, y0 + t + 0.1, sill - 0.02, false); } else if (w < 2.6) cross(a, e, sill + t, wins[0].y + wins[0].h, i < xs.length / 2 === r() < 0.85); }
}
