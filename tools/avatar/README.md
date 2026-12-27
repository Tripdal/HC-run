# Avatar pipeline

Turns one photo into a rigged game avatar, and builds the default characters. The contract is in `docs/AVATAR_CONTRACT.md`.
Everything runs on this machine: **the photo is never uploaded**. Only `fetch.py` uses the network, and it only downloads.

## Setup (once)
```sh
python3.13 -m venv .venv-avatar && .venv-avatar/bin/pip install -r tools/avatar/requirements.txt
apt-get install -y libegl1 libgles2        # Linux only, needed by mediapipe
.venv-avatar/bin/python tools/avatar/fetch.py   # about 100 MB into assets-src/ (git-ignored)
export MH_ROOT=$PWD/assets-src/makehumancommunity
```

## Add a player (only people who agreed)
1. Save a front-facing photo as `input/players/<name>.jpg`.
2. Describe what the photo cannot give reliably in `input/players/<name>.json`. It overrides `PLAYER` in `specs.py`:
   `{"gender":1,"hair":"side","hair_cols":[[70,50,40]],"beard":null,"iris":[0.12,0.06,0.04],"top":"polo_shirt","top_style":null}`
3. `.venv-avatar/bin/python tools/avatar/build.py <name>` (about 1 minute)
   writes `data/avatars/<name>.glb`, `.lod.glb` and `.thumb.webp`.
4. Compare with the photo: `compare.py <name> data/avatars/.cache/<name>.raw.glb data/avatars/compare/<name>.png full`

`build.py default_m1 scammer1 ...` rebuilds built-in characters into `public/avatars/`.

## Delete a player
Remove **all** of these, they all contain the person's likeness:
`input/players/<name>.*`, `data/avatars/<name>.*`, `data/avatars/.cache/*<name>*`, `data/avatars/compare/`

## Check
`node tools/avatar/check.mjs out.png a.glb b.glb` loads files with three's GLTFLoader and checks bones, morphs, height and budgets,
then renders rest, sitting, cheering and close-up views.

## Loading in three
`new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)`. No KTX2 or Draco. Do not set `alphaToCoverage` on hair or beard: it sparkles.
Rest pose is an A-pose with identity bone rotations, so rotations are in world axes at rest.

## Files
`mh` base body, rig, morphs · `lm` landmarks · `head` head fit and skin textures · `parts` eyes and teeth · `strands` hair ·
`garment` clothes fitting · `prints` shirt print · `glb` reader/writer · `finish.mjs` simplify and compress · `preview`/`compare` renders
