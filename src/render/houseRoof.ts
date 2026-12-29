import { Color, Path, Shape, type Vector2 } from 'three/webgpu';
import { archPath } from './MeshBuilder.ts';
import { BRICK, paneCode, PLAIN, wallCode } from './materials.ts';
import { art, cornice, outline, P2, pane, pick, ribbon, tri, V, type House } from './houseKit.ts';

export type Roof = 'saddle' | 'mansard' | 'hip';
export type Gable = 'scroll' | 'step' | 'round' | 'steep' | 'bell' | 'wave' | 'barge';
export type Extra = 'none' | 'pediment' | 'attic' | 'wave';
/** Tile colours: the second value turns the red tiles into grey slate. */
const TILES: [number, number][] = [[0xffffff, 0], [0xf3d9cc, 0], [0xd9b2a0, 0], [0xffe6d2, 0], [0xb58a78, 0.25], [0x9aa0a8, 0.9], [0xe0c0aa, 0.1]];
const tiles = (c: House) => { const [h, k] = pick(c.r, TILES); c.b.roof.useY = false; c.b.roof.color(new Color(h).multiplyScalar(0.85 + c.r() * 0.3), k); };

export function chimney(c: House, x: number, y: number, z: number) {
  const { b, r } = c, h = 0.9 + r() * 0.8, w = r() < 0.4 ? 0.95 : 0.6; b.wall.color(r() < 0.6 ? 0xb5745a : c.wall, wallCode(BRICK)).box(x, y - 1.2, z, w, h + 1.2, 0.55, 'b'); if (!c.lite) b.trim.color(0xb8ab98, wallCode(PLAIN)).box(x - 0.07, y + h, z - 0.07, w + 0.14, 0.13, 0.69, 'b');
  if (!c.lite) for (let i = 0; i < (w > 0.8 ? 3 : 2); i++) b.wall.color(0xa5583a, wallCode(PLAIN)).box(x + 0.1 + i * 0.28, y + h + 0.13, z + 0.18, 0.17, 0.3 + (i % 2) * 0.1, 0.17, 'b');
}
/** kind 0: small gable, 1: sloping lid, 2: round window */
export function dormer(c: House, cx: number, y: number, z: number, pitch: number, kind: number) {
  const { b, r } = c, w = kind === 1 ? 1.7 : 1.25, h = kind === 1 ? 0.85 : 1.15, zf = z + 0.35, zb = zf - h / pitch - 0.4, wl = b.wall.color(c.wall, wallCode(PLAIN)), x0 = cx - w / 2, x1 = cx + w / 2, yb = y - 0.4, yt = y + h, t = b.roof;
  wl.quad(V(x0, yb, zf), V(x1, yb, zf), V(x1, yt, zf), V(x0, yt, zf)); wl.quad(V(x0, yb, zb), V(x0, yb, zf), V(x0, yt, zf), V(x0, yt, zb)); wl.quad(V(x1, yb, zf), V(x1, yb, zb), V(x1, yt, zb), V(x1, yt, zf));
  pane(b, V(x0 + 0.2, y + 0.06, zf + 0.01), V(x1 - 0.2, y + 0.06, zf + 0.01), V(x1 - 0.2, yt - 0.1, zf + 0.01), V(x0 + 0.2, yt - 0.1, zf + 0.01), c.frame, paneCode(kind === 1 ? 5 : 1), r()); b.trim.color(c.trim, wallCode(PLAIN)).box(x0 - 0.06, y - 0.08, zf, w + 0.12, 0.1, 0.12, 'kb');
  if (kind === 1) { t.quad(V(x0 - 0.15, yt - 0.04, zf + 0.3), V(x1 + 0.15, yt - 0.04, zf + 0.3), V(x1 + 0.15, yt + 0.75, zb - 0.9), V(x0 - 0.15, yt + 0.75, zb - 0.9)); return; }
  const o = w / 2 + 0.17, rh = kind === 2 ? 0.95 : 0.62; tri(wl.color(c.wall, wallCode(PLAIN)), V(x0, yt, zf), V(x1, yt, zf), V(cx, yt + rh, zf)); t.quad(V(cx - o, yt - 0.12, zf + 0.2), V(cx, yt + rh + 0.06, zf + 0.2), V(cx, yt + rh + 0.06, zb - 0.7), V(cx - o, yt - 0.12, zb - 0.7)); t.quad(V(cx, yt + rh + 0.06, zf + 0.2), V(cx + o, yt - 0.12, zf + 0.2), V(cx + o, yt - 0.12, zb - 0.7), V(cx, yt + rh + 0.06, zb - 0.7));
}

/** Roof with the ridge along the street. */
export function streetRoof(c: House, kind: Roof, extra: Extra, dormers: number, free: (x: number) => boolean) {
  const { b, W, H, r } = c, dd = Math.min(c.D, 10), pitch = dd < 5 ? 0.9 : 0.85 + r() * 0.6, t = b.roof, ov = 0.45, zr = -dd / 2, code = wallCode(PLAIN); tiles(c); let ry = H + (dd / 2) * pitch; const e = H - 0.05;
  if (kind === 'mansard' && dd > 6) {
    const h1 = 2.5, z1 = -0.95; ry = H + h1 + 1.5; t.quad(V(-0.05, e, ov), V(W + 0.05, e, ov), V(W + 0.05, H + h1, z1), V(-0.05, H + h1, z1)); b.trim.color(c.trim, code).box(0, H + h1 - 0.06, z1, W, 0.12, 0.14, 'kb'); t.quad(V(-0.05, H + h1, z1), V(W + 0.05, H + h1, z1), V(W + 0.05, ry, zr), V(-0.05, ry, zr)); t.quad(V(W + 0.05, e, -dd - 0.2), V(-0.05, e, -dd - 0.2), V(-0.05, ry, zr), V(W + 0.05, ry, zr));
    b.wall.color(c.wall, code); for (const x of [0, W]) { const q = [V(x, H, 0), V(x, H + h1, z1), V(x, ry, zr), V(x, H, -dd)]; if (x) { tri(b.wall, q[0], q[3], q[1]); tri(b.wall, q[1], q[3], q[2]); } else { tri(b.wall, q[0], q[1], q[3]); tri(b.wall, q[1], q[2], q[3]); } }
    for (let i = 0; i < dormers; i++) { const x = ((i + 0.5) * W) / dormers; if (free(x)) dormer(c, x, H + 0.55, -0.42, 1.8, r() < 0.5 ? 0 : 2); }
  } else if (kind === 'hip' && W > dd * 0.8) {
    const q = Math.min(dd / 2, W * 0.32); t.quad(V(-0.3, e - ov * 0.2, ov), V(W + 0.3, e - ov * 0.2, ov), V(W - q, ry, zr), V(q, ry, zr)); tri(t, V(W + 0.3, e, ov), V(W + 0.3, e, -dd), V(W - q, ry, zr)); tri(t, V(-0.3, e, -dd), V(-0.3, e, ov), V(q, ry, zr)); t.quad(V(W + 0.3, e, -dd - 0.2), V(-0.3, e, -dd - 0.2), V(q, ry, zr), V(W - q, ry, zr));
    for (let i = 0; i < dormers; i++) { const x = q * 0.6 + ((i + 0.5) * (W - q * 1.2)) / dormers; if (free(x)) dormer(c, x, H + 0.75, -0.75 / pitch, pitch, 1); }
  } else {
    t.quad(V(-0.05, e - ov * 0.2, ov), V(W + 0.05, e - ov * 0.2, ov), V(W + 0.05, ry, zr), V(-0.05, ry, zr)); t.quad(V(W + 0.05, e, -dd - ov), V(-0.05, e, -dd - ov), V(-0.05, ry, zr), V(W + 0.05, ry, zr)); b.wall.color(c.wall, code); tri(b.wall, V(0, H, 0), V(0, ry - 0.05, zr), V(0, H, -dd)); tri(b.wall, V(W, H, 0), V(W, H, -dd), V(W, ry - 0.05, zr));
    const dk = Math.floor(r() * 3); for (let i = 0; i < dormers; i++) { const x = ((i + 0.5) * W) / dormers; if (free(x)) dormer(c, x, H + 0.75, -0.75 / pitch, pitch, dk); }
  }
  t.color(0xd9a48e).box(kind === 'hip' ? W * 0.3 : 0, ry - 0.06, zr - 0.13, kind === 'hip' ? W * 0.4 : W, 0.15, 0.26, 'b'); b.wood.color(0x55625a); b.wood.useY = false; if (extra === 'none' || extra === 'pediment') b.wood.box(-0.02, H - 0.15, ov - 0.04, W + 0.04, 0.12, 0.13, 'kt');
  const cx = kind === 'hip' ? W * 0.34 : W * (0.12 + r() * 0.2); chimney(c, cx, ry, zr - 0.6); if (r() < 0.65) chimney(c, W * (0.66 + r() * 0.18), ry, zr - 0.35);
  const tr = b.trim.color(c.trim, code);
  if (extra === 'pediment') { const w = Math.min(W * 0.62, 7), x0 = (W - w) / 2, h = w * 0.24, tp = [P2(x0, H), P2(x0 + w, H), P2(W / 2, H + h)]; b.wall.color(c.wall, code).shape(new Shape(tp), 0.2); const o = [P2(x0 - 0.35, H - 0.02), P2(W / 2, H + h + 0.28), P2(x0 + w + 0.35, H - 0.02)], q = [P2(x0 + 0.35, H - 0.02), P2(W / 2, H + h - 0.12), P2(x0 + w - 0.35, H - 0.02)]; ribbon(tr, o, q, 0, 0.5); t.color(0xf3d9cc); t.quad(V(x0 - 0.4, H, 0.5), V(W / 2, H + h + 0.3, 0.5), V(W / 2, H + h + 0.3, -h / pitch - 0.6), V(x0 - 0.4, H, -0.2)); t.quad(V(W / 2, H + h + 0.3, 0.5), V(x0 + w + 0.4, H, 0.5), V(x0 + w + 0.4, H, -0.2), V(W / 2, H + h + 0.3, -h / pitch - 0.6)); art(b, 'shell', W / 2 - h * 0.75, H + h * 0.14, 0.23, h * 1.5, h * 0.72, c.trim); }
  if (extra === 'attic') { const n = Math.max(3, Math.round(W / 1.7)), w = W / n; b.wall.color(c.wall, code).box(0, H - 0.05, -0.25, W, 0.55, 0.3, 'b'); for (let i = 0; i < n; i++) { const pts = outline(archPath(i * w + 0.12, H + 0.5, w - 0.24, 1.05, Math.min(0.75, w * 0.42), 6)); b.wall.shape(new Shape(pts), 0.05); tr.rim(pts, -0.25, 0.12, false); const inn = pts.map((q) => P2(i * w + w / 2 + (q.x - i * w - w / 2) * 0.76, H + 0.5 + (q.y - H - 0.5) * 0.82)); ribbon(tr, pts.slice(1), inn.slice(1), 0.05, 0.12); } tr.box(0, H + 0.44, -0.25, W, 0.13, 0.42, 'kb'); }
  if (extra === 'wave') { const w = Math.min(W * 0.56, 5.4), x0 = (W - w) / 2, h = 1.9, o: Vector2[] = [P2(x0 - 0.5, H)]; for (let i = 0; i <= 14; i++) { const u = i / 14, v = Math.pow(Math.sin(u * Math.PI), 0.6); o.push(P2(x0 + u * w, H + 0.35 + v * (h - 0.35))); } o.push(P2(x0 + w + 0.5, H)); b.wall.color(c.wall, code).shape(new Shape(o), 0.1); ribbon(tr, o, o.map((q) => P2(W / 2 + (q.x - W / 2) * 0.88, H + (q.y - H) * 0.86)), -0.5, 0.2); art(b, 'bloom', W / 2 - 1.5, H + 0.2, 0.13, 3, 1.5, c.trim); }
}

/** Gable towards the street with the roof running away behind it. */
export function frontGable(c: House, kind: Gable, picture: string | null) {
  const { b, W, H, D, r } = c, w2 = W / 2, gh = kind === 'steep' || kind === 'barge' ? W * (0.62 + r() * 0.2) : Math.min(W * 0.68, 6.4), half: Vector2[] = [P2(w2, 0)], code = wallCode(PLAIN), seg = c.lite ? 3 : 5;
  const arc = (x0: number, y0: number, x1: number, y1: number, k: number) => { const l = Math.hypot(x1 - x0, y1 - y0); for (let i = 1; i <= seg; i++) { const u = i / seg, q = Math.sin(u * Math.PI) * k; half.push(P2(x0 + (x1 - x0) * u + (q * (y1 - y0)) / l, y0 + (y1 - y0) * u - (q * (x1 - x0)) / l)); } }, to = (...a: number[]) => { for (let i = 0; i < a.length; i += 2) half.push(P2(a[i], a[i + 1])); };
  if (kind === 'scroll') { to(w2, 0.5); arc(w2, 0.5, w2 * 0.62, gh * 0.46, -0.42); to(w2 * 0.7, gh * 0.46, w2 * 0.7, gh * 0.53); arc(w2 * 0.6, gh * 0.53, w2 * 0.3, gh * 0.84, -0.3); to(w2 * 0.36, gh * 0.84); arc(w2 * 0.36, gh * 0.89, 0, gh * 1.08, 0.22); }
  else if (kind === 'step') { const n = 5; for (let i = 0; i < n; i++) to(w2 * (1 - i / n), (gh * i) / n + 0.55, w2 * (1 - (i + 1) / n) + (i === n - 1 ? 0.35 : 0), (gh * i) / n + 0.55); to(0.35, gh + 0.4, 0, gh + 0.4); }
  else if (kind === 'round') { const n = 4; for (let i = 0; i < n; i++) { const x = w2 * (1 - i / n), y = (gh * i) / n; to(x, y + 0.35); arc(x, y + 0.35, x - w2 / n + 0.12, y + gh / n + 0.05, 0.22); to(x - w2 / n, y + gh / n + 0.05); } to(0, gh + 0.7); }
  else if (kind === 'bell') { to(w2, 0.3); arc(w2, 0.3, w2 * 0.38, gh * 0.72, -0.6); to(w2 * 0.46, gh * 0.72, w2 * 0.46, gh * 0.8); arc(w2 * 0.4, gh * 0.8, 0, gh * 1.12, 0.45); }
  else if (kind === 'wave') { to(w2, 0.8); arc(w2, 0.8, w2 * 0.55, gh * 0.5, 0.35); arc(w2 * 0.55, gh * 0.5, 0, gh * 0.82, -0.3); }
  else to(w2, kind === 'steep' ? 0.35 : 0, 0, gh + (kind === 'steep' ? 0.45 : 0));
  const pts = half.map((q) => P2(w2 + q.x, H + q.y)); for (let i = half.length - 1; i >= 0; i--) if (half[i].x > 0.02) pts.push(P2(w2 - half[i].x, H + half[i].y));
  const s = new Shape(pts), rh = kind === 'wave' ? gh * 0.72 : gh * 0.93, wy = H + gh * 0.16, holes: Path[] = [], two = W > 8.4 && !picture, wh = Math.min(1.5, gh * 0.3), ys = [wy]; if (gh > 5 && kind !== 'wave') ys.push(H + gh * 0.55);
  const wins: [number, number, number, number][] = []; ys.forEach((y, i) => (i || (!two && !picture) ? [0] : two ? [-1.1, 1.1] : [-W * 0.27, W * 0.27]).forEach((o) => { const q = i ? 0.38 : 0.45; wins.push([w2 + o - q, y, q * 2, i ? wh * 0.72 : wh]); }));
  for (const [x, y, w, h] of wins) holes.push(archPath(x, y, w, h, kind === 'steep' || kind === 'barge' ? 0.12 : w * 0.4, 5)); s.holes.push(...holes); b.wall.color(c.wall, code).shape(s, 0, 8);
  wins.forEach(([x, y, w, h], i) => { const hp = outline(holes[i]); b.wall.rim(hp, -0.2, 0, true); pane(b, V(x, y, -0.18), V(x + w, y, -0.18), V(x + w, y + h, -0.18), V(x, y + h, -0.18), c.frame, paneCode(2), r()); const up = hp.slice(1); up.push(P2(x, y)); if (!c.lite) ribbon(b.trim.color(c.trim, code), up.map((q) => P2(x + w / 2 + (q.x - x - w / 2) * 1.28, y + (q.y - y) * 1.1)), up, 0, 0.05); b.trim.box(x - 0.16, y - 0.12, 0, w + 0.32, 0.12, 0.15, 'kb'); });
  const inner = pts.map((q) => P2(w2 + (q.x - w2) * 0.92, Math.max(H, H + (q.y - H) * 0.94 - 0.03))), tr = b.trim.color(c.trim, code);
  if (kind === 'barge') { const z = 0.42, bw = 0.3; tiles(c); const t = b.roof, A = V(-0.35, H - 0.3, z), B = V(w2, H + gh + 0.12, z), C = V(W + 0.35, H - 0.3, z); t.quad(V(A.x, A.y, -D), A, B, V(B.x, B.y, -D)); t.quad(C, V(C.x, C.y, -D), V(B.x, B.y, -D), B); const wd = b.wood.color(0x4a3122); wd.useY = false; wd.quad(V(A.x, A.y - bw, z), V(B.x, B.y - bw * 1.3, z), V(B.x, B.y, z), A); wd.quad(V(B.x, B.y - bw * 1.3, z), V(C.x, C.y - bw, z), C, B); }
  else {
    tr.rim(pts, -0.4, 0.13, false); ribbon(tr, pts, inner, 0.13, 0.13); if (kind !== 'steep') cornice(tr, w2 - W * 0.32, W * 0.64, H + gh * (kind === 'step' ? 0.5 : 0.48), [[0.12, 0.16]]); if (kind === 'step' && !c.lite) for (let i = 1; i < 5; i++) tr.box(w2 - w2 * (1 - i / 5), H + (gh * i) / 5 - 0.05, 0, W * (1 - i / 5), 0.09, 0.09, 'k');
    if (kind !== 'steep' && kind !== 'wave' && !c.lite) for (const x of [0.3, W - 0.3]) { b.stone.color(0xf4ead8); b.stone.useY = false; b.stone.box(x - 0.17, H + 0.5, -0.24, 0.34, 0.55, 0.34, 'b'); const p = [[0.3, 0], [0.24, 0.5], [0, 0.85]]; for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) { const a0 = k * 1.571, a1 = a0 + 1.571, y = H + 1.05, [q, h] = p[i], [q1, h1] = p[i + 1], z = -0.07; b.stone.quad(V(x + Math.sin(a0) * q, y + h, z + Math.cos(a0) * q), V(x + Math.sin(a1) * q, y + h, z + Math.cos(a1) * q), V(x + Math.sin(a1) * q1, y + h1, z + Math.cos(a1) * q1), V(x + Math.sin(a0) * q1, y + h1, z + Math.cos(a0) * q1)); } }
    tiles(c); const t = b.roof; t.quad(V(-0.1, H - 0.05, -D), V(-0.1, H - 0.05, -0.3), V(w2, H + rh, -0.3), V(w2, H + rh, -D)); t.quad(V(W + 0.1, H - 0.05, -0.3), V(W + 0.1, H - 0.05, -D), V(w2, H + rh, -D), V(w2, H + rh, -0.3));
  }
  if (picture) { const h = Math.min(gh * 0.36, 2.2), w = picture === 'arms' ? h * 0.67 : picture.startsWith('fresco') ? h * 0.67 : picture === 'clock' ? h * 0.8 : h; art(b, picture, w2 - w / 2, H + gh * 0.1, 0.05, w, picture === 'clock' ? w : h); }
  tri(b.wall.color(c.wall, code), V(W, H, -D), V(0, H, -D), V(w2, H + rh, -D)); chimney(c, W * 0.7, H + rh * 0.62, -D * 0.55); if (r() < 0.5) chimney(c, W * 0.18, H + rh * 0.4, -D * 0.4);
  return gh;
}
