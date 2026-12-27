#!/usr/bin/env python
"""Avatar builder.
  build.py player [--photo input/players/player.jpg]   photo avatar -> data/avatars/
  build.py default_m1 scammer1 ...                      built-in avatars -> public/avatars/
Everything runs locally; nothing is uploaded."""
import argparse, json, os, subprocess, sys, pickle
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); ROOT = os.path.abspath(HERE + '/../..')
ASSETS = os.environ.get('AVATAR_ASSETS', ROOT + '/assets-src/mint'); CACHE = os.environ.get('AVATAR_CACHE', ROOT + '/data/avatars/.cache')
import mh, glb, lm, garment as G, head as H, parts, strands as S, prints, costume
from specs import SPECS, PLAYER
A_ = lambda n: glb.read(f'{ASSETS}/{n}.glb')[0]


from scipy.spatial import cKDTree


def cached(key, fn, use=True):
    os.makedirs(CACHE, exist_ok=True); p = f'{CACHE}/{key}.pkl'
    if use and os.path.exists(p): return pickle.load(open(p, 'rb'))
    r = fn(); slim = lambda x: x.astype(np.float32) if isinstance(x, np.ndarray) and x.dtype == np.float64 and x.size > 2e6 else {k: slim(y) for k, y in x.items()} if isinstance(x, dict) else tuple(slim(y) for y in x) if isinstance(x, tuple) else x
    pickle.dump(slim(r), open(p, 'wb')); return r


def base_body(s):
    return mh.apply_targets(mh.base()['v'], {**mh.macro(s['gender'], s['age'], s['muscle'], s['weight'], s['height'], s.get('race')), **s.get('targets', {})}) * mh.SCALE


PEEL = ('gray_cardigan_sweater', 'long_sleeve_t_shirt')   # scans whose inner layer shows at the neck


def hand_points(R, v, J):
    tips, nails = [], []; W = mh.weights(); u = np.unique(H.topo()['f']); r, _ = mh._rig()
    for s in ('Left', 'Right'):
        for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
            t = r[f'mixamorig:{s}Hand{f}3']; b = v[mh.group_verts(t['head']['cube_name'])].mean(0) if t['head']['strategy'] == 'CUBE' else v[t['head']['vertex_indices']].mean(0); e = v[t['tail']['vertex_indices']].mean(0) if 'vertex_indices' in t['tail'] else v[mh.group_verts(t['tail']['cube_name'])].mean(0)
            tips.append(e); d = S.nrm(e - b); h = J[mh.BI[s + 'Hand']]; k = J[mh.BI[s + 'Fingers']]; 
            for q in (b, ): tips.append(q)
    R['tips'] = np.array(tips); R['nails'] = np.array([[9, 9, 9.]]); R['J'] = J


def skin_from_donor(s):
    v0 = base_body(s); d = H.load_donor(f"{ASSETS}/{s['donor']}.glb"); v, d, A, c, r = H.fit_donor(v0, d, s.get('amount', 1.)); v = v + mh.apply_targets(np.zeros_like(v), s.get('post', {})) * mh.SCALE; img, w = H.bake_donor(v, d); R = H.region_maps(v, A); hand_points(R, v, mh.joints(v)); o, t, K = H.compose(img, w, R, s.get('tone')); o = H.even_tone(o, t, R, .65, fore=True, temple=s.get('temple', False)); g_ = np.asarray(s.get('tone_mul', (1., 1., 1.))); o, t = o * g_, t * g_; v = v + mh.morph_deltas()['eyeWide'] * s.get('open', 0.); return v, A, c, r, H.finalize(o, t, R, K), R, t


even_tone_ = lambda *a: H.even_tone(*a)


def under_skin(name, s):
    """clean CC0 skin in atlas space (independent of the final head shape)"""
    q = dict(s, donor=name); q.pop('tone', None); v0 = base_body(q); d = H.load_donor(f'{ASSETS}/{name}.glb'); v, d, A, c, r = H.fit_donor(v0, d); img, w = H.bake_donor(v, d); R = H.region_maps(v, A); o, t, K = H.compose(img, w, R); return o, t


def skin_from_photo(s, photo, name):
    from scipy import ndimage as ndi
    im = np.asarray(Image.open(photo).convert('RGB')); v0 = base_body(s); v, cam, A, c, r, P, bs = H.fit_photo(v0, im, mpz=s.get('mpz', .4)); img, w = H.bake_photo(v, cam, im, P); R = H.region_maps(v, A); hand_points(R, v, mh.joints(v))
    uo, ut = cached(f"under_{s['under']}", lambda: under_skin(s['under'], s)); L = R['L']; Lb = H.lab(np.clip(img, 0, 1)); m = R['m']; pm = H._put(m, R['p'])
    from scipy.spatial import cKDTree
    ck = L[[50, 280, 101, 330, 9, 151]]; near = np.zeros(m.shape, bool); near[m] = cKDTree(ck).query(R['p'])[0] < .010; tl = np.median(Lb[near & (w > .5)], 0); lin = H.to_lin(np.clip(img, 0, 1)); pt = np.median(lin[near & (w > .5)], 0)
    keep = np.clip(R['eye'] + R['nostril'] + np.clip(R['brow'] * 1.0, 0, 1), 0, 1)
    # hair / beard classification: darker or less saturated than the locally smoothed skin
    Ls = H.blur(Lb, 1.5); dark = np.clip((tl[0] - 13 - Ls[..., 0]) / 6, 0, 1); des = np.clip((tl[1:] @ tl[1:] ** 0 * 0 + np.hypot(*tl[1:]) * .55 - np.hypot(Ls[..., 1], Ls[..., 2])) / 4, 0, 1); hair = np.maximum(dark, des) * (1 - keep)
    nose_ok = np.clip(1.3 - np.linalg.norm((pm - L[4]) / [.024, .022, .04], axis=2), 0, 1) * 2; hair = hair * (1 - np.clip(nose_ok, 0, 1)); hair = ndi.grey_dilation(H.blur(hair, 2), size=9); yb = L[2][1] - .002; mouthzone = np.clip((yb - pm[..., 1]) / .004, 0, 1) * (np.abs(pm[..., 0] - L[2][0]) < .045); ww = w * (1 - np.clip(H.blur(hair, 5) * 1.6, 0, 1)) * (1 - mouthzone)
    top = L[10][1] + s.get('fore', .012); ww *= np.clip((top - pm[..., 1]) / .012, 0, 1); ww *= (1 - H.eye_open(R)); ww[~H.head_region()] = 0
    feat = np.clip(R['brow'] + R['eye'] + R['nostril'], 0, 1); solid = np.clip(ww * (1 - feat), 0, 1); solid = np.where(solid > .35, solid, 0); low, den = H.mblur(lin, solid, 26.); lowf = H.pull_push(low, np.clip(den * 2, 0, 1)); tone = np.asarray(s.get('tone_lin', H.to_lin(H.to_srgb(pt) * [1.0, .965, .955])))
    tone = tone / tone.mean() * np.clip(tone.mean(), .33, .42) * s.get('warm', [1.03, .98, .87]); ratio = np.clip(lin / np.maximum(lowf, 1e-3), .12, 1.7); u = even_tone_(uo * (tone / ut), tone, R); base_low = H.blur(u, 26.); photo = base_low * .65 + tone * .35; photo = photo * ratio ** (s.get('detail', 1.) - .45 * H.blur(R['brow'], 3.)[..., None])
    wf = np.clip(H.blur(np.clip(ww, 0, 1), 3.) * 1.7 - .5, 0, 1); wf = np.maximum(wf, H.blur(keep * w, 2.) * (H.eye_open(R) < .5) * np.clip(keep * 1.5, 0, 1))[..., None]; out = u * (1 - wf) + photo * wf
    # lips: soften the donor lipstick look
    lp = H.blur(R['lips'], 2.)[..., None]; g = out.mean(-1, keepdims=True); out = out * (1 - lp * .55) + (g * tone / tone.mean() * [1.02, .82, .80]) * lp * .55
    isl, mi = H.mouth_in(R); K = dict(near=near, w=np.ones(m.shape), isl=isl, mi=mi, hd=H.head_region()); return v, A, c, r, out, tone, R, K, cam, im


# ------------------------------------------------------------------ hair styles
def tang(g, n, lift=0.): g = g - (g * n).sum(1, keepdims=True) * n; return S.nrm(g) + n * lift


def hair_player(HD, s, rng, morphs):
    """side-swept dark top with a light fringe, longer grey sides over the ears, back to the nape"""
    v, f = HD.v, HD.f; w = HD.scalp(front=s.get('front', .064), temple=.004, side=-.004, nape=-.055, soft=.005); parts = []; part = HD.cx - .058; jits = {}
    def comb(p, n, t):
        az, el = HD.polar(p); a = np.abs(az); sd = np.sign(p[:, 0] - HD.cx); topk = S.sstep(p[:, 1], HD.brow + .035, HD.brow + .070); jit = jits.setdefault(len(p), rng.normal(0, .011, len(p))); sw = np.tanh((p[:, 0] - part - jit) / .006); fr = np.clip(1 - a / 75, 0, 1)
        g_top = np.stack([sw * (.85 + .1 * fr), -.22 - .2 * t + 0 * az, np.where(a < 100, .42, -.12)], 1); g_side = np.stack([sd * .02, -np.ones(len(p)), np.where(a > 105, -.02, -.20 + .10 * t)], 1); return tang(S.nrm(g_top) * topk[:, None] + g_side * (1 - topk[:, None]), n, .06)
    def cols(p, N):
        az, el = HD.polar(p); a = np.abs(az); y = p[:, 1] - HD.brow; k = S.sstep(-y, -.074, -.040) * S.sstep(a, 34, 50) * (1 - .55 * S.sstep(a, 115, 150)); k = np.clip(k * .85, 0, .68); g = rng.random(N) < k; c = S.mix(s['hair_cols'], [3, 2, 2], N, rng, .22); cg = S.mix(s['grey'], [4, 3, 2], N, rng, .16); return np.where(g[:, None], cg, c)
    for N, wd, lay, K, inner in ((650, .0100, .0020, 6, 1), (1750, .0074, .0056, 7, 0), (600, .0004, .0068, 7, 2)):
        p, n, fi, bc = S.roots(v, f, w, N, rng); az, el = HD.polar(p); a = np.abs(az); y = p[:, 1] - HD.brow; ln = np.interp(y, [-.05, -.01, .03, .05], [.018, .026, .038, .058]) * np.interp(a, [0, 40, 70, 180], [.74, .95, 1., .95]); lnr = ln * (.75 + .4 * rng.random(N)); inn = inner == 1; card = None if inner == 2 else ([0, 1, 2] if inn else [0, 1, 2, 2, 6]); layer = lay * np.interp(a, [0, 55, 80, 120, 180], [1, 1, 1.7, 1.5, 1.1]) * (.25 + .85 * rng.random(N)) * np.interp(a, [0, 60, 100, 180], [1.0, .85, 1.0, .9])
        P, O = S.grow(p, n, HD.skin, lnr, comb, rng, K=K, lift=.50, gravity=.20, stiff=.60, clear=.0012, layer=layer, clump=.18 if inner == 0 else 0, nclump=320, wild=.045 if not inn else .02, curl=.0008 if not inn else 0)
        c = cols(p, N) * (.8 if inn else 1.4); r = S.ribbons(P, O, wd * (.7 + .6 * rng.random(N)) * (1 if inner == 2 else np.interp(lnr, [.012, .04], [.5, 1.])), c, c * 1.3, rng, twist=.22 if not inn else 0, root_dark=.65, taper=.15, card=card); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4], .6)))
    az0, _ = HD.polar(v); front = w * (np.abs(az0) < 62) * np.clip(1 - (v[:, 1] - HD.brow - s.get('front', .064) + .016 * (np.abs(az0) / 55) ** 2) / .012, 0, 1); N = 420; p, n, fi, bc = S.roots(v, f, front + 1e-9, N, rng); lnf = (.030 + .022 * rng.random(N)); P, O = S.grow(p, n, HD.skin, lnf, comb, rng, K=6, lift=.8, gravity=.05, stiff=.6, clear=.0010, layer=.0045 * rng.random(N), clump=.1, nclump=60, wild=.05); c = cols(p, N) * 1.2; r = S.ribbons(P, O, .0062 * (.7 + .6 * rng.random(N)), c, c * 1.3, rng, twist=.2, root_dark=.7, card=[0, 1, 2, 2, 6]); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4], .6)))
    # fringe wisps falling on the forehead
    N = 46; p, n, fi, bc = S.roots(v, f, w * np.clip(1 - np.abs(v[:, 1] - HD.brow - .066) / .012, 0, 1) * (v[:, 2] > HD.eye[2] - .04), N, rng); P, O = S.grow(p, n, HD.skin, .026 + .018 * rng.random(N), lambda q, m, t: tang(np.stack([np.full(len(q), .95), -.25 - .7 * t + 0 * q[:, 0], .25 + 0 * q[:, 0]], 1), m, .10), rng, K=8, lift=.9, gravity=.15, stiff=.6, layer=np.full(N, .003), clump=.25, nclump=14); c = S.mix(s['hair_cols'], [3, 2, 2], N, rng); r = S.ribbons(P, O, .0007, c, c * 1.2, rng); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4], .6)))
    return S.join(parts), w


def generic_hair(HD, s, rng, morphs, comb, w, length, layers, lift=.6, gravity=.15, stiff=.6, clump=.35, nclump=240, curl=.001, curl_f=2.2, K=8, wild=.08, layer_h=.010, colfn=None, hug=None, inner_k=.55, root_dark=.4, clump_pow=1.4, strips=(0, 1, 2, 6), sing=1.):
    v, f = HD.v, HD.f; parts = []; w = np.where(w > .3, w, 0.); from scipy.spatial import cKDTree as KT_; colfn = colfn or (lambda p, N: S.mix(s['hair_cols'], np.linspace(3, 1.5, len(s['hair_cols'])), N, rng, .2))
    for N, wd, lay, inner in layers:
        p, n, fi, bc = S.roots(v, f, w, N, rng); ln = length(p) * (.8 + .35 * rng.random(N)); P, O = S.grow(p, n, HD.skin, ln * (.93 if inner else 1), comb(rng, N), rng, K=K, lift=lift, gravity=gravity, stiff=stiff, clear=.0012, layer=layer_h * lay * (.25 + .85 * rng.random(N)), clump=0 if inner else clump, nclump=nclump, clump_pow=clump_pow, wild=.02 if inner else wild, curl=0 if inner else curl, curl_f=curl_f, hug=hug)
        x_ = np.abs(P[..., 0] - HD.cx); bad = ((P[..., 2] > HD.eye[2] - .012) & (P[..., 1] < HD.brow + .046) & (x_ < .050)).any(1) if s['hair'] == 'grey_curls' else np.zeros(N, bool)      # strays on the forehead
        bad |= KT_(p).query(p, k=6)[0][:, 5] > .018 * (900 / N) ** .5      # lonely tufts at the edge
        if s['hair'] == 'long': bad = ((P[..., 1] < HD.chin[1]) & (P[..., 2] > HD.ear[2] - .012)).any(1)      # nothing hangs over the chest
        P[bad] = P[bad][:, :1] + (P[bad] - P[bad][:, :1]) * 1e-4
        single = wd < .002; c = colfn(p, N) * (inner_k if inner else 1); r = S.ribbons(P, O, wd * (.7 + .6 * rng.random(N)) * (1 if single else np.interp(ln, [.008, .032], [.5, 1.])), c, c * 1.25, rng, twist=0 if inner else .22, root_dark=root_dark, card=None if single else ([0, 1, 2] if inner else list(strips))); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4], .6)))
    if s['hair'] in ('side', 'long', 'slick'):
        az0, _ = HD.polar(v); band = w * (np.abs(az0) < 70); band = band * (1 - .75 * S.sstep(v[:, 1] - HD.brow, .072, .090)); N = 520; p, n, fi, bc = S.roots(v, f, band * (v[:, 1] > HD.brow + .02) + 1e-9, N, rng); P, O = S.grow(p, n, HD.skin, np.minimum(length(p), .055) * (.7 + .4 * rng.random(N)), comb(rng, N), rng, K=6, lift=lift * .8, gravity=0, stiff=stiff, clear=.0008, layer=.35 * layer_h * rng.random(N), clump=.1, nclump=80, wild=.05, hug=hug); c = colfn(p, N); r = S.ribbons(P, O, .0042 * (.7 + .6 * rng.random(N)), c, c * 1.25, rng, twist=.2, root_dark=.6, card=[0, 1, 2]); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4], .6)))
    return S.join(parts), w


def hair(HD, s, rng, morphs):
    k = s['hair']; cx = HD.cx
    if k == 'player': return hair_player(HD, s, rng, morphs)
    if k in ('side', 'slick'):
        w = HD.scalp(front=.062 if k == 'side' else .066, side=.024, nape=-.038, soft=.004); part = cx + .030
        def comb(rng, N):
            pj = part + rng.normal(0, .0075, N); soft = rng.random(N)      # uneven parting: neighbouring strands cross it
            def g_(p, n, t):
                az, _ = HD.polar(p); a = np.abs(az); topk = S.sstep(p[:, 1], HD.brow + .035, HD.brow + .065)[:, None]; sw = np.tanh((p[:, 0] - pj) / .006) if t == 0 else np.where(p[:, 0] < pj, -1., 1.)
                g = np.stack([sw, .1 - .5 * t + 0 * az, np.where(a < 80, .10, -.35) - .25 * soft * (np.abs(sw) < .8)], 1) if k == 'side' else np.stack([np.sign(p[:, 0] - cx) * .12, .15 - .3 * t + 0 * az, -np.ones(len(p))], 1); return tang(S.nrm(g) * topk + np.stack([0 * az, -np.ones(len(p)), -.45 + 0 * az], 1) * (1 - topk), n, .05)
            return g_
        ln = lambda p: np.interp(p[:, 1] - HD.brow, [-.06, .02, .06, .1], [.017, .026, .050, .056]); return generic_hair(HD, s, rng, morphs, comb, w, ln, ((900, .0085, .3, 1), (2100, .0068, 1., 0), (800, .0004, 1.05, 0)), layer_h=.0095 if k == 'side' else .004, lift=.7 if k == 'side' else .35, hug=lambda q: np.full(len(q), .35), clump=.22, wild=.05, K=7)
    if k == 'bald_ring':
        w = HD.scalp(front=.062, side=.006, nape=-.040, soft=.005); az, _ = HD.polar(HD.v); w = w * S.sstep(HD.brow + .046 + .016 * (np.abs(az) > 120) - HD.v[:, 1], -.012, .012); grey = s['hair_cols'][0][0] > 140
        def comb(rng, N): return lambda p, n, t: tang(np.stack([0 * p[:, 0], -np.ones(len(p)), np.interp(np.abs(HD.polar(p)[0]), [60, 120, 180], [-.75, -.35, 0])], 1), n, .03)
        return generic_hair(HD, s, rng, morphs, comb, w, lambda p: np.full(len(p), .017), ((1100, .0046, .3, 1), (2300, .0036, 1., 0), (900, .0003, 1.1, 0)), layer_h=.0032, lift=.35, hug=lambda q: np.full(len(q), .7), clump=.12, wild=.05, curl=.0004, K=5, inner_k=.8 if grey else .55, root_dark=.8 if grey else .45)
    if k == 'long':      # centre parting, tucked behind the ears, falls down the back
        w = HD.scalp(front=.066, side=.010, nape=-.045, soft=.004); ye = HD.ear[1]; zb = HD.ear[2]
        def comb(rng, N):
            pj = cx + rng.normal(0, .004, N); sp = rng.random(N); sp2 = rng.random(N)
            def g_(p, n, t):
                az, _ = HD.polar(p); a = np.abs(az); sd = np.where(p[:, 0] >= (pj if t < .15 else cx), 1., -1.); x = np.abs(p[:, 0] - cx)
                high = S.sstep(p[:, 1], HD.brow + .015, HD.brow + .065)[:, None]; low = S.sstep(ye - .02 - p[:, 1], 0, .05)[:, None]
                zf = S.sstep(HD.eye[2] - .075 - p[:, 2], 0, .05); top = np.stack([sd * (1 - .8 * zf), -.35 - .5 * zf, -.25 - .45 * zf], 1); mid = np.stack([sd * .02, -np.ones(len(p)), -1.1 * S.sstep(p[:, 2] - (zb - .022 - .018 * sp), 0, .05)], 1)
                fall = np.stack([sd * np.clip((.030 + .050 * sp2 - x) * 4, -.6, .3), -np.ones(len(p)), np.clip((zb - .055 - .03 * sp - p[:, 2]) * 5, -.8, .35)], 1); g = S.nrm(top) * high + S.nrm(mid) * (1 - high); g = g * (1 - low) + S.nrm(fall) * low; return np.where(low > .5, S.nrm(g), tang(g, n, .0))
            return g_
        hug = lambda q: .85 * S.sstep(q[:, 1], ye - .055, ye - .005)
        return generic_hair(HD, s, rng, morphs, comb, w, lambda p: np.interp(p[:, 1] - ye, [-.04, .10], [.25, .36]), ((900, .0125, .35, 1), (2000, .0100, 1., 0), (600, .0004, 1.15, 0)), layer_h=.0095, lift=.25, gravity=.25, stiff=.50, clump=.35, nclump=170, clump_pow=2.2, curl=.0035, curl_f=1.2, K=16, wild=.03, hug=hug, root_dark=.55)
    if k in ('afro', 'grey_curls'):
        af = k == 'afro'; w = HD.scalp(front=.060, side=.010, nape=-.045, soft=.005)
        if af:
            def comb(rng, N): return lambda p, n, t: n + tang(np.stack([0 * p[:, 0], -.1 * np.ones(len(p)), -.3 + 0 * p[:, 0]], 1), n) * .1
            return generic_hair(HD, s, rng, morphs, comb, w, lambda p: np.interp(p[:, 1] - HD.brow, [-.06, .03, .1], [.012, .026, .034]), ((900, .0090, .7, 1), (2600, .0055, 1., 0), (900, .0004, 1.1, 0)), layer_h=.010, lift=1.4, gravity=.0, stiff=.5, clump=.75, nclump=900, curl=.0036, curl_f=2.6, K=6, wild=.25, strips=(3, 4, 5))
        def comb(rng, N):      # short set waves brushed back from the forehead
            return lambda p, n, t: tang(np.stack([np.sign(p[:, 0] - cx) * .35, np.where(p[:, 1] > HD.brow + .05, .15 - .8 * t, -.9), -.75 + 0 * p[:, 0]], 1), n, .30 * (1 - t))
        return generic_hair(HD, s, rng, morphs, comb, w, lambda p: np.interp(p[:, 1] - HD.brow, [-.07, .03, .1], [.022, .042, .050]), ((1100, .0080, .5, 1), (2600, .0062, 1., 0), (800, .0003, 1.05, 0)), layer_h=.017, lift=1.0, gravity=.10, stiff=.5, clump=.55, nclump=330, curl=.0045, curl_f=1.5, K=9, wild=.10, hug=lambda q: np.full(len(q), .35), inner_k=.75, root_dark=.75)
    raise KeyError(k)


def beard_region(HD):
    """density on the skin for a full beard: cheeks line, jaw, chin, upper lip"""
    v, L = HD.v, HD.L; p = v; cx = L[2][0]; x = np.abs(p[:, 0] - cx); mw = np.ptp(L[lm.LIPS_OUT][:, 0]) / 2; lip = HD.lip; earx = HD.ear[0]
    line = np.interp(x, [0, mw * .9, mw * 1.5, .048, .060, earx], [L[2][1] - .003, L[2][1] - .004, lip[1] + .010, lip[1] + .020, lip[1] + .036, HD.ear[1] + .006]); d = S.sstep(line - p[:, 1], -.004, .012)
    e = np.linalg.norm((p - lip) / [mw * .98, .0085, .02], axis=1); lips = S.sstep(e, .95, 1.25); neck = S.sstep(p[:, 1] - (HD.chin[1] - .030), -.008, .010) * S.sstep(p[:, 2] - (HD.ear[2] + .012), -.006, .004); ey = np.linalg.norm(np.c_[x / .024, (p[:, 1] - lip[1] + .0145) / .0105], axis=1); soul = 1 - (.55 - .55 * S.sstep(-x, -.012, -.004)) * S.sstep(-ey, -1.25, -.75) * (p[:, 2] > lip[2] - .03)
    ear = np.linalg.norm((np.c_[x, p[:, 1:]] - [HD.ear[0], HD.ear[1], HD.ear[2]]) / [.03, .028, .019], axis=1) > 1; return d * lips * neck * soul * ear


def beard(HD, s, rng, morphs):
    k = s['beard']; v, f = HD.v, HD.f; L = HD.L; cx = L[2][0]; lip = HD.lip; parts = []; mw = np.ptp(L[lm.LIPS_OUT][:, 0]) / 2
    if k == 'full':
        w = beard_region(HD); must = (v[:, 1] > lip[1] - .001) & (np.abs(v[:, 0] - cx) < mw * 1.35); jaw = HD.chin[1]
        def comb(p, n, t):
            x = p[:, 0] - cx; g = np.stack([x * (4.5 - 9. * t), -np.ones(len(p)), .16 - .10 * t + 0 * x], 1); return S.nrm(g) + n * .10 * (1 - t)
        def ln(p):
            x = np.abs(p[:, 0] - cx); y = p[:, 1] - jaw; b = np.interp(y, [-.03, .0, .03, .055, .08, .11], [.066, .084, .074, .054, .032, .016]) * np.interp(x, [0, .035, .065], [1., .95, .88]); under = S.sstep(-np.linalg.norm(np.c_[x / .026, (p[:, 1] - lip[1] + .013) / .013], axis=1), -1.5, -.7); return b * (1 - under) + .011 * under
        lipz = S.sstep(-np.linalg.norm(np.c_[(v[:, 0] - cx) / .024, (v[:, 1] - lip[1] + .013) / .0115], axis=1), -1.25, -.85) * (v[:, 2] > lip[2] - .03)
        # short, fine growth between the lower lip and the chin, densest in the middle
        N = 950; p, n, fi, bc = S.roots(v, f, lipz * w * (.25 + np.exp(-((v[:, 0] - cx) / .010) ** 2)) + 1e-9, N, rng); P, O = S.grow(p, n, HD.skin, (.005 + .007 * rng.random(N)) * (1 + .6 * S.sstep(lip[1] - .016 - p[:, 1], 0, .008)), comb, rng, K=4, lift=.30, gravity=.2, stiff=.5, clear=.0004, layer=.0012 * rng.random(N), wild=.25); c = S.mix(s['beard_cols'], [3, 3, 1.4, 2], N, rng, .25); r = S.ribbons(P, O, .00042 * (.7 + .6 * rng.random(N)), c, c * 1.4, rng, root_dark=.8); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4]))); w = w * (1 - .55 * lipz)
        for N, wd, K, inner, wild, curl in ((750, .0085, 6, 1, .05, .0010), (2350, .0066, 7, 0, .24, .0032), (1500, .00042, 8, 2, .55, .0060)):
            p, n, fi, bc = S.roots(v, f, w * ~must * (1 - lipz), N, rng); l = ln(p) * (.70 + .45 * rng.random(N)) * (.84 if inner == 1 else 1.12 if inner == 2 else 1.) * s.get('beard_len', 1.); lay = np.interp(l, [.02, .12], [.003, .015]) * (.3 + rng.random(N))
            side = S.sstep(np.abs(p[:, 0] - cx), .034, .058); P, O = S.grow(p, n, HD.skin, l, comb, rng, K=K, lift=.55 + .55 * side, gravity=.33 - .12 * side, stiff=.58, layer=lay * (1 + .5 * side), clear=.0008, clump=0 if inner == 1 else .22, nclump=420, clump_pow=1.2, wild=wild, curl=curl, curl_f=2.6); c = S.mix(s['beard_cols'], [3, 3, 1.4, 2], N, rng, .28) * (.5 if inner == 1 else 1.); r = S.ribbons(P, O, wd * (.6 + .8 * rng.random(N)) * np.interp(l, [.01, .04], [.5, 1.]), c, c * (1.5 if inner != 1 else 1.1), rng, twist=.6 if inner != 1 else .1, root_dark=.55, taper=.12, card=None if inner == 2 else ([0, 1, 2] if inner else [3, 4, 5, 5])); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4])))
        # moustache: combed from the philtrum to the sides, over the corners
        for N, wd, inner in ((170, .0052, 1), (580, .0043, 0), (380, .00038, 0)):
            p, n, fi, bc = S.roots(v, f, w * must, N, rng); sd = np.where(p[:, 0] > cx, 1., -1.); x = np.abs(p[:, 0] - cx) / mw; l = np.interp(x, [0, .35, .7, 1.2], [.017, .026, .036, .040]) * (.75 + .5 * rng.random(N))
            def cm(q, m, t, sd=sd, x=x): return tang(np.stack([sd * np.interp(x, [0, .6, 1.2], [.75, 1., .55]) * (1.1 - .6 * t), -.34 - .75 * t * (x > .3) - .35 * x, .10 + 0 * x], 1), m, .12)
            P, O = S.grow(p, n, HD.skin, l, cm, rng, K=6, lift=.75, gravity=.05, stiff=.55, layer=.0045 * (.4 + rng.random(N)), clear=.0008, clump=0 if inner else .35, nclump=60, wild=.02 if inner else .14, curl=0 if inner else .0011); c = S.mix(s['beard_cols'], [3, 3, 1.6, 2], N, rng, .22) * (.45 if inner else 1.05); r = S.ribbons(P, O, wd * (.7 + .6 * rng.random(N)), c, c * 1.5, rng, twist=.45, root_dark=.55, card=None if wd < .002 else [3, 4, 5]); parts.append((r, S.follow(morphs, v, f, fi, bc, r[4])))
        return S.join(parts), w
    if k == 'stubble': return None, beard_region(HD) * .5
    if k == 'pencil':   # suspiciously thin fake moustache
        w = np.clip(1 - np.abs(v[:, 1] - (lip[1] + .0125 - .10 * np.abs(v[:, 0] - cx))) / .0022, 0, 1) * (np.abs(v[:, 0] - cx) < mw * 1.0) * (v[:, 2] > lip[2] - .02); N = 520; p, n, fi, bc = S.roots(v, f, w + 1e-9, N, rng); sd = np.where(p[:, 0] > cx, 1., -1.); x = np.abs(p[:, 0] - cx) / mw; y0 = lip[1] + .0125 - .10 * np.abs(p[:, 0] - cx); p[:, 1] = y0 + (rng.random(N) - .5) * .0034; q, fi, bc = G.closest(v, f, p, 12); vn = glb.normals(v, f); n = S.nrm((vn[f[fi]] * bc[..., None]).sum(1))
        P, O = S.grow(q, n, HD.skin, np.where(x > .8, .022, .011) * (.8 + .4 * rng.random(N)), lambda a, m, t: tang(np.stack([sd, np.where(x > .8, -.35 + 1.9 * t, -.22), .06 + 0 * x], 1), m, .1), rng, K=6, lift=.4, gravity=0, stiff=.5, layer=.0016 * rng.random(N), clump=.35, nclump=40); c = S.mix(s['beard_cols'], [1] * len(s['beard_cols']), N, rng); r = S.ribbons(P, O, .0009, c, c * 1.3, rng); return S.join([(r, S.follow(morphs, v, f, fi, bc, r[4]))]), w * 0


def scalp_paint(tex, w, R, col, strength=.85, seed=4):
    """darken the skin under hair so partings look natural"""
    rng = np.random.default_rng(seed); x = H._put(R['m'], (w[R['F']] * R['B'][..., 0]).sum(1)); nz = H.blur(rng.standard_normal(x.shape), (2.2, .7)); nz /= nz.std(); a = np.clip(x * strength + .10 * nz * x, 0, 1)[..., None]; l = H.to_lin(tex); return np.clip(H.to_srgb(l * (1 - a) + H.to_lin(np.array(col) / 255.) * a), 0, 1)


# ------------------------------------------------------------------ accessories
def hat(HD, name, tilt=8, scale=1.):
    g = A_(name); v = g['v'].copy(); v -= [(v[:, 0].min() + v[:, 0].max()) / 2, v[:, 1].min(), (v[:, 2].min() + v[:, 2].max()) / 2]; h = v[:, 1].max(); band = v[(v[:, 1] > .30 * h) & (v[:, 1] < .5 * h)]; bw, bd = np.ptp(band[:, 0]), np.ptp(band[:, 2]); u = np.unique(HD.f); p = HD.v[u]; y = HD.brow + .040; sl = p[np.abs(p[:, 1] - y) < .012]; hw, hd = np.ptp(sl[:, 0]), np.ptp(sl[:, 2]); sc = np.array([(hw + .022) / bw, (hw + .022) / bw * .95, (hd + .022) / bd]) * scale; v = v * sc; v = v @ mh.rot((1, 0, 0), -tilt * .5).T @ mh.rot((0, 0, 1), -4).T; v += [HD.cx, y - .012, (sl[:, 2].min() + sl[:, 2].max()) / 2]; return dict(g, v=v)


def glasses(HD, name, A):
    g = A_(name); v = g['v'].copy(); v -= [(v[:, 0].min() + v[:, 0].max()) / 2, 0, v[:, 2].max()]; w = np.ptp(v[:, 0]); L = HD.L; fw = np.ptp(HD.v[np.unique(HD.f)][np.abs(HD.v[np.unique(HD.f)][:, 1] - HD.eye[1]) < .01][:, 0]); fw = min(fw, .165); sc = fw * .97 / w; v *= sc; fr = v[v[:, 2] > -.25 * np.ptp(v[:, 2])]; v[:, 1] -= (fr[:, 1].min() + fr[:, 1].max()) / 2; ln = (HD.eye[2] + .022 - HD.ear[2] + .02) / np.ptp(v[:, 2]); v[:, 2] *= ln; v += [HD.cx, HD.eye[1] - .004, max(L[168][2], L[6][2]) + .008]; return dict(g, v=v)


def subset(v, f, *a):
    u, i = np.unique(f, return_inverse=True); return (v[u], i.reshape(-1, 3), *[x[u] for x in a])


def build(name, s, photo=None, out=None, use_cache=True, seed=0):
    rng = np.random.default_rng(seed); cam = im = None
    if photo:
        v, A, c, r, lin, tone, R, K, cam, im = skin_from_photo(s, photo, name); lid = s.get('lid', 0.); v = v + lid * (mh.morph_deltas()['eyeBlinkLeft'] + mh.morph_deltas()['eyeBlinkRight']); tex = H.finalize(lin, tone, R, K)
    else:
        v, A, c, r, tex, R, tone = cached('skin_' + name, lambda: skin_from_donor(s), use_cache)
    J = mh.joints(v); [J.__setitem__(mh.BI[b], c[k]) for b, k in (('LeftEye', 'l'), ('RightEye', 'r'))]
    W = mh.weights(); T = H.topo(); f = T['f']; body = dict(v=v, f=f, W=W, J=J); morphs = {k: d.copy() for k, d in mh.morph_deltas().items()}; L = H.at(v, A)
    for q in ('eyeBlinkLeft', 'eyeBlinkRight'): morphs[q] *= 1 - (s.get('lid', 0.) if photo else 0.)
    # garments
    def fitg(kind, nm, gap, **k): return cached(f'g_{name}_{kind}_{nm}', lambda: G.fit(clean(A_(nm), nm), body, kind, gap=gap, verbose=True, **k), use_cache)
    def clean(g, nm):
        if nm in ('zip_up_hoodie',):
            h, w_ = g['base'].shape[:2]; q = g['uv'][g['f']].mean(1) % 1; c_ = g['base'][(q[:, 1] * h).astype(int) % h, (q[:, 0] * w_).astype(int) % w_].astype(int); p = g['v'][g['f']].mean(1); lo, hi = g['v'].min(0), g['v'].max(0); mid = (lo + hi) / 2; white = (c_.min(1) > 165) & (np.ptp(c_, axis=1) < 40) & (p[:, 1] > lo[1] + .80 * (hi[1] - lo[1])) & (np.abs(p[:, 0] - mid[0]) < .11 * (hi[0] - lo[0]))
            vv = np.zeros(len(g['v'])); np.add.at(vv, g['f'].ravel(), np.repeat(white * 1., 3)); k_, inv = glb.weld(g['v']); a_ = np.zeros(len(k_)); np.maximum.at(a_, inv, vv); drop = (a_[inv][g['f']] > 0).all(1); print('dropped neck faces', drop.sum()); return dict(g, f=g['f'][~drop])
        if nm in PEEL: m = G.lining(g, 'cardigan' in nm); print('lining removed:', int(m.sum()), 'of', len(m)); return dict(g, f=g['f'][~m])
        return g
    top = fitg('top', s['top'], s.get('gap', .012 if s.get('under_top') else .009)); bot = fitg('bottom', s['bottom'], .006); sh = G.shoes(A_(s['shoes']), body, pair=s['shoes'] == 'canvas_high_top_sneakers'); garms = [('Top', 'cloth_top', top), ('Bottom', 'cloth_bottom', bot), ('Shoes', 'shoes', sh)]
    top['f'] = G.unline(top, body, J[mh.BI['Neck'], 1] - .19)
    t_, bot['f'] = G.over(top, bot, body); top.update(t_)
    if s['top'] in PEEL + ('dress_shirt',): top.update(G.peel(top, body, J[mh.BI['Neck'], 1] - .10, back=s['top'] == 'dress_shirt', tidy=s['top'] in PEEL))
    if s.get('under_top'): garms.append(('UnderTop', 'cloth_top', G.undershirt(body, J, color=s.get('under_color', (226, 224, 218)))))
    if 'cardigan' in s['top']: top['base'] = G.even_dark(top, body, J[mh.BI['Spine2'], 1])
    if s.get('top_style') == 'christmas': top['base'] = cached(f'print_{name}', lambda: prints.christmas(top, W), use_cache)
    elif s.get('top_style') == 'stripes': top['base'] = costume.stripes(top, b=s.get('stripe', (26, 28, 34)))
    elif s.get('top_color'): top['base'] = prints.tint(top['base'], s['top_color'])
    for _, _, g in [x for x in garms if x[0] == 'UnderTop']:      # drop what the outer layer covers, so it cannot poke through
        top['v'] = G.above(top, g)
        uf = g['f']; cc = g['v'][uf].mean(1); fn = np.cross(g['v'][uf[:, 1]] - g['v'][uf[:, 0]], g['v'][uf[:, 2]] - g['v'][uf[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; cp, _, _ = G.closest(top['v'], top['f'], cc, 10); d = cp - cc; ds = np.linalg.norm(d, axis=1); band_ = np.abs(g['uv'][uf][:, :, 1] - .05).max(1) < 1e-6; drop_ = (ds < .006) | ((np.abs((d * fn).sum(1)) > .55 * ds) & (ds < .06))
        for _ in range(4): vis = np.zeros(len(g['v']), bool); vis[uf[~drop_]] = True; drop_ &= ~vis[uf].any(1)      # wide margin under the lapels
        uf = uf[~drop_ | band_]; bv_ = np.abs(g['uv'][:, 1] - .05) < 1e-6; k_, i_ = glb.weld(g['v']); w_ = i_[uf]; seen = np.zeros(len(k_), bool); seen[cKDTree(g['v'][bv_]).query(g['v'][k_])[0] < .012] = True
        for _ in range(200):      # only what hangs on the neck band stays
            m_ = seen[w_].any(1); n0 = seen.sum(); seen[w_[m_].ravel()] = True
            if seen.sum() == n0: break
        uf = uf[seen[w_].all(1)]; cc = g['v'][uf].mean(1); g['f'] = uf[(np.abs(cc[:, 0]) < .06) | (cc[:, 1] > J[mh.BI['Neck'], 1] - .13)]
    if s.get('crew'): top2, band = G.crew(top, body, J, s['crew']); top.update(top2); garms.append(('UnderTop', 'cloth_top', band))
    # skin
    uvv = T['uv']; cov = G.hide(v, f, [g for _, _, g in garms], W, rings=3); dom = W.argmax(1); keepn = (W[f][:, :, [mh.BI['Neck'], mh.BI['Head']]].sum(2) > .25).any(1); sl = W[f][:, :, G.bidx('Shoulder', 'Arm') if False else [mh.BI[a_ + b_] for a_ in ('Left', 'Right') for b_ in ('Shoulder', 'Arm')]].sum(2).mean(1); cy = v[f].mean(1); cov |= (sl > .55) & (cy[:, 1] < J[mh.BI['Neck'], 1] + .03); cov |= (cy[:, 1] < J[mh.BI['Spine2'], 1] + .02) & (np.abs(cy[:, 0]) < .22) & (cy[:, 1] > J[mh.BI['LeftLeg'], 1]); nk_ = J[mh.BI['Neck']]; keepn |= (np.hypot(cy[:, 0] - nk_[0], cy[:, 2] - nk_[2]) < .115) & (cy[:, 1] > nk_[1] - .05); cov |= G.sleeve(body, f, top); cov &= ~keepn; ln_ = H.lining()[f].all(1); fk = ~cov & ~ln_; fk &= ~(np.isin(dom[f], G.bidx('Foot')).any(1)); fv, tv = f[fk], T['t'][fk]
    hf = f[(H.head_mask()[f] > .3).all(1)]; lb = T['lab'][T['t'][:, 0]]; outer = f[(lb != T['info']['mouth_l']) & ~ln_ & (H.head_mask()[f] > .3).all(1)]; HD = S.Head(v, outer, L, J); cloth = [(g['v'], g['f']) for n, _, g in garms if n in ('Top', 'UnderTop')]; HD.skin = S.Surface([(v, f[(lb != T['info']['mouth_l']) & ~ln_])] + cloth, 90000)
    hr, wh = hair(HD, s, rng, morphs); tex = scalp_paint(tex, wh, R, np.array(s['hair_cols'][0]) * (.45 if s['hair'] in ('side', 'long') else .8), .95 if s['hair'] != 'bald_ring' else .3); bd = None
    if s.get('beard'):
        bd, wb = beard(HD, s, rng, morphs); tex = scalp_paint(tex, wb, R, np.array(s['beard_cols'][0]) * (.8 if s['beard'] == 'full' else 1.2), .8 if s['beard'] == 'full' else .42)
    bc_ = lambda n: S.mix(s['brow_cols'], [1] * len(s['brow_cols']), n, rng, .18); Lb = H.lab(tex)[..., 0]; mk = R['brow'] > .15; q = mk[R['m']]; bl = Lb[R['m']][q]; ref = np.percentile(bl, 80 if s['brow_cols'][0][0] < 150 else 20); wt = np.clip((ref - bl) if s['brow_cols'][0][0] < 150 else (bl - ref), 0, None) ** 1.8 + 1e-6; br = S.brows(HD, morphs, rng, bc_, (R['p'][q], wt), n=s.get('brow_n', 430)); la = S.lashes(HD, morphs, rng, length=.0080 * s.get('lash', .85))
    sk = H._put(R['m'], (R['p'][:, 1] < J[mh.BI['LeftFoot'], 1] + .16) * 1.) > .5; tex[sk] = np.array(s.get('sock', (34, 34, 38))) / 255.
    nrm, mr = H.finish_maps(tex, v, A, R, age=s.get('skin_age', 0.), pores=s.get('pores', 1.)); tex8 = (tex * 255).round().astype(np.uint8)
    k_ = s.get('stature', 1.80) / (v[np.unique(outer), 1].max() - sh['v'][:, 1].min()); v, J = v * k_, J * k_; morphs = {q: d * k_ for q, d in morphs.items()}; r *= k_; c = {q: x * k_ for q, x in c.items()}; A0 = A
    for g_ in [g for _, _, g in garms] + [x for x in (hr, bd, br, la) if x]: g_['v'] = g_['v'] * k_
    for g_ in (hr, bd, br, la):
        if g_: g_['m'] = {q: d * k_ for q, d in g_['m'].items()}
    L = L * k_; HD.v = HD.v * k_; HD.L = L; HD.chin = HD.chin * k_; HD.J = J; HD.eye, HD.ear = HD.eye * k_, HD.ear * k_; HD.brow *= k_; HD.cx *= k_; HD.top *= k_; HD.c, HD.lip, HD.nose = HD.c * k_, HD.lip * k_, HD.nose * k_
    lodp = out.replace('.glb', '.lod.glb'); hr0, bd0, km = hr, bd, s.get('kmax', 5)
    for lod, out_ in ((0, out), (1, lodp)):
        hr = S.thin(hr0, 3 if lod and km < 7 else (4 if lod else km), .16 if lod else s.get('hair_keep', 1.), 2.2 if lod else 1.); bd = bd0 and S.thin(bd0, 3 if lod else 5, .105 if lod else 1., 2.7 if lod else 1.)
        w = glb.Writer(); w.skeleton(mh.BONES, mh.PAR, J); MN = mh.MORPH_NAMES
        # skin mesh with UV splits
        k = np.stack([fv.ravel(), tv.ravel()], 1); u, inv = np.unique(k, axis=0, return_inverse=True); n = glb.normals(v, f); vs = G.tuck(dict(v=v, f=f), [g for n_, _, g in garms if n_ in ('Top', 'UnderTop')], HD.chin[1] - .035)
        w.mesh('Skin', vs[u[:, 0]], inv.reshape(-1, 3), W[u[:, 0]], w.material('skin', rough=1, base=tex8, mr=mr, nrm=nrm), uv=uvv[u[:, 1]], n=n[u[:, 0]], morphs={k_: d[u[:, 0]] for k_, d in morphs.items()}, morph_names=MN)
        et, emr = parts.eye_texture(s['iris']); em = w.material('eye', rough=1, base=et, mr=emr, ext={'KHR_materials_specular': dict(specularFactor=.3)}); cm = w.material('cornea', (0, 0, 0, .10), .03, alpha='BLEND'); E, Cn = [], []
        for sd, ids in (('l', lm.EYE_L), ('r', lm.EYE_R)):
            (ev, ef, eu, ec), (cv, cf) = parts.eyeball(c[sd], r, L[ids]); b = mh.BI['LeftEye' if sd == 'l' else 'RightEye']; E.append((ev, ef, eu, ec, b)); Cn.append((cv, cf, b))
        for ids, sd in ((lm.EYE_L, 'l'), (lm.EYE_R, 'r')): q = parts.canthus(L, ids, c[sd].copy(), r); E.append((*q, mh.BI['Head']))
        def bw(n_, b): x = np.zeros((n_, len(mh.BONES))); x[:, b] = 1; return x
        of = np.cumsum([0] + [len(e[0]) for e in E]); w.mesh('Eyes', np.vstack([e[0] for e in E]), np.vstack([e[1] + a_ for e, a_ in zip(E, of)]), np.vstack([bw(len(e[0]), e[4]) for e in E]), em, uv=np.vstack([e[2] for e in E]), col=np.vstack([e[3] for e in E])); o = len(Cn[0][0]); w.mesh('Cornea', np.vstack([e[0] for e in Cn]), np.vstack([Cn[0][1], Cn[1][1] + o]), np.vstack([bw(o, e[2]) for e in Cn]), cm)
        tt = parts.teeth(v, A); V, F, C, M, o = [], [], [], {q: [] for q in MN}, 0; lt = mh.group_verts('helper-lower-teeth')
        for tv_, tf, tc, kind in tt:
            V.append(tv_); F.append(tf + o); C.append(tc); o += len(tv_)
            for q in MN:
                if kind == 'lower' and q in ('jawOpen', 'mouthFunnel'): d = morphs[q][lt]; a, *_ = np.linalg.lstsq(np.c_[v[lt], np.ones(len(lt))], d, rcond=None); M[q].append(np.tile(d.mean(0), (len(tv_), 1)))
                else: M[q].append(np.zeros_like(tv_))
        w.mesh('Teeth', np.vstack(V), np.vstack(F), bw(o, mh.BI['Head']), w.material('teeth', rough=.28), col=np.vstack(C), morphs={q: np.vstack(d) for q, d in M.items()}, morph_names=MN)
        spx = {'KHR_materials_specular': dict(specularFactor=.45, specularColorFactor=[1., .92, .84])}; ct, cn = cached('cards2', S.card_texture); hm = w.material('hair', rough=.52, double=True, base=ct, nrm=cn, alpha='MASK', cutoff=.38, ext=spx); bm = w.material('beard', rough=.6, double=True, base=ct, nrm=cn, alpha='MASK', cutoff=.38, ext=spx)
        def hw(g):
            x = bw(len(g['v']), mh.BI['Head']); d = S.sstep(HD.chin[1] - .01 - g['v'][:, 1], 0, .10) * .6; x[:, mh.BI['Head']] -= d; x[:, mh.BI['Neck']] = d * .4; x[:, mh.BI['Spine2']] = d * .6; return x
        lashbrow = join_groups([br, la] if not lod else [S.thin(br, 3, .35, 2.4), S.thin(la, 3, .3, 2.2)]); w.mesh('Brows', lashbrow['v'], lashbrow['f'], bw(len(lashbrow['v']), mh.BI['Head']), hm, n=lashbrow['n'], col=lashbrow['c'], uv=lashbrow['uv'], morphs=lashbrow['m'], morph_names=MN)
        w.mesh('Hair', hr['v'], hr['f'], hw(hr) if s['hair'] == 'long' else bw(len(hr['v']), mh.BI['Head']), hm, n=hr['n'], col=hr['c'], uv=hr['uv'])
        if bd: w.mesh('Beard', bd['v'], bd['f'], bw(len(bd['v']), mh.BI['Head']), bm, n=bd['n'], col=bd['c'], uv=bd['uv'], morphs=bd['m'], morph_names=MN)
        for n_, mt, g in garms: w.mesh(n_, g['v'], g['f'], g['W'], w.material(mt, base=g['base'], mr=g['mr'], nrm=g['nrm'], rough=1, metal=0., double=True), uv=g['uv'])
        for key, fn in (('mask', lambda: costume.domino(HD, morphs)), ('hat', lambda: getattr(costume, s['hat'])(HD) if hasattr(costume, s['hat']) else hat(HD, s['hat'])), ('glasses', lambda: glasses(HD, s['glasses'], A))):
            if s.get(key): g = fn(); w.mesh(key.capitalize(), g['v'], g['f'], bw(len(g['v']), mh.BI['Head']), w.material('accessory', base=g['base'], mr=g['mr'], nrm=g['nrm'], rough=1, metal=1. if key == 'glasses' else 0., double=True, **(dict(alpha='MASK', cutoff=.5) if key == 'mask' else {})), uv=g['uv'], morphs=g.get('m'), morph_names=MN if g.get('m') else ())
        # floor at the soles
        dy = -sh['v'][:, 1].min(); w.j['nodes'][0]['translation'][1] += dy; w.save(out_); tri_ = sum(w.j['accessors'][p['indices']]['count'] // 3 for m in w.j['meshes'] for p in m['primitives']); print(name, 'lod' if lod else 'hero', 'tris', tri_, {m['name']: w.j['accessors'][m['primitives'][0]['indices']]['count'] // 3 for m in w.j['meshes']}, 'MB', round(os.path.getsize(out_) / 1e6, 1))
    return dict(cam={**cam, 'V': cam['V'].tolist()} if cam else None, dy=dy, k=k_, eye=float((c['l'][1] + c['r'][1]) / 2 + dy))


def join_groups(gs):
    o = 0; V, F, N, C, M = [], [], [], [], {}; U = np.vstack([g['uv'] for g in gs]); tot = sum(len(g['v']) for g in gs)
    for g in gs:
        V.append(g['v']); F.append(g['f'] + o); N.append(g['n']); C.append(g['c'])
        for k, d in g['m'].items(): M.setdefault(k, np.zeros((tot, 3)))[o:o + len(d)] = d
        o += len(g['v'])
    return dict(v=np.vstack(V), f=np.vstack(F), n=np.vstack(N), c=np.vstack(C), m=M, uv=U)


def finish(nm, raw, od, info):
    """simplify + compress with gltf-transform/meshoptimizer, then render the thumbnail"""
    for r, o, l in ((raw, f'{od}/{nm}.glb', '0'), (raw.replace('.glb', '.lod.glb'), f'{od}/{nm}.lod.glb', '1')): subprocess.run(['node', HERE + '/finish.mjs', r, o, l], check=True)
    sp = f'{CACHE}/{nm}.thumb.json'; png = f'{CACHE}/{nm}.thumb.png'; json.dump([dict(file=raw, res=[320, 320], samples=48, env=.6, soft=25, suns=[[25, 30, 2.4, [1, .94, .86]], [-60, 20, .6, [.95, .96, 1]]], look='None', view='Standard', bgcol=[214, 222, 230], threads=int(os.environ.get('RT', 2)), cam=[info['eye'] - .045, .47], dist=1.6, yaw=-18)], open(sp, 'w'))
    subprocess.run([sys.executable, HERE + '/preview.py', png, sp, '1'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); Image.open(png).convert('RGB').save(f'{od}/{nm}.thumb.webp', quality=86)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('names', nargs='+'); ap.add_argument('--photo'); ap.add_argument('--raw', help='write the uncompressed GLB here and stop'); ap.add_argument('--no-cache', action='store_true'); a = ap.parse_args()
    for nm in a.names:
        ph = a.photo or next((f'{ROOT}/input/players/{nm}{e}' for e in ('.jpg', '.jpeg', '.png') if os.path.exists(f'{ROOT}/input/players/{nm}{e}')), None)
        if nm in SPECS: s, ph, od = SPECS[nm], None, ROOT + '/public/avatars'
        else:
            assert ph, f'no photo input/players/{nm}.jpg'; s = dict(PLAYER); j = f'{ROOT}/input/players/{nm}.json'; od = ROOT + '/data/avatars'
            if os.path.exists(j): s.update(json.load(open(j)))
        os.makedirs(od, exist_ok=True); os.makedirs(CACHE, exist_ok=True); raw = a.raw or f'{CACHE}/{nm}.raw.glb'; info = build(nm, s, ph, raw, not a.no_cache); json.dump(info, open(f'{CACHE}/{nm}.info.json', 'w'))
        if not a.raw: finish(nm, raw, od, info)
