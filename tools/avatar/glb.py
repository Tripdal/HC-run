"""Minimal GLB reader / writer (skins, morph targets, vertex colours, embedded images)."""
import io, json, struct
import numpy as np
from PIL import Image
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; t = CT[a['componentType']]; c = NC[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride')
        if st and st != c * t().itemsize:
            raw = np.frombuffer(bin_, np.uint8, st * (a['count'] - 1) + c * t().itemsize, off)
            return np.lib.stride_tricks.as_strided(raw, (a['count'], c * t().itemsize), (st, 1)).copy().view(t).reshape(a['count'], c)
        return np.frombuffer(bin_, t, a['count'] * c, off).reshape(a['count'], c).copy()
    def img(i):
        if i is None: return None
        bv = j['bufferViews'][j['images'][j['textures'][i['index']]['source']]['bufferView']]; o = bv.get('byteOffset', 0)
        return np.asarray(Image.open(io.BytesIO(bin_[o:o + bv['byteLength']])).convert('RGB'))
    def local(nd):
        if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
        M = np.eye(4); q = nd.get('rotation', [0, 0, 0, 1]); x, y, z, w = q
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        M[:3, :3] = R * np.array(nd.get('scale', [1, 1, 1])); M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
    out = []
    def walk(i, P):
        nd = j['nodes'][i]; M = P @ local(nd)
        if 'mesh' in nd:
            for p in j['meshes'][nd['mesh']]['primitives']:
                a = p['attributes']; v = acc(a['POSITION']).astype(float); v = v @ M[:3, :3].T + M[:3, 3]
                m = j['materials'][p['material']] if 'material' in p else {}; pb = m.get('pbrMetallicRoughness', {})
                f = acc(p['indices']).reshape(-1, 3).astype(int) if 'indices' in p else np.arange(len(v)).reshape(-1, 3)
                out.append(dict(v=v, f=f, uv=acc(a['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in a else None,
                                base=img(pb.get('baseColorTexture')), mr=img(pb.get('metallicRoughnessTexture')), nrm=img(m.get('normalTexture')), mat=m))
        for c in nd.get('children', []): walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return out


def normals(v, f):
    n = np.zeros_like(v); t = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], t)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def weld(v, tol=1e-5):
    _, i, inv = np.unique(np.round(v / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True); return i, inv.ravel()


def smooth_normals(v, f):
    i, inv = weld(v); return normals(v[i], inv[f])[inv]


class Writer:
    def __init__(s):
        s.j = dict(asset=dict(version='2.0', generator='cart-chaos-avatar'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987)], skins=[])
        s.b = bytearray(); s.imgs = {}
    def view(s, raw, target=None):
        while len(s.b) % 4: s.b.append(0)
        d = dict(buffer=0, byteOffset=len(s.b), byteLength=len(raw)); s.b += raw
        if target: d['target'] = target
        s.j['bufferViews'].append(d); return len(s.j['bufferViews']) - 1
    def acc(s, a, typ, target=None, norm=False):
        a = np.ascontiguousarray(a); ct = {np.dtype(v): k for k, v in CT.items()}[a.dtype]
        d = dict(bufferView=s.view(a.tobytes(), target), componentType=ct, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if typ == 'VEC3' and a.dtype == np.float32: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1
    def tex(s, im, q=92, png=False):
        """im: HxWx3 uint8 array"""
        if id(im) in s.imgs: return s.imgs[id(im)][0]
        o = io.BytesIO(); png = png or im.shape[2] == 4; Image.fromarray(im).save(o, 'PNG' if png else 'JPEG', **({} if png else dict(quality=q, subsampling=0)))
        s.j['images'].append(dict(bufferView=s.view(o.getvalue()), mimeType='image/png' if png else 'image/jpeg'))
        s.j['textures'].append(dict(sampler=0, source=len(s.j['images']) - 1)); i = len(s.j['textures']) - 1; s.imgs[id(im)] = (i, im); return i
    def material(s, name, color=(1, 1, 1, 1), rough=.6, metal=0., base=None, mr=None, nrm=None, double=False, alpha=None, nscale=1., ext=None, cutoff=None):
        m = dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=list(color), roughnessFactor=rough, metallicFactor=metal))
        if base is not None: m['pbrMetallicRoughness']['baseColorTexture'] = dict(index=s.tex(base))
        if mr is not None: m['pbrMetallicRoughness']['metallicRoughnessTexture'] = dict(index=s.tex(mr))
        if nrm is not None: m['normalTexture'] = dict(index=s.tex(nrm, 95), scale=nscale)
        if double: m['doubleSided'] = True
        if alpha: m['alphaMode'] = alpha
        if cutoff: m['alphaCutoff'] = cutoff
        if ext: m['extensions'] = ext; s.j['extensionsUsed'] = sorted(set(s.j.get('extensionsUsed', [])) | set(ext))
        s.j['materials'].append(m); return len(s.j['materials']) - 1
    def skeleton(s, names, par, J):
        off = len(s.j['nodes'])
        for i, n in enumerate(names):
            t = J[i] - (J[par[i]] if par[i] >= 0 else 0); s.j['nodes'].append(dict(name=n, translation=t.tolist()))
        for i, p in enumerate(par):
            if p >= 0: s.j['nodes'][off + p].setdefault('children', []).append(off + i)
        ib = np.tile(np.eye(4, dtype=np.float32), (len(names), 1, 1)); ib[:, 3, :3] = -J
        s.j['skins'].append(dict(joints=list(range(off, off + len(names))), skeleton=off, inverseBindMatrices=s.acc(ib.reshape(-1, 16), 'MAT4')))
        s.j['scenes'][0]['nodes'].append(off)
    def mesh(s, name, v, f, W, mat, uv=None, n=None, col=None, morphs=None, morph_names=(), tan=None, alpha=None):
        for q, a_ in (('v', v), ('n', n), ('uv', uv), ('col', col), *(morphs or {}).items()): assert a_ is None or np.isfinite(a_).all(), f'{name}: {q} has NaN'
        """W: dense (V,B) weights. morphs: {name: (V,3)}."""
        n = smooth_normals(v, f) if n is None else n
        o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w = w / w.sum(1, keepdims=True); o = np.where(w > 0, o, 0)
        a = dict(POSITION=s.acc(v.astype(np.float32), 'VEC3', 34962), NORMAL=s.acc(n.astype(np.float32), 'VEC3', 34962),
                 JOINTS_0=s.acc(o.astype(np.uint8), 'VEC4', 34962), WEIGHTS_0=s.acc(w.astype(np.float32), 'VEC4', 34962))
        if tan is not None: a['TANGENT'] = s.acc(np.c_[tan, np.ones(len(tan))].astype(np.float32), 'VEC4', 34962)
        if uv is not None: a['TEXCOORD_0'] = s.acc(uv.astype(np.float32), 'VEC2', 34962)
        if col is not None:
            c = np.concatenate([np.clip(col, 0, 1), np.ones((len(col), 1)) if alpha is None else alpha[:, None]], 1); a['COLOR_0'] = s.acc((c * 65535).round().astype(np.uint16), 'VEC4', 34962, True)
        p = dict(attributes=a, indices=s.acc(f.astype(np.uint32).reshape(-1), 'SCALAR', 34963), material=mat)
        m = dict(name=name, primitives=[p])
        if morphs:
            p['targets'] = []
            for k in morph_names:
                d = morphs.get(k); d = np.zeros_like(v) if d is None else d
                p['targets'].append(dict(POSITION=s.acc(d.astype(np.float32), 'VEC3', 34962)))
            m['weights'] = [0.] * len(morph_names); m['extras'] = dict(targetNames=list(morph_names))
        s.j['meshes'].append(m); s.j['nodes'].append(dict(name=name, mesh=len(s.j['meshes']) - 1, skin=0)); s.j['scenes'][0]['nodes'].append(len(s.j['nodes']) - 1)
    def save(s, path):
        s.j['buffers'] = [dict(byteLength=len(s.b))]; j = {k: v for k, v in s.j.items() if v != []}
        t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); b = bytes(s.b) + b'\0' * (-len(s.b) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(t) + len(b)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(b), 0x4E4942) + b)
