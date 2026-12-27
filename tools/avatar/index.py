"""Rewrite public/avatars/index.json from the files that exist."""
import json, os
from specs import SPECS
D = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../../public/avatars'); o = []
for n, s in SPECS.items():
    if all(os.path.exists(f'{D}/{n}{e}') for e in ('.glb', '.lod.glb', '.thumb.webp')): o.append(dict(id=n, nameKey=f'avatar.{n}', file=f'{n}.glb', lod=f'{n}.lod.glb', thumb=f'{n}.thumb.webp', **({'role': s['role']} if 'role' in s else {})))
json.dump(o, open(D + '/index.json', 'w'), indent=1); print([x['id'] for x in o])
