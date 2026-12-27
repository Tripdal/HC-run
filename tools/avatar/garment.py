"""Fit CC0 garment meshes onto the rigged MakeHuman body, transfer skin weights and un-pose them to the common rest pose."""
import numpy as np
from scipy.optimize import minimize
from scipy.spatial import cKDTree
import scipy.sparse as sp
import scipy.sparse.csgraph
import glb, mh

LIMB = {'arm': ('Arm', 'ForeArm', 'Hand', 'Fingers', 'Fingers2', 'Thumb')}


def bidx(*names):
    return [mh.BI[s + n] for s in ('Left', 'Right') for n in names]


def lap(n, f):
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1
    d = np.asarray(A.sum(1)).ravel(); return sp.diags(1 / np.maximum(d, 1)) @ A


def smooth(x, L, it=10, k=.5):
    for _ in range(it): x = x + k * (L @ x - x)
    return x


def arm_pose(ab, fw, el, ey=0.):
    """ab: abduction change (deg, + raises), fw: forward swing, el: elbow bend forward change, ey: elbow yaw"""
    R = {}
    for s, k in (('Left', 1), ('Right', -1)):
        R[s + 'Arm'] = mh.rot((0, 0, 1), k * ab) @ mh.rot((1, 0, 0), -fw)
        R[s + 'ForeArm'] = mh.rot((0, 0, 1), k * ey) @ mh.rot((1, 0, 0), -el)
    return R


def leg_pose(ab, bow=0.):
    R = {}
    for s, k in (('Left', 1), ('Right', -1)):
        R[s + 'UpLeg'] = mh.rot((0, 0, 1), k * ab); R[s + 'Leg'] = mh.rot((0, 0, 1), k * bow)
        R[s + 'Foot'] = mh.rot((0, 0, 1), -k * (ab + bow))
    return R


def tri_sample(v, f, n, rng):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; ar = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    i = rng.choice(len(f), n, p=ar / ar.sum()); r = rng.random((n, 2)); m = r.sum(1) > 1; r[m] = 1 - r[m]
    return a[i] + r[:, :1] * (b - a)[i] + r[:, 1:] * (c - a)[i]


def closest(v, f, p, k=12):
    """closest point on triangle mesh. returns point, face index, barycentric"""
    c = v[f].mean(1); t = cKDTree(c); _, cand = t.query(p, k=min(k, len(f)))
    best = np.full(len(p), np.inf); bi = np.zeros(len(p), int); bb = np.zeros((len(p), 3)); bp = np.zeros((len(p), 3))
    for q in range(cand.shape[1]):
        i = cand[:, q]; a, b_, c_ = v[f[i, 0]], v[f[i, 1]], v[f[i, 2]]
        w = bary_closest(p, a, b_, c_); pt = w[:, :1] * a + w[:, 1:2] * b_ + w[:, 2:] * c_
        d = np.linalg.norm(pt - p, axis=1); m = d < best; best[m] = d[m]; bi[m] = i[m]; bb[m] = w[m]; bp[m] = pt[m]
    return bp, bi, bb


def bary_closest(p, a, b, c):
    ab, ac, ap = b - a, c - a, p - a
    d1 = (ab * ap).sum(1); d2 = (ac * ap).sum(1); d00 = (ab * ab).sum(1); d01 = (ab * ac).sum(1); d11 = (ac * ac).sum(1)
    den = np.maximum(d00 * d11 - d01 * d01, 1e-18); v = (d11 * d1 - d01 * d2) / den; w = (d00 * d2 - d01 * d1) / den
    W = np.stack([1 - v - w, v, w], 1); bad = (W < 0).any(1)
    if bad.any():
        A, B, C, P = a[bad], b[bad], c[bad], p[bad]; best = np.full(bad.sum(), np.inf); R = np.zeros((bad.sum(), 3))
        for (x, y, ix, iy) in ((A, B, 0, 1), (B, C, 1, 2), (C, A, 2, 0)):
            t = np.clip(((P - x) * (y - x)).sum(1) / np.maximum(((y - x) ** 2).sum(1), 1e-18), 0, 1); q = x + t[:, None] * (y - x)
            d = np.linalg.norm(P - q, axis=1); m = d < best; best[m] = d[m]; r = np.zeros((m.sum(), 3)); r[:, ix] = 1 - t[m]; r[:, iy] = t[m]; R[m] = r
        W[bad] = R
    return W


def spread(Wg, ok, P, n, L):
    """keep the weights of trusted vertices, fill the others harmonically over the cloth (inner and outer layer are linked)"""
    from scipy.sparse.linalg import splu
    N = len(P); d, j = cKDTree(P).query(P, k=16, distance_upper_bound=.014); i = np.repeat(np.arange(N), 16); j = j.ravel(); m = j < N; i, j = i[m], j[m]; m = (n[i] * n[j]).sum(1) < -.3; X = sp.coo_matrix((np.full(m.sum(), .5), (i[m], j[m])), (N, N)).tocsr(); A = L + X + X.T; D = sp.diags(np.asarray(A.sum(1)).ravel() + 1e-4); M = (D - A).tocsc()
    u, k = np.where(~ok)[0], np.where(ok)[0]
    if not len(u) or not len(k): return Wg
    out = Wg.copy(); out[u] = splu(M[u][:, u].tocsc()).solve(-(M[u][:, k] @ Wg[k]) + 1e-4 * Wg[u]); out = np.clip(out, 0, None); return out / out.sum(1, keepdims=True)


def fit(g, body, kind, gap=.008, x0=None, verbose=False, inflate=(1, 1, 1), limb_scale=True):
    """g: dict(v,f) garment; body: dict(v,f,W,J). kind: 'top'|'bottom'. returns rest-pose garment verts + weights"""
    rng = np.random.default_rng(0); W, J, bv, bf = body['W'], body['J'], body['v'], body['f']
    dom = W.argmax(1); arms = np.isin(dom, bidx('Arm', 'ForeArm')); hand = np.isin(dom, bidx('Hand', 'Fingers', 'Fingers2', 'Thumb'))
    legs = np.isin(dom, bidx('UpLeg', 'Leg')); feet = np.isin(dom, bidx('Foot')); head = np.isin(dom, [mh.BI[x] for x in ('Neck', 'Head', 'LeftEye', 'RightEye')])
    gv = g['v'].copy(); lo, hi = gv.min(0), gv.max(0); gv -= [(lo[0] + hi[0]) / 2, 0, 0]
    gs = tri_sample(gv, g['f'], 1800, rng)
    used = np.unique(bf)
    if kind == 'top':
        reg = used[(~hand & ~head & ~legs & ~feet)[used]]; ytop = J[mh.BI['Neck'], 1] + .035
        s0 = (J[mh.BI['Neck'], 1] - J[mh.BI['LeftUpLeg'], 1] + .17) / (hi[1] - lo[1])
        x = np.array(x0 or [s0, ytop - hi[1] * s0, .0, -20, 0, -25, 0, 1.]); mk = lambda q: arm_pose(q[3], q[4], q[5], q[6])
    else:
        reg = used[(legs)[used] & (bv[used, 1] > J[mh.BI['LeftFoot'], 1] + .02)]
        s0 = (J[mh.BI['Hips'], 1] + .06 - J[mh.BI['LeftFoot'], 1]) / (hi[1] - lo[1]); ytop = J[mh.BI['Hips'], 1] + .07
        x = np.array(x0 or [s0, ytop - hi[1] * s0, 0, 2, 0, 0, 0, 1.]); mk = lambda q: leg_pose(q[3], q[4])
    rs = rng.choice(reg, min(900, len(reg)), replace=False); allb = used
    def place(q): return np.array([q[0], q[0], q[0] * q[7]]) * gs + [0, q[1], q[2]]
    def cost(q):
        P = place(q); B = mh.skin(bv[allb], W[allb], mh.pose_mats(J, mk(q))); Br = mh.skin(bv[rs], W[rs], mh.pose_mats(J, mk(q)))
        d1 = cKDTree(B).query(P)[0]; d2 = cKDTree(P).query(Br)[0]
        return np.minimum(np.abs(d1 - .015), .15).mean() + np.minimum(d2, .15).mean() * 1.2 + 1e-5 * abs(q[4]) + .02 * max(0, abs(q[7] - 1) - .15)
    step = np.array([.04 * x[0], .03, .02, 12, 6, 12, 8, .08])
    best = None
    for r in range(3):
        S = np.vstack([x] + [x + np.eye(8)[i] * step[i] * (1 if r % 2 == 0 else -1) for i in range(8)])
        o = minimize(cost, x, method='Nelder-Mead', options=dict(initial_simplex=S, maxiter=260, xatol=1e-3, fatol=1e-5)); x = o.x; step *= .6
    if verbose: print(kind, 'cost', round(o.fun, 4), 'x', x.round(3))
    S = mh.pose_mats(J, mk(x)); B = mh.skin(bv, W, S); P = np.array([x[0], x[0], x[0] * x[7]]) * gv * np.array(inflate) + [0, x[1], x[2]]
    keep, inv = glb.weld(P); wf = inv[g['f']]; Pw = P[keep]; L = lap(len(Pw), wf)
    cand = bf[~(head[bf].all(1))] if kind == 'top' else bf
    bn = glb.normals(B, bf)
    # layering of the scan (inner lining < shirt < lapel) must survive the push below
    vn = glb.normals(Pw, wf); vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9; cp, fi, bc = closest(B, cand, Pw); n = (bn[cand[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; outw = (vn * n).sum(1) > .2; oi = np.where(outw)[0]; lay = np.zeros(len(Pw))
    t = cKDTree(Pw[oi]); d, j = t.query(Pw[oi], k=48, distance_upper_bound=.035); ok_ = j < len(oi); j = np.where(ok_, j, 0); q = Pw[oi][:, None] - Pw[oi][j]; dp = (q * vn[oi][:, None]).sum(-1); lt = np.linalg.norm(q - dp[..., None] * vn[oi][:, None], axis=-1); lay[oi] = ((dp > .0025) & (lt < .010) & ((vn[oi][:, None] * vn[oi][j]).sum(-1) > .5) & ok_).any(1); lay = smooth(lay, L, 8, .6); gap = np.where(outw, gap + .008 * np.clip(lay * 1.4, 0, 1), gap * .45)
    for it in range(6):       # push garment outside the body, smoothly
        cp, fi, bc = closest(B, cand, Pw); n = (bn[cand[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True)
        sd = ((Pw - cp) * n).sum(1); dist = np.linalg.norm(Pw - cp, axis=1); need = np.where((sd < gap) & (dist < .09), gap - sd, 0)
        if need.max() < 1e-4: break
        disp = smooth(need[:, None] * n, L, 4); Pw = Pw + np.where(need[:, None] > 0, .5 * need[:, None] * n + .5 * disp, disp)
    cp, fi, bc = closest(B, cand, Pw); Wg = (W[cand[fi]] * bc[..., None]).sum(1)
    gn = glb.normals(Pw, wf); bnn = (bn[cand[fi]] * bc[..., None]).sum(1); bnn /= np.linalg.norm(bnn, axis=1, keepdims=True); gn /= np.linalg.norm(gn, axis=1, keepdims=True) + 1e-9; ok = (np.linalg.norm(Pw - cp, axis=1) < .05) & ((gn * bnn).sum(1) > .65)
    if verbose: print(kind, 'trusted weights', round(ok.mean(), 2))
    Wg = spread(Wg, ok, Pw, gn, L)
    if kind == 'top':      # patches bound to the wrong limb tear off when the arms go up: find them and refill from around
        up = mh.pose_mats(J, {'LeftArm': mh.rot((0, 0, 1), 60), 'RightArm': mh.rot((0, 0, 1), -60)}); E_ = np.unique(np.sort(np.concatenate([wf[:, [0, 1]], wf[:, [1, 2]], wf[:, [2, 0]]]), 1), axis=0); E_ = E_[E_[:, 0] != E_[:, 1]]; el = lambda p: np.linalg.norm(p[E_[:, 0]] - p[E_[:, 1]], axis=1); e0 = np.maximum(el(Pw), 2e-3); N_ = len(Pw)
        for _ in range(5):
            Q = Wg + 1e-9; Q = smooth(Q, L, 6, .6); Q /= Q.sum(1, keepdims=True); r_ = mh.unskin(Pw, Q, S); q_ = np.maximum(el(r_), el(mh.skin(r_, Q, up))) / e0; bad = q_ > 1.6
            if not bad.any(): break
            g_ = E_[~bad]; nc, lb = sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(g_)), (g_[:, 0], g_[:, 1])), (N_, N_)), False); cnt = np.bincount(lb); un = cnt[lb] < .06 * N_; un[E_[bad].ravel()] = True
            for _ in range(2): un = un | (np.asarray(L @ un.astype(float)) > 0)
            ok = ok & ~un; Wg = spread(Wg, ok, Pw, gn, L)
    if kind == 'top': Wg[:, bidx('Hand', 'Fingers', 'Fingers2', 'Thumb')] *= .3
    if kind == 'bottom': Wg[:, bidx('Foot')] *= .0
    Wg = smooth(Wg + 1e-9, L, 14, .6); Wg /= Wg.sum(1, keepdims=True)
    rest = mh.unskin(Pw, Wg, S)
    return dict(v=rest[inv], f=g['f'], uv=g['uv'], W=Wg[inv], base=g['base'], nrm=g['nrm'], mr=g['mr'], x=x, posed=Pw[inv])


def hide(body_v, faces, garments, W, rings=3):
    """mask of body faces that are under garments (closest garment point is outside the face, near)"""
    n = glb.normals(body_v, faces); c = body_v[faces].mean(1); nn = n[faces].mean(1); cov = np.zeros(len(faces), bool)
    for g in garments:
        k, inv = glb.weld(g['v']); gv = g['v'][k]; cp, _, _ = closest(gv, inv[g['f']], c, 8); d = cp - c; dist = np.linalg.norm(d, axis=1)
        cov |= (dist < .10) & ((d * nn).sum(1) > .55 * dist)
    for _ in range(rings):   # keep a margin of skin inside every opening
        vis = np.zeros(len(body_v), bool); vis[faces[~cov]] = True; cov &= ~vis[faces].any(1)
    return cov


def shoes(shoe, body, pair=False, extra=1.08):
    """place a shoe (heel -> toe along its longest horizontal axis) over each foot"""
    J, W, bv = body['J'], body['W'], body['v']; out = []
    v = shoe['v'].copy(); f = shoe['f']
    if pair:
        c = v[f].mean(1); m = c[:, 0] > 0; f = f[m]
    u, inv = np.unique(f, return_inverse=True); v = v[u]; f = inv.reshape(-1, 3); uv = shoe['uv'][u]
    if np.ptp(v[:, 0]) > np.ptp(v[:, 2]): v = v @ mh.rot((0, 1, 0), 90).T
    v -= [(v[:, 0].min() + v[:, 0].max()) / 2, v[:, 1].min(), 0]
    # toe end is the low end
    z0, z1 = v[:, 2].min(), v[:, 2].max(); h = lambda a: v[a, 1].max(); L = z1 - z0
    if h(v[:, 2] > z1 - .25 * L) > h(v[:, 2] < z0 + .25 * L): v = v @ mh.rot((0, 1, 0), 180).T
    for s, k in (('Left', 1), ('Right', -1)):
        i = np.where(W[:, mh.BI[s + 'Foot']] > .6)[0]; i = i[np.isin(i, np.unique(body['f']))]; p = bv[i]
        a = J[mh.BI[s + 'Foot']]; toe = p[p[:, 2] > np.percentile(p[:, 2], 90)].mean(0); d = toe - a; ang = np.degrees(np.arctan2(d[0], d[2]))
        q = (p - a) @ mh.rot((0, 1, 0), -ang).T; ln = np.ptp(q[:, 2]) * extra; sc = ln / np.ptp(v[:, 2]); w = v * [k, 1, 1] * sc
        w[:, 2] += q[:, 2].min() - .012 - w[:, 2].min(); w[:, 0] += (q[:, 0].min() + q[:, 0].max()) / 2
        w = w @ mh.rot((0, 1, 0), ang).T + [a[0], bv[i, 1].min(), a[2]]
        ff = f if k == 1 else f[:, ::-1]; Wg = np.zeros((len(w), len(mh.BONES))); Wg[:, mh.BI[s + 'Foot']] = 1
        out.append(dict(v=w, f=ff, uv=uv, W=Wg))
    n = len(out[0]['v']); return dict(v=np.vstack([o['v'] for o in out]), f=np.vstack([out[0]['f'], out[1]['f'] + n]), uv=np.vstack([o['uv'] for o in out]),
                                      W=np.vstack([o['W'] for o in out]), base=shoe['base'], nrm=shoe['nrm'], mr=shoe['mr'])


def _loops(f):
    """boundary edges of a welded mesh"""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); k = np.sort(e, 1); _, i, c = np.unique(k, axis=0, return_index=True, return_counts=True); return k[i[c == 1]]


def peel(g, body, neck_y, it=60, tidy=True):
    """keep only the outer sheet of a scanned garment (the lining pokes through at the collar) and even out the neck edge"""
    k, inv = glb.weld(g['v']); v = g['v'][k].copy(); wf = inv[g['f']]; ok = (wf[:, 0] != wf[:, 1]) & (wf[:, 1] != wf[:, 2]) & (wf[:, 0] != wf[:, 2]); f0, wf = g['f'][ok], wf[ok]
    cr = lambda a, b: np.cross(a[b[:, 1]] - a[b[:, 0]], a[b[:, 2]] - a[b[:, 0]]); fn = cr(v, wf); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; c = v[wf].mean(1); bv, bf = body['v'], body['f']; bn = glb.normals(bv, bf); cp, fi, bc = closest(bv, bf, c, 10); n = (bn[bf[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    inner = (fn * n).sum(1) < .15; t = cKDTree(c[~inner]); d, j = t.query(c[inner], k=6); near = d.min(1) < .035; drop = np.zeros(len(wf), bool); drop[np.where(inner)[0][near]] = True
    for _ in range(2):      # majority vote removes ragged teeth along the cut
        cnt = np.zeros(len(v)); tot = np.zeros(len(v)); np.add.at(cnt, wf.ravel(), np.repeat(drop * 1., 3)); np.add.at(tot, wf.ravel(), 1.); r = (cnt / np.maximum(tot, 1))[wf].mean(1); drop = np.where(r > .62, True, np.where(r < .30, False, drop))
    f0, wf = f0[~drop], wf[~drop]
    # drop loose crumbs
    nc, lb = sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(wf) * 2), (np.r_[wf[:, 0], wf[:, 1]], np.r_[wf[:, 1], wf[:, 2]])), (len(v), len(v))), False); a = np.bincount(lb[wf[:, 0]], minlength=nc); keep = a[lb[wf[:, 0]]] > 60; f0, wf = f0[keep], wf[keep]
    if tidy:
        e = _loops(wf); e = e[(v[e].mean(1)[:, 1] > neck_y)]; b = np.unique(e); A = sp.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v), len(v))).tocsr(); dg = np.asarray(A.sum(1)).ravel(); x = v.copy(); ok = b[dg[b] >= 2]
        for _ in range(it): x[ok] += .5 * ((A[ok] @ x) / dg[ok, None] - x[ok])
        dv = x - v; L = lap(len(v), wf); near = np.zeros(len(v)); near[b] = 1; s = dv.copy()
        for _ in range(12): s = L @ s; s[b] = dv[b]
        v = v + s
    out = dict(g, v=g['v'].copy(), f=f0); out['v'] = v[inv]; print('peel: dropped', int(drop.sum()), 'of', len(drop), 'faces'); return out


def undershirt(body, J, L_chin, gap=.0035, color=(232, 230, 224), drop=.052, rib=.016):
    """crew neck shirt cut from the body itself, so it always follows neck and chest. only the part around the neck opening is needed under an open cardigan"""
    v, f, W = body['v'], body['f'], body['W']; nk = J[mh.BI['Neck']]; n = glb.normals(v, f); n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
    # signed height above the neckline: low in front, higher at the back
    def h(p): z = np.clip((p[:, 2] - nk[2]) / .07, -1, 1); return p[:, 1] - (nk[1] + .012 - drop * np.clip(z * .5 + .5, 0, 1) ** 1.4)
    arm = W[:, bidx('Arm', 'ForeArm', 'Hand', 'Fingers', 'Fingers2', 'Thumb')].sum(1); c = v[f].mean(1); hv = h(v); m = (arm[f] < .5).all(1) & (c[:, 1] > J[mh.BI['Spine1'], 1]) & (W[f][:, :, mh.BI['Head']].max(1) < .6) & (hv[f] < 0).any(1); f = f[m]
    L = lap(len(v), f); p = v + n * gap; q = smooth(p, L, 8, .5); p = q + n * np.clip(gap - ((q - v) * n).sum(1), 0, None)[:, None]
    V, F, WW = [p], [], [W]; hv = h(p); k = len(p); cache = {}; ring = []
    def cut(a, b):
        nonlocal k
        key = (min(a, b), max(a, b))
        if key not in cache: t = hv[a] / (hv[a] - hv[b]); V.append((p[a] + t * (p[b] - p[a]))[None]); WW.append((W[a] + t * (W[b] - W[a]))[None]); cache[key] = k; k += 1
        return cache[key]
    for t in f:
        s = hv[t] < 0
        if s.all(): F.append(t); continue
        if not s.any(): continue
        P = []
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            if s[i]: P.append(a)
            if s[i] != s[(i + 1) % 3]: P.append(cut(a, b))
        F += [[P[0], P[i], P[i + 1]] for i in range(1, len(P) - 1)]; e = [x for x in P if x >= len(p)]; ring.append(e)
    V = np.vstack(V); WW = np.vstack(WW); F = np.array(F)
    # knitted collar: a rolled band around the cut, resampled evenly by angle
    r = np.unique(np.array([x for e in ring for x in e])); cc = V[r].mean(0); a = np.arctan2(V[r][:, 0] - cc[0], V[r][:, 2] - cc[2]); o = np.argsort(a); r, a = r[o], a[o]; M = 72; g = np.linspace(-np.pi, np.pi, M, endpoint=False); C = np.stack([np.interp(g, a, V[r][:, i], period=2 * np.pi) for i in range(3)], 1); Cw = np.stack([np.interp(g, a, WW[r][:, i], period=2 * np.pi) for i in range(WW.shape[1])], 1)
    from scipy import ndimage as ndi
    C = ndi.gaussian_filter1d(C, 2.2, axis=0, mode='wrap'); out = C - cc; out[:, 1] = 0; out /= np.linalg.norm(out, axis=1, keepdims=True); S = closest(v, f, C, 12); bn = (n[f[S[1]]] * S[2][..., None]).sum(1); bn /= np.linalg.norm(bn, axis=1, keepdims=True); tg = np.roll(C, -1, 0) - np.roll(C, 1, 0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); up = np.cross(bn, tg); up *= np.sign(up[:, 1:2] + 1e-9)
    prof = [(-.55, .0002), (-.50, .0016), (-.2, .0024), (.2, .0024), (.46, .0018), (.5, .0004), (.42, -.0012)]; R = len(prof); B = np.vstack([C + up * rib * s + bn * d for s, d in prof]); o0 = len(V); V = np.vstack([V, B]); WW = np.vstack([WW] + [Cw] * R)
    i = np.arange(M); q = [np.stack([o0 + r_ * M + i, o0 + r_ * M + (i + 1) % M, o0 + (r_ + 1) * M + (i + 1) % M, o0 + (r_ + 1) * M + i], 1) for r_ in range(R - 1)]; q = np.vstack(q); F = np.vstack([F, q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); u, iv = np.unique(F, return_inverse=True); F = iv.reshape(-1, 3); V = V[u]; WW = WW[u]; isb = u >= o0
    # orientation outward + planar uv with a small knit texture
    nn = glb.normals(V, F); d = V - V.mean(0); 
    fb = np.where(isb[F].all(1))[0]; fc = V[F[fb]].mean(1); fn = np.cross(V[F[fb, 1]] - V[F[fb, 0]], V[F[fb, 2]] - V[F[fb, 0]]); bc_ = closest(v, f, fc, 12); bb = (n[f[bc_[1]]] * bc_[2][..., None]).sum(1); fl = fb[(fn * bb).sum(1) < 0]; F[fl] = F[fl][:, ::-1]
    uv = np.stack([(V[:, 0] - V[:, 0].min()) / np.ptp(V[:, 0]) * .98 + .01, (V[:, 1].max() - V[:, 1]) / np.ptp(V[:, 1]) * .88 + .11], 1); ang = np.arctan2(V[:, 0] - cc[0], V[:, 2] - cc[2]); uv[isb] = np.stack([np.abs(ang[isb]) / np.pi * .98 + .01, .05 + 0 * ang[isb]], 1); z = 512; y, x = np.mgrid[:z, :z]; rng = np.random.default_rng(4); kn = .97 + .03 * np.sin(x * 1.6) * np.sin(y * .8) + .015 * rng.standard_normal((z, z)); kn = np.where(y < .10 * z, .90 + .08 * np.sin(x * .9), kn)
    base = (np.clip(np.array(color) / 255. * kn[..., None], 0, 1) * 255).astype(np.uint8); flat = np.tile(np.array([128, 128, 255], np.uint8), (8, 8, 1)); mr = np.tile(np.array([255, 235, 0], np.uint8), (8, 8, 1)); return dict(v=V, f=F, uv=uv, W=WW / WW.sum(1, keepdims=True), base=base, nrm=flat, mr=mr)
