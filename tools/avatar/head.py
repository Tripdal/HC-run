"""Fit the MakeHuman head to a donor (CC0 3D head or a photo), bake skin textures into our own UV atlas."""
import os, functools
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import RBFInterpolator
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
import glb, mh, lm
from raster import raster, sample, fill, pull_push, render
from garment import closest, lap, smooth
TEX = 2048
RE = .0127   # eyeball radius


def tri(m):
    b = mh.base(); return np.vstack([b['f'][m][:, :3], b['f'][m][:, [0, 2, 3]]])


@functools.lru_cache(None)
def topo():
    """body triangles + atlas UV (split vertices are handled at export)"""
    b = mh.base(); m = b['g'] == 'body'; f = tri(m); t = np.vstack([b['ft'][m][:, :3], b['ft'][m][:, [0, 2, 3]]])
    n = len(b['vt']); import scipy.sparse as sp
    A = sp.coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (n, n)); _, lab = sp.csgraph.connected_components(A, False)
    uv = b['vt'].copy(); uv[:, 1] = 1 - uv[:, 1]; out = np.zeros_like(uv); info = {}
    W = mh.weights(); used = np.unique(t); fl = lab[t[:, 0]]
    isl = []
    for l in np.unique(lab[used]):
        i = used[lab[used] == l]; vv = np.unique(f[fl == l]); c = uv[i].mean(0); isl.append((l, i, vv, c, np.ptp(uv[i], 0)))
    def put(i, x, y, s, rot=False):
        p = uv[i] - uv[i].min(0)
        if rot: p = np.stack([p[:, 1], p[:, 0].max() - p[:, 0]], 1)[:, ::1]
        out[i] = p * s + [x, y]; return np.ptp(p, 0) * s
    hands, ears, feet = [], [], []
    for l, i, vv, c, sz in isl:
        dom = np.bincount(W[vv].argmax(1), minlength=len(mh.BONES)).argmax(); nm = mh.BONES[dom]
        if sz[1] > .6 and c[0] > .6:
            put(i, .004, .004, .992 / sz[1], True); info['head_l'] = l; x = out[i, 0] * 2 - 1; out[i, 0] = .5 + .5 * np.sign(x) * (.3 * np.abs(x) + .7 * (1 - (1 - np.abs(x)) ** 2)) * .992   # magnify the face
            ys = np.linspace(0, .6, 400); d = .5 + 1.0 / (1 + np.exp((ys - .36) / .025)); out[i, 1] = np.interp(out[i, 1], ys, np.cumsum(d) * (ys[1] - ys[0])) + .004; info['head'] = (1, out[i, 1].max())
        elif nm in ('Head', 'Neck', 'LeftEye', 'RightEye') and sz[0] < .1: ears.append(i)
        elif nm in ('Head', 'Neck') : info['mouth'] = i; info['mouth_l'] = l
        elif 'Foot' in nm: feet.append(i)
        elif sz[1] > .5: info['torso'] = i
        else: hands.append(i)
    y = info['head'][1] + .008; assert y < .67, y
    put(info['torso'], .004, y, .37); 
    for k, i in enumerate(hands): put(i, .30 + .215 * k, y, 1.0)
    for k, i in enumerate(ears): put(i, .32 + .10 * k, y + .205, 1.2)
    put(info['mouth'], .54, y + .205, .8)
    for k, i in enumerate(feet): put(i, .74 + .09 * k, y, .45)
    info['ears'] = ears; info['y'] = y; info['hands'] = hands
    return dict(f=f, t=t, uv=out, info=info, lab=lab)


@functools.lru_cache(None)
def atlas(res=TEX):
    T = topo(); fi, bc, _ = raster(T['uv'][T['t']] * res, res, res); return fi, bc


def head_mask():
    W = mh.weights(); return W[:, mh.BI['Head']] + W[:, mh.BI['Neck']] + W[:, mh.BI['LeftEye']] + W[:, mh.BI['RightEye']]


def eye_centres(v):
    return {s: v[mh.group_verts(f'helper-{s}-eye')].mean(0) for s in 'lr'}


@functools.lru_cache(None)
def _front_faces():
    f = topo()['f']; return f[(head_mask()[f] > .5).all(1)]


def _resnap(y, x, Z, r=16, tol=.015):
    """a landmark ray can slip through the lip slit or past the jaw edge and hit a surface far behind the face: move such pixels to the nearest one at the depth of their neighbours"""
    y, x = y.copy(), x.copy(); n = len(y)
    for _ in range(3):
        z = Z[y, x]; j = cKDTree(np.c_[x, y]).query(np.c_[x, y], k=11)[1][:, 1:]; med = np.median(z[j], 1); bad = np.where(np.abs(z - med) > tol)[0]
        for i in bad:
            y0, y1, x0, x1 = max(y[i] - r, 0), min(y[i] + r + 1, Z.shape[0]), max(x[i] - r, 0), min(x[i] + r + 1, Z.shape[1]); w = np.nan_to_num(Z[y0:y1, x0:x1], nan=9.); gy, gx = np.mgrid[y0:y1, x0:x1]; c = np.hypot(gy - y[i], gx - x[i]) + np.clip(np.abs(w - med[i]) - .004, 0, None) * 4000; k = np.unravel_index(c.argmin(), c.shape); y[i], x[i] = y0 + k[0], x0 + k[1]
        if not len(bad): break
    return y, x


def depth_map(v, f, fi, bc):
    Z = np.full(fi.shape, np.nan); m = fi >= 0; Z[m] = (v[f[fi[m]]][..., 2] * bc[m]).sum(1); return Z


def inliers(S, d, ids, tol=.006):
    """landmarks whose displacement agrees with their neighbours"""
    j = cKDTree(S[ids]).query(S[ids], k=13)[1][:, 1:]; med = np.median(d[ids][j], 1); return ids[np.linalg.norm(d[ids] - med, axis=1) < tol]


def anchors(v):
    """landmark anchors on the MakeHuman head: (face idx, bary) for all 478 landmarks"""
    bf = _front_faces(); ef = tri(np.isin(mh.base()['g'], ['helper-l-eye', 'helper-r-eye'])); f = np.vstack([bf, ef]); col = np.tile([.8, .6, .5], (len(v), 1))
    for s, c in eye_centres(v).items():
        e = mh.group_verts(f'helper-{s}-eye'); d = np.linalg.norm(v[e][:, :2] - c[:2], axis=1); col[e] = .95; col[e[(d < .0065) & (v[e][:, 2] > c[2])]] = [.15, .1, .05]
    c = np.mean(list(eye_centres(v).values()), 0); box = (0, c[1], .32); im, fi, bc = render(v, f, None, None, 900, box, nrm=glb.normals(v, f), col=col)
    P, _ = lm.detect(im); x, y = np.clip(P[:, 0].astype(int), 0, 899), np.clip(P[:, 1].astype(int), 0, 899); near = lambda m: ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    # only the iris landmarks (468+) may sit on the eyeball: fix_eyes() replaces it, lids must stay on the skin
    a, b = near((fi >= 0) & (fi < len(bf))), near(fi >= 0); iris = np.arange(len(y)) >= 468
    y, x = np.where(iris, b[0][y, x], a[0][y, x]), np.where(iris, b[1][y, x], a[1][y, x]); y, x = _resnap(y, x, depth_map(v, f, fi, bc)); return f[fi[y, x]], bc[y, x]


def at(v, A): return (v[A[0]] * A[1][..., None]).sum(1)


def donor_landmarks(d):
    """3D landmarks of a donor head mesh"""
    v = d['v']; f = d['f']; im, fi, bc = render(v, f, d['uv'], d['base'], 900, d['box'], nrm=d['n']); r = lm.detect(im)
    assert r, 'no face found on donor'; P = r[0]; x, y = np.clip(P[:, 0].astype(int), 0, 899), np.clip(P[:, 1].astype(int), 0, 899); m = fi >= 0
    idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True); y, x = idx[0][y, x], idx[1][y, x]; y, x = _resnap(y, x, depth_map(v, f, fi, bc))
    return (v[f[fi[y, x]]] * bc[y, x][..., None]).sum(1), P


def similarity(a, b):
    ca, cb = a.mean(0), b.mean(0); U, S, Vt = np.linalg.svd((b - cb).T @ (a - ca)); D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))]); R = U @ D @ Vt; s = (S * np.diag(D)).sum() / ((a - ca) ** 2).sum(); return s, R, cb - s * R @ ca


def rbf_warp(v, src, dst, fixed, smoothing=1e-7):
    s = np.vstack([src, fixed]); d = np.vstack([dst - src, np.zeros_like(fixed)]); _, i = np.unique((s * 2500).round().astype(int), axis=0, return_index=True)
    sm = np.full(len(i), smoothing); return v + RBFInterpolator(s[i], d[i], kernel='thin_plate_spline', smoothing=sm)(v)


def fixed_points(v):
    """back of the skull + neck base stay put"""
    W = head_mask(); J = mh.joints(v); u = np.unique(topo()['f']); c = np.mean(list(eye_centres(v).values()), 0); p = v[u]; back = u[(W[u] > .5) & (p[:, 2] < c[2] - .115) & (p[:, 1] > c[1] - .05)]
    neck = u[(p[:, 1] < c[1] - .165) & (p[:, 1] > c[1] - .30) & (np.abs(p[:, 0]) < .12)]; r = np.random.default_rng(1)
    return np.vstack([v[r.choice(back, 60, replace=False)], v[r.choice(neck, 90, replace=False)]])


USE = np.array([i for i in range(468) if i not in set(lm.LIPS_IN)])


@functools.lru_cache(None)
def lining():
    """vertices of the closed eye socket pocket behind the lids (they face the eyeball). They are never drawn: pushed onto a new eyeball they would cover it"""
    v = mh.base()['v']; f = _front_faces(); n = glb.normals(v, f); m = np.zeros(len(v), bool); u = np.unique(f)
    for s in 'lr':
        e = v[mh.group_verts(f'helper-{s}-eye')]; c = e.mean(0); r = np.linalg.norm(e - c, axis=1).max(); d = v[u] - c; l = np.linalg.norm(d, axis=1); m[u] |= (l < 1.35 * r) & ((n[u] * d).sum(1) < -.55 * l * np.linalg.norm(n[u], axis=1))
    return m


def fix_eyes(v, orig_c, new_c, r=None):
    """rigid spherical eyeballs at new centres, lids pushed onto the sphere. returns v, radius"""
    v = v.copy()
    for s in 'lr':
        e = mh.group_verts(f'helper-{s}-eye'); v[e] = new_c[s] + 0
    f = _front_faces(); u = np.unique(f); u = u[~lining()[u]]; R = r or RE
    v = tuck_mouth(v); vn = glb.normals(v, f)
    for s in 'lr':
        c = new_c[s]; d = v[u] - c; n = np.linalg.norm(d, axis=1); g = np.where((vn[u] * d).sum(1) > -.1 * n, .0009, .00035); m = (n < R + g) & (d[:, 2] > -.004); v[u[m]] = c + d[m] / n[m, None] * (R + g[m])[:, None]
    return v, R


def tuck_mouth(v):
    """keep the oral cavity away from the outer skin (thin lips / sunken cheeks of the donor)"""
    T = topo(); lb = T['lab'][T['t'][:, 0]]; inn = np.unique(T['f'][lb == T['info']['mouth_l']]); out = np.unique(T['f'][lb == T['info']['head_l']]); rim = np.intersect1d(inn, out); inn = np.setdiff1d(inn, rim)
    d = cKDTree(v[rim]).query(v[inn])[0]; t = np.clip(d / .010, 0, 1)[:, None]; c = v[inn].mean(0) - [0, 0, .006]; q = c + (v[inn] - c) * [.62, .75, .8]; v = v.copy(); v[inn] = v[inn] * (1 - t) + q * t; return v


def seat_eyes(v, A, R=None):
    """eyeball centres from the eyelid ring: the lids must hug the sphere"""
    L = at(v, A); c = {}; R = R or RE
    for s, ids, ir in (('l', lm.EYE_L, 473), ('r', lm.EYE_R, 468)):
        ring = L[ids]; m = (ring[0] + ring[8]) / 2 * [1, .4, 1] + ring.mean(0) * [0, .6, 0]; d = ring[:, :2] - m[:2]; r2 = (d ** 2).sum(1); ok = r2 < (.86 * R) ** 2; z = np.median(ring[ok, 2] - np.sqrt((R + .0006) ** 2 - r2[ok])); c[s] = np.array([m[0], m[1], z])
    zz = (c['l'][2] + c['r'][2]) / 2; yy = (c['l'][1] + c['r'][1]) / 2
    for s in c: c[s][2] = zz; c[s][1] = .5 * c[s][1] + .5 * yy
    return c


def slide_free(v, A, d):
    """outline landmarks sit on the silhouette, their position along the surface is arbitrary: keep only the displacement across it (avoids folds at the jaw)"""
    f = _front_faces(); n = glb.normals(v, f); d = d.copy(); o = [i for i in lm.OVAL if i not in (10, 152, 148, 377)]; m = np.zeros(len(d), bool); m[o] = True; N = (n[A[0]] * A[1][..., None]).sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; d[m] = (d * N).sum(1, keepdims=True)[m] * N[m]; return d


def fit_donor(v0, donor, amount=1.0, wrap=True):
    """v0: macro body verts. donor: dict from load_donor. returns v (fitted), donor (aligned)"""
    A = anchors(v0); S = at(v0, A); D, P2 = donor_landmarks(donor); U = USE
    for _ in range(3): s, R, t = similarity(D[U], S[U]); U = inliers(S, s * D @ R.T + t - S, USE)
    al = lambda x: s * x @ R.T + t
    d = dict(donor, v=al(donor['v'])); d['n'] = glb.smooth_normals(d['v'], d['f']); T = al(D); hm = head_mask()
    dd = slide_free(v0, A, T - S); v = rbf_warp(v0, S[U], S[U] + amount * dd[U], fixed_points(v0), 1e-5); print('landmarks used', len(U), 'of', len(USE)); w = np.clip(hm * 1.0, 0, 1)[:, None]; v = v0 + (v - v0) * w
    if wrap:   # shrink-wrap the face area onto the donor surface
        f = _front_faces(); u = np.unique(f); L = lap(len(v), f); eye = eye_mask(v, A); oval = at(v, A)[lm.OVAL]; c = oval.mean(0)
        for it in range(5):
            n = glb.normals(v, f); cp, fi, bc = closest(d['v'], d['f'], v[u], 10); dn = (d['n'][d['f'][fi]] * bc[..., None]).sum(1); nu = np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; n = n / nu; k = (dn * n[u]).sum(1); dv = cp - v[u]; dist = np.linalg.norm(dv, axis=1)
            q = v[u] - c; rr = np.sqrt((q[:, 0] / .068) ** 2 + (q[:, 1] / .098) ** 2); face = np.clip((1.05 - rr) / .2, 0, 1) * (q[:, 2] > -.06)
            m = (k > .5) * np.clip((.012 - dist) / .006, 0, 1) * face * (1 - eye[u]); full = np.zeros_like(v); full[u] = (dv * n[u]).sum(1, keepdims=True) * n[u]; mm = np.zeros((len(v), 1)); mm[u, 0] = m; v = v + smooth(full * smooth(mm, L, 6, .6), L, 4, .5) * .75
    c = seat_eyes(v, A); v, r = fix_eyes(v, eye_centres(v0), c); d['A'] = A
    return v, d, A, c, r


def eye_mask(v, A):
    L = at(v, A); m = np.zeros(len(v))
    for ids in (lm.EYE_L, lm.EYE_R):
        c = L[ids].mean(0); m = np.maximum(m, np.clip((.021 - np.linalg.norm((v - c) * [1, 1.35, .8], axis=1)) / .005, 0, 1))
    c = L[lm.LIPS_IN].mean(0); q = (v - c) / [.030, .006, .03]; m = np.maximum(m, np.clip(1.6 - np.linalg.norm(q, axis=1), 0, 1)); m = np.where(v[:, 2] < c[2] - .035, 1, m) if False else m
    return m


def load_donor(path, crop=.75):
    g = glb.read(path)[0]; v = g['v']; s = .30 / (np.ptp(v[:, 1]) * crop); v = v * s; top = v[:, 1].max(); c = np.median(v[v[:, 1] > top - .15][:, 0]); return dict(v=v, f=g['f'], uv=g['uv'], base=g['base'], n=glb.smooth_normals(v, g['f']), box=(c, top - .14, .34))


# ---------------------------------------------------------------- photo camera + shape
def fit_photo(v0, img, f_equiv=24., mpz=.55, iters=5, post=None):
    """perspective-correct fit. returns v, camera(dict f,cx,cy,V 4x4 glTF->OpenCV), anchors, eye centres, landmarks"""
    H, W = img.shape[:2]; f = f_equiv / 36 * max(W, H); P, bs = lm.detect(img); A = anchors(v0); S0 = at(v0, A); v = v0; hm = np.clip(head_mask(), 0, 1)[:, None]
    rigid = np.array([i for i in USE if i not in lm.OVAL]); cx, cy = W / 2, H / 2
    def project(X, q):
        Y = Rotation.from_rotvec(q[:3]).as_matrix() @ X.T; Y = Y.T + q[3:6]; return np.stack([f * Y[:, 0] / Y[:, 2] + cx, f * Y[:, 1] / Y[:, 2] + cy], 1), Y
    q = np.r_[Rotation.from_euler('x', 180, degrees=True).as_rotvec(), 0, S0[:, 1].mean(), .45]; fixed = fixed_points(v0); Xc = S0.mean(0)
    scale = lambda z: z / f
    X = S0
    for it in range(iters):
        r = least_squares(lambda q: ((project(X[rigid], q)[0] - P[rigid, :2])).ravel(), q, loss='soft_l1', f_scale=3.); q = r.x; _, Y = project(X, q); z = Y[:, 2].copy()
        zm = P[:, 2] * z.mean() / f; zm = zm - np.median(zm[rigid]) + np.median(z[rigid])      # mediapipe relative depth in metres
        z = (1 - mpz) * _depth(v0, A, q, f)[:] + mpz * zm if it else z
        T = np.stack([(P[:, 0] - cx) * z / f, (P[:, 1] - cy) * z / f, z], 1); Rm = Rotation.from_rotvec(q[:3]).as_matrix(); X = (T - q[3:6]) @ Rm
        # keep the metric size of the base head: remove global scale drift
        s, R_, t_ = similarity(X[USE], S0[USE]); X = s * X @ R_.T + t_
    r = least_squares(lambda q: ((project(X[rigid], q)[0] - P[rigid, :2])).ravel(), q, loss='soft_l1', f_scale=3.); q = r.x
    v = rbf_warp(v0, S0[USE], X[USE], fixed, 5e-8); v = v0 + (v - v0) * hm; v = v if post is None else v + post; c = seat_eyes(v, A); v, rad = fix_eyes(v, None, c)      # post: small corrections the landmarks cannot see
    V = np.eye(4); V[:3, :3] = Rotation.from_rotvec(q[:3]).as_matrix(); V[:3, 3] = q[3:6]; cam = dict(f=f, cx=cx, cy=cy, V=V); e = project(at(v, A)[rigid], q)[0] - P[rigid, :2]
    print('photo fit: reprojection rms px', np.sqrt((e ** 2).sum(1).mean()).round(2), 'distance m', q[5].round(3), 'yaw/pitch/roll', Rotation.from_matrix(V[:3, :3] @ np.diag([1, -1, -1])).as_euler('yxz', degrees=True).round(1))
    return v, cam, A, c, rad, P, bs


def _depth(v0, A, q, f):
    X = at(v0, A); return (X @ Rotation.from_rotvec(q[:3]).as_matrix().T + q[3:6])[:, 2]


def project(cam, X):
    Y = X @ cam['V'][:3, :3].T + cam['V'][:3, 3]; return np.stack([cam['f'] * Y[..., 0] / Y[..., 2] + cam['cx'], cam['f'] * Y[..., 1] / Y[..., 2] + cam['cy']], -1), Y[..., 2]


# ---------------------------------------------------------------- texture baking
def texels(v, res=TEX):
    T = topo(); fi, bc = atlas(res); m = fi >= 0; F = T['f'][fi[m]]; B = bc[m][..., None]; n = glb.normals(v, T['f']); p = (v[F] * B).sum(1); nn = (n[F] * B).sum(1); return m, p, nn / np.linalg.norm(nn, axis=1, keepdims=True), F, B


def to_lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def to_srgb(c): c = np.clip(c, 0, None); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def lab(c):
    x = to_lin(c) @ np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]).T / [.9505, 1, 1.089]; g = np.where(x > .008856, np.cbrt(np.clip(x, 1e-9, None)), 7.787 * x + 16 / 116); return np.stack([116 * g[..., 1] - 16, 500 * (g[..., 0] - g[..., 1]), 200 * (g[..., 1] - g[..., 2])], -1)


def head_region():
    """texel mask of the main head island"""
    T = topo(); fi, _ = atlas(); r = np.zeros(fi.shape, bool); m = fi >= 0; r[m] = T['lab'][T['t'][fi[m], 0]] == T['info']['head_l']; return r


def bake_donor(v, d, neck_y=None, hairline=None, despot=True):
    """returns sRGB float atlas (skin everywhere) from a donor head"""
    m, p, n, F, B = texels(v); hm = head_mask(); w = (hm[F] * B[..., 0]).sum(1); sel = w > .5; img = np.zeros((TEX, TEX, 3)); wt = np.zeros((TEX, TEX))
    cp, fi, bc = closest(d['v'], d['f'], p[sel], 6); uv = (d['uv'][d['f'][fi]] * bc[..., None]).sum(1); th, tw = d['base'].shape[:2]
    c = sample(d['base'].astype(np.float32) / 255, (uv[:, 0] % 1) * tw, (uv[:, 1] % 1) * th); dn = (d['n'][d['f'][fi]] * bc[..., None]).sum(1); k = (dn * n[sel]).sum(1); dist = np.linalg.norm(cp - p[sel], axis=1)
    good = np.clip((k - .1) / .4, 0, 1) * np.clip((.022 - dist) / .008, 0, 1)
    good = np.maximum(good, .02 * (dist < .03))
    if neck_y is not None: good *= np.clip((p[sel][:, 1] - neck_y) / .01, 0, 1)
    ys, xs = np.where(m); ii = np.where(sel)[0]; img[ys[ii], xs[ii]] = c; wt[ys[ii], xs[ii]] = good; return img, wt


def region_maps(v, A):
    """soft per-texel masks (in atlas space) around facial features, from anchors"""
    m, p, n, F, B = texels(v); L = at(v, A); out = {}; full = lambda x: _put(m, x)
    def poly(ids, grow=1.0, soft=.003):
        q = L[ids]; c = q.mean(0); from matplotlib.path import Path
        return None
    e = np.zeros(len(p))
    for ids in (lm.EYE_L, lm.EYE_R):
        c = L[ids].mean(0); e = np.maximum(e, np.clip((1.25 - np.linalg.norm((p - c) / [.019, .0095, .02], axis=1)) / .3, 0, 1))
    b = np.zeros(len(p))
    for ids in (lm.BROW_L, lm.BROW_R):
        t = cKDTree(L[ids]); b = np.maximum(b, np.clip((.011 - t.query(p)[0]) / .004, 0, 1))
    c = L[lm.LIPS_OUT].mean(0); wl = np.ptp(L[lm.LIPS_OUT][:, 0]) / 2; hl = np.ptp(L[lm.LIPS_OUT][:, 1]) / 2; q = (p - c) / [wl, hl, .03]; lips = np.clip((1.12 - np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)) / .25, 0, 1) * (p[:, 2] > c[2] - .03)
    nose = L[[4, 5, 1]].mean(0); no = np.clip(1.2 - np.linalg.norm((p - nose) / [.018, .016, .022], axis=1), 0, 1)
    nost = np.zeros(len(p))
    for ids in ([98, 97, 99, 240], [327, 326, 328, 460]): nost = np.maximum(nost, np.clip((.0065 - np.linalg.norm((p - L[ids].mean(0)) * [1, 1, .5], axis=1)) / .002, 0, 1))
    return dict(m=m, p=p, n=n, L=L, eye=full(e), brow=full(b), lips=full(lips), nose=full(no), nostril=full(nost), F=F, B=B)


def _put(m, x):
    o = np.zeros(m.shape + x.shape[1:]); o[m] = x; return o


def blur(x, s): return ndi.gaussian_filter(x, (tuple(s) if isinstance(s, (tuple, list)) else (s, s)) + (0,) * (x.ndim - 2))


def mblur(img, w, s):
    """masked blur"""
    d = blur(w, s); return blur(img * w[..., None], s) / np.maximum(d, 1e-5)[..., None], d


def eye_open(R, shrink=.96):
    """texels that sit inside the eye opening (painted donor eyes) - must not leak onto the lids"""
    from matplotlib.path import Path
    o = np.zeros(len(R['p']), bool)
    for ids in (lm.EYE_L, lm.EYE_R):
        q = R['L'][ids]; c = q.mean(0); a = np.argsort(np.arctan2(q[:, 1] - c[1], q[:, 0] - c[0])); q = (q[a] - c) * shrink + c; near = np.linalg.norm(R['p'] - c, axis=1) < .03
        o[near] |= Path(q[:, :2]).contains_points(R['p'][near][:, :2])
    return _put(R['m'], o.astype(float))


def mouth_in(R):
    """inner lips / oral cavity texels"""
    T = topo(); q = R['L'][lm.LIPS_IN]; c = q.mean(0); hw = np.ptp(q[:, 0]) / 2; hh = max(np.ptp(q[:, 1]) / 2, .0008); d = (R['p'] - c) / [hw * 1.0, hh + .0006, 1]
    fi, _ = atlas(); isl = np.zeros(fi.shape, bool); m = fi >= 0; isl[m] = T['lab'][T['t'][fi[m], 0]] == T['info']['mouth_l']
    back = _put(R['m'], ((np.abs(d[:, 0]) < 1) & (np.abs(d[:, 1]) < 1) & (d[:, 2] > -.03)).astype(float)); return isl, back


def ear_mask(k=.04):
    """vertices of the ears themselves (the 'wing' target moves nothing else)"""
    m = np.zeros(len(mh.base()['v']))
    for s in 'lr': i, d = mh.target(f'ears/{s}-ear-wing-incr')[:2]; a = np.linalg.norm(d, axis=1); m[i[a >= k * a.max()]] = 1
    return m


def compose(img, wt, R, tone=None, front_only=True, keep_hair=None, rng=None):
    """clean a raw bake into an even, light-free skin albedo. low frequencies come from the well-lit front of the face,
    high frequencies from the bake. returns sRGB float atlas and tone"""
    m, hd = R['m'], head_region(); nz = _put(m, R['n'][:, 2]); w = wt * (1 - eye_open(R)); isl, mi = mouth_in(R); w = w * (1 - mi) * ~isl; w[~hd] = 0
    lin = to_lin(np.clip(img, 0, 1)); Lb = lab(np.clip(img, 0, 1)); L = R['L']; ck = L[[50, 280, 101, 330, 9, 151]]; pm = _put(m, R['p']); near = np.zeros(m.shape, bool)
    near[m] = cKDTree(ck).query(R['p'])[0] < .012; near &= w > .5
    t = np.median(lin[near], 0) if tone is None else to_lin(np.asarray(tone)); tl = lab(to_srgb(np.median(lin[near], 0)))
    feat = np.clip(R['brow'] * np.clip((nz - .45) / .25, 0, 1) + R['lips'] + R['eye'] + R['nostril'], 0, 1); c = L[lm.OVAL].mean(0); az = np.abs(pm[..., 0] - c[0])
    skin = np.exp(-(((Lb - tl) / [16, 9, 11]) ** 2).sum(-1) / 2); ws = w * skin * (1 - feat)
    if front_only: ws = ws * np.clip((nz - .45) / .25, 0, 1)
    lowsrc = pull_push(lin, np.clip(ws, 0, 1) * (ws > .05)); low = blur(lowsrc, 22.); low0, d0 = mblur(lin, np.clip(w * (1 - feat) * (1), 0, 1), 12.)
    ratio = lin / np.maximum(low0, 1e-3); ratio = np.where((d0 > .05)[..., None], ratio, 1); ratio = np.clip(ratio, .25, 1.7); hold = np.clip(w * np.clip((nz - .15) / .3, 0, 1), 0, 1)[..., None]
    flat = t + (low - low[near].mean(0)) * .55; flat = np.clip(flat, t * .55, t * 1.35)
    out = flat * (1 + (ratio - 1) * hold); fb = (blur(feat, 2.5) * np.clip(w, 0, 1))[..., None]; g = (t / np.median(lin[near], 0)); out = out * (1 - fb) + lin * g * fb
    er = blur(_put(m, (ear_mask()[R['F']] * R['B'][..., 0]).sum(1)), 5.) * np.clip(wt * 2, 0, 1); T = topo(); fi_, _ = atlas(); lb = np.full(m.shape, -1); lb[m] = T['lab'][T['t'][fi_[m], 0]]; ei = np.isin(lb, [T['lab'][i[0]] for i in T['info']['ears']])
    lum = lin.mean(-1, keepdims=True); et = np.median(lum[er > .8]) if (er > .8).any() else 1; ec = t * [1.02, .80, .76] * np.clip(lum / et, .35, 1.35); er = er[..., None]; out = out * (1 - er) + ec * er; w = np.maximum(w, er[..., 0] * .99)
    fill_ = pull_push(out, np.clip(w, 0, 1)); out = np.where((w > .3)[..., None], out, fill_ * .5 + flat * .5) if front_only else fill_
    return out, t, dict(near=near, w=w, skin=skin, mi=mi, isl=isl, nz=nz, hd=hd, feat=feat)


def even_tone(out, t, R, k=.8, hi=1.22, fore=False, temple=False):
    """pull the low-frequency colour of the head toward one skin tone and cap baked highlights (temples, neck and ears of the donor scans)"""
    feat = np.clip(R['lips'] + R['eye'] + R['nostril'] + R['brow'], 0, 1); ok = head_region() * (1 - feat); low, den = mblur(out, ok, 30.); low = np.maximum(low, 1e-3); g = (np.asarray(t) / low) ** k; g = np.clip(g, .6, 1.6)
    x = out * g; lum = x.mean(-1, keepdims=True); ref = (low * g).mean(-1, keepdims=True); x = x * np.minimum(1, hi * ref / np.maximum(lum, 1e-3))
    if fore:      # donor fringe baked into the forehead: lift the dark streaks above the brows
        pm = _put(R['m'], R['p']); y0 = R['L'][[105, 334]].mean(0)[1]; xe = R['L'][[105, 334]].mean(0)[0]; fz = blur(np.clip((pm[..., 1] - y0 - .012 + .030 * temple * np.clip((np.abs(pm[..., 0] - xe) - .055) / .010, 0, 1)) / .008, 0, 1) * R['m'], 3.)[..., None]; lum = x.mean(-1, keepdims=True); flat = np.asarray(t) * (1 + .5 * (lum / np.maximum(blur(lum, 5.), 1e-3) - 1).clip(-.08, .08)); x = x * (1 - fz) + flat * fz
    w = (head_region() * (1 - .85 * feat))[..., None]; return out * (1 - w) + x * w


def finalize(out, t, R, K, rng=None, lids=(.82, .52, .46)):
    """hands, chest, ears, mouth interior and lid rims; returns sRGB uint8 atlas"""
    rng = rng or np.random.default_rng(5); m = R['m']; var = sum(ndi.zoom(rng.standard_normal((s, s)), TEX / s, order=1)[:TEX, :TEX] * a for s, a in ((24, .4), (96, .45), (400, .3)))[..., None] * [.45, 1., 1.05]
    out = out * (1 + .035 * var); body = t * (1 + .06 * var) * [.98, .93, .92]; T = topo(); fi, bc = atlas(); lb = np.zeros(m.shape, int) - 1; lb[m] = T['lab'][T['t'][fi[m], 0]]
    hands = np.isin(lb, [T['lab'][i[0]] for i in T['info']['hands']]); ears = np.isin(lb, [T['lab'][i[0]] for i in T['info']['ears']]); torso = lb == T['lab'][T['info']['torso'][0]]
    # neck edge of the head island and chest share the same tone
    pm = _put(m, R['p']); y0 = R['L'][152][1] - .035; k = np.clip((y0 - pm[..., 1]) / .04, 0, 1)[..., None] * K['hd'][..., None]; out = out * (1 - k) + body * k
    out[hands | torso] = body[hands | torso]; er = np.clip(1.0 + .0 * pm[..., 2], 0, 2)[..., None]; ek = np.clip(K['w'] * 1.2, 0, 1)[..., None]; out[ears] = (out * ek + body * [1.04, .80, .78] * (1 - ek))[ears]
    # hands: redder knuckles / palms / finger tips from the MakeHuman joints
    if 'J' in R:
        d = np.full(m.shape, 1.); tips = R['tips']; d[m] = cKDTree(tips).query(R['p'])[0]; kk = (np.clip(1 - d / .016, 0, 1) * hands)[..., None]; out = out * (1 - kk * [.02, .22, .20])
        dn = np.full(m.shape, 1.); dn[m] = cKDTree(R['nails']).query(R['p'])[0]; kn = (np.clip((.0052 - dn) / .0012, 0, 1) * hands)[..., None]; out = out * (1 - kn) + np.minimum(t * [1.16, 1.02, 1.0], .85) * kn
    # ears on the main island
    earc = [R['L'][234] + [-.004, -.004, -.035], R['L'][454] + [.004, -.004, -.035]]
    mouth = np.array([.26, .055, .05]); out[K['isl']] = mouth * (1 + .15 * var[K['isl']]); mi = blur(K['mi'], 1.5)[..., None]; out = out * (1 - mi) + mouth * .8 * mi
    eo = blur(eye_open(R, 1.02), 1.0)[..., None]; out = out * (1 - eo) + (t * lids) * eo; img = fill(out, m); return np.clip(to_srgb(img), 0, 1)


def finish_maps(rgb, v, A, R, rng=None, pores=1., age=0.):
    """normal + roughness maps from the albedo detail and procedural pores"""
    rng = rng or np.random.default_rng(3); m = R['m']; hd = head_region(); L = lab(rgb)[..., 0]
    hp = blur(L, 1.2) - blur(L, 7.); hp = np.clip(hp, -6, 6) * (1 - .8 * R['brow']) * (1 - .6 * R['eye'])
    nz = rng.standard_normal((TEX, TEX)); cell = blur(nz, 1.6) - blur(nz, 3.4); cell /= cell.std(); pore = -np.clip(cell - .6, 0, 2.2); fine = blur(nz, .8); fine /= fine.std()
    h = hp * .10 + pore * .16 * pores * (.55 + .9 * np.clip(R['nose'], 0, 1)) + fine * .03; h = h * (1 - .7 * R['lips']) + R['lips'] * (blur(rng.standard_normal((TEX, TEX)), (1.2, 5)) * 1.2)
    h *= np.where(hd, 1., .8); gy, gx = np.gradient(h); k = 1.1; N = np.dstack([-gx * k, gy * k, np.ones_like(h)]); N /= np.linalg.norm(N, axis=2, keepdims=True)
    p = _put(m, R['p']); Lm = R['L']; c = Lm[[4, 9, 8, 10]].mean(0); tz = np.exp(-((p[..., 0] - c[0]) / .022) ** 2) * hd * (p[..., 2] > c[2] - .045)
    ro = .56 - .10 * tz - .08 * R['nose'] + .03 * cell * .5 + .05 * age - .02 * np.clip(-pore, 0, 1); ro = ro * (1 - R['lips']) + .40 * R['lips']; ro = ro * (1 - R['eye'] * .5) + .42 * R['eye'] * .5
    mr = np.dstack([np.full_like(ro, 1.), np.clip(ro, .25, .9), np.zeros_like(ro)]); return ((N * .5 + .5) * 255).round().astype(np.uint8), (mr * 255).round().astype(np.uint8)


def body_tone(img, wt, tone, R):
    """fill hands, chest, ears, neck with the skin tone + subtle variation; img sRGB"""
    rng = np.random.default_rng(5); n1 = sum(ndi.zoom(rng.standard_normal((s, s)), TEX / s, order=1)[:TEX, :TEX] * a for s, a in ((16, .5), (64, .5), (256, .35))); t = to_lin(np.asarray(tone)); base = np.ones((TEX, TEX, 3)) * t
    base = base * (1 + .045 * n1[..., None] * [.6, 1.1, 1.2]); return to_srgb(base)
def anchors_nose(v): return mh.target('nose/nose-point-up')[0]


def bake_photo(v, cam, img, P):
    """project the photo onto the head. returns sRGB atlas + weight (skin only, no hair/beard/background)"""
    m, p, n, F, B = texels(v); hm = head_mask(); sel = (hm[F] * B[..., 0]).sum(1) > .5; uv, z = project(cam, p); C = -cam['V'][:3, :3].T @ cam['V'][:3, 3]; d = C - p; d /= np.linalg.norm(d, axis=1, keepdims=True); k = (d * n).sum(1)
    im = img.astype(np.float32) / 255; c = sample(im, uv[:, 0], uv[:, 1])
    # self occlusion via a coarse depth map
    T = topo(); f = _front_faces(); q, qz = project(cam, v); x0, y0 = q[np.unique(f)].min(0) - 4; x1, y1 = q[np.unique(f)].max(0) + 4; s = 500 / max(x1 - x0, y1 - y0); xy = (q - [x0, y0]) * s; _, _, zb = raster(xy[f], 500, 500, qz[f]); u = ((uv - [x0, y0]) * s).astype(int).clip(0, 499); occ = z > zb[u[:, 1], u[:, 0]] + .004
    w = np.clip((k - .38) / .32, 0, 1) * ~occ * sel; w = np.maximum(w, np.clip((k + .1) / .2, 0, 1) * sel * (np.linalg.norm((p - v[anchors_nose(v)].mean(0)) / [.017, .011, .02], axis=1) < 1)); A = np.zeros((TEX, TEX, 3)); A[m] = c; Wt = np.zeros((TEX, TEX)); Wt[m] = w; return A, Wt
