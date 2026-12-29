"""MakeHuman (CC0) base mesh, targets, rig and skinning in plain numpy. Units: metres, Y up, facing +Z."""
import gzip, json, os, functools
import numpy as np
ROOT = os.environ.get('MH_ROOT', '/home/user/makehumancommunity')
BASE = f'{ROOT}/makehuman/makehuman/data/3dobjs/base.obj'
TGT = f'{ROOT}/mpfb2/src/mpfb/data/targets'
RIG = f'{ROOT}/mpfb2/src/mpfb/data/rigs/standard'
SCALE = 0.1

BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']
for _s in ('Left', 'Right'):
    BONES += [_s + b for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'Fingers', 'Fingers2', 'Thumb', 'UpLeg', 'Leg', 'Foot')]
BONES += ['LeftEye', 'RightEye']
PARENT = {'Hips': None, 'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck',
          'LeftEye': 'Head', 'RightEye': 'Head'}
for _s in ('Left', 'Right'):
    PARENT.update({_s + 'Shoulder': 'Spine2', _s + 'Arm': _s + 'Shoulder', _s + 'ForeArm': _s + 'Arm', _s + 'Hand': _s + 'ForeArm',
                   _s + 'Fingers': _s + 'Hand', _s + 'Fingers2': _s + 'Fingers', _s + 'Thumb': _s + 'Hand', _s + 'UpLeg': 'Hips', _s + 'Leg': _s + 'UpLeg', _s + 'Foot': _s + 'Leg'})
BI = {b: i for i, b in enumerate(BONES)}
PAR = np.array([-1 if PARENT[b] is None else BI[PARENT[b]] for b in BONES])


def _bone_for(m):
    m = m.split(':')[1]
    if m.endswith('ToeBase'):
        return m.replace('ToeBase', 'Foot')
    if 'HandThumb' in m:
        return m.split('Hand')[0] + 'Thumb'
    for f in ('Index', 'Middle', 'Ring', 'Pinky'):
        if 'Hand' + f in m:
            return m.split('Hand')[0] + ('Fingers' if m.endswith('1') else 'Fingers2')
    return m


@functools.lru_cache(None)
def base():
    v, vt, faces, ft, groups, g = [], [], [], [], [], ''
    for l in open(BASE):
        if l.startswith('v '):
            v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '):
            vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '):
            g = l.split()[1]
        elif l.startswith('f '):
            a = [p.split('/') for p in l.split()[1:]]
            faces.append([int(p[0]) - 1 for p in a]); ft.append([int(p[1]) - 1 if len(p) > 1 and p[1] else 0 for p in a]); groups.append(g)
    f = np.array([x if len(x) == 4 else x + [x[-1]] for x in faces]); t = np.array([x if len(x) == 4 else x + [x[-1]] for x in ft])
    return dict(v=np.array(v), vt=np.array(vt), f=f, ft=t, g=np.array(groups))


@functools.lru_cache(None)
def target(rel):
    p = f'{TGT}/{rel}.target.gz'
    idx, d = [], []
    for l in gzip.open(p, 'rt'):
        if l.strip() and l[0] != '#':
            a = l.split(); idx.append(int(a[0])); d.append([float(x) for x in a[1:4]])
    return np.array(idx, int), np.array(d).reshape(-1, 3)


def apply_targets(v, weights):
    v = v.copy()
    for k, w in weights.items():
        if abs(w) > 1e-6:
            i, d = target(k); np.add.at(v, i, d * w)
    return v


def delta(weights):
    return apply_targets(np.zeros((len(base()['v']), 3)), weights) * SCALE


def macro(gender=1., age=.5, muscle=.5, weight=.5, height=.5, race=None):
    """age .5 = young adult (25), 1 = old."""
    race = race or {'caucasian': 1.}
    ages = {'young': 1 - (age - .5) * 2, 'old': (age - .5) * 2}
    genders = {'male': gender, 'female': 1 - gender}
    tri = lambda x, n: {f'min{n}': max(0, 1 - 2 * x), f'average{n}': 1 - abs(2 * x - 1), f'max{n}': max(0, 2 * x - 1)}
    mus, wei = tri(muscle, 'muscle'), tri(weight, 'weight')
    hei = {'minheight': max(0, 1 - 2 * height), 'maxheight': max(0, 2 * height - 1)}
    out = {}
    def add(k, w):
        if w > 1e-4 and os.path.exists(f'{TGT}/{k}.target.gz'):
            out[k] = out.get(k, 0) + w
    for g, wg in genders.items():
        for a, wa in ages.items():
            for r, wr in race.items():
                add(f'macrodetails/{r}-{g}-{a}', wg * wa * wr)
            for m, wm in mus.items():
                for w, ww in wei.items():
                    add(f'macrodetails/universal-{g}-{a}-{m}-{w}', wg * wa * wm * ww)
                    for h, wh in hei.items():
                        add(f'macrodetails/height/{g}-{a}-{m}-{w}-{h}', wg * wa * wm * ww * wh)
                    add(f'macrodetails/proportions/{g}-{a}-{m}-{w}-idealproportions', wg * wa * wm * ww * .5)
    return out


@functools.lru_cache(None)
def _rig():
    r = json.load(open(f'{RIG}/rig.mixamo.json'))['bones']; w = json.load(open(f'{RIG}/weights.mixamo.json'))['weights']
    n = len(base()['v']); W = np.zeros((n, len(BONES)))
    for k, l in w.items():
        b = BI[_bone_for(k)]
        for i, x in l:
            W[i, b] += x
    s = W.sum(1, keepdims=True); s[s == 0] = 1
    return r, W / s


@functools.lru_cache(None)
def group_verts(name):
    b = base(); return np.unique(b['f'][b['g'] == name])


def joints(v):
    r, _ = _rig()
    def pos(b):
        h = r['mixamorig:' + b]['head']
        if h['strategy'] == 'CUBE':
            return v[group_verts(h['cube_name'])].mean(0)
        if h['strategy'] == 'MEAN':
            return v[h['vertex_indices']].mean(0)
        return v[h['vertex_index']]
    J = np.zeros((len(BONES), 3))
    for b in BONES:
        if b.endswith('Fingers'):
            p = np.mean([pos(b[:-7] + 'Hand' + f + '1') for f in ('Index', 'Middle', 'Ring', 'Pinky')], 0)
        elif b.endswith('Fingers2'):
            p = np.mean([pos(b[:-8] + 'Hand' + f + '2') for f in ('Index', 'Middle', 'Ring', 'Pinky')], 0)
        elif b.endswith('Thumb'):
            p = pos(b[:-5] + 'HandThumb1')
        elif b.endswith('Eye'):
            p = v[group_verts('helper-%s-eye' % b[0].lower())].mean(0)
        else:
            p = pos(b)
        J[BI[b]] = p
    return J


def weights():
    W = _rig()[1].copy()
    for s in ('l', 'r'):   # eyeball helpers follow eye bones
        i = group_verts(f'helper-{s}-eye'); W[i] = 0; W[i, BI['LeftEye' if s == 'l' else 'RightEye']] = 1
    return W


def rot(axis, deg):
    a = np.radians(deg); x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def pose_mats(J, R):
    """R: {bone: 3x3 world-axis local rotation}. Rest rotations are identity. Returns 4x4 skin matrices."""
    G = np.zeros((len(BONES), 4, 4)); S = np.zeros_like(G)
    for i, b in enumerate(BONES):
        L = np.eye(4); L[:3, :3] = R.get(b, np.eye(3)); p = PAR[i]
        L[:3, 3] = J[i] - (J[p] if p >= 0 else 0)
        G[i] = G[p] @ L if p >= 0 else L
        T = np.eye(4); T[:3, 3] = -J[i]; S[i] = G[i] @ T
    return S


def skin(v, W, S):
    M = np.einsum('vb,bij->vij', W, S); return np.einsum('vij,vj->vi', M[:, :3, :3], v) + M[:, :3, 3]


def unskin(v, W, S):
    M = np.einsum('vb,bij->vij', W, S); return np.linalg.solve(M[:, :3, :3], (v - M[:, :3, 3])[..., None])[..., 0]


def posed_joints(J, S):
    return np.einsum('bij,bj->bi', S[:, :3, :3], J) + S[:, :3, 3]


_U = 'expression/units/caucasian/'
MORPHS = {
    'eyeBlinkLeft': {'eye-left-closure': 1}, 'eyeBlinkRight': {'eye-right-closure': 1},
    'eyeWide': {'eye-left-opened-up': 1, 'eye-right-opened-up': 1},
    'jawOpen': {'mouth-open': 1},
    'mouthSmile': {'mouth-corner-puller': 1.25, 'mouth-retraction': .4, 'mouth-upward-retraction': .45, 'mouth-part-later': .35, 'eye-left-slit': .15, 'eye-right-slit': .15, 'eyebrows-left-extern-up': .25, 'eyebrows-right-extern-up': .25},
    'mouthFrown': {'mouth-depression': .8, 'mouth-depression-retraction': .4},
    'mouthFunnel': {'mouth-protusion': .6, 'mouth-pursing': .5, 'mouth-open': .25},
    'browUp': {'eyebrows-left-up': 1, 'eyebrows-right-up': 1, 'eyebrows-left-inner-up': .3, 'eyebrows-right-inner-up': .3},
    'browDown': {'eyebrows-left-down': 1, 'eyebrows-right-down': 1},
}
MORPH_NAMES = list(MORPHS)


@functools.lru_cache(None)
def morph_deltas():
    return {k: delta({_U + a: w for a, w in d.items()}) for k, d in MORPHS.items()}
