"""Small numpy rasteriser: UV baking, z-buffered rendering, mip-free bilinear sampling, hole filling."""
import numpy as np
from scipy import ndimage as ndi


def raster(xy, w, h, z=None):
    """xy: (F,3,2) in pixels. returns face index (-1 empty) and barycentrics; z:(F,3) smaller = nearer"""
    fi = np.full((h, w), -1, np.int32); bc = np.zeros((h, w, 3), np.float32); zb = np.full((h, w), np.inf, np.float32)
    lo = np.floor(xy.min(1) - .5).astype(int); hi = np.ceil(xy.max(1) + .5).astype(int)
    lo = np.maximum(lo, 0); hi[:, 0] = np.minimum(hi[:, 0], w - 1); hi[:, 1] = np.minimum(hi[:, 1], h - 1)
    a, b, c = xy[:, 0], xy[:, 1], xy[:, 2]; den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    for i in np.where((np.abs(den) > 1e-9) & (hi >= lo).all(1))[0]:
        x0, y0 = lo[i]; x1, y1 = hi[i]; X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        dx, dy = X - c[i, 0], Y - c[i, 1]
        l0 = ((b[i, 1] - c[i, 1]) * dx + (c[i, 0] - b[i, 0]) * dy) / den[i]; l1 = ((c[i, 1] - a[i, 1]) * dx + (a[i, 0] - c[i, 0]) * dy) / den[i]; l2 = 1 - l0 - l1
        m = (l0 >= -1e-6) & (l1 >= -1e-6) & (l2 >= -1e-6)
        if not m.any(): continue
        s = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        if z is not None:
            zz = l0 * z[i, 0] + l1 * z[i, 1] + l2 * z[i, 2]; m &= zz < zb[s]; zb[s][m] = zz[m]
        fi[s][m] = i; bc[s][m] = np.stack([l0[m], l1[m], l2[m]], 1)
    return fi, bc, zb


def sample(img, x, y):
    """bilinear; x,y in pixel coordinates (centre = +.5). img HxWxC float"""
    h, w = img.shape[:2]; x = np.clip(x - .5, 0, w - 1.001); y = np.clip(y - .5, 0, h - 1.001); i = x.astype(int); j = y.astype(int); fx = (x - i)[..., None]; fy = (y - j)[..., None]
    return (img[j, i] * (1 - fx) + img[j, i + 1] * fx) * (1 - fy) + (img[j + 1, i] * (1 - fx) + img[j + 1, i + 1] * fx) * fy


def fill(img, mask):
    """nearest fill outside mask, lightly blurred"""
    i = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True); return img[tuple(i)]


def pull_push(img, w):
    """smooth interpolation of img where weight w is low (membrane-like)"""
    H, W = w.shape; lv = []; a = img * w[..., None]; b = w.astype(float)
    while min(b.shape) > 2:
        lv.append((a, b)); h2, w2 = b.shape[0] // 2 * 2, b.shape[1] // 2 * 2
        a = sum(a[i:h2:2, j:w2:2] for i in (0, 1) for j in (0, 1)); b = sum(b[i:h2:2, j:w2:2] for i in (0, 1) for j in (0, 1)); k = np.maximum(b, 1); a = a / k[..., None]; b = b / k
    out = a / np.maximum(b, 1e-6)[..., None]
    for a, b in lv[::-1]:
        up = np.stack([ndi.zoom(out[..., c], (b.shape[0] / out.shape[0], b.shape[1] / out.shape[1]), order=1) for c in range(out.shape[2])], -1); t = np.clip(b, 0, 1)[..., None]
        out = a / np.maximum(b, 1e-6)[..., None] * t + up * (1 - t)
    return out


def view_ortho(v, f, res, box, yaw=0):
    """orthographic view from +Z after yaw. box=(cx,cy,size). returns raster + projected coordinates"""
    a = np.radians(yaw); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); p = v @ R.T
    x = (p[:, 0] - box[0]) / box[2] * res + res / 2; y = (box[1] - p[:, 1]) / box[2] * res + res / 2; xy = np.stack([x, y], 1)
    return (*raster(xy[f], res, res, -p[:, 2][f]), xy, p)


def render(v, f, uv, tex, res, box, yaw=0, nrm=None, col=None, bg=.6, light=(.3, .5, .8), amb=.45):
    fi, bc, zb, xy, p = view_ortho(v, f, res, box, yaw); m = fi >= 0; F = f[fi[m]]; B = bc[m][..., None]
    if tex is not None:
        t = (uv[F] * B).sum(1); c = sample(tex.astype(np.float32) / 255, (t[:, 0] % 1) * tex.shape[1], (t[:, 1] % 1) * tex.shape[0])
    else: c = (col[F] * B).sum(1)
    if nrm is not None:
        a = np.radians(yaw); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); n = (nrm[F] * B).sum(1) @ R.T; l = np.array(light) / np.linalg.norm(light); c = c * (amb + (1 - amb) * np.clip(n @ l, 0, 1) * 1.2)[:, None]
    o = np.full((res, res, 3), bg, np.float32); o[m] = c; return (np.clip(o, 0, 1) * 255).astype(np.uint8), fi, bc
