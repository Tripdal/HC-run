"""Eyeballs, corneas, teeth, tongue."""
import numpy as np
from scipy import ndimage as ndi
import mh, lm
from head import at, to_srgb, to_lin, blur


IR = 29.5   # iris edge, degrees


def eye_texture(iris=(.23, .115, .05), res=512, seed=1, ring=.35, age=0., white=1., glint=0.):
    """radial map: r=1 at 100 deg from the optical axis. iris edge at 29 deg"""
    rng = np.random.default_rng(seed); y, x = (np.mgrid[:res, :res] + .5) / res * 2 - 1; r = np.hypot(x, y) * 100; a = np.arctan2(y, x)
    na, nr = 720, 64; f = rng.standard_normal((nr, na)); f = ndi.gaussian_filter(f, (9, .8), mode='wrap'); f /= f.std(); g = ndi.gaussian_filter(rng.standard_normal((nr, na)), (4, 3), mode='wrap'); g /= g.std()
    ia = ((a / (2 * np.pi) + .5) * na) % na; t = np.clip((r - 9.5) / (IR - 9.5), 0, 1); fib = ndi.map_coordinates(f * .7 + g * .5, [t * (nr - 1), ia], order=1, mode='wrap')
    c = np.array(iris); warm = c * [1.75, 1.5, 1.2]; col = c * (1 + .42 * fib[..., None]) * (1 - .25 * t[..., None]) ; inner = np.exp(-((t - .18) / .16) ** 2)[..., None]; col = col * (1 - .55 * inner) + warm * (1 + .3 * fib[..., None]) * .55 * inner
    limb = np.clip((r - IR + 4.5) / 4.5, 0, 1)[..., None]; col = col * (1 - .75 * limb); pup = np.clip((r - 9.0) / 1.2, 0, 1)[..., None]; col = np.clip(col, 0, 1) * pup + .003 * (1 - pup)
    scl = np.ones((res, res, 3)) * np.array([.62, .575, .535]) * white * (1 - .05 * age); v = np.zeros((res, res))
    for _ in range(46):     # veins creep in from the corners
        th = rng.choice([0, np.pi]) + rng.normal(0, .6); rr = 98.; w = rng.uniform(.25, .7)
        for k in range(130):
            rr -= .42; th += rng.normal(0, .016); xx, yy = np.cos(th) * rr / 100, np.sin(th) * rr / 100; i, j = int((yy + 1) / 2 * res), int((xx + 1) / 2 * res)
            if rr < 42 or not (0 <= i < res and 0 <= j < res): break
            v[i, j] = max(v[i, j], w * (rr - 40) / 60)
    v = np.clip(blur(v, .6) * 1.6 + blur(v, 5) * 1.2, 0, 1)[..., None]; scl = scl * (1 - v * [.12, .5, .5]); scl *= 1 - .22 * np.clip((r - 50) / 50, 0, 1)[..., None] * [.4, 1, 1]
    k = 1 / (1 + np.exp(-(r - IR + .4) / .7))[..., None]; o = col * (1 - k) + scl * k; ro = np.where(r < IR, .42, .26)
    if glint: g_ = glint * np.exp(-(((x * 100 + 3.5) / 2.2) ** 2 + ((y * 100 + 11.) / 2.6) ** 2) ** 1.5)[..., None]; o = o * (1 - g_) + .9 * g_      # small reflection of a window
    return (np.clip(to_srgb(o), 0, 1) * 255).round().astype(np.uint8), (np.dstack([np.ones_like(ro), ro, np.zeros_like(ro)]) * 255).astype(np.uint8)


def eyeball(c, R, lids=None, seg=28, shade=(.30, .56), soft=(.0014, .0021)):
    """returns (v,f,uv,col), cornea (v,f). optical axis +Z"""
    ths = np.radians(np.r_[np.linspace(0, IR - 2, 7), IR, np.linspace(IR + 4, 110, 11)]); V, UV = [[0, 0, R * np.cos(np.radians(IR)) - .0004]], [[.5, .5]]; zl = R * np.cos(np.radians(IR))
    for t in ths[1:]:
        for a in np.linspace(0, 2 * np.pi, seg, endpoint=False):
            rr = R * np.sin(t); z = R * np.cos(t) if t >= np.radians(IR - .1) else zl - .0004 * (1 - (rr / (R * np.sin(np.radians(IR)))) ** 2)
            V.append([rr * np.cos(a), rr * np.sin(a), z]); u = np.degrees(t) / 100 * .5; UV.append([.5 + u * np.cos(a), .5 + u * np.sin(a)])
    F = [[0, 1 + i, 1 + (i + 1) % seg] for i in range(seg)]; n = len(ths) - 1
    for k in range(n - 1):
        for i in range(seg):
            a, b = 1 + k * seg + i, 1 + k * seg + (i + 1) % seg; F += [[a, a + seg, b + seg], [a, b + seg, b]]
    V = np.array(V); UV = np.array(UV); UV[:, 1] = 1 - UV[:, 1]
    # cornea dome
    rl = R * np.sin(np.radians(IR + 2)); zc = R * np.cos(np.radians(IR + 2)); hgt = .0029; Rc = (rl ** 2 + hgt ** 2) / (2 * hgt); tm = np.arcsin(rl / Rc); CV = [[0, 0, zc + hgt]]; CF = [[0, 1 + i, 1 + (i + 1) % seg] for i in range(seg)]; m = 7
    for k in range(1, m + 1):
        t = tm * k / m
        for a in np.linspace(0, 2 * np.pi, seg, endpoint=False): CV.append([Rc * np.sin(t) * np.cos(a), Rc * np.sin(t) * np.sin(a), zc + hgt - Rc + Rc * np.cos(t)])
    for k in range(m - 1):
        for i in range(seg):
            a, b = 1 + k * seg + i, 1 + k * seg + (i + 1) % seg; CF += [[a, a + seg, b + seg], [a, b + seg, b]]
    col = np.ones((len(V), 3))
    if lids is not None:      # soft contact shadow from the lids (upper lid stronger)
        from scipy.spatial import cKDTree
        q = lids - c; w = V.copy(); front = w[:, 2] > 0; d, i = cKDTree(q[:, :2]).query(w[:, :2]); up = np.clip(q[i][:, 1] / .004 * .5 + .5, 0, 1); from matplotlib.path import Path
        o = np.argsort(np.arctan2(q[:, 1], q[:, 0])); ins = Path(q[o][:, :2]).contains_points(w[:, :2]); d = np.where(ins, d, 0)
        s = 1 - np.exp(-d / (soft[0] + soft[1] * up)); col = (shade[0] + shade[1] * s)[:, None] * np.array([1., .965, .93]); col[~front] = .3
    return (V + c, np.array(F), UV, col), (np.array(CV) + c, np.array(CF))


def canthus(L, ids, c, R):
    """fleshy tissue closing the inner and outer eye corners"""
    V, F, C = [], [], []; n = 0; pr = L[ids[0]], L[ids[8]]
    for k, p in enumerate(pr):      # 0 outer, 1 inner
        d = c - p; d[2] = 0; d /= np.linalg.norm(d); o = p + d * (.0030 if k else .0026) - [0, 0, .0019]; rad = np.array([.0040, .0021, .0024]) if k else np.array([.0036, .0019, .0022]); a = np.arctan2(d[1], d[0]); Rm = mh.rot((0, 0, 1), np.degrees(a))
        for i in range(7):
            for j in range(12): t, q = np.pi * i / 6, 2 * np.pi * j / 12; V.append(Rm @ (np.array([np.cos(t), np.sin(t) * np.cos(q), np.sin(t) * np.sin(q)]) * rad) + o); m = .5 - .5 * np.cos(t); C.append(np.array([.95, .56, .50]) * m + np.array([.95, .78, .73]) * (1 - m) if k else np.array([.86, .66, .60]))
        F += [[n + i * 12 + a_, n + i * 12 + (a_ + 1) % 12, n + (i + 1) * 12 + (a_ + 1) % 12] for i in range(6) for a_ in range(12)] + [[n + i * 12 + a_, n + (i + 1) * 12 + (a_ + 1) % 12, n + (i + 1) * 12 + a_] for i in range(6) for a_ in range(12)]; n += 84
    V = np.array(V); return V, np.array(F), np.tile([[.5, .03]], (len(V), 1)), np.array(C) * .8


def _tooth(w, h, d, sharp=0., n=10, m=6):
    """rounded tooth, origin at the gum centre, growing along -Y"""
    V, F = [], []
    for j in range(m + 1):
        t = j / m; k = (1 - .22 * (1 - t) - (.10 + .5 * sharp) * max(0, t - .75) / .25 * 1.); k = k * (1 if j < m else .82); y = -h * (t - (.03 if j == m else 0))
        for i in range(n):
            a = 2 * np.pi * i / n; c, s = np.cos(a), np.sin(a); p = 2 / 3.2; V.append([w / 2 * k * np.sign(c) * abs(c) ** p, y, d / 2 * (1 - .55 * t) * np.sign(s) * abs(s) ** p])
    for j in range(m):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; F += [[a, b, b + n], [a, b + n, a + n]]
    V.append([0, -h, 0]); k = len(V) - 1; F += [[k, m * n + (i + 1) % n, m * n + i] for i in range(n)]; return np.array(V), np.array(F)


UP = [(8.4, 9.8, 0), (6.6, 8.6, 0), (7.4, 9.6, .5), (6.8, 8., .15), (6.6, 7.6, .1), (9.6, 7., 0)]
LO = [(5.2, 8.2, 0), (5.8, 8.4, 0), (6.6, 9.2, .4), (6.8, 8., .15), (6.9, 7.6, .1), (10.4, 7., 0)]


def teeth(v, A, white=(.70, .64, .53)):
    """returns dict parts: list of (v,f,col, 'upper'|'lower')"""
    L = at(v, A); lip = L[lm.LIPS_IN]; c = lip.mean(0); hu = v[mh.group_verts('helper-upper-teeth')]; hl = v[mh.group_verts('helper-lower-teeth')]; out = []
    front = L[13][2] - .0085; rng = np.random.default_rng(2)
    for spec, up in ((UP, 1), (LO, 0)):
        sc = .93e-3; halfw = .0255 if up else .0235; depth = .036; y0 = c[1] + (.0078 if up else -.0098); z0 = front - (0 if up else .0022); VV, FF, CC = [], [], []; n = 0
        # walk along a parabola-like arch
        xs = np.linspace(0, halfw, 200); zz = z0 - depth * (xs / halfw) ** 2.6; s = np.r_[0, np.cumsum(np.hypot(np.diff(xs), np.diff(zz)))]
        for side in (1, -1):
            p = .0001
            for w, h, sh in spec:
                w, h = w * sc, h * sc; q = p + w / 2; p += w * 1.01; x = np.interp(q, s, xs); z = np.interp(q, s, zz); tx = np.gradient(xs, s)[np.searchsorted(s, min(q, s[-1])) - 1]; tz = np.gradient(zz, s)[np.searchsorted(s, min(q, s[-1])) - 1]
                V, F = _tooth(w, h, 6.5e-3 if w < 7.6e-3 else 9e-3, sh); 
                if not up: V = V * [1, -1, 1]; F = F[:, ::-1]
                ang = np.arctan2(-tz, tx); V = V @ mh.rot((1, 0, 0), (6 if up else -6) + rng.normal(0, 1.5)).T @ mh.rot((0, 1, 0), np.degrees(ang) + rng.normal(0, 2)).T
                V = V * [side, 1, 1]; F = F if side == 1 else F[:, ::-1]; t = np.abs(V[:, 1]) / h; back = np.clip(1 - q / .05, .35, 1)
                VV.append(V + [side * x + c[0], y0, z]); FF.append(F + n); CC.append(np.array(white) * (rng.normal(1, .02)) * back * (.80 + .26 * t)[:, None] * (1 - np.clip(.3 - t, 0, 1)[:, None] * [0, .35, .6])); n += len(V)
        # gum ridge
        k = 40; q = np.linspace(-1, 1, k); x = q * (halfw + .001); z = z0 - depth * np.abs(q) ** 2.6 - .001; ring = 8
        for i in range(k):
            for a in np.linspace(0, 2 * np.pi, ring, endpoint=False): VV.append(np.array([[x[i] + c[0] + .0, y0 + (1 if up else -1) * (.0022 + .0042 * np.cos(a)), z[i] + .0036 * np.sin(a)]])); CC.append(np.array([[.42, .13, .12]]))
        FF.append(np.array([t for i in range(k - 1) for j in range(ring) for a, b in [(n + i * ring + j, n + i * ring + (j + 1) % ring)] for t in ([a, b, b + ring], [a, b + ring, a + ring])])); out.append((np.vstack(VV), np.vstack(FF), np.vstack(CC), 'upper' if up else 'lower'))
    # tongue
    g = np.linspace(0, 1, 12); VV, FF, CC = [], [], []; m = 12
    for i, t in enumerate(g):
        w = .019 * np.sqrt(max(1 - max(0, (t - .55) / .45) ** 2, .02)); zz = front - .046 + .038 * t
        for a in np.linspace(0, 2 * np.pi, m, endpoint=False): VV.append([c[0] + w * np.cos(a), c[1] - .0095 + .0045 * np.sin(a) * (1 - .25 * abs(np.cos(a))) - .003 * (1 - t) + (-.0012 * np.exp(-(np.cos(a) / .2) ** 2) if np.sin(a) > 0 else 0), zz]); CC.append(np.array([.50, .17, .16]) * (.55 + .45 * t))
    for i in range(len(g) - 1):
        for j in range(m): a, b = i * m + j, i * m + (j + 1) % m; FF += [[a, b, b + m], [a, b + m, a + m]]
    e = (len(g) - 1) * m; FF += [[e, e + j, e + j + 1] for j in range(1, m - 1)]; out.append((np.array(VV), np.array(FF), np.array(CC), 'lower')); return out
