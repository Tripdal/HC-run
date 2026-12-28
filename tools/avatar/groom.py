"""Grooms for photo avatars: a long full beard and side-swept hair.
The beard is a volume first (an envelope), then wavy strands inside it that share clumps, then a haze
of single curly hairs around it. Normals come from the volume, not from the cards, and every vertex carries baked occlusion
and the strand direction (TANGENT) for the shine in src/render/hair.ts."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import lm, strands as S
from strands import nrm, sstep, STRIPS

ROWS = 1024


def _noise(rng, n, m, f):
    """n smooth random curves with m samples, about f bumps each, unit variance"""
    k = max(4, int(f) + 3); x = rng.standard_normal((n, k)); t = np.linspace(0, k - 1.001, m); i = t.astype(int); u = t - i; u = u * u * (3 - 2 * u); y = (x[:, i] * (1 - u) + x[:, np.minimum(i + 1, k - 1)] * u) * 1.25; return y


def atlas(kind, res=1024, seed=3, ss=3):
    """RGBA strand cards drawn hair by hair. v = 0 root, v = 1 tip. columns 0-1 dense, 2-3 medium, 4-5 airy, 6 a few single hairs, 7 solid.
    'beard': wavy hairs that curl more and more to the tip; 'hair': almost straight"""
    rng = np.random.default_rng(seed); R = res * ss; W = R // STRIPS; A = Image.new('L', (R, R), 0); Lu = Image.new('L', (R, R), 0); da, dl = ImageDraw.Draw(A), ImageDraw.Draw(Lu); bd = kind == 'beard'; M = 90
    n_ = [120, 105, 62, 50, 27, 20, 7] if bd else [95, 85, 56, 46, 26, 18, 7]
    for c in range(7):
        n = n_[c]; u0 = rng.uniform(.10, .90, n); amp = (rng.gamma(2.2, .15 if c > 3 else .11, n) + (.22 if c > 3 else .06)) * (1.25 if c == 6 else 1.) if bd else rng.gamma(2., .05, n) + (.05 if c > 3 else .0)
        ln = rng.uniform(.62, 1., n) if c < 4 else rng.uniform(.5, 1., n); st = rng.uniform(0, .10, n) ** 1.3 * (1 if c < 4 else 2); streak = rng.uniform(.35, 1., 8); H = _noise(rng, n, M, 5.5 if bd else 2.2); H2 = _noise(rng, n, M, 13. if bd else 5.)
        for i in np.argsort(rng.random(n)):
            s = np.linspace(0, 1, M); th = amp[i] * (H[i] * s ** .6 + .45 * H2[i] * s) * 1.5; tot = (ln[i] - st[i]) * R; dx = np.sin(th) * tot / M; dy = np.cos(th) * tot / M; y = st[i] * R + np.cumsum(dy); x = np.cumsum(dx); x = x - x[0] - np.polyval(np.polyfit(s, x - x[0], 1), s) * .75; x = u0[i] * W + x
            pull = .22 * s ** 1.5 * (0 if c > 3 else 1); x = x * (1 - pull) + W * .5 * pull; lo, hi = 3 * ss, W - 3 * ss; r = np.ptp(x); x = (x - x.min()) * min(1, (hi - lo) / r) + x.min(); x += max(0, lo - x.min()) - max(0, x.max() - hi)      # the whole curl fits its column
            w = ss * (rng.uniform(1.3, 2.2) if c < 4 else rng.uniform(1.1, 1.6)) * (1. if bd else 1.12); b = np.clip(streak[int(u0[i] * 7.99)] * rng.uniform(.7, 1.25), .18, 1.); pts = np.stack([x + c * W, y], 1)
            prof = np.clip(np.minimum(s / .05 + .45, (1 - s) / .45 + .25), 0, 1)
            for j in range(0, M - 3, 3):
                q = [tuple(p) for p in pts[j:j + 4]]; ww = max(1, int(round(w * prof[j + 1]))); da.line(q, fill=255, width=ww, joint='curve'); dl.line(q, fill=int(b * 150), width=ww + ss, joint='curve'); dl.line(q, fill=int(b * 255), width=max(1, ww - ss), joint='curve')
    da.rectangle([7 * W, 0, R, R], fill=255); dl.rectangle([7 * W, 0, R, R], fill=235); a = np.asarray(A, float).reshape(res, ss, res, ss).mean((1, 3)) / 255; q = (np.asarray(A) > 0) * 1.; l = (np.asarray(Lu, float) * q).reshape(res, ss, res, ss).mean((1, 3)) / 255 / np.maximum(q.reshape(res, ss, res, ss).mean((1, 3)), 1e-3)
    g = np.maximum(ndi.gaussian_filter(a, 8), 1e-4); fill = ndi.gaussian_filter(l * a, 8) / g; k = np.clip(a * 4, 0, 1); l = l * k + np.clip(fill, .2, .9) * (1 - k); return (np.dstack([np.clip(l, 0, 1) ** (1 / 1.8)] * 3 + [a]) * 255).round().astype(np.uint8)


def _prof(t, n, wroot, taper):
    """width along a card: narrow root, full middle, pointed tip. wroot and taper may differ per card"""
    a, b = (np.broadcast_to(x, n)[:, None] for x in (wroot, taper)); t = t[None]; return np.minimum(a + (1 - a) * np.clip(t / .25, 0, 1), b + (1 - b) * np.clip((1 - t) / .5, 0, 1) ** .8)


def cards(P, N, width, cr, ct, rng, cols, twist=.0, taper=.55, wroot=.6, round_=.30, fade=(.0, .12)):
    """ribbons along the paths P (n,K,3). N: soft normals of the volume. width: metres; colours linear rgb root / tip"""
    n, K, _ = P.shape; T = nrm(np.gradient(P, axis=1)); sd = nrm(np.cross(T, N)); a = (rng.standard_normal(n) * twist)[:, None, None]; sd = nrm(sd * np.cos(a) + np.cross(T, sd) * np.sin(a)); t = np.linspace(0, 1, K)
    w = np.broadcast_to(width, n)[:, None, None] * _prof(t, n, wroot, taper)[..., None] / 2; V = np.stack([P - sd * w, P + sd * w], 2); Nn = np.stack([nrm(N - sd * round_), nrm(N + sd * round_)], 2)
    c = cols if isinstance(cols, np.ndarray) else rng.choice(cols, n); fl = rng.random(n) < .5; e = .012; ln = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1); v0 = 1 - np.clip(ln / .062, .16, 1); uw = np.clip(np.broadcast_to(width, n) / .0095, .3, 1); uo = rng.random(n) * (1 - uw)      # hairs keep their real thickness and curl on short, narrow cards
    ua, ub = uo + e, uo + uw - e; u0 = (c + np.where(fl, ua, ub)) / STRIPS; u1 = (c + np.where(fl, ub, ua)) / STRIPS; UV = np.stack([np.stack([np.tile(u0[:, None], (1, K)), np.tile(u1[:, None], (1, K))], 2), np.repeat((v0[:, None] + (.998 - v0[:, None]) * t[None])[:, :, None], 2, 2)], -1); al = np.clip(.15 + (t[None] * ln[:, None] - fade[0]) / np.broadcast_to(fade[1], n)[:, None] / .03, 0, 1); al = np.repeat(al[:, :, None], 2, 2)
    C = np.repeat((cr[:, None] * (1 - t[None, :, None]) + ct[:, None] * t[None, :, None])[:, :, None], 2, 2); b = np.arange(n)[:, None] * K * 2 + np.arange(K - 1)[None] * 2; F = np.stack([np.stack([b, b + 1, b + 3], -1), np.stack([b, b + 3, b + 2], -1)], 2).reshape(-1, 3)
    return dict(v=V.reshape(-1, 3), f=F, n=Nn.reshape(-1, 3), c=C.reshape(-1, 3), s=np.repeat(np.arange(n), K * 2), t=np.tile(np.repeat(t, 2), n), uv=UV.reshape(-1, 2), tan=np.repeat(T[:, :, None], 2, 2).reshape(-1, 3), a=al.reshape(-1))


def join(gs):
    o = so = 0; tot = sum(len(g['v']) for g in gs); M = {}; F, Q = [], []
    for g in gs:
        F.append(g['f'] + o); Q.append(g['s'] + so)
        for k, d in g['m'].items(): M.setdefault(k, np.zeros((tot, 3)))[o:o + len(d)] = d
        o += len(g['v']); so += g['s'].max() + 1
    return dict({k: np.concatenate([g[k] for g in gs]) for k in ('v', 'n', 'c', 't', 'uv', 'tan', 'a')}, f=np.vstack(F), s=np.concatenate(Q), m=M)


def occlusion(gs, wt, solid, cell=.004, k=.55, floor=.16):
    """how much of the sky each strand vertex sees through the hair volume: soft density grid, 26 directions. returns a factor per group"""
    P = np.vstack([g['v'] for g in gs]); lo, hi = P.min(0) - .03, P.max(0) + .03; n = np.ceil((hi - lo) / cell).astype(int); D = np.zeros(n)
    for g, w in zip(gs, wt): i = ((g['v'] - lo) / cell).astype(int); np.add.at(D, tuple(i.T), w)
    D = ndi.gaussian_filter(D, 1.1); D = D / np.percentile(D[D > 1e-3], 85); q = solid[((solid > lo) & (solid < hi)).all(1)]; B = np.zeros(n); B[tuple(((q - lo) / cell).astype(int).T)] = 1; D = D + ndi.binary_dilation(B > 0) * .5
    d = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], float); w = .55 + .45 * d[:, 1] / np.linalg.norm(d, axis=1); d = nrm(d); G = np.zeros(n); tot = 0
    for e, we in zip(d, w):
        T = np.zeros(n)
        for r in (1.5, 3, 4.5, 6.5, 9): T += ndi.shift(D, -e * r, order=1, mode='constant') * (1.5 if r < 6 else 2.2)
        G += we * np.exp(-k * T); tot += we
    G /= tot; return [np.clip(floor + (1 - floor) * ndi.map_coordinates(G, ((g['v'] - lo) / cell - .5).T, order=1) / np.percentile(ndi.map_coordinates(G, ((P - lo) / cell - .5).T, order=1), 92), 0, 1.1) for g in gs]


def clumps(p, G, rng):
    """assign every root to one of G guides; returns index of the guide root and the clump number"""
    g = rng.choice(len(p), min(G, len(p)), replace=False); _, j = cKDTree(p[g]).query(p); return g[j], j


def lone(P, k, d):
    """fold up hairs that stand alone, away from the others"""
    o = cKDTree(P[:, 0]).query(P[:, 0], k=k + 1)[0][:, k]; o = o > d * np.median(o); P[o] = P[o][:, :1] + (P[o] - P[o][:, :1]) * 1e-4; return P


def offlip(P, lip, mw):
    """hairs that would cross the lower lip or hang into the open mouth end above it"""
    o = ((np.abs(P[..., 0] - lip[0]) < mw * .93) & (P[..., 1] < lip[1] - .0005) & (P[..., 1] > lip[1] - .0125)); K = P.shape[1]; e = np.where(o.any(1), np.maximum(o.argmax(1) - .8, 1e-3), K - 1); x = np.linspace(0, 1, K)[None] * e[:, None]; i = np.minimum(x.astype(int), K - 2); u = (x - i)[..., None]; r = np.arange(len(P))[:, None]; return P[r, i] * (1 - u) + P[r, i + 1] * u


def tones(cols, w, n, rng, var): return S.mix(cols, w, n, rng, var)


# ------------------------------------------------------------------ beard
# neutral shape, all lengths in metres. A photo avatar overrides single entries with "groom": {...} in its private json
DEF = dict(env=dict(y=[-.050, -.044, -.034, -.022, -.010, .0, .020, .045, .070, .10], side=[.010, .036, .052, .062, .068, .071, .073, .075, .079, .088], front=[.045, .060, .070, .080, .086, .090, .092, .092, .092, .092], z0=.072),      # beard volume: heights over the chin, half width, depth in front of z0
           cheek_line=[-.003, -.005, .004, .004, .015, .045, .020], cheek_x=[.046, .058, .068], length=[.035, .050, .050, .042, .032, .022, .012], length_y=[-.03, .0, .02, .045, .065, .09, .11],
           patch=[.025, .013, .010], patch_edge=[.024, .014, .012], patch_soft=[-1.2, -.8], patch_mid=.012, patch_side=.1, patch_top=.010, patch_tone=1., patch_bare=.35, halo=700, strip_y=[-.050, -.025, .0, .030], strip_front=[.052, .040, .032, .030], strip_top=.040, hl=.08, sideburn_grey=0., sideburn_y=[.07, .10],      # the thin area under the lower lip: half width, distance under the mouth, half height
           must_top=[-.0050, -.0035, -.0050, -.0100, -.0150], must_len=[.013, .018, .026, .032, .032], must_dir=[1.3, .85, .65, .95, 1.35], must_tone=1.4, must_open=.35, clump_var=.30, clump_tilt=.35, root_dark=.7,      # moustache from the middle to the corners
           front=.062, temple_up=.0, part=-.030, grey_k=0., grey_w=.42, grey_y=[-.066, -.022], grey_az=[40, 60], hair_length=[.015, .030, .045, .055, .058], hair_volume=[1.5, 1.4, 1.4, 1.3, 1.1], sweep=[.25, .30], fringe_low=0., part_soft=.010)


def conf(s): return {**DEF, **s.get('groom', {})}


def envelope(E, HD, phi, y):
    """radius of the beard volume around the vertical axis through the jaw. y relative to the chin"""
    a = np.interp(y, E['y'], E['side']); b = np.interp(y, E['y'], E['front']); s, c = np.abs(np.sin(phi)), np.cos(phi); q = 2.25; fr = np.where(c > 0, b, .035); return (np.abs(s / a) ** q + np.abs(c / fr) ** q) ** (-1 / q)


def inside(HD, mw):
    """skin behind the lips: roots there would lie on the lower lip as black spots when the mouth opens"""
    v, lip = HD.v, HD.lip; u = np.unique(HD.f); q = u[(np.abs(v[u, 0] - lip[0]) < mw * 1.3) & (np.abs(v[u, 1] - lip[1]) < .032) & (v[u, 2] > lip[2] - .09)]; t = cKDTree(v[q, :2]); o = np.zeros(len(v), bool)
    o[q] = [v[i, 2] < v[q[n], 2].max() - .0075 for i, n in zip(q, t.query_ball_point(v[q, :2], .0035))]; return o


def region(HD, C, soft=1.):
    """density of beard roots on the skin: fades over the cheeks instead of ending at a line"""
    v, L = HD.v, HD.L; x = np.abs(v[:, 0] - L[2][0]); mw = np.ptp(L[lm.LIPS_OUT][:, 0]) / 2; lip = HD.lip; e = HD.ear
    line = np.interp(x, [0, mw * .9, mw * 1.35, *C['cheek_x'], e[0]], np.array([L[2][1], L[2][1], lip[1], lip[1], lip[1], lip[1], e[1]]) + C['cheek_line'])
    d = sstep(line - v[:, 1], -.010 * soft, .016 * soft); m = np.linalg.norm((v - lip) / [mw * .98, .0080, .02], axis=1); lips = sstep(m, .95, 1.2); neck = sstep(v[:, 1] - (HD.chin[1] - .034), -.008, .010) * sstep(v[:, 2] - (e[2] + .010), -.006, .005)
    ear = np.linalg.norm((np.c_[x, v[:, 1:]] - e) / [.03, .023, .017], axis=1) > 1; return d * lips * neck * ear * ~inside(HD, mw)


def pin(rng, C, at):
    """optional saved generator state (groom.pin): layers after this point stay the same when the layers before it change"""
    if at in C.get('pin', {}): q = C['pin'][at]; rng.bit_generator.state = dict(bit_generator='PCG64', state=dict(state=int(q[0]), inc=int(q[1])), has_uint32=q[2], uinteger=q[3])


def beard(HD, s, rng, morphs):
    v, f, L = HD.v, HD.f, HD.L; cx = L[2][0]; lip, chin = HD.lip, HD.chin; mw = np.ptp(L[lm.LIPS_OUT][:, 0]) / 2; C = conf(s); E = C['env']; z0 = E['z0']; pw, py, ph_ = C['patch']; ew, ey, eh = C['patch_edge']; w = region(HD, C); wf_ = w; up_ = v[:, 1] - chin[1]; w = w * (1 - sstep(up_, .058, .076)); bc = s['beard_cols']; bw = s.get('beard_w', [4, 3, 1, 3]); out, wt, must_ = [], [], []
    must = (v[:, 1] > lip[1] + .0005) & (np.abs(v[:, 0] - cx) < mw * 1.30) & (v[:, 2] > lip[2] - .035); under = sstep(-np.hypot((v[:, 0] - cx) / pw, (v[:, 1] - lip[1] + py) / ph_), C['patch_soft'][0], C['patch_soft'][1] - .05) * (v[:, 2] > lip[2] - .035) * (v[:, 1] < lip[1])
    def _envn(E, ph, y):
        h = 2e-3; r = envelope(E, HD, ph, y); dr = (envelope(E, HD, ph + .03, y) - envelope(E, HD, ph - .03, y)) / .06; dy = (envelope(E, HD, ph, y + h) - envelope(E, HD, ph, y - h)) / (2 * h); e = np.stack([np.sin(ph), 0 * ph, np.cos(ph)], -1); t = np.stack([np.cos(ph), 0 * ph, -np.sin(ph)], -1); return nrm(e - t * (dr / r)[..., None] * .7 - np.array([0, 1, 0]) * np.clip(dy, -1.2, 1.2)[..., None] * .7)
    def add(P, N, width, cols, c0, c1, fi, bcy, weight=1., **k):
        g = cards(P, N, width, c0, c1, rng, cols, **k); g['m'] = S.follow(morphs, v, f, fi, bcy, g['s']); out.append(g); wt.append(weight)
    def surf(P, clear):      # keep out of the skin and the shirt
        n, K, _ = P.shape; q = P[:, 1:].reshape(-1, 3); c = np.broadcast_to(np.asarray(clear)[:, None] if np.ndim(clear) else clear, (n, K - 1)).ravel()
        for _ in range(2): sd, sn, dist = HD.skin.query(q); m = (sd < c) & (dist < .045); q[m] += sn[m] * (c[m] - sd[m])[:, None]
        P[:, 1:] = q.reshape(n, K - 1, 3); return P
    def main(n, K, width, cols, rho, frizz, lenk, tw, tone, G, clump, weight, tip=1.15, dens=1., curl=0., spread=0., over=0., taper=.30, turns=(.4, .13), reach=.019):
        p, nn, fi, b = S.roots(v, f, w * ~must * (1 - .93 * under) * dens, n, rng); y0 = p[:, 1] - chin[1]; ph = np.arctan2(p[:, 0] - cx, p[:, 2] - z0); r0 = np.hypot(p[:, 0] - cx, p[:, 2] - z0); gi, j = clumps(p, G, rng); x = np.abs(p[:, 0] - cx); a = np.abs(ph)
        ln = np.interp(y0, C['length_y'], C['length']) * np.interp(a, [0, .8, 1.5], [1., .97, .88]) * s.get('beard_len', 1.); ln = ln * lenk * (.68 + .5 * rng.random(n)); ln = np.minimum(ln, y0 - (E['y'][0] - over * rng.random(n) + .012 * (a / 1.4) ** 2) + rng.normal(0, .005, n)); ln = np.maximum(ln, .008)
        ro = rng.uniform(rho[0], rho[1], n); t = np.linspace(0, 1, K)[None]; d = ln[:, None] * t; y = y0[:, None] - ln[:, None] * (t - .10 * np.sin(np.pi * t)); pg = ph[gi][:, None]; k = clump * t ** 1.3; ps = ph[:, None] * (1 - k) + (pg + (ph - ph[gi])[:, None] * .25) * k; ps = ps * (1 + spread * t)
        en = envelope(E, HD, ps, y); full = r0[:, None] * (1 - ro[:, None]) + en * ro[:, None]; tgt = np.maximum(full, np.minimum(r0[:, None] + .0035 + .004 * ro[:, None], en + .004)); g = sstep(d, 0, .030); r = r0[:, None] * (1 - g) + tgt * g
        fz = frizz * np.minimum(d / .035, 1.2); f_ = K * .22; nA, nB = _noise(rng, G, K, f_)[j], _noise(rng, G, K, f_)[j]; oA, oB = _noise(rng, n, K, f_), _noise(rng, n, K, f_); r = r + fz * (.6 * nA + .7 * oA) * .8; ps = ps + fz * (.7 * nB + .7 * oB) / .085
        if curl: u = rng.random(n)[:, None] * 6.28; fr = rng.uniform(turns[0], turns[1] * K, n)[:, None]; c_ = curl * (.4 + rng.random(n))[:, None] * t ** 1.2; r = r + c_ * (np.sin(fr * t * 6.28 + u) - np.sin(u)); y = y + c_ * .8 * (np.cos(fr * t * 6.28 + u) - np.cos(u)); ps = ps + c_ * rng.choice([-1, 1], n)[:, None] * .7 * (np.cos(fr * t * 6.28 + u) - np.cos(u)) / .085
        P = np.stack([cx + np.sin(ps) * r, chin[1] + y, z0 + np.cos(ps) * r], -1); P[:, 0] = p - nn * .0008; P0 = P.copy(); P = surf(P, .0012 + .003 * ro); far = np.linalg.norm(P - P0, axis=2).max(1) > .016; far |= (np.abs(P[:, :, 0] - cx) > max(E['side']) + reach - .012 * (np.abs(ps) > 1.35)).any(1); P[far] = P[far][:, :1] + (P[far] - P[far][:, :1]) * 1e-4;      # nothing lies about on the shoulders
        N = _envn(E, ps, y); g_ = sstep(d, 0, .020)[..., None]; N = nrm(nn[:, None] * (1 - g_) + N * g_)
        c = tones(bc, bw, G, rng, .16)[j] * .6 + tones(bc, bw, n, rng, .20) * .4; c = c * tone * np.exp(np.clip(rng.normal(0, C['clump_var'], G), -9, .22) - C['clump_var'] ** 2 / 2)[j][:, None] * np.exp(np.clip(rng.normal(0, C['clump_var'] * .7, n), -9, .45))[:, None]; tl_ = (rng.normal(0, C['clump_tilt'] * .7, G)[j] + rng.normal(0, C['clump_tilt'] * .6, n))[:, None]; N = nrm(N + np.stack([np.cos(ps), 0 * ps, -np.sin(ps)], -1) * tl_[..., None]); hl = rng.random(n) < C['hl']; c[hl] *= 1.25; lu = c.mean(1); c = c * np.minimum(1, np.percentile(lu, 90) / lu)[:, None]; un_ = (sstep(-np.hypot((v[:, 0] - cx) / ew, (v[:, 1] - lip[1] + ey) / eh), *C['patch_soft'])[f[fi]] * b).sum(1); ed_ = np.clip(((w * dens)[f[fi]] * b).sum(1) * (1 - .65 * un_) - .75 * rng.random(n) ** 2, 0, 1); edge = np.where(ed_ - S.sstep(y0, .048, .072) * rng.random(n) * 1.6 > .40, 0, 1); cc = np.where(edge, rng.choice([4, 5, 5, 6], n), rng.choice(cols, n)); rim = sstep(-((wf_[f[fi]] * b).sum(1) * (1 - .7 * un_)), -.95, -.55); wd = width * (.7 + .6 * rng.random(n)) * np.interp(ln, [.008, .035], [.42, 1.]) * np.where(edge, .8, 1) * np.interp(y0, [.030, .062], [1., .38]); cc = np.where((y0 > .042) & (cc < 3), rng.choice([3, 4], n), cc); wd = wd * (1 - .45 * rim); add(P, N, wd, cc, c * C['root_dark'], c * tip, fi, b, weight, twist=tw, wroot=.55 - .40 * rim, taper=taper * (.6 + .8 * rng.random(n)), fade=(.0, .12 + rim * rng.uniform(.1, .9, n)))
    q = s.get('beard_n', 1.); I = lambda n: int(n * q)
    solid = sstep(w, .45, .9)
    main(I(330), 5, .0190, [0, 1], (.25, .72), .0015, .92, .25, .62, 260, .25, 1., dens=solid, taper=.6)                    # dark filling
    main(I(1380), 8, .0104, [0, 1, 2, 3], (.55, .98), .0032, 1.0, .6, 1.02, 420, .40, 1., 1.35, dens=.12 + .88 * solid)              # the body, in clumps
    main(I(1350), 8, .0056, [2, 3, 3, 4], (.82, 1.08), .0060, 1.04, 1.0, 1.25, 480, .34, .45, 1.6, curl=.0045, over=.006, taper=.12)      # wavy locks on the surface: they carry the light and the gaps
    main(I(380), 8, .0100, [4, 5, 6, 6], (.94, 1.14), .0100, 1.08, 1.4, 1.6, 820, .0, .08, 1.5, curl=.0075, spread=.04, over=.012)          # soft haze close to the volume
    main(I(C['halo']), 10, .0034, [2, 3, 3, 4], (1.06, 1.45), .0060, 1.10, 1.2, 1.25, 4000, .0, .03, 1.7, curl=.0052, spread=.05, over=.032, taper=.25, turns=(.9, .19), reach=.046)      # frizzy halo: narrow cards with a few curly hairs each, seen against the background
    # sideburn: one closed strip in front of the ear, from under the hair down into the beard. Only its front edge is soft
    e = HD.ear; dz = v[:, 2] - e[2]; he = v[:, 1] - e[1]; fr_ = np.interp(he, C['strip_y'], C['strip_front']); bk_ = np.interp(he, [-.044, -.032, -.018], [.018, .008, .0]); strip = sstep(fr_ - dz, -.005, .007) * sstep(dz - bk_, -.003, .003) * sstep(up_, .030, .048) * sstep(C['strip_top'] - he, -.004, .008) * (np.abs(v[:, 0] - cx) > .045) * (1 - HD.earm)
    for n, wd, cols, lay, tone in ((I(330), .0068, [0, 1], .0010, .95), (I(560), .0042, [1, 2, 3], .0026, 1.1), (I(560), .0030, [3, 3, 4, 4], .0044, 1.3)):
        K = 6; p, nn, fi, b = S.roots(v, f, np.where(strip > (.35 if lay < .002 else .04), strip, 0) ** (1.6 if lay < .002 else .8), n, rng); in_ = sstep((strip[f[fi]] * b).sum(1), .15, .85); ln = .020 + .016 * rng.random(n); q_ = p.copy(); P = np.zeros((n, K, 3)); N = np.zeros((n, K, 3)); P[:, 0] = p - nn * .0008; N[:, 0] = nn; j_ = rng.normal(-.10, .16, n)
        for k in range(1, K):
            _, sn, _ = HD.skin.query(q_); g = np.stack([np.zeros(n), -np.ones(n), j_], 1); g = nrm(g - (g * sn).sum(1, keepdims=True) * sn); q_ = q_ + g * (ln / (K - 1))[:, None]; sdv, sn, _ = HD.skin.query(q_); need = .0008 + lay * (.3 + .8 * rng.random(n)) * min(1, k / 2.5); q_ = q_ + sn * (need - sdv)[:, None]; P[:, k] = q_; N[:, k] = sn
        P += np.cross(nrm(np.gradient(P, axis=1)), N) * (_noise(rng, n, K, 2) * .0010 * np.linspace(0, 1, K)[None])[..., None]; c = tones(bc, bw, n, rng, .25) * tone; k_ = C['sideburn_grey'] * sstep(p[:, 1] - chin[1], *C['sideburn_y']); gk = rng.random(n) < k_; hc = tones(s['hair_cols'], [3, 2, 2], n, rng, .2) * .8; u_ = np.clip(sstep(p[:, 1] - chin[1], *C['sideburn_y']) * 1.3 - .15 + rng.normal(0, .15, n), 0, 1)[:, None]; c = c * (1 - u_) + hc * u_; c = np.where(gk[:, None], tones(s['grey'], [2, 3, 3], n, rng, .2) * .75, c); add(P, N, wd * (.7 + .6 * rng.random(n)) * (.38 + .62 * in_), np.where(in_ > .75, rng.choice(cols, n), rng.choice([3, 4, 4, 5], n)), c * .8, c * 1.25, fi, b, .3, twist=.3, taper=.15, wroot=.45, fade=(.0, .15 + .5 * (1 - in_)))
    # cheeks: short single hairs that thin out upwards, so there is no edge
    n = I(1900); fade = region(HD, C, 1.5); ed = np.clip(fade * (1.15 - w) * 2.2, 0, 1) ** 1.3 * ~must * (1 - under); p, nn, fi, b = S.roots(v, f, ed + 1e-9, n, rng); y0 = p[:, 1] - chin[1]; ln = rng.uniform(.004, .008, n) + .008 * rng.random(n) * (fade[f[fi]] * b).sum(1); t = np.linspace(0, 1, 4)[None, :, None]; x_ = np.sign(p[:, 0] - cx)
    dr = nrm(np.stack([x_ * .30 + rng.normal(0, .35, n), -np.ones(n), rng.normal(0, .2, n) - .15], 1)); dr = nrm(dr - (dr * nn).sum(1, keepdims=True) * nn); P = p[:, None] + dr[:, None] * ln[:, None, None] * t + nn[:, None] * (ln[:, None, None] * .22 * t); P = lone(surf(P, .0005), 5, 2.2); c = tones(bc, bw, n, rng, .30) * 1.05; add(P, np.repeat(nn[:, None], 4, 1), .0034 * (.6 + .8 * rng.random(n)), [3, 4, 4, 5, 5], c, c * 1.3, fi, b, .05, twist=.2, taper=.15, wroot=.4, fade=(.0, .10))
    # below the lower lip: short, brown, soft; bare skin towards the corners
    n = I(2100); mid = np.exp(-((v[:, 0] - cx) / C['patch_mid']) ** 2); p, nn, fi, b = S.roots(v, f, under * (.3 + .7 * w) * ~inside(HD, mw) * (C['patch_side'] + mid) * sstep(lip[1] - C['patch_top'] - v[:, 1], -.003, .007) + 1e-9, n, rng); ln = (.010 + .009 * rng.random(n)) * (1 + 1.1 * sstep(lip[1] - .018 - p[:, 1], 0, .008)); dr = nrm(np.stack([(p[:, 0] - cx) * 22 + rng.normal(0, .3, n), -np.ones(n), rng.normal(.1, .2, n)], 1)); dr = nrm(dr - (dr * nn).sum(1, keepdims=True) * nn * .8)
    P = p[:, None] + dr[:, None] * ln[:, None, None] * t + nn[:, None] * (ln[:, None, None] * .25 * t); P = surf(P, .0004); c = tones(bc, bw, n, rng, .3) * C['patch_tone'] * [1.1, 1., .9]; add(P, np.repeat(nn[:, None], 4, 1), .0050 * (.6 + .8 * rng.random(n)), [1, 2, 3, 3, 4], c, c * 1.3, fi, b, .1, twist=.3, taper=.12, wroot=.35)
    # hairs from both sides lean over the bare skin, so the beard has no straight inner border
    n = I(520); side = under * (1 - under) * 4 * (np.abs(v[:, 0] - cx) > C['patch_mid']) * region(HD, C); p, nn, fi, b = S.roots(v, f, side + 1e-9, n, rng); x_ = np.sign(p[:, 0] - cx); dr = nrm(np.stack([-x_ * rng.uniform(-.1, .7, n), -np.ones(n), rng.uniform(.1, .5, n)], 1)); dr = nrm(dr - (dr * nn).sum(1, keepdims=True) * nn * .7); ln = rng.uniform(.007, .017, n)
    P = surf(p[:, None] + dr[:, None] * ln[:, None, None] * t + nn[:, None] * (ln[:, None, None] * .3 * t), .0006); P = offlip(P, lip, mw); c = tones(bc, bw, n, rng, .3) * 1.1; add(P, np.repeat(nn[:, None], 4, 1), .0034 * (.6 + .8 * rng.random(n)), [2, 3, 4, 4], c * .9, c * 1.4, fi, b, .1, twist=.3, taper=.1, wroot=.35)
    pin(rng, C, 'must')
    # moustache: from the philtrum out and down over the corners into the beard, one full sweep on each side
    for n, wd, cols, lay, tone in ((I(300), .0044, [0, 1], .0016, .8), (I(900), .0030, [1, 2, 2, 3], .0036, 1.05), (I(620), .0024, [2, 3, 3, 4], .0058, 1.35)):
        K = 7; xm = np.abs(v[:, 0] - cx) / mw; mtop = np.interp(xm, [0, .25, .6, 1., 1.3], L[2][1] + np.array(C['must_top'])); p, nn, fi, b = S.roots(v, f, region(HD, C) * must * sstep(mtop - v[:, 1], -.0015, .0015) + 1e-9, n, rng); sd = np.where(p[:, 0] > cx + rng.normal(0, .0036, n), 1., -1.); x = np.abs(p[:, 0] - cx) / mw; h = np.clip((p[:, 1] - lip[1]) / .020, 0, 1); ln = np.interp(x, [0, .2, .5, .9, 1.3], C['must_len']) * (.64 + .36 * h) * (.72 + .45 * rng.random(n)); gi, j = clumps(p, 46, rng); jt = rng.normal(0, .16, n) + rng.normal(0, .16, 46)[j]
        P = np.zeros((n, K, 3)); N = np.zeros((n, K, 3)); P[:, 0] = p - nn * .0008; N[:, 0] = nn; q_ = p.copy()
        for k in range(1, K):
            u = k / (K - 1); xx = np.abs(q_[:, 0] - cx) / mw; an = np.interp(xx, [0, .35, .8, 1.15, 1.6], C['must_dir']) + jt * (1 - .5 * u) - .05 * h; sdv, sn, _ = HD.skin.query(q_); g = np.stack([sd * np.cos(an), -np.sin(an), .10 + 0 * an], 1); g = nrm(g - (g * sn).sum(1, keepdims=True) * sn * .9); q_ = q_ + g * (ln / (K - 1))[:, None]; sdv, sn, _ = HD.skin.query(q_); need = .0010 + lay * (.35 + .65 * rng.random(n)) * np.sin(np.pi * min(1, u * .8 + .12)) ** .7; q_ = q_ + sn * (need - sdv)[:, None] * np.where(sdv < need, 1., .5)[:, None]; P[:, k] = q_; N[:, k] = sn
        wv = np.linspace(0, 1, K)[None] * .0011; P[:, :, 1] += wv * _noise(rng, 46, K, 3)[j] * 1.2; P += N * (wv * _noise(rng, n, K, 3.5))[..., None]; P = offlip(P, lip, mw); c = (tones(bc, bw, 46, rng, .15)[j] * .5 + tones(bc, bw, n, rng, .2) * .5) * tone * C['must_tone']; c *= np.exp(rng.normal(0, C['clump_var'], 46))[j][:, None]; c[rng.random(n) < .12] *= 1.6; must_.append(len(out)); add(P, nrm(N * .8 + [0, .25, .35] + sd[:, None, None] * rng.normal(.1, .25, (n, 1, 1)) * np.array([1, 0, 0])), wd * (.6 + .7 * rng.random(n)), cols, c * .8, c * 1.35, fi, b, .3, twist=.35, taper=.08, wroot=.4)
    pin(rng, C, 'end'); oc = occlusion(out, wt, HD.skin.P[::3], floor=s.get('beard_floor', .20))
    for i, (g, o) in enumerate(zip(out, oc)): g['c'] = g['c'] * (C['must_open'] + (1 - C['must_open']) * o if i in must_ else o)[:, None]      # the lip under the nose is not a cave
    soul = np.exp(-((v[:, 0] - cx) / C['patch_mid']) ** 4) * sstep(lip[1] - C['patch_top'] - v[:, 1], -.002, .006) * (v[:, 1] > chin[1] - .01) * (v[:, 2] > lip[2] - .035) * ~inside(HD, mw)
    return join(out), np.maximum(np.maximum(region(HD, C), strip * .9), soul * .9) * (1 - C['patch_bare'] * under * (1 - np.exp(-((v[:, 0] - cx) / C['patch_mid']) ** 2))) * np.maximum(1 - .8 * sstep(up_, .052, .075), strip * .95)


# ------------------------------------------------------------------ hair
def hair(HD, s, rng, morphs):
    """short to medium, parted on one side, fringe swept across, straight sides"""
    C = conf(s); v, f = HD.v, HD.f; cx = HD.cx; k_ = sstep(v[:, 0] - cx - C['part'], .010, .050); low = C['fringe_low'] * k_
    def scalp(front, **k): return HD.scalp(front=front, **k) if not C['fringe_low'] else np.max([HD.scalp(front=front - C['fringe_low'] * i / 6, **k) * (k_ >= i / 6 - 1e-9) for i in range(7)], 0)      # the hairline may dip on the fringe side
    w = scalp(front=C['front'], temple=C['temple_up'], side=-.010, nape=-.055, soft=.005, recess=s.get('recess', .0)); part = cx + C['part']; out, wt = [], []; ye = HD.ear[1]
    def cols(p, n, G, j):
        az, _ = HD.polar(p); a = np.abs(az); y = p[:, 1] - HD.brow; k = sstep(-y, *C['grey_y']) * sstep(a, *C['grey_az']) * (1 - .6 * sstep(a, 118, 150)) * C['grey_k']; c = tones(s['hair_cols'], [3, 2, 2], G, rng, .12)[j] * .6 + tones(s['hair_cols'], [3, 2, 2], n, rng, .18) * .4; cg = tones(s['grey'], [4, 3, 2], n, rng, .14); m = rng.random(n) < k; mx = rng.uniform(.65, 1., n)[:, None]; return np.where(m[:, None], (cg * mx + c * (1 - mx)) * np.exp(rng.normal(0, .22, n))[:, None], c), m
    def comb(p, n, t, pj, wl):
        az, el = HD.polar(p); a = np.abs(az); sx = np.sign(p[:, 0] - cx); fz = np.clip(1 - a / 75, 0, 1); top = sstep(p[:, 1], HD.brow + .040 - .020 * fz, HD.brow + .078 - .024 * fz)[:, None]; sw = np.tanh((p[:, 0] - pj) / .008); right = sw > 0; lowf = 1 - sstep(p[:, 1], HD.brow + .058, HD.brow + .082); fr = np.clip(1 - a / 80, 0, 1)
        g1 = np.stack([np.where(right, .95, -.75), np.where(right, -.04 - (C['sweep'][0] + C['sweep'][1] * t) * fr * lowf, -.35), np.where(right, .30 * fr - .25 * (1 - fr), -.42)], 1); g2 = np.stack([sx * .04, -np.ones(len(p)), np.where(a > 105, .0, np.interp(p[:, 1] - ye, [0, .04], [-.02, -.16]))], 1)
        g = nrm(g1) * top + g2 * (1 - top); g = g + wl * .22; g = g - (g * n).sum(1, keepdims=True) * n; return nrm(g)
    ln_ = lambda p: np.interp(p[:, 1] - HD.brow, [-.05, -.01, .03, .06, .10], C['hair_length']) * np.interp(np.abs(HD.polar(p)[0]), [0, 40, 70, 180], [.80, .95, 1., .85]) * s.get('hair_len', 1.)
    def layer(n, wd, K, cl, lay, tone, G, clump, tw, weight, wild, region_=None, lk=1., lift=.35):
        r = w if region_ is None else region_; r = np.where(r > .12, r, 0); p, nn, fi, b = S.roots(v, f, r + 1e-9, n, rng); gi, j = clumps(p, G, rng); jt = rng.normal(0, C['part_soft'], G)[j] + rng.normal(0, .005, n); wl = (rng.standard_normal((G, 3))[j] * .7 + rng.standard_normal((n, 3)) * .5) * wild; ln = ln_(p) * lk * (.74 + .4 * rng.random(n)); a = np.abs(HD.polar(p)[0])
        h = lay * (.3 + .8 * rng.random(n)) * np.interp(a, [0, 40, 75, 120, 180], C['hair_volume']); P = np.zeros((n, K, 3)); N = np.zeros((n, K, 3)); P[:, 0] = p - nn * .0008; N[:, 0] = nn; q = p.copy(); d = None
        for k in range(1, K):
            u = k / (K - 1); sd, sn, _ = HD.skin.query(q); g = comb(q, sn, u, part + jt, wl); g = nrm(g + sn * lift * (1 - u) ** 2 * (k < 3)); d = g if d is None else nrm(d * .5 + g * .5); q = q + d * (ln / (K - 1))[:, None]; sd, sn, dist = HD.skin.query(q); need = .0012 + h * min(1, u * 2.4); ok = dist < .05; mv = np.where(sd < need, need - sd, (need - sd) * .45) * ok; q = q + sn * mv[:, None]; P[:, k] = q; N[:, k] = sn
        t = np.linspace(0, 1, K)[None, :, None]; P = P + (P[gi] - P) * clump * t ** 1.4 * (np.linalg.norm(P[gi][:, -1] - P[:, -1], axis=1) < .03)[:, None, None]; nz = _noise(rng, G, K, 2.2)[j] * .7 + _noise(rng, n, K, 2.6) * .5; sv = nrm(np.cross(nrm(np.gradient(P, axis=1)), N + 1e-6)); P = P + sv * (nz * np.interp(a, [30, 80], [.0034, .0020])[:, None] * np.linspace(0, 1, K)[None] ** .7)[..., None]
        near = cKDTree(p).query(p, k=9)[0][:, 8]; e_ = np.interp(near / np.median(near), [1.25, 1.9], [1, 0]); wr = (r[f[fi]] * b).sum(1); e_ = np.minimum(e_, np.interp(wr / max(1e-6, np.percentile(wr, 95)), [.25, .85], [0, 1])); thin_ = rng.random(n) > e_; cl_ = np.where(thin_, rng.choice([4, 5, 5, 6], n), rng.choice(cl, n))
        c, gm = cols(p, n, G, j); c = c * tone; g_ = cards(P, nrm(N + [0, .12, 0]), wd * np.where(gm, C['grey_w'], 1.) * (.7 + .6 * rng.random(n)) * np.interp(ln, [.012, .035], [.5, 1.]) * np.where(thin_, .7, 1), c * .8, c * 1.12, rng, cl_, twist=tw, taper=.6, wroot=.7); g_['m'] = {}; out.append(g_); wt.append(weight)
    q = s.get('hair_n', 1.); I = lambda n: int(n * q)
    layer(I(650), .0130, 5, [0, 1], .0022, .72, 200, .1, .1, 1., .25); layer(I(1300), .0100, 6, [0, 1, 2, 3], .0058, 1., 260, .35, .35, 1., .5); layer(I(620), .0095, 7, [3, 4, 5], .0078, 1.1, 260, .2, .5, .4, .8, lk=1.05); layer(I(170), .0100, 7, [5, 6], .0090, 1.1, 120, 0., .8, .1, 1.3, lk=1.0, lift=.45)
    az, _ = HD.polar(v); yl = v[:, 1] - HD.brow; edge = sstep(scalp(front=C['front'] - .004, temple=C['temple_up'] + .002, side=-.012, nape=-.055, soft=.008, recess=s.get('recess', .0)), .05, .6) * (1 - sstep(w * 1., .75, 1.) * .8) * (np.abs(az) < 75)
    layer(I(420), .0070, 6, [3, 4, 5, 5], .0022, 1.05, 120, .1, .3, .2, .5, region_=edge, lk=.8)                        # soft hairline
    sw_ = w * sstep(v[:, 0] - part, -.006, .006) * (yl + low > .052) * (yl + low < .080) * (np.abs(az) < 62) * (v[:, 2] > HD.eye[2] - .07); layer(I(420), .0088, 8, [1, 2, 3, 3], .0050, 1., 70, .45, .35, 1., .45, region_=sw_ + 1e-9, lk=1.05, lift=.7)      # the fringe itself
    fr = edge * sstep(v[:, 0] - part, -.004, .012) * (yl > .045) * (np.abs(az) < 45); layer(I(70), .0080, 7, [5, 6, 6], .0040, 1.1, 24, .3, .5, .1, 1.3, region_=fr + 1e-9, lk=.62)      # thin wisps on the forehead
    oc = occlusion(out, wt, HD.skin.P[::3], floor=.34, k=.45)
    for g, o in zip(out, oc): g['c'] = g['c'] * o[:, None]
    return join(out), w
