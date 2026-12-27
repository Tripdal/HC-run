"""Download Poly Haven assets (CC0) listed on the command line.
usage: ph.py <dest> tex <res> id... | hdri <res> id... | model <res> id..."""
import sys, json, os, subprocess, hashlib
from concurrent.futures import ThreadPoolExecutor
UA = 'cart-game-asset-tool/1.0'
dest, kind, res, *ids = sys.argv[1:]
def curl(url, out=None):
    a = ['curl', '-sfL', '--retry', '3', '-m', '180', '-A', UA, url]
    if out:
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if os.path.exists(out) and os.path.getsize(out) > 0: return
        subprocess.run(a + ['-o', out], check=True)
    else: return json.loads(subprocess.run(a, check=True, capture_output=True).stdout)
def one(i):
    try:
        f = curl(f'https://api.polyhaven.com/files/{i}'); d = f'{dest}/{i}'
        info = curl(f'https://api.polyhaven.com/info/{i}')
        os.makedirs(d, exist_ok=True)
        json.dump({'name': info['name'], 'authors': info['authors'], 'dimensions': info.get('dimensions')}, open(f'{d}/info.json', 'w'))
        if kind == 'hdri': curl(f['hdri'][res]['hdr']['url'], f'{d}/{i}.hdr')
        elif kind == 'tex':
            for m in ('Diffuse', 'nor_gl', 'arm', 'Displacement'):
                if m in f and res in f[m]: curl(f[m][res]['jpg']['url'], f'{d}/{m}.jpg')
        else:
            g = f['gltf'][res]['gltf']; curl(g['url'], f'{d}/{i}.gltf')
            for p, v in g['include'].items(): curl(v['url'], f'{d}/{p}')
        return i, 'ok'
    except Exception as e: return i, f'FAIL {e}'
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(one, ids): print(*r)
