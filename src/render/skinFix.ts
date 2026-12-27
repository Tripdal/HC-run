import { type Group, type SkinnedMesh, Vector3 } from 'three/webgpu';
import { smooth } from '../sim/rng.ts';
/** Ribs and flanks must follow the spine, not the arm. Without this the chest balloons when the arms go up. Works in the rest pose, once per loaded avatar. */
export function bindRibs(scene: Group) {
  scene.updateMatrixWorld(true); const wp = (n: string) => scene.getObjectByName(n)?.getWorldPosition(new Vector3());
  scene.traverse((o) => {
    const m = o as SkinnedMesh; if (!m.isSkinnedMesh || /^(hair|beard|eye|teeth|cornea)/.test((m.material as { name: string }).name)) return; m.skeleton.update(); const names = m.skeleton.bones.map((b) => b.name), W = m.geometry.attributes.skinWeight, J = m.geometry.attributes.skinIndex, v = new Vector3(), spine = names.map((n) => /^Spine/.test(n)), sp1 = names.indexOf('Spine1'); let touched = false;
    for (const s of ['Left', 'Right']) {
      const A = wp(s + 'Arm'), E = wp(s + 'ForeArm'); if (!A || !E) return; const len = A.distanceTo(E), dir = E.clone().sub(A).normalize(), side = Math.sign(A.x) || 1, inn = new Vector3(-side, 0, 0); inn.addScaledVector(dir, -inn.dot(dir)); if (inn.y > 0) inn.negate(); inn.normalize(); const ids = [names.indexOf(s + 'Arm'), names.indexOf(s + 'ForeArm'), names.indexOf(s + 'Shoulder')];
      for (let i = 0; i < W.count; i++) {
        let any = false; for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0.004 && ids.includes(J.getComponent(i, k))) any = true; if (!any) continue; m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).sub(A); if (v.dot(dir) > len * 0.9) continue; const f = 1 - smooth(0.055, 0.135, v.dot(inn)); if (f >= 1) continue;
        let free = 0, best = -1, slot = -1; const w = [0, 1, 2, 3].map((k) => W.getComponent(i, k)); for (let k = 0; k < 4; k++) { const j = J.getComponent(i, k); if (ids.includes(j) && w[k] > 0) { const keep = j === ids[2] ? 0.35 + 0.65 * f : f; free += w[k] * (1 - keep); w[k] *= keep; if (slot < 0 || w[k] < w[slot]) slot = k; } else if (spine[j] && (best < 0 || w[k] > w[best])) best = k; }
        if (best < 0) { if (sp1 < 0 || w[slot] > 0.05) continue; free += w[slot]; J.setComponent(i, slot, sp1); w[slot] = 0; best = slot; } w[best] += free; for (let k = 0; k < 4; k++) W.setComponent(i, k, w[k]); touched = true;
      }
    }
    if (touched) W.needsUpdate = J.needsUpdate = true;
  });
}
