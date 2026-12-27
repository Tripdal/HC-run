"""Fit CC0 garment meshes onto the rigged MakeHuman body, transfer skin weights and un-pose them to the common rest pose."""
import numpy as np
from scipy.optimize import minimize
from scipy.spatial import cKDTree
import scipy.sparse as sp
import scipy.sparse.csgraph
import glb, mh
from raster import raster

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


def sleeves(P, f):
    """walk along the cloth from the cuffs: 1 = sleeve, -1 = torso, 0 = around the armhole. A hem that hangs next to a cuff is far away on this way"""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(P),) * 2).tocsr(); A = ((A + A.T) > 0).tocoo()
    A = sp.csr_matrix((np.linalg.norm(P[A.row] - P[A.col], axis=1) + 1e-6, (A.row, A.col)), A.shape); lb = sp.csgraph.connected_components(A)[1]; main = lb == np.bincount(lb).argmax(); walk = lambda i: sp.csgraph.dijkstra(A, indices=i, min_only=True)
    nk = np.where(main & (np.abs(P[:, 0]) < .03) & (P[:, 2] < np.median(P[:, 2])) & (P[:, 1] > P[:, 1].max() - .12))[0]; out = np.zeros(len(P)); d = walk(nk); near = np.full(len(P), np.inf); L = 0
    hem = main & (np.abs(P[:, 0]) < .1) & (P[:, 1] < P[main, 1].min() + .12)
    for sg in (1, -1):
        x = sg * P[:, 0]; i = np.where(main & (x > .72 * x.max()))[0]; dc = walk(i[d[i] > d[i].max() - .03]); L_ = dc[nk].min(); print('sleeve: cuff-neck %.2f cuff-hem %.2f' % (L_, np.median(dc[hem])), 'FUSED SCAN, sleeves cannot move freely' if np.median(dc[hem]) < .9 * L_ else ''); near = np.minimum(near, dc / L_)
    out[near < .55] = 1; out[near > .82] = -1; isl = np.where(~main)[0]      # loose bits (buttons, pockets) follow the cloth next to them
    if len(isl): m = np.where(main)[0]; out[isl] = out[m[cKDTree(P[m]).query(P[isl])[1]]]
    return out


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
    # the sleeve angle has several local minima: start from hanging, scan pose and spread arms, polish the best
    def run(x, step, it): S = np.vstack([x] + [x + np.eye(8)[i] * step[i] for i in range(8)]); return minimize(cost, x, method='Nelder-Mead', options=dict(initial_simplex=S, maxiter=it, xatol=1e-3, fatol=1e-5))
    starts = [x] if kind != 'top' or x0 else [np.r_[x[:3], a_, 0, e_, 0, 1.] for a_, e_ in ((-20, -25), (10, 0), (-45, 0), (-65, 0), (-65, -25))]
    os_ = sorted((run(q, step, 160) for q in starts), key=lambda o: o.fun); o = os_[0]
    if verbose and len(os_) > 1: print('starts', [(round(q.fun, 4), int(q.x[3])) for q in os_])
    for r in range(3): o = run(o.x, step * (1 if r % 2 else -1) * .6 ** r, 260)
    x = o.x
    if verbose: print(kind, 'cost', round(o.fun, 4), 'x', x.round(3))
    S = mh.pose_mats(J, mk(x)); B = mh.skin(bv, W, S); P = np.array([x[0], x[0], x[0] * x[7]]) * gv * np.array(inflate) + [0, x[1], x[2]]
    keep, inv = glb.weld(P); wf = inv[g['f']]; Pw = P[keep]; L = lap(len(Pw), wf)
    cand = bf[~(np.isin(dom, [mh.BI[x] for x in ('Head', 'LeftEye', 'RightEye')])[bf].any(1))] if kind == 'top' else bf
    bn = glb.normals(B, bf); near = lambda P: closest(B, cand, P)
    if kind == 'top':      # sleeves only see the arms, the body of the garment never sees forearms and hands
        side = sleeves(Pw, wf); side[(side < 0) & (Pw[:, 1] > (S[mh.BI['Neck']] @ np.r_[J[mh.BI['Neck']], 1.])[1] - .19)] = 0; fa = arms[bf].all(1) | hand[bf].all(1); fh = np.isin(dom, bidx('ForeArm', 'Hand', 'Fingers', 'Fingers2', 'Thumb'))[bf].any(1); hd = np.isin(dom, [mh.BI[x] for x in ('Head', 'LeftEye', 'RightEye')])[bf].any(1); ids = np.arange(len(bf)); sets = [(side == 1, ids[fa]), (side == 0, ids[~hd & ~fh]), (side == -1, ids[~hd & ~fa & ~fh])]; cand = bf
        def near(P):
            cp = np.zeros_like(P); fi = np.zeros(len(P), int); bc = np.zeros((len(P), 3))
            for m, i in sets:
                if m.any(): a_, b_, c_ = closest(B, bf[i], P[m]); cp[m], fi[m], bc[m] = a_, i[b_], c_
            return cp, fi, bc
    # layering of the scan (inner lining < shirt < lapel) must survive the push below
    vn = glb.normals(Pw, wf); vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9; cp, fi, bc = near(Pw); n = (bn[cand[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; outw = (vn * n).sum(1) > .2; oi = np.where(outw)[0]; lay = np.zeros(len(Pw))
    t = cKDTree(Pw[oi]); d, j = t.query(Pw[oi], k=48, distance_upper_bound=.035); ok_ = j < len(oi); j = np.where(ok_, j, 0); q = Pw[oi][:, None] - Pw[oi][j]; dp = (q * vn[oi][:, None]).sum(-1); lt = np.linalg.norm(q - dp[..., None] * vn[oi][:, None], axis=-1); lay[oi] = ((dp > .0025) & (lt < .010) & ((vn[oi][:, None] * vn[oi][j]).sum(-1) > .5) & ok_).any(1); lay = smooth(lay, L, 8, .6); gap = np.where(outw, gap + .008 * np.clip(lay * 1.4, 0, 1), gap * .45)
    for it in range(6):       # push garment outside the body, smoothly
        cp, fi, bc = near(Pw); n = (bn[cand[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True)
        sd = ((Pw - cp) * n).sum(1); dist = np.linalg.norm(Pw - cp, axis=1); need = np.where((sd < gap) & (dist < .09), gap - sd, 0)
        if need.max() < 1e-4: break
        disp = smooth(need[:, None] * n, L, 4); Pw = Pw + np.where(need[:, None] > 0, .5 * need[:, None] * n + .5 * disp, disp)
    cp, fi, bc = near(Pw); Wg = (W[cand[fi]] * bc[..., None]).sum(1)
    gn = glb.normals(Pw, wf); bnn = (bn[cand[fi]] * bc[..., None]).sum(1); bnn /= np.linalg.norm(bnn, axis=1, keepdims=True); gn /= np.linalg.norm(gn, axis=1, keepdims=True) + 1e-9; ok = (np.linalg.norm(Pw - cp, axis=1) < .05) & ((gn * bnn).sum(1) > .65)
    if verbose: print(kind, 'trusted weights', round(ok.mean(), 2))
    def fill(Wg, ok):      # a sleeve is only refilled from the same sleeve, the hem only from the torso
        if kind != 'top': return spread(Wg, ok, Pw, gn, L)
        out = spread(Wg, ok, Pw, gn, L)
        for m in (side < 0, (side > 0) & (Pw[:, 0] > 0), (side > 0) & (Pw[:, 0] <= 0)):
            if (ok & m).sum() > 50: out[m] = spread(Wg, ok & m, Pw, gn, L)[m]
        return out
    Wg = fill(Wg, ok)
    if kind == 'top':      # patches bound to the wrong limb tear off when the arms go up: find them and refill from around
        up = mh.pose_mats(J, {'LeftArm': mh.rot((0, 0, 1), 60), 'RightArm': mh.rot((0, 0, 1), -60)}); E_ = np.unique(np.sort(np.concatenate([wf[:, [0, 1]], wf[:, [1, 2]], wf[:, [2, 0]]]), 1), axis=0); E_ = E_[E_[:, 0] != E_[:, 1]]; el = lambda p: np.linalg.norm(p[E_[:, 0]] - p[E_[:, 1]], axis=1); e0 = np.maximum(el(Pw), 2e-3); N_ = len(Pw)
        for _ in range(5):
            Q = Wg + 1e-9; Q = smooth(Q, L, 6, .6); Q /= Q.sum(1, keepdims=True); r_ = mh.unskin(Pw, Q, S); q_ = np.maximum(el(r_), el(mh.skin(r_, Q, up))) / e0; bad = q_ > 1.6
            if not bad.any(): break
            g_ = E_[~bad]; nc, lb = sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(g_)), (g_[:, 0], g_[:, 1])), (N_, N_)), False); cnt = np.bincount(lb); un = cnt[lb] < .06 * N_; un[E_[bad].ravel()] = True
            for _ in range(2): un = un | (np.asarray(L @ un.astype(float)) > 0)
            ok = ok & ~un; Wg = fill(Wg, ok)
    if kind == 'top': Wg[:, bidx('Hand', 'Fingers', 'Fingers2', 'Thumb')] *= .3
    if kind == 'bottom': Wg[:, bidx('Foot')] *= .0
    Wg = smooth(Wg + 1e-9, L, 14, .6); Wg /= Wg.sum(1, keepdims=True)
    rest = mh.unskin(Pw, Wg, S)
    return dict(v=rest[inv], f=g['f'], uv=g['uv'], W=Wg[inv], base=g['base'], nrm=g['nrm'], mr=g['mr'], x=x, posed=Pw[inv], **(dict(side=side[inv]) if kind == 'top' else {}))


def hide(body_v, faces, garments, W, rings=3):
    """mask of body faces that are under garments (closest garment point is outside the face, near)"""
    n = glb.normals(body_v, faces); c = body_v[faces].mean(1); nn = n[faces].mean(1); cov = np.zeros(len(faces), bool)
    for g in garments:
        k, inv = glb.weld(g['v']); gv = g['v'][k]; cp, _, _ = closest(gv, inv[g['f']], c, 8); d = cp - c; dist = np.linalg.norm(d, axis=1)
        cov |= (dist < .10) & ((d * nn).sum(1) > .55 * dist)
    for _ in range(rings):   # keep a margin of skin inside every opening
        vis = np.zeros(len(body_v), bool); vis[faces[~cov]] = True; cov &= ~vis[faces].any(1)
    return cov


def push(P, L, bv, bf, zone, gap):
    """move cloth vertices of `zone` at least `gap` outside of another layer"""
    bn = glb.normals(bv, bf)
    for _ in range(8):
        cp, fi, bc = closest(bv, bf, P); n = (bn[bf[fi]] * bc[..., None]).sum(1) * [1, .2, 1]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; d = P - cp; sd = (d * n).sum(1); need = np.where(zone & (sd < gap) & (np.linalg.norm(d, axis=1) < .06) & (np.linalg.norm(d - sd[:, None] * n, axis=1) < .004), gap - sd, 0)
        if need.max() < 1e-4: break
        dp = smooth(need[:, None] * n, L, 4) * zone[:, None]; P = P + np.where(need[:, None] > 0, .5 * need[:, None] * n + .5 * dp, dp)
    return P


def above(top, inner, gap=.004):
    """outer garment stays outside of the undershirt"""
    keep, inv = glb.weld(top['v']); P = top['v'][keep]; kb, ib = glb.weld(inner['v']); return push(P, lap(len(P), inv[top['f']]), inner['v'][kb], ib[inner['f']], body_part(top['W'], 'Arm', 'ForeArm', 'Hand')[keep] < .5, gap)[inv]


def unline(g, body, y0):
    """drop the inner layer of the torso below y0: faces that look at the body, in patches larger than a fold"""
    k, inv = glb.weld(g['v']); v = g['v'][k]; f = inv[g['f']]; n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; c = v[f].mean(1); ax = body['J'][mh.BI['Hips']]; d = c - ax; d[:, 1] = 0; d[:, 0] -= np.clip(d[:, 0], -.07, .07); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; s = (n * d).sum(1); N = len(v); B = np.maximum(np.bincount(f.ravel(), minlength=N), 1)
    for _ in range(3): s = .4 * s + .6 * (np.bincount(f.ravel(), np.repeat(s, 3), N) / B)[f].mean(1)
    m = (s < -.05) & (g['side'][k][f] < 0).all(1) & (c[:, 1] < y0); e = f[m]; i = np.concatenate([e[:, 0], e[:, 1]]); j = np.concatenate([e[:, 1], e[:, 2]]); lb = sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(i)), (i, j)), (N, N)))[1]; cnt = np.bincount(lb[e[:, 0]], minlength=lb.max() + 1); m[m] = cnt[lb[e[:, 0]]] > 40
    z = (s < .45) & (g['side'][k][f] < 0).all(1) & (c[:, 1] < y0) & (c[:, 1] > v[g['side'][k] < 0, 1].min() + .035)
    for _ in range(6): t = np.zeros(N, bool); t[f[m].ravel()] = True; m |= z & (t[f].sum(1) >= 2)
    print('unline: dropped', int(m.sum()), 'of', len(m)); return g['f'][~m]


def even_dark(g, body, y0):
    """dark strips of the inner layer that show between the panels of a knitted scan get the brightness of the cloth around"""
    from scipy import ndimage as ndi
    h, w = g['base'].shape[:2]; f = g['f']; p = g['v'][f].mean(1); m = (g['side'][f] < 0).all(1) & (p[:, 1] < y0) & (np.abs(p[:, 0]) > .024); fi, _, _ = raster((g['uv'] % 1)[f[m]] * [w, h], w, h); t = fi >= 0; b = g['base'][..., :3].astype(float); l = b.mean(-1); bl = ndi.gaussian_filter(l * t, 5) / np.maximum(ndi.gaussian_filter(t * 1., 5), 1e-3); ref = np.percentile(bl[t], 60); gain = np.where(t & (bl < .82 * ref), ref / np.maximum(bl, 8), 1.); gain = np.where(t, ndi.gaussian_filter(gain, 1.5), 1.); out = g['base'].copy(); out[..., :3] = np.clip(b * np.clip(gain, 1, 4)[..., None], 0, 255); return out


def over(top, bot, body, gap=.007, margin=.05):
    """top worn over trousers: push its hem outside of them and drop the trouser faces deep under it. returns (top, trouser faces)"""
    J = body['J']; c = J[mh.BI['Hips']]; arm = body_part(top['W'], 'Arm', 'ForeArm', 'Hand') > .3; v = top['v'].copy(); n_ = 48; ang = lambda p: ((np.arctan2(p[:, 0] - c[0], p[:, 2] - c[2]) / (2 * np.pi) + 1) * n_).astype(int) % n_
    t = v[~arm]; a = ang(t); hem = np.array([t[a == i, 1].min() if (a == i).any() else 9. for i in range(n_)]); hem = np.max([np.roll(hem, k) for k in (-1, 0, 1)], 0)
    keep, inv = glb.weld(v); wf = inv[top['f']]; P = v[keep]; L = lap(len(P), wf); zone = ~arm[keep] & (P[:, 1] < bot['v'][:, 1].max() + .02); kb, ib = glb.weld(bot['v']); bv = bot['v'][kb]; bf = ib[bot['f']]
    q = bot['v'][bot['f']]; drop = (q[:, :, 1].min(1) > hem[ang(q.mean(1))] + margin); zone &= P[:, 1] < hem[ang(P)] + margin - .004; P = push(P, L, bv, bf[~drop], zone, gap)
    v = P[inv]; cut = np.median(hem) - .006; ks = [k for k in ('uv', 'W', 'posed', 'side') if k in top]; V, F, X, _ = clip(np.c_[v, arm], top['f'], lambda p: np.where(p[:, 3] > .5, -1., cut - p[:, 1]), *[top[k].astype(float) if top[k].ndim > 1 else top[k][:, None] for k in ks]); X = [x if top[k].ndim > 1 else x[:, 0] for k, x in zip(ks, X)]
    drop = q[:, :, 1].min(1) > hem[ang(q.mean(1))] + margin * .45      # the last ring of trousers is only needed for the push
    return dict(top, v=V[:, :3], f=F, **dict(zip(ks, X))), bot['f'][~drop]


def body_part(W, *names): return W[:, bidx(*names)].sum(1)


def sleeve(body, faces, top, inside=.035):
    """arm faces that lie deeper than `inside` in the sleeves"""
    J, W, v = body['J'], body['W'], body['v']; out = np.zeros(len(faces), bool); c = v[faces].mean(1)
    for s in ('Left', 'Right'):
        a, b = J[mh.BI[s + 'ForeArm']], J[mh.BI[s + 'Hand']]; ax = (b - a) / np.linalg.norm(b - a); col = [mh.BI[s + x] for x in ('Arm', 'ForeArm', 'Hand')]; m = top['W'][:, col].sum(1) > .5; m &= (np.linalg.norm(np.cross(top['v'] - a, ax), axis=1) < .12)
        if not m.any(): continue
        cuff = np.percentile((top['v'][m] - a) @ ax, 99); out |= (W[faces][:, :, col[:2]].sum(2).min(1) > .5) & ((c - a) @ ax < cuff - inside)
    return out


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


def peel(g, body, neck_y, it=60, tidy=True, back=False):
    """keep only the outer sheet of a scanned garment (the lining pokes through at the collar) and even out the neck edge"""
    k, inv = glb.weld(g['v']); v = g['v'][k].copy(); wf = inv[g['f']]; ok = (wf[:, 0] != wf[:, 1]) & (wf[:, 1] != wf[:, 2]) & (wf[:, 0] != wf[:, 2]); f0, wf = g['f'][ok], wf[ok]
    cr = lambda a, b: np.cross(a[b[:, 1]] - a[b[:, 0]], a[b[:, 2]] - a[b[:, 0]]); fn = cr(v, wf); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; c = v[wf].mean(1); bv, bf = body['v'], body['f']; bn = glb.normals(bv, bf); cp, fi, bc = closest(bv, bf, c, 10); n = (bn[bf[fi]] * bc[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    inner = (fn * n).sum(1) < .15; t = cKDTree(c[~inner]); d, j = t.query(c[inner], k=6); nkp = body['J'][mh.BI['Neck']]; zone = (np.hypot(c[:, 0] - nkp[0], c[:, 2] - nkp[2]) < .17) & (c[:, 1] > nkp[1] - .15); near = (d.min(1) < .035) & zone[inner]; drop = np.zeros(len(wf), bool); drop[np.where(inner)[0][near]] = True
    if not back: drop[:] = False      # the lining is already gone, only even out the edge
    else: drop &= c[:, 2] < nkp[2] - .004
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


def lining(g, tee=False):
    """faces of the upper torso that belong to the inside of a scanned garment (they face its axis). with tee=True also the dark tee sheet visible in the opening of the cardigan scan"""
    v, f = g['v'], g['f']; k, inv = glb.weld(v); wf = inv[f]; N = len(k); hi = v[:, 1].max(); n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; c = v[f].mean(1); mid = (v.min(0) + v.max(0)) / 2; zone = (np.abs(c[:, 0] - mid[0]) < .34) & (c[:, 1] > hi - .62); o = np.array([mid[0], hi - .55, mid[2]]); d = c - o; d[:, 0] -= np.clip(d[:, 0], -.12, .12); d[:, 1] = np.clip(d[:, 1], 0, None); d /= np.linalg.norm(d, axis=1, keepdims=True); s = (n * d).sum(1)
    def even(x, it=3):
        for _ in range(it): A = np.zeros(N); B = np.zeros(N); np.add.at(A, wf.ravel(), np.repeat(x, 3)); np.add.at(B, wf.ravel(), 1.); x = .4 * x + .6 * (A / np.maximum(B, 1))[wf].mean(1)
        return x
    r = zone & (even(s, 2) < -.05)
    if tee:
        from scipy import ndimage as ndi
        h, w = g['base'].shape[:2]; q = g['uv'][f].mean(1) % 1; b = ndi.gaussian_filter(g['base'][..., :3].mean(-1).astype(float), 14); l = even(b[(q[:, 1] * h).astype(int) % h, (q[:, 0] * w).astype(int) % w], 4); r |= zone & (np.abs(c[:, 0]) < .30) & (c[:, 1] > hi - .56) & (l < 112)
    return r


def tuck(body, garments, below, depth=.006, near=.013):
    """skin right under cloth is pulled in a little so it cannot show through between coarse triangles"""
    v, f = body['v'], body['f']; n = glb.normals(v, f); n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); u = np.unique(f); u = u[v[u, 1] < below]; d = np.full(len(u), 1.)
    for g in garments: cp, _, _ = closest(g['v'], g['f'], v[u], 10); q = cp - v[u]; l = np.linalg.norm(q, axis=1); d = np.minimum(d, np.where((q * n[u]).sum(1) > .3 * l, l, 1.))
    m = np.zeros(len(v)); m[u] = np.clip((near + .006 - d) / .006, 0, 1) * np.clip((below - v[u, 1]) / .015, 0, 1); m = smooth(m, lap(len(v), f), 2, .5); return v - n * (m * depth)[:, None]


def neckline(J, drop, up=.012):
    """signed height of a point above a crew neckline: low in front, higher at the back"""
    nk = J[mh.BI['Neck']]
    def h(p): z = np.clip((p[:, 2] - nk[2]) / .07, -1, 1); return p[:, 1] - (nk[1] + up - drop * np.clip(z * .5 + .5, 0, 1) ** 2.8)
    return h


def clip(p, f, h, *attr):
    """keep the part of a mesh where h < 0, splitting triangles exactly on the line. returns points, faces, attributes, ids of the cut vertices"""
    hv = h(p); V = [p]; X = [[a] for a in attr]; F = []; cache = {}; k = len(p)
    def cut(a, b):
        nonlocal k
        key = (min(a, b), max(a, b))
        if key not in cache:
            t = hv[a] / (hv[a] - hv[b]); V.append((p[a] + t * (p[b] - p[a]))[None]); cache[key] = k; k += 1
            for x, q in zip(X, attr): x.append((q[a] + t * (q[b] - q[a]))[None])
        return cache[key]
    for t in f:
        s = hv[t] < 0
        if s.all(): F.append(list(t)); continue
        if not s.any(): continue
        P = []
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            if s[i]: P.append(a)
            if s[i] != s[(i + 1) % 3]: P.append(cut(a, b))
        F += [[P[0], P[i], P[i + 1]] for i in range(1, len(P) - 1)]
    return np.vstack(V), np.array(F), [np.vstack(x) for x in X], np.arange(len(p), k)


def collar(P, Wp, body, rib=.016, lift=0.):
    """knitted band around a neck opening given by points P (weights Wp), resampled evenly by angle. returns v, f, W, angle"""
    from scipy import ndimage as ndi
    v, f = body['v'], body['f']; n = glb.normals(v, f); n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); cc = P.mean(0); a = np.arctan2(P[:, 0] - cc[0], P[:, 2] - cc[2]); M = 72; g = np.linspace(-np.pi, np.pi, M, endpoint=False); C = np.zeros((M, 3)); Cw = np.zeros((M, Wp.shape[1]))
    for i, x in enumerate(g):
        d = np.abs((a - x + np.pi) % (2 * np.pi) - np.pi); w = np.exp(-(d / .09) ** 2) + 1e-9 * np.exp(-d); C[i] = (P * w[:, None]).sum(0) / w.sum(); Cw[i] = (Wp * w[:, None]).sum(0) / w.sum()
    C = ndi.gaussian_filter1d(C, 1.5, axis=0, mode='wrap'); S = closest(v, f, C, 12); bn = (n[f[S[1]]] * S[2][..., None]).sum(1); bn = ndi.gaussian_filter1d(bn, 2., axis=0, mode='wrap'); bn /= np.linalg.norm(bn, axis=1, keepdims=True); tg = np.roll(C, -1, 0) - np.roll(C, 1, 0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); up = np.cross(bn, tg); up *= np.sign(up[:, 1:2] + 1e-9)
    prof = [(-.62, -.0006), (-.52, .0015), (-.2, .0023), (.2, .0023), (.44, .0017), (.5, .0004), (.42, -.0014)]; R = len(prof); B = np.vstack([C + up * rib * s + bn * (d + lift) for s, d in prof]); i = np.arange(M); q = np.vstack([np.stack([r * M + i, r * M + (i + 1) % M, (r + 1) * M + (i + 1) % M, (r + 1) * M + i], 1) for r in range(R - 1)]); F = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    fn = np.cross(B[F[:, 1]] - B[F[:, 0]], B[F[:, 2]] - B[F[:, 0]]); 
    if (fn * bn[F[:, 0] % M]).sum() < 0: F = F[:, ::-1]
    return B, F, np.vstack([Cw] * R), np.tile(g, R)


def knit(color):
    """small jersey texture: rib strip on top, plain cloth below"""
    z = 512; y, x = np.mgrid[:z, :z]; rng = np.random.default_rng(4); kn = .97 + .03 * np.sin(x * 1.6) * np.sin(y * .8) + .015 * rng.standard_normal((z, z)); kn = np.where(y < .10 * z, .88 + .09 * np.sin(x * .9), kn); return dict(base=(np.clip(np.array(color) / 255. * kn[..., None], 0, 1) * 255).astype(np.uint8), nrm=np.tile(np.array([128, 128, 255], np.uint8), (8, 8, 1)), mr=np.tile(np.array([255, 235, 0], np.uint8), (8, 8, 1)))


def crew(g, body, J, color, drop=.069, up=.018, rib=.019, gap=.008):
    """replace the ragged scan edge of a jersey by an exact crew neck line with a ribbed band. returns (garment, band)"""
    h = neckline(J, drop, up); nk = J[mh.BI['Neck']]; bv, bf, W = body['v'], body['f'], body['W']; n = glb.normals(bv, bf); near = lambda p: np.hypot(p[:, 0] - nk[0], p[:, 2] - nk[2]) < .17
    # the cloth settles on the body towards the neck
    v = g['v'].copy(); m = np.where(near(v) & (h(v) > -.06))[0]; cp, fi, bc = closest(bv, bf, v[m], 12); q = (n[bf[fi]] * bc[..., None]).sum(1); q /= np.linalg.norm(q, axis=1, keepdims=True); t = np.clip((h(v[m]) + .06) / .048, 0, 1); t = (t * t * (3 - 2 * t))[:, None]; v[m] = v[m] * (1 - t) + (cp + q * gap) * t
    # what is left of the hem lining now lies in the same surface: drop it
    f = g['f']; mm = np.zeros(len(v), bool); mm[m] = True; bnv = np.zeros_like(v); bnv[m] = q; fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); g = dict(g, f=f[~(mm[f].all(1) & ((fn * bnv[f].sum(1)).sum(1) < 0))])
    extra = [k for k in ('uv', 'W', 'posed') if k in g]; V, F, X, _ = clip(v, g['f'], lambda p: np.where(near(p), h(p), -1.), *[g[k] for k in extra]); out = dict(g, v=V, f=F, **dict(zip(extra, X)))
    c = bv[bf].mean(1); fr = bf[near(c) & (np.abs(h(c)) < .06)]; Vb, _, (Wb0,), ring = clip(bv, fr, h, W); B, Fb, Wb, ang = collar(Vb[ring], Wb0[ring], body, rib, gap + .0008); uv = np.stack([np.abs(ang) / np.pi * .98 + .01, np.full(len(ang), .05)], 1); return out, dict(v=B, f=Fb, uv=uv, W=Wb / Wb.sum(1, keepdims=True), **knit(color))


def undershirt(body, J, gap=.0035, color=(232, 230, 224), drop=.069, rib=.016):
    """crew neck shirt cut from the body itself, so it always follows neck and chest. only the part around the neck opening is needed under an open cardigan"""
    v, f, W = body['v'], body['f'], body['W']; n = glb.normals(v, f); n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); h = neckline(J, drop, .022); arm = W[:, bidx('Arm', 'ForeArm', 'Hand', 'Fingers', 'Fingers2', 'Thumb')].sum(1); c = v[f].mean(1); m = (arm[f] < .5).all(1) & (c[:, 1] > J[mh.BI['Spine'], 1]) & (h(v)[f] < .035).any(1); f = f[m]
    L = lap(len(v), f); q = smooth(v + n * gap, L, 8, .5); p = q + n * np.clip(gap - ((q - v) * n).sum(1), 0, None)[:, None]; V, F, (WW,), ring = clip(p, f, h, W); B, Fb, Wb, ang = collar(V[ring], WW[ring], body, rib); o = len(V)
    uv = np.stack([(V[:, 0] + .4) / .8, np.clip((J[mh.BI['Neck'], 1] + .1 - V[:, 1]) / .8, 0, 1) * .85 + .12], 1); uv = np.vstack([uv, np.stack([np.abs(ang) / np.pi * .98 + .01, np.full(len(ang), .05)], 1)]); V = np.vstack([V, B]); F = np.vstack([F, Fb + o]); WW = np.vstack([WW, Wb]); u, iv = np.unique(F, return_inverse=True); return dict(v=V[u], f=iv.reshape(-1, 3), uv=np.clip(uv[u], 0, 1), W=WW[u] / WW[u].sum(1, keepdims=True), **knit(color))


def open_front(g, body, cx, y0, y1, half, zmin):
    """undo the top button: cut the sheet along x = cx from y0 up, and fold both sides open to a V that is `half` wide on each side at y1"""
    v, uv, W, f = g['v'], g['uv'], g['W'], g['f']; V, U, Q, F = [v], [uv], [W], []; n = len(v); s = np.where(v[:, 0] > cx, 1, -1); c = v[f].mean(1); reg = (c[:, 1] > y0) & (c[:, 2] > zmin) & (np.abs(c[:, 0] - cx) < .05); q = s[f]; cross = reg & (np.abs(q.sum(1)) < 3); F.append(f[~cross]); side = [s]
    for t in f[cross]:
        i = [k for k in range(3) if s[t[k]] != s[t[(k + 1) % 3]] and s[t[k]] != s[t[(k + 2) % 3]]][0]; a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; new = []
        for e in (b, d): u = (cx - v[a, 0]) / (v[e, 0] - v[a, 0]); new.append(tuple(x[a] * (1 - u) + x[e] * u for x in (v, uv, W)))
        for sd in (s[a], s[b]):
            for p in new: V.append(p[0][None]); U.append(p[1][None]); Q.append(p[2][None]); side.append(np.array([sd]))
        F += [np.array([[a, n, n + 1]]), np.array([[n + 2, b, d], [n + 2, d, n + 3]])]; n += 4
    V, U, Q, F, s = np.vstack(V), np.vstack(U), np.vstack(Q), np.vstack(F), np.concatenate(side); t = np.clip((V[:, 1] - y0) / (y1 - y0), 0, 1.5); t = np.where(t > 1, 1 + (t - 1) * .5, t); d = np.abs(V[:, 0] - cx); fr = np.clip((V[:, 2] - zmin) / .03, 0, 1); m = half * t ** 1.1 * np.exp(-(d / .055) ** 1.5) * fr
    o = V.copy(); o[:, 0] += s * m; o[:, 1] -= m * .28; cp, fi, bc = closest(body['v'], body['f'], o, 10); bn = normals_(body); nn = (bn[body['f'][fi]] * bc[..., None]).sum(1); nn /= np.linalg.norm(nn, axis=1, keepdims=True); h = ((o - cp) * nn).sum(1); need = .004 + .010 * np.clip(m / max(half, 1e-6), 0, 1); k = m > 1e-4; o[k] += nn[k] * np.clip(need[k] - h[k], 0, .03)[:, None]
    print('open front: cut', int(cross.sum()), 'faces'); return dict(g, v=o, uv=U, W=Q, f=F)


def normals_(b): return glb.normals(b['v'], b['f'])
