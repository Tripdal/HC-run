# Avatar GLB contract

- Metres, Y up, facing +Z, feet at y = 0, height about 1.65-1.85. Rest pose T or A.
- Files: `<id>.glb` (hero, target <= 120k triangles, <= 6 MB) and `<id>.lod.glb` (ghosts, target <= 15k triangles, <= 1 MB), same skeleton.
- One skeleton, bones: `Hips Spine Spine1 Spine2 Neck Head`, and for `Left`/`Right`:
  `Shoulder Arm ForeArm Hand Fingers Thumb UpLeg Leg Foot`. Eyes: `LeftEye RightEye` (children of Head).
- Morph targets on every mesh that needs them:
  `eyeBlinkLeft eyeBlinkRight eyeWide jawOpen mouthSmile mouthFrown mouthFunnel browUp browDown`.
- Materials: `skin eye cornea teeth hair beard cloth_top cloth_bottom shoes accessory`.
- Defaults live in `public/avatars/` with `index.json` (`[{id, nameKey, file, lod, thumb}]`).
- Photo avatars live in `data/avatars/` (git-ignored) with the same naming, plus `<id>.thumb.webp`. To publish one with the game, only with that person's consent, copy its three files to `public/avatars/` and add it at the end of `index.json` with `"photo": true`.
