"""Render a photo avatar from the photo's own camera and lay it next to the photo.
usage: compare.py <name> <glb> <out.png> [quick|full]"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); CACHE = os.environ.get('AVATAR_CACHE', ROOT + '/data/avatars/.cache')
name, file, out = sys.argv[1:4]; mode = sys.argv[4] if len(sys.argv) > 4 else 'quick'; info = json.load(open(f'{CACHE}/{name}.info.json')) if len(sys.argv) < 6 else json.load(open(sys.argv[5]))
cam, dy, eye = info['cam'], info['dy'], info['eye']; im = Image.open(next(f'{ROOT}/input/players/{name}{e}' for e in ('.jpg', '.jpeg', '.png') if os.path.exists(f'{ROOT}/input/players/{name}{e}'))).convert('RGB'); W, H = im.size
V = np.array(cam['V']); T = np.eye(4); T[1, 3] = -dy; V = V @ np.diag([1 / info.get('k', 1)] * 3 + [1]) @ T; c = V @ [0, eye - .035, .08, 1]; px, py = cam['f'] * c[0] / c[2] + cam['cx'], cam['f'] * c[1] / c[2] + cam['cy']; h = cam['f'] * (.17 if mode == 'face' else .50) / c[2]; w = h * (1.1 if mode == 'face' else .8); box = (px - w / 2, py - h * .46, px + w / 2, py + h * .54); R = {'full': 900, 'face': 800}.get(mode, 640); sc = R / h; res = [int(w * sc), R]
ph = im.crop(tuple(int(b) for b in box)).resize(res, Image.LANCZOS); warm = [[20, 25, 2.2, [1, .90, .78]], [-60, 20, .5, [.95, .96, 1]]]; hd = os.environ.get('PREVIEW_HDRI')
base = dict(file=file, res=res, samples={'quick': 20, 'face': 16}.get(mode, 64), suns=warm, env=.55, soft=25, look='None', view='Standard', bgcol=[196, 188, 172], threads=int(os.environ.get('RT', 2)))
shots = [dict(base, K=dict(f=cam['f'] * sc, cx=(cam['cx'] - box[0]) * sc, cy=(cam['cy'] - box[1]) * sc), V=V.tolist())]
v = lambda yaw, **k: dict(base, cam=[eye - .03, .46], dist=1.6, yaw=yaw, **k); shots += [v(0), v(-38)]
if mode == 'face': shots = shots[:1]
if mode == 'full': shots += [v(-90)] + [v(-12, morph=m) for m in ({'mouthSmile': 1, 'browUp': .4}, {'jawOpen': 1, 'browUp': 1, 'eyeWide': 1}, {'browDown': 1, 'mouthFrown': 1}, {'eyeBlinkLeft': 1, 'mouthFunnel': .7})]
sp = out + '.json'; json.dump(shots, open(sp, 'w')); cols = {'full': 4, 'face': 1}.get(mode, 3); subprocess.run([sys.executable, HERE + '/preview.py', out + '.r.png', sp, str(cols)], stdout=subprocess.DEVNULL, check=True); r = Image.open(out + '.r.png'); S = Image.new('RGB', (r.width + res[0], r.height), 'white'); S.paste(ph, (0, 0)); S.paste(r, (res[0], 0)); S.save(out); os.remove(out + '.r.png'); os.remove(sp)
