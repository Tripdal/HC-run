"""Strand hair: hair, beard, brows, lashes grown from the skin as opaque tapered ribbons with vertex colours."""
import numpy as np
from scipy.spatial import cKDTree
import glb, mh, lm
from garment import closest, tri_sample

nrm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
sstep = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


STRIPS = 8   # atlas columns: 0..5 dense -> sparse hair cards, 6 wispy, 7 solid (single strands)


def card_texture(res=1024, seed=11, wavy=1.):
    """RGBA strand cards + tangent space normal map. rows: v=0 root, v=1 tip"""
    rng = np.random.default_rng(seed); W = res // STRIPS; A = np.zeros((res, res)); Lm = np.full((res, res), .8); Nx = np.zeros((res, res)); Z = np.full((res, res), -1.); y = np.arange(res); t = y / (res - 1); X = np.arange(W)[None] + .5
    for st in range(STRIPS):
        x0 = st * W
        if st == 7: A[:, x0:x0 + W] = 1; Nx[:, x0:x0 + W] = np.clip((X - W / 2) / (W / 2), -1, 1) * .6; Lm[:, x0:x0 + W] = .92; continue
        wiry = 3 <= st <= 5; n = [46, 42, 36, 30, 24, 16, 14][st]
        for h in range(n):
            c = (h + .5) / n * W * .92 + .04 * W + rng.normal(0, 2.5); conv = rng.normal(W / 2, W * .16); w0 = rng.uniform(.9, 1.7) if wiry else rng.uniform(1.1, 2.7); end = 1 - .5 * rng.random() ** 1.3 if st < 6 else rng.uniform(.45, 1.); beg = (.30 if wiry else .10) * rng.random() ** 1.5; ph, fq, am = rng.random() * 6.28, rng.uniform(2., 5.5) if wiry else rng.uniform(.6, 2.2), rng.uniform(1.5, 6.5) if wiry else rng.uniform(1, 5) * wavy; z = rng.random(); lu = rng.uniform(.5, 1.)
            cx = c + (conv - c) * t ** 2.2 * .45 + am * np.sin(fq * t * 6.28 + ph) * t; hw = w0 * np.clip((end - t) / .40, 0, 1) ** .55 * np.clip((t - beg) / .05, 0, 1) ** .5 * np.interp(t, [0, .06, 1], [.7, 1, .75]); d = (X - cx[:, None]) / np.maximum(hw[:, None], 1e-3); a = np.clip((1 - np.abs(d)) * hw[:, None] + .5, 0, 1) * (hw[:, None] > .25); sl = (slice(None), slice(x0, x0 + W)); m = (a > .5) & (z > Z[sl]); Z[sl][m] = z; A[sl] = np.maximum(A[sl], a); Lm[sl][m] = (np.broadcast_to(lu * (.55 + .45 * z) * (1 - .25 * np.abs(d)), a.shape))[m]; Nx[sl][m] = np.clip(d, -1, 1)[m] * .8
    from scipy import ndimage as ndi
    i = ndi.distance_transform_edt(Z < 0, return_distances=False, return_indices=True); Z7 = np.zeros_like(Z, bool); Z7[:, 7 * W:] = True; L2 = np.where((Z < 0) & ~Z7, Lm[tuple(i)], Lm); N2 = np.where((Z < 0) & ~Z7, Nx[tuple(i)], Nx)
    rgba = np.dstack([np.clip(L2, 0, 1) ** (1 / 1.6)] * 3 + [A]); N = np.dstack([N2, np.zeros_like(N2), np.sqrt(np.clip(1 - N2 ** 2, .05, 1))]); return (rgba * 255).round().astype(np.uint8), ((N * .5 + .5) * 255).round().astype(np.uint8)


class Surface:
    """collision surface: oriented points"""
    def __init__(s, meshes, n=60000):
        rng = np.random.default_rng(0); P, N = [], []; A = [np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() for v, f in meshes]
        for (v, f), a in zip(meshes, A):
            k = int(n * a / sum(A)) + 100; fn = nrm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])); ar = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1); i = rng.choice(len(f), k, p=ar / ar.sum()); r = rng.random((k, 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]
            P.append(v[f[i, 0]] + r[:, :1] * (v[f[i, 1]] - v[f[i, 0]]) + r[:, 1:] * (v[f[i, 2]] - v[f[i, 0]])); vn = glb.normals(v, f); N.append(nrm(vn[f[i, 0]] * (1 - r.sum(1, keepdims=True)) + vn[f[i, 1]] * r[:, :1] + vn[f[i, 2]] * r[:, 1:]))
        s.P, s.N = np.vstack(P), np.vstack(N); s.t = cKDTree(s.P)
    def query(s, p, k=4):
        d, i = s.t.query(p, k=k); n = nrm(s.N[i].mean(1)); q = s.P[i].mean(1); return ((p - q) * n).sum(1), n, d[:, 0]


def roots(v, f, weight, n, rng):
    """sample n roots with density weight per vertex. returns pos, normal, face, bary"""
    w = weight[f].mean(1); a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) * w; i = rng.choice(len(f), n, p=a / a.sum()); r = rng.random((n, 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]; b = np.c_[1 - r.sum(1), r]
    vn = glb.normals(v, f); return (v[f[i]] * b[..., None]).sum(1), nrm((vn[f[i]] * b[..., None]).sum(1)), i, b


def grow(p, n, surf, length, dirfn, rng, K=8, lift=.5, gravity=.3, stiff=.55, curl=.0, curl_f=2.2, clear=.001, layer=None, clump=0., nclump=200, clump_pow=1.4, wild=.0, push=1.0, hug=None):
    """returns points (N,K,3), outward normals (N,K,3)"""
    N = len(p); length = np.broadcast_to(length, N).astype(float); ds = (length / (K - 1))[:, None]; layer = np.zeros(N) if layer is None else layer; lift = np.broadcast_to(lift, N)[:, None]; gravity = np.broadcast_to(gravity, N)[:, None]
    P = np.zeros((N, K, 3)); O = np.zeros((N, K, 3)); P[:, 0] = p - n * .0008; O[:, 0] = n; d = nrm(n * lift + dirfn(p, n, 0.)); wn = rng.standard_normal((N, 3)) * wild
    for k in range(1, K):
        t = k / (K - 1); q = P[:, k - 1] + d * ds; need = clear + layer * min(1, t * 3)
        for _ in range(2):
            sd, sn, dist = surf.query(q); m = (sd < need) & (dist < .05); q[m] += (sn[m] * (need[m] - sd[m])[:, None] if np.ndim(need) else sn[m] * (need - sd[m])[:, None]) * push
        if hug is not None:      # pull strands that stand off back to their layer
            sd, sn, dist = surf.query(q); hk = hug(q) * (sd > need) * (dist < .09); q = q - sn * ((sd - need) * hk)[:, None]
        d2 = nrm(q - P[:, k - 1]); P[:, k] = P[:, k - 1] + d2 * ds; O[:, k] = sn; g = dirfn(q, sn, t); d = nrm(d2 * stiff + (1 - stiff) * nrm(g + wn) + gravity * np.array([0, -1, 0]) * (1 - stiff) * 1.5)
    if clump > 0:
        gi = rng.choice(N, min(nclump, N), replace=False); _, j = cKDTree(P[gi][:, 0]).query(P[:, 0]); g = P[gi[j]]; T = np.linspace(0, 1, K)[None, :, None]; cs = (clump * (.6 + .8 * rng.random(N)))[:, None, None].clip(0, .95)
        P = P + (g - P) * cs * T ** clump_pow; 
    if np.any(curl):
        T = np.linspace(0, 1, K)[None, :]; ph = rng.random(N)[:, None] * 6.28; fr = curl_f * (.7 + .6 * rng.random(N))[:, None]; tg = nrm(np.gradient(P, axis=1)); a = nrm(np.cross(tg, O + 1e-6)); b = np.cross(tg, a); c = np.broadcast_to(curl, N)[:, None] * (.5 + rng.random(N))[:, None] * T ** .8
        P = P + a * (np.sin(fr * T * 6.28 + ph) - np.sin(ph))[..., None] * c[..., None] + b * (np.cos(fr * T * 6.28 + ph) - np.cos(ph))[..., None] * c[..., None]
    return P, O


def ribbons(P, O, width, colr, colt, rng, taper=.12, root_dark=.45, nflat=.55, twist=0., wroot=.7, card=None):
    """camera independent ribbons facing outward. colours are linear rgb per strand (root, tip)"""
    N, K, _ = P.shape
    if card is not None: taper = max(taper, .75); wroot = max(wroot, .85)
    T = nrm(np.gradient(P, axis=1)); S = nrm(np.cross(T, O)); 
    if twist: a = (rng.standard_normal(N) * twist)[:, None, None]; S = nrm(S * np.cos(a) + np.cross(T, S) * np.sin(a))
    t = np.linspace(0, 1, K); prof = np.interp(t, [0, .15, .55, 1], [wroot, 1, .85, taper]); w = np.broadcast_to(width, N)[:, None, None] * prof[None, :, None] / 2; F = np.cross(S, T); F = F * np.sign((F * O).sum(-1, keepdims=True) + 1e-9)
    V = np.stack([P - S * w, P + S * w], 2); nn = nrm(F * (1 - nflat) + O * nflat); e = .55 if card is None else .25; Nn = np.stack([nrm(nn - S * e), nrm(nn + S * e)], 2); sc = np.full(N, 7) if card is None else rng.choice(card, N); fl = rng.random(N) < .5; u0 = (sc + np.where(card is None, .3, np.where(fl, .02, .98))) / STRIPS; u1 = (sc + np.where(card is None, .7, np.where(fl, .98, .02))) / STRIPS; UV = np.stack([np.stack([np.tile(u0[:, None], (1, K)), np.tile(u1[:, None], (1, K))], 2), np.tile(np.linspace(.002, .998, K)[None, :, None], (N, 1, 2))], -1).reshape(-1, 2)
    c = colr[:, None] * (1 - t[None, :, None]) + colt[:, None] * t[None, :, None]; c = c * (root_dark + (1 - root_dark) * sstep(t, 0, .45))[None, :, None]; C = np.repeat(c[:, :, None], 2, 2)
    b = np.arange(N)[:, None] * K * 2 + np.arange(K - 1)[None] * 2; FF = np.stack([np.stack([b, b + 1, b + 3], -1), np.stack([b, b + 3, b + 2], -1)], 2).reshape(-1, 3)
    return V.reshape(-1, 3), FF, Nn.reshape(-1, 3), C.reshape(-1, 3), np.repeat(np.arange(N), K * 2), np.tile(np.repeat(t, 2), N), UV


def follow(morphs, v, f, face, bary, sid, damp=1.):
    """morph deltas for strand vertices = skin delta at the root"""
    out = {}
    for k, d in morphs.items():
        r = (d[f[face]] * bary[..., None]).sum(1)
        if np.abs(r).max() > 6e-4: out[k] = r[sid] * damp
    return out


class Head:
    """head-space frame + analytic hairline / beard regions built from landmarks"""
    def __init__(s, v, f, L, J):
        s.v, s.f, s.L, s.J = v, f, L, J; s.eye = (L[lm.EYE_L].mean(0) + L[lm.EYE_R].mean(0)) / 2; s.cx = s.eye[0]; u = np.unique(f); z = v[u][:, 2]; top = v[u][:, 1].max(); s.top = top
        s.c = np.array([s.cx, s.eye[1] + .025, s.eye[2] - .085]); from head import ear_mask; m = ear_mask(); e = np.where((m > 0) & (v[:, 0] > s.cx))[0]; s.ear = (v[e].min(0) + v[e].max(0)) / 2; s.ear[0] = abs(s.ear[0] - s.cx); s.brow = L[[105, 334]].mean(0)[1]; s.nose = L[2]; s.lip = L[lm.LIPS_IN].mean(0); s.chin = L[152]
        s.earm = m.copy(); s.earm[np.unique(f[(m[f] > 0).any(1)])] = 1.      # nothing grows on the ear or in the crease behind it
    def polar(s, p):
        q = p - s.c; return np.degrees(np.arctan2(q[:, 0], q[:, 2])), np.degrees(np.arctan2(q[:, 1], np.hypot(q[:, 0], q[:, 2])))
    def scalp(s, front=.056, temple=.0, side=0., nape=-.055, soft=.004, recess=0., p=None):
        """density 0..1; front: hairline height above brows (m), side: sideburn end relative to ear centre, nape: relative to ear centre"""
        p = s.v if p is None else p; az, _ = s.polar(p); a = np.abs(az); yf = s.brow + front; ys = s.ear[1] + side; yn = s.ear[1] + nape
        # anchor the line to the real ear: sideburn in front of it, over the top, down behind it to the nape
        ex, ez = s.ear[0], s.ear[2] - s.c[2]; af, ab = np.degrees(np.arctan2(ex, ez + .020)), np.degrees(np.arctan2(ex - .012, ez - .022))
        line = np.interp(a, [0, 18, 34, 46, 56, af - 14, af - 5, af + 5, ab, ab + 12, ab + 30, 180], [yf, yf - .001 + recess, yf - .008 + recess * 1.2 - temple * .5, yf - .026 - temple, s.brow + .012 - temple, s.ear[1] + .030, ys + .008, s.ear[1] + .030, s.ear[1] + .012, s.ear[1] - .022, yn + .006, yn])
        d = sstep(p[:, 1] - line, -soft, soft) * (1 - s.earm if p is s.v else 1.); ear = np.linalg.norm((np.c_[np.abs(p[:, 0] - s.cx), p[:, 1:]] - s.ear) / [.03, .029, .017], axis=1); return d * (ear > 1.0)


def mix(cols, w, n, rng, var=.18):
    """pick strand colours from a palette (sRGB) with weights"""
    from head import to_lin
    c = to_lin(np.array(cols, float) / 255.); i = rng.choice(len(c), n, p=np.array(w) / np.sum(w)); return c[i] * np.exp(rng.normal(0, var, (n, 1))) * (1 + rng.normal(0, .03, (n, 3)))


def brows(H, morphs, rng, color, dens, n=230, width=.00029, length=.0090, up=1., dy=0., card=None):
    """hair strokes placed where the skin texture shows brow hair. dens: (points, weights)"""
    L = H.L; parts = []; pts, wt = dens
    for lo, hi, sg in (([285, 295, 282, 283, 276], [336, 296, 334, 293, 300], 1), ([55, 65, 52, 53, 46], [107, 66, 105, 63, 70], -1)):
        mid = (L[lo] + L[hi]) / 2 + [0, dy, 0]; fine = np.stack([np.interp(np.linspace(0, 1, 60), np.linspace(0, 1, 5), mid[:, k]) for k in range(3)], 1); m = (np.sign(pts[:, 0] - H.cx) == sg) & (cKDTree(fine).query(pts)[0] < .0068); ww = wt * np.exp(-(cKDTree(fine).query(pts)[0] / .0040) ** 2); 
        if m.sum() < 50: continue
        p = pts[m][rng.choice(m.sum(), n, p=ww[m] / ww[m].sum())] + rng.normal(0, .0002, (n, 3)); s = np.abs(p[:, 0] - mid[0, 0]); t = np.clip((p[:, 0] - mid[0, 0]) / (mid[-1, 0] - mid[0, 0]), 0, 1); c0 = np.stack([np.interp(t, np.linspace(0, 1, 5), mid[:, k]) for k in range(3)], 1); h = np.clip((p[:, 1] - c0[:, 1]) / .006, -1, 1); k = t * 4; i = np.minimum(k.astype(int), 3); tan = nrm(np.diff(mid, axis=0))[i]
        q, fi, bc = closest(H.v, H.f, p, 10); vn = glb.normals(H.v, H.f); nn = nrm((vn[H.f[fi]] * bc[..., None]).sum(1)); upd = (np.interp(t, [0, .2, .55, 1], [1.2, .6, .18, .0]) - h * .45) * up; d0 = nrm(tan + np.array([0, 1, 0]) * upd[:, None] + rng.normal(0, .06, (n, 3)))
        P, O = grow(q, nn, H.skin, length * np.interp(t, [0, .3, 1], [.85, 1, .7]) * (.6 + .6 * rng.random(n)), lambda pp, m_, tt: nrm(d0 - (d0 * m_).sum(1, keepdims=True) * m_), rng, K=4, lift=.30, gravity=0, stiff=.5, clear=.0003); c = color(n); r = ribbons(P, O, width * (.7 + .6 * rng.random(n)), c, c * 1.2, rng, root_dark=.85, taper=.1, card=card); parts.append((r, follow(morphs, H.v, H.f, fi, bc, r[4])))
    return join(parts)


def lashes(H, morphs, rng, color=(.012, .008, .006), n=64, length=.0085, width=.00034, lower=.5, low_n=2):
    L = H.L; parts = []
    for ids, sd, bk in (([362, 398, 384, 385, 386, 387, 388, 466, 263], 1, 'eyeBlinkLeft'), ([133, 173, 157, 158, 159, 160, 161, 246, 33], -1, 'eyeBlinkRight'), ([362, 382, 381, 380, 374, 373, 390, 249, 263], 1, None), ([133, 155, 154, 153, 145, 144, 163, 7, 33], -1, None)):
        up = bk is not None; m = n if up else n // low_n; q = L[ids]; t = np.linspace(.06, .97, m) + rng.normal(0, .004, m); k = np.clip(t, 0, .999) * (len(ids) - 1); i = k.astype(int); fr = (k - i)[:, None]; p = q[i] * (1 - fr) + q[i + 1] * fr
        s, fi, bc = closest(H.v, H.f, p, 10); o = np.array([0, 0, 1.]); fan = (t - .45) * 1.1 * sd; ln = length * (1 if up else lower) * np.interp(t, [0, .3, .75, 1], [.55, .85, 1.1, .85]) * (.8 + .4 * rng.random(m)); sg = 1 if up else -1
        T = np.linspace(0, 1, 5); a = np.radians(np.interp(T, [0, 1], [-18, 58] if up else [25, 40])) * (1 if up else -1)
        step = np.stack([np.tile(np.sin(fan)[:, None], (1, 5)), np.tile(np.sin(a), (m, 1)), np.cos(a) * np.cos(fan)[:, None]], -1); P = s[:, None] + np.cumsum(step * (ln / 4)[:, None, None], 1) - step[:, :1] * (ln / 4)[:, None, None] + [0, 0, -.0002]; O = np.tile(np.array([0, sg, .4])[None, None], (m, 5, 1)); c = np.tile(np.array(color), (m, 1))
        r = ribbons(P, nrm(O), width, c, c, rng, root_dark=1, taper=.1, wroot=1); mo = follow(morphs, H.v, H.f, fi, bc, r[4])
        if up and bk in mo:       # closing lid turns the lashes downwards
            rel = r[0] - s[r[4]]; mo[bk] = mo[bk] + rel @ mh.rot((1, 0, 0), 62).T - rel
        parts.append((r, mo))
    return join(parts)


def join(parts):
    V, F, N, C, S, T, U = [], [], [], [], [], [], []; o = so = 0; M = {}; tot = sum(len(p[0][0]) for p in parts)
    for (v, f, n, c, s, t, uv), m in parts:
        U.append(uv)
        V.append(v); F.append(f + o); N.append(n); C.append(c); S.append(s + so); T.append(t)
        for k, d in m.items(): M.setdefault(k, np.zeros((tot, 3)))[o:o + len(v)] = d
        o += len(v); so += s.max() + 1
    return dict(v=np.vstack(V), f=np.vstack(F), n=np.vstack(N), c=np.vstack(C), s=np.concatenate(S), t=np.concatenate(T), m=M, uv=np.vstack(U))


def thin(g, K=5, keep=1., widen=1., seed=1):
    """resample strands to K rows, keep a random share of them and widen the rest (budget and LOD control)"""
    rng = np.random.default_rng(seed); cnt = np.bincount(g['s']); st = np.r_[0, np.cumsum(cnt)[:-1]]; sel, F, o = [], [], 0; ids = np.where(rng.random(len(cnt)) < keep)[0]; mids = []
    for i in ids:
        n = cnt[i] // 2; k = min(K, n); r = np.round(np.linspace(0, n - 1, k)).astype(int); q = st[i] + np.stack([r * 2, r * 2 + 1], 1).ravel(); sel.append(q); b = o + np.arange(k - 1) * 2; F += [np.stack([b, b + 1, b + 3], 1), np.stack([b, b + 3, b + 2], 1)]; o += 2 * k
    q = np.concatenate(sel); v = g['v'][q].reshape(-1, 2, 3); m = v.mean(1, keepdims=True); v = (m + (v - m) * widen).reshape(-1, 3)
    snap = lambda x, e: np.round(x / e) * e; nq = nrm(snap(g['n'][q], 1 / 14))
    return dict(g, **({'tan': nrm(snap(g['tan'][q], 1 / 14)), 'a': g['a'][q]} if 'tan' in g else {}), v=v, f=np.vstack(F), n=nq, c=snap(g['c'][q], 1 / 300), uv=g['uv'][q], s=g['s'][q], t=g['t'][q], m={k: snap(d[q], 2.5e-4) for k, d in g['m'].items()})
