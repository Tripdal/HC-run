#!/usr/bin/env python
"""Download the CC0 donor models, the MakeHuman base and the face landmark model into assets-src/ (git-ignored).
Every Mint model is checked against the SHA-256 pinned in assets.json. Only downloads; sends nothing."""
import hashlib, json, os, subprocess, sys, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); A = ROOT + '/assets-src'
FACE = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task'


def get(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True); r = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
        with urllib.request.urlopen(r, timeout=120) as i, open(path + '.part', 'wb') as o: o.write(i.read())
        os.replace(path + '.part', path)
    return path


if __name__ == '__main__':
    bad = 0
    for a in json.load(open(HERE + '/assets.json')):
        p = get(a['url'], f"{A}/mint/{a['file']}"); ok = hashlib.sha256(open(p, 'rb').read()).hexdigest() == a['sha256']; bad += not ok; print('ok ' if ok else 'BAD', a['file'])
    get(FACE, A + '/face_landmarker.task')
    for repo in ('makehuman', 'mpfb2'):
        d = f'{A}/makehumancommunity/{repo}'
        if not os.path.exists(d): subprocess.run(['git', 'clone', '--depth', '1', f'https://github.com/makehumancommunity/{repo}', d], check=True)
    sys.exit(f'{bad} file(s) differ from the pinned hash: do not use them' if bad else 0)
