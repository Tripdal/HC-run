"""Blender passes -> atlas PNGs for build.mjs. Six trees; crowns are layered from several views for a fuller shape."""
import OpenEXR, numpy as np, math, cv2
D = 'assets-src/impostor'; R = 512
def load(name, v):
    ch = {k: c for p in OpenEXR.File(f'{D}/{name}_{v}.exr').parts for k, c in p.channels.items()}; g = lambda p: np.asarray(next(ch[k].pixels for k in ch if p in k), np.float32)
    c, dc, o = g('Combined'), g('Diffuse Color'), g('Ambient Occlusion'); n = np.stack([g('Normal.X'), g('Normal.Y'), g('Normal.Z')], -1); a = c[..., 3]; q = np.maximum(a, 1e-3)[..., None]; o = o[..., 0] if o.ndim == 3 else o
    t = math.radians(v); r = np.array([math.cos(t), math.sin(t), 0]); d = np.array([math.sin(t), -math.cos(t), 0]); vn = np.stack([n @ r, n[..., 2], np.abs(n @ d)], -1) / q
    return np.dstack([dc[..., :3] / q * (0.45 + 0.55 * np.clip(o[..., None] / q, 0, 1)), vn, a]).astype(np.float32)
def warp(l, sx, sy, dx, dy, flip, tint):
    if flip: l = l[:, ::-1].copy(); l[..., 3] *= -1
    M = np.float32([[sx, 0, R / 2 * (1 - sx) + dx], [0, sy, 190 * (1 - sy) + dy]]); chans = [cv2.warpAffine(l[..., i], M, (R, R), flags=cv2.INTER_LINEAR) for i in range(7)]; o = np.stack(chans, -1); o[..., :3] *= tint; return o
def crown(l, y=250):
    l = l.copy(); m = np.clip((y - np.arange(R)) / 40, 0, 1)[:, None]; g = (l[..., 1] > l[..., 0] * 0.98); l[..., 6] *= m * g; return l
T = [load('tree_small_02', v) for v in (0, 70, 150)]; I = [load('island_tree_02', v) for v in (0, 70, 150)]
rng = np.random.default_rng(4); cols, nors = [], []
green = np.array([1.0, 1.05, 0.8])
for i in range(6):
    base = T[i % 3] if i < 4 else I[i % 3]; src = T if i < 4 else I + T; acc = None
    layers = [warp(crown(src[rng.integers(len(src))]), rng.uniform(0.8, 1.05) * (1.0 if i < 4 else 0.95), rng.uniform(0.8, 1.05), rng.uniform(-62, 62), rng.uniform(-6, 48) + (0 if i < 4 else 25), rng.random() < 0.5, green * (0.42 + 0.09 * k)) for k in range(7)] + [warp(base, 1, 1, 0, 0, i == 3, green * 1.0)] + [warp(crown(src[(i + 1) % 3], 225), 0.8, 0.8, rng.uniform(-40, 40), 30, True, green * 1.08)]
    acc = np.zeros((R, R, 7), np.float32)
    for l in layers: a = np.clip(l[..., 6:7] * 1.2, 0, 1); acc[..., :6] = acc[..., :6] * (1 - a) + l[..., :6] * a; acc[..., 6:7] = np.maximum(acc[..., 6:7], a)
    a = acc[..., 6]; yy, xx = np.mgrid[0:R, 0:R]; sx = (xx / R - 0.5) * 2.1; sy = -(yy / R - 0.36) * 2.4; sz = np.sqrt(np.clip(1.1 - sx**2 - sy**2, 0.05, 1)); sph = np.stack([sx, sy, sz], -1); sph /= np.linalg.norm(sph, axis=-1, keepdims=True)
    n = acc[..., 3:6] * 0.6 + sph * 0.8; n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4); s = (np.clip(acc[..., :3], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8); fill = cv2.inpaint(s, (a < 0.3).astype(np.uint8), 3, cv2.INPAINT_TELEA)
    cols.append(np.dstack([fill[..., ::-1], a * 255]).astype(np.uint8)); nors.append(((n[..., ::-1] * 0.5 + 0.5) * 255).astype(np.uint8))
cv2.imwrite(f'{D}/trees_d.png', np.hstack(cols)); cv2.imwrite(f'{D}/trees_n.png', np.hstack(nors))
