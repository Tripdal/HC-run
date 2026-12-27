"""How close is a photo avatar to its photo? Renders it from the photo's own camera in the game's renderer and compares
landmarks, hair and beard outline (IoU) and mean colours. usage: measure.py <name> <glb> <out.png> [strip]
Outlines and colour patches of the photo come from input/players/<name>.mask.json (polygons in photo pixels, private like the photo)."""
import json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); ROOT = os.path.abspath(HERE + '/../..'); CACHE = os.environ.get('AVATAR_CACHE', ROOT + '/data/avatars/.cache')
import lm
from head import lab
name, file, out = sys.argv[1:4]; info = json.load(open(f'{CACHE}/{name}.info.json')); cam, dy = info['cam'], info['dy']; IN = f'{ROOT}/input/players/{name}'
im = Image.open(next(IN + e for e in ('.jpg', '.jpeg', '.png') if os.path.exists(IN + e))).convert('RGB'); M = json.load(open(IN + '.mask.json')); x0, y0, x1, y1 = M['box']; sc = 1.5; res = [round((x1 - x0) * sc), round((y1 - y0) * sc)]; ph = im.crop((x0, y0, x1, y1)).resize(res, Image.LANCZOS)
V = np.array(cam['V']); T = np.eye(4); T[1, 3] = -dy; V = V @ np.diag([1 / info.get('k', 1)] * 3 + [1]) @ T; K = dict(f=cam['f'] * sc, cx=(cam['cx'] - x0) * sc, cy=(cam['cy'] - y0) * sc); eye = info['eye']; file = os.path.abspath(file)
if '--from' not in sys.argv:
    b = dict(file=file, light='photo', photoLight=M.get('light', {}), K=K, V=V.tolist(), res=res); v = lambda yaw, **k: dict(file=file, light='photo', photoLight=M.get('light', {}), cam=[eye - .045, .44], yaw=yaw, res=[round(res[1] * .8), res[1]], **k)
    shots = [dict(b, res=[res[0] * 2, res[1] * 2], K={k: q * 2 for k, q in K.items()}, out=out + '.cam.png'), dict(b, mask=1, out=out + '.id.png')] + [dict(v(y), res=[round(res[1] * 1.6), res[1] * 2], out=f'{out}.v{i}.png') for i, y in enumerate((0, -38, -80)[:3 if 'side' in sys.argv else 2])]
    sp = out + '.json'; json.dump(shots, open(sp, 'w')); subprocess.run(['node', HERE + '/view.mjs', sp], check=True); os.remove(sp)
r = Image.open(out + '.cam.png').convert('RGB').resize(res, Image.LANCZOS); ID = np.asarray(Image.open(out + '.id.png').convert('RGB')) > 90
def poly(ps, off=()):
    m = Image.new('L', res, 0); d = ImageDraw.Draw(m)
    for p in ps: d.polygon([((x - x0) * sc, (y - y0) * sc) for x, y in p], fill=255)
    for p in off: d.polygon([((x - x0) * sc, (y - y0) * sc) for x, y in p], fill=0)
    return np.asarray(m) > 0
bp, hp = poly(M['beard'], M['mouth']), poly(M['hair']); from scipy import ndimage as ndi
solid = lambda m: ndi.binary_closing(np.pad(m, 20), iterations=5)[20:-20, 20:-20]; br, hr = solid(ID[..., 0]), solid(ID[..., 1]); iou = lambda a, b: (a & b).sum() / (a | b).sum(); R = dict(iou_beard=iou(bp, br), iou_hair=iou(hp, hr), iou_all=iou(bp | hp, br | hr))
a, q = np.asarray(ph), np.asarray(r); A, B = lm.detect(a), lm.detect(q)
if B:
    P, Q = A[0][:, :2], B[0][:, :2]; io = np.linalg.norm(P[lm.EYE_L].mean(0) - P[lm.EYE_R].mean(0)); d = np.linalg.norm(P - Q, axis=1) / io * 100; inn = np.setdiff1d(np.arange(468), lm.OVAL); R.update(lm_rms_pct=float(np.sqrt((d[inn] ** 2).mean())), lm_max_pct=float(d[inn].max()))
    g = lambda X, i, j: np.linalg.norm(X[i] - X[j]) / np.linalg.norm(X[lm.EYE_L].mean(0) - X[lm.EYE_R].mean(0)); ear = lambda X: ((np.linalg.norm(X[386] - X[374]) + np.linalg.norm(X[385] - X[380])) / 2 / np.linalg.norm(X[263] - X[362]) + (np.linalg.norm(X[159] - X[145]) + np.linalg.norm(X[158] - X[153])) / 2 / np.linalg.norm(X[33] - X[133])) / 2
    for k, f in dict(eye_open=ear, nose_width=lambda X: g(X, 129, 358), face_len=lambda X: g(X, 10, 152), brow_eye=lambda X: (g(X, 105, 159) + g(X, 334, 386)) / 2, mouth_w=lambda X: g(X, 61, 291)).items(): R[k] = (round(float(f(P)), 3), round(float(f(Q)), 3))
la, lb = lab(a / 255.), lab(q / 255.)
for k, ps in M['patch'].items():
    m = poly(ps); mr = m & (br if k == 'beard' else hr if k in ('hair', 'grey') else m); ca, cb = la[m].mean(0), lb[mr].mean(0) if mr.any() else np.zeros(3); R['dE_' + k] = (round(float(np.linalg.norm(ca - cb)), 1), ca.round().astype(int).tolist(), cb.round().astype(int).tolist())
for k, x in R.items(): print(f'{k:13s}', round(x, 3) if isinstance(x, float) else x)
json.dump(R, open(out + '.txt', 'w'), default=str)
o = np.asarray(ph).copy(); e = lambda m: m ^ ndi.binary_erosion(m, iterations=2); o[e(br)] = [255, 60, 60]; o[e(hr)] = [60, 255, 60]; o[e(bp)] = [255, 255, 0]; o[e(hp)] = [0, 200, 255]; vs = [Image.open(f'{out}.v{i}.png').convert('RGB') for i in range(3) if os.path.exists(f'{out}.v{i}.png')]; vs = [x.resize((x.width // 2, x.height // 2), Image.LANCZOS) for x in vs]; ims = [ph, r] + vs + ([Image.fromarray(o)] if 'plain' not in sys.argv else []); S = Image.new('RGB', (sum(i.width for i in ims), res[1])); x = 0
for i in ims: S.paste(i, (x, 0)); x += i.width
S.save(out)
