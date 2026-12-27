"""Comic thief costume, generated from scratch and fitted to any head: beanie, flat cap, domino mask, striped shirt."""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import mh, glb
from head import to_lin, to_srgb
from raster import raster, fill

u8 = lambda x: (np.clip(x, 0, 1) * 255).round().astype(np.uint8)


def nmap(h, k):
    """tangent space normal map (glTF, +Y up) from a height map"""
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0); n = np.dstack([-gx * k, gy * k, np.ones_like(h)]); return u8(n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5)


def rough(shape, r): return u8(np.dstack([np.ones(shape), np.full(shape, r), np.zeros(shape)]))


def skull(HD):
    """distance of the head surface from HD.c for a set of directions"""
    u = np.unique(HD.f); p = HD.v[u] - HD.c; r = np.linalg.norm(p, axis=1); near_ear = np.linalg.norm((np.c_[np.abs(HD.v[u][:, 0] - HD.cx), HD.v[u][:, 1:]] - HD.ear) / [.022, .034, .020], axis=1) < 1; p, r = p[~near_ear], r[~near_ear]; t = cKDTree(p / r[:, None])
    def f(d):
        dd, i = t.query(d, 12); w = 1 / (dd + .02) ** 2; return (r[i] * w).sum(1) / w.sum(1)
    return f


def shell(HD, rim, rows, off, seg=72):
    """closed cap: rim(az deg)->height above HD.c.y (m); off(az, s)->clearance (m). returns grid points (rows, seg+1, 3)"""
    R = skull(HD); az = np.linspace(-180, 180, seg + 1); P = np.zeros((rows, seg + 1, 3)); a = np.radians(az); y0 = rim(az); el0 = np.arctan2(y0, .095)
    for _ in range(6): d = np.stack([np.sin(a) * np.cos(el0), np.sin(el0), np.cos(a) * np.cos(el0)], 1); el0 = np.arcsin(np.clip(y0 / R(d), -.9, .9))
    for i, s in enumerate(np.linspace(0, 1, rows)):
        el = el0 + (np.pi / 2 - el0) * s; d = np.stack([np.sin(a) * np.cos(el), np.sin(el), np.cos(a) * np.cos(el)], 1); P[i] = d * (R(d) + off(az, s))[:, None]
    P[:, -1] = P[:, 0]; return P + HD.c


def grid_mesh(P, flip=False):
    n, m = P.shape[:2]; i = np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]; a, b, c, d = i, i + 1, i + m + 1, i + m; F = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)]); uv = np.stack(np.meshgrid(np.linspace(0, 1, m), np.linspace(1, 0, n)), -1).reshape(-1, 2); return P.reshape(-1, 3), F[:, ::-1] if flip else F, uv


def beanie(HD, color=(34, 38, 46)):
    rim = lambda az: np.interp(np.abs(az), [0, 40, 80, 110, 180], [HD.brow + .026, HD.brow + .024, HD.ear[1] + .030, HD.ear[1] + .024, HD.ear[1] - .022]) - HD.c[1]
    # rows: hidden inner lip, folded cuff, then the crown with a little slack at the top
    S = shell(HD, rim, 26, lambda az, s: np.full(len(az), .0085 + .020 * s ** 3) + (.0045 if s < .30 else .0045 * max(0, 1 - (s - .30) / .03)) + .0006 * np.cos(np.radians(az * 5)) * s)
    lip = S[:1] + (HD.c + [0, .02, 0] - S[:1]) * .075; P = np.concatenate([lip, S]); v, f, uv = grid_mesh(P); h, w = 512, 1024; x, y = np.meshgrid(np.arange(w) / w, np.arange(h) / h); ribs = np.abs(np.sin(x * np.pi * 96)) ** .7; st = .25 * np.abs(np.sin(y * np.pi * 70 + np.floor(x * 96) * np.pi / 2)); H = ribs * (.8 + st); cuff = np.exp(-((y - .70) / .008) ** 2); H = H - cuff * .8
    rng = np.random.default_rng(1); base = to_lin(np.array(color) / 255.) * (.45 + .75 * H[..., None]) * (1 + .10 * rng.standard_normal((h, w, 1))); return dict(v=v, f=f, uv=uv, base=u8(to_srgb(np.clip(base, 0, 1))), nrm=nmap(H, 1.6), mr=rough((h, w), .92))


def flat_cap(HD, c1=(92, 78, 62), c2=(60, 52, 44)):
    rim = lambda az: np.interp(np.abs(az), [0, 45, 90, 180], [HD.brow + .034, HD.brow + .034, HD.brow + .026, HD.brow - .004]) - HD.c[1]
    def off(az, s): a = np.abs(az); b = np.sin(np.pi * min(1, s * 1.05)) ** .7; return .007 + b * np.interp(a, [0, 60, 110, 180], [.026, .020, .016, .010]) + .004 * s
    S = shell(HD, rim, 22, off); top = HD.top + .016; S[..., 1] = np.where(S[..., 1] > top - .03, top - .03 + (S[..., 1] - top + .03) * .72, S[..., 1]); lip = S[:1] + (HD.c + [0, .03, 0] - S[:1]) * .08; v, f, uv = grid_mesh(np.concatenate([lip, S]))
    # peak: curved plate from the front rim
    m, k = 25, 7; az = np.radians(np.linspace(-58, 58, m)); fr = np.stack([np.interp(np.degrees(az), np.linspace(-180, 180, S.shape[1]), S[0][:, i]) for i in range(3)], 1); t = np.linspace(0, 1, k)[:, None]; ln = .052 * np.cos(az * 90 / 58 * .97) ** .55; d = np.stack([np.sin(az) * .45, np.full(m, -.30), np.ones(m)], 1); d /= np.linalg.norm(d, axis=1, keepdims=True)
    up = fr[None] + d[None] * (t * ln)[..., None] + np.array([0, 1, 0]) * (-.10 * (t ** 2) * ln)[..., None] + [0, .003, -.004]; lo = up - [0, .0035, 0]
    for Q, fl in ((up, False), (lo, True)):
        a, b, c = grid_mesh(Q[::-1], fl); f = np.vstack([f, b + len(v)]); v = np.vstack([v, a]); uv = np.vstack([uv, c * [.3, .25]])
    h, w = 512, 1024; y, x = np.mgrid[0:h, 0:w]; hb = (((x + np.where((x // 32) % 2, y, -y)) // 6) % 2).astype(float); rng = np.random.default_rng(2); nz = rng.standard_normal((h, w)); H = hb * .5 + .25 * nz; pl = ((x % 256) < 5) | ((y % 128) < 5); c = np.where(hb[..., None] > .5, to_lin(np.array(c1) / 255.), to_lin(np.array(c2) / 255.)) * (1 + .15 * nz[..., None]); c = np.where(pl[..., None], c * [.9, .55, .45], c); return dict(v=v, f=f, uv=uv, base=u8(to_srgb(np.clip(c, 0, 1))), nrm=nmap(H, .7), mr=rough((h, w), .95))


def domino(HD, morphs, color=(14, 14, 16)):
    """eye mask with holes and a strap, bridging the eye sockets like stiff felt"""
    u = np.unique(HD.f); q = HD.v[u] - HD.c; a = np.degrees(np.arctan2(q[:, 0], q[:, 2])); r = np.hypot(q[:, 0], q[:, 2]); ok = np.linalg.norm((np.c_[np.abs(HD.v[u][:, 0] - HD.cx), HD.v[u][:, 1:]] - HD.ear) / [.022, .034, .018], axis=1) > 1; T = cKDTree(np.c_[a[ok] * .0016, HD.v[u][ok, 1]]); az = np.linspace(-180, 180, 145); n = 15; s = np.linspace(1, 0, n); aa = np.abs(az); yc = HD.eye[1] + np.interp(aa, [0, 60, 80, 105, 180], [.003, .004, .016, .026, .010]); hh = np.interp(aa, [0, 62, 78, 180], [.030, .028, .0075, .0065]); Y = yc[None] + (s[:, None] * 2 - 1) * hh[None]; A = np.tile(az, (n, 1)); d, i = T.query(np.c_[A.ravel() * .0016, Y.ravel()], 10); rr = r[ok][i]; w = np.exp(-(d / .004) ** 2) + 1e-6; R = ((rr * w).sum(1) / w.sum(1)).reshape(n, -1); M = ndi.maximum_filter(R, size=(5, 3), mode='nearest'); eyeband = np.exp(-((aa - 24) / 14) ** 2)[None]; R = R * (1 - eyeband) + np.maximum(R, ndi.gaussian_filter(M, (1.5, 1.))) * eyeband; R = R + np.interp(aa, [0, 66, 85, 180], [.0026, .0030, .0085, .0095])[None]
    P = np.stack([np.sin(np.radians(A)) * R + HD.c[0], Y, np.cos(np.radians(A)) * R + HD.c[2]], -1); v, f, uv = grid_mesh(P[::-1]); h, wd = 256, 2048; X = (np.arange(wd) + .5) / wd * 360 - 180; ax = np.abs(X); YY = np.interp(X, az, yc)[None] + (1 - (np.arange(h)[:, None] + .5) / h * 2) * np.interp(X, az, hh)[None]; Rr = np.interp(X, az, R[n // 2]); xw = np.sin(np.radians(X)) * Rr; al = np.ones((h, wd)); ex = (HD.L[__import__('lm').EYE_L].mean(0)[0] - HD.L[__import__('lm').EYE_R].mean(0)[0]) / 2; ey = HD.eye[1]
    e = ((np.abs(xw)[None] - ex) / .0185) ** 2 + ((YY - ey - .001 - (np.abs(xw)[None] - ex) * .10) / .0098) ** 2; front = ax[None] < 62; al = np.where(front & (e < 1), 0, al); lo = ey - .0225 + .030 * np.exp(-(xw / .0135) ** 2) - .004 * np.exp(-((np.abs(xw) - ex) / .02) ** 2); hi = ey + .0265 - .007 * np.exp(-(xw / .012) ** 2) + .004 * np.exp(-((np.abs(xw) - .052) / .014) ** 2); al = np.where(front & ((YY < lo) | (YY > hi)), 0, al); edge = ndi.gaussian_filter(al, 1.2); rng = np.random.default_rng(3); nz = ndi.gaussian_filter(rng.standard_normal((h, wd)), .8); c = to_lin(np.array(color) / 255.) * (1 + .5 * nz[..., None]); base = np.dstack([to_srgb(np.clip(c, 0, 1)), edge])
    _, j = cKDTree(HD.v[u]).query(v); m = {k: ndi.gaussian_filter1d(dl[u[j]].reshape(n, -1, 3), 2, axis=1).reshape(-1, 3) * (1. if k.startswith('brow') else .8) for k, dl in morphs.items() if 'Blink' not in k}; return dict(v=v, f=f, uv=uv, base=u8(base), nrm=nmap(nz, .5), mr=rough((h, wd), .85), m=m)


def stripes(g, a=(226, 222, 212), b=(26, 28, 34), period=.052):
    """horizontal jersey stripes baked in garment space, keeps the folds of the scan"""
    res = 1024; uv = g['uv'] % 1; fi, bc, _ = raster(uv[g['f']] * res, res, res); m = fi >= 0; F = g['f'][fi[m]]; B = bc[m][..., None]; p = (g['posed'][F] * B).sum(1); W = g['W']; from PIL import Image; im = np.asarray(Image.fromarray(g['base'][..., :3]).resize((res, res))).astype(float) / 255; lum = to_lin(im).mean(-1); lum = np.clip(lum / np.median(lum[m]), .45, 1.25); s = p[:, 1].copy()
    for sd in ('Left', 'Right'):
        arm = (W[:, [mh.BI[sd + x] for x in ('Arm', 'ForeArm', 'Hand')]].sum(1)[F] * B[..., 0]).sum(1) > .5
        if arm.any():      # straight sleeve seam: cut across the arm axis where the arm weight takes over
            w_ = (W[:, [mh.BI[sd + x] for x in ('Arm', 'ForeArm', 'Hand')]].sum(1)[F] * B[..., 0]).sum(1); q = p[arm]; c = q.mean(0); d = np.linalg.svd(q[::40] - c, full_matrices=False)[2][0]; d = d * np.sign(d[1]); a_ = (p - c) @ d; e_ = (w_ > .42) & (w_ < .58); t0 = np.percentile(a_[e_], 25) if e_.any() else a_[arm].max(); arm = (a_ < t0) & (w_ > .30) & (np.sign(p[:, 0]) == (1 if sd == 'Left' else -1)) & (((g['side'][F] * B[..., 0]).sum(1) > .5) | (w_ > .65)); s[arm] = a_[arm]
    t = np.clip((np.abs((s / period) % 1 - .5) - .25) / .035 + .5, 0, 1)[:, None]; out = np.zeros((res, res, 3)); out[m] = to_lin(np.array(a) / 255.) * t + to_lin(np.array(b) / 255.) * (1 - t); return u8(to_srgb(np.clip(fill(out, m) * lum[..., None], 0, 1)))
