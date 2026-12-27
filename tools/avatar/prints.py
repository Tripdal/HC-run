"""Procedural festive fabric print, drawn from scratch, mapped in garment space."""
import numpy as np
from PIL import Image, ImageDraw
import mh, glb
from head import to_lin, to_srgb
from raster import raster
SS = 4


def _cv(): im = Image.new('RGBA', (160 * SS, 160 * SS), (0, 0, 0, 0)); return im, ImageDraw.Draw(im)
def _p(pts): return [(x * SS, y * SS) for x, y in pts]


def gift(box, dark, rib, dots):
    im, d = _cv(); d.polygon(_p([(30, 62), (88, 78), (88, 140), (32, 122)]), box); d.polygon(_p([(88, 78), (132, 58), (130, 116), (88, 140)]), dark); d.polygon(_p([(26, 58), (74, 40), (136, 54), (88, 78)]), tuple(int(c * 1.12) if c * 1.12 < 255 else 255 for c in box))
    rng = np.random.default_rng(3)
    if dots:
        for x, y in [(42, 78), (56, 92), (42, 104), (70, 88), (74, 110), (58, 116), (100, 86), (116, 78), (102, 108), (118, 98), (108, 122), (60, 58), (90, 62), (110, 56)]: r = 4.2; d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], tuple(int(c * .35) for c in box))
    d.polygon(_p([(54, 69), (66, 72), (67, 133), (55, 129)]), rib); d.polygon(_p([(106, 70), (116, 65), (115, 124), (105, 130)]), rib); d.polygon(_p([(50, 49), (60, 45), (116, 63), (106, 70)]), rib); d.polygon(_p([(100, 47), (112, 49), (66, 71), (54, 68)]), rib)
    for pts in ([(80, 56), (52, 26), (40, 40), (60, 52)], [(82, 56), (118, 22), (128, 38), (102, 52)], [(80, 56), (62, 60), (50, 78), (66, 72)], [(84, 56), (104, 62), (118, 82), (100, 74)]): d.polygon(_p(pts), rib); d.line(_p(pts + pts[:1]), (30, 24, 22), SS)
    d.ellipse([74 * SS, 50 * SS, 90 * SS, 64 * SS], rib, (30, 24, 22), SS); return im.resize((160, 160), Image.LANCZOS)


def stocking():
    im, d = _cv(); red, cr = (160, 50, 48), (214, 200, 180); body = [(56, 40), (96, 34), (100, 84), (134, 116), (128, 138), (108, 142), (64, 104)]; d.polygon(_p(body), (112, 58, 50))
    for k in range(6): x = 60 + k * 7; d.line(_p([(x, 46), (x + 6, 100), (x + 34, 132)]), (190, 160, 140), 2 * SS)
    d.polygon(_p([(50, 24), (98, 18), (100, 40), (54, 48)]), red); d.polygon(_p([(118, 108), (136, 116), (130, 140), (108, 143)]), red); d.polygon(_p([(62, 92), (78, 90), (74, 112), (62, 104)]), red); d.arc([(40 * SS), 6 * SS, 60 * SS, 30 * SS], 90, 330, cr, 3 * SS); return im.resize((160, 160), Image.LANCZOS)


def cane():
    im, d = _cv(); pts = [(60 + 22 * np.cos(a), 40 - 22 * np.sin(a)) for a in np.linspace(np.pi, 0, 14)] + [(82 + k * 2.2, 40 + k * 9) for k in range(11)]
    for i in range(len(pts) - 1): d.line(_p([pts[i], pts[i + 1]]), (214, 208, 196) if i % 4 < 2 else (165, 48, 46), 9 * SS)
    return im.resize((160, 160), Image.LANCZOS)


def mittens():
    im, d = _cv(); red = (176, 62, 62)
    for x, y, r in ((52, 92, 24), (104, 84, 24)): d.ellipse([(x - r) * SS, (y - r * .9) * SS, (x + r) * SS, (y + r * .95) * SS], red); d.ellipse([(x + 12) * SS, (y - 22) * SS, (x + 30) * SS, (y - 2) * SS], red); d.rectangle([(x - 16) * SS, (y - 34) * SS, (x + 12) * SS, (y - 20) * SS], (205, 190, 180))
    d.line(_p([(52, 60), (78, 34), (104, 52)]), (205, 190, 180), 3 * SS); return im.resize((160, 160), Image.LANCZOS)


def sprites():
    r = gift((150, 42, 40), (112, 28, 30), (226, 220, 208), True); g = gift((206, 178, 112), (168, 138, 82), (60, 44, 36), False); s, c, m = stocking(), cane(), mittens(); return [(r, .045, 5), (g, .042, 2.2), (s, .050, 2.4), (c, .032, .8), (m, .032, 1.8)]


def christmas(g, body_W, base=(22, 35, 36), cell=.060, seed=7):
    """returns new base colour texture (uint8) for garment g (dict v posed 'posed', f, uv, W, base)"""
    tex = g['base']; res = 2048; uv = g['uv'] % 1; fi, bc, _ = raster(uv[g['f']] * res, res, res); m = fi >= 0; F = g['f'][fi[m]]; B = bc[m][..., None]; p = (g['posed'][F] * B).sum(1); arm = (g['W'][:, [mh.BI[s + b] for s in ('Left', 'Right') for b in ('Arm', 'ForeArm', 'Hand')]].sum(1)[F] * B[..., 0]).sum(1)
    im = np.asarray(Image.fromarray(tex).resize((res, res), Image.LANCZOS)).astype(float) / 255; lum = im.mean(-1); lum = lum / np.median(lum[m]); shade = np.clip(lum, .35, 1.25)[..., None]
    out = np.ones((res, res, 3)) * to_lin(np.array(base) / 255.); rng = np.random.default_rng(seed); wv = rng.normal(0, .06, (res, res, 1)); out = out * (1 + wv)
    pts = p; side = np.where(pts[:, 0] > 0, 1, -1); ax = np.degrees(0)
    # torso: cylindrical unwrap; sleeve: unwrap around the arm axis
    gn = glb.smooth_normals(g['posed'], g['f']); pn = (gn[F] * B).sum(1); u = pts[:, 0].copy(); w = pts[:, 1].copy(); zone = np.where(pn[:, 2] > -.15, 0, 4); q = zone == 4; u[q] *= -1
    q = np.abs(pn[:, 0]) > .80; zone[q] = 5; u[q] = pts[q, 2] * -side[q]; q = pn[:, 1] > .72; zone[q] = np.where(pts[q, 2] > -.02, 6, 7); w[q] = -pts[q, 2]
    for k, s in ((1, 1), (2, -1)):
        q = (arm > .5) & (side == s); a = pts[q]; c = a.mean(0); _, _, Vt = np.linalg.svd(a[::50] - c, full_matrices=False); d = Vt[0]; e1 = np.cross(d, [0, 0, 1]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); r = a - c; u[q] = np.arctan2(r @ e1, r @ e2) * .062; w[q] = r @ d; zone[q] = k
    S = sprites(); prob = np.array([x[2] for x in S]) / sum(x[2] for x in S); col = np.zeros((len(pts), 3)); al = np.zeros(len(pts)); iu, iw = np.floor(u / cell).astype(int), np.floor(w / cell).astype(int)
    def h(i, j, z, k): return np.modf(np.abs(np.sin(i * 127.1 + j * 311.7 + z * 74.7 + k * 269.5 + seed) * 43758.5453))[0]
    arr = [np.asarray(x[0]).astype(float) / 255 for x in S]; cum = np.cumsum(prob)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            i, j = iu + di, iw + dj; cu = (i + .5 + (h(i, j, zone, 1) - .5) * .42 + .5 * (j % 2)) * cell; cw = (j + .5 + (h(i, j, zone, 2) - .5) * .42) * cell; kind = np.searchsorted(cum, h(i, j, zone, 3) * .999); th = (h(i, j, zone, 4) - .5) * 1.5; c, s = np.cos(th), np.sin(th); x, y = u - cu, cw - w; xr, yr = x * c - y * s, x * s + y * c
            for k, (_, size, _) in enumerate(S):
                q = np.where((kind == k) & (np.abs(xr) < size / 2) & (np.abs(yr) < size / 2) & (al < .02))[0]
                if len(q): px = ((xr[q] / size + .5) * 159).astype(int); py = ((yr[q] / size + .5) * 159).astype(int); t = arr[k][py, px]; col[q] = to_lin(t[:, :3]); al[q] = t[:, 3]
    # drop motifs that a seam or zone border cut down to a scrap
    from scipy import ndimage as ndi
    A2 = np.zeros((res, res)); A2[m] = al; lb_, nl = ndi.label(A2 > .3); ar = ndi.sum(A2 > .3, lb_, np.arange(nl + 1)); px = np.sqrt((np.linalg.norm(np.cross(*(np.diff(g['posed'][g['f']], axis=1).transpose(1, 0, 2))), axis=1).sum() / 2) / m.sum()); small = ar * px ** 2 < 2.0e-4; al = np.where(small[lb_[m]] & (al > 0), 0, al)
    o = out[m]; o = o * (1 - al[:, None]) + col * al[:, None] * .62; out[m] = o; out = out * shade; from raster import fill
    return (np.clip(to_srgb(fill(out, m)), 0, 1) * 255).round().astype(np.uint8)


def tint(tex, color, keep=.0, contrast=1.):
    """recolour a light garment texture, keeps its baked folds"""
    im = to_lin(tex.astype(float) / 255); l = im.mean(-1, keepdims=True); l = l / np.median(l); return (np.clip(to_srgb(np.clip(l, .2, 1.6) ** contrast * to_lin(np.array(color) / 255.) * (1 - keep) + im * keep), 0, 1) * 255).round().astype(np.uint8)
