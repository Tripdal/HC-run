"""Download CC0 models from the Mint library by exact name into assets-src/mint and note their page for ASSETS.md."""
import json, sys, re, subprocess, os
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote_plus
D = 'assets-src/mint'; os.makedirs(D, exist_ok=True)
def one(n):
    k = re.sub(r'\W+', '_', n).lower(); m = f'{D}/{k}.json'; g = f'{D}/{k}.glb'
    if not os.path.exists(m):
        d = json.loads(subprocess.run(['curl', '-sf', '-m', '30', 'https://mint.gg/free-3d-models/search.json?q=' + quote_plus(n)], capture_output=True).stdout or '{}')
        r = next((x for x in d.get('models', []) if x['name'] == n), None)
        if not r: return n, 'NOT FOUND'
        json.dump({'name': n, 'pageUrl': r['pageUrl'], 'glbUrl': r['glbUrl'], 'license': d['license']['name']}, open(m, 'w'))
    if not os.path.exists(g): subprocess.run(['curl', '-sfL', '-m', '90', '-o', g, json.load(open(m))['glbUrl']])
    return n, os.path.getsize(g) if os.path.exists(g) else 'FAIL'
with ThreadPoolExecutor(6) as ex:
    for r in ex.map(one, sys.argv[1:]): print(*r)
