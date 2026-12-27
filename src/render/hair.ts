import { dFdx, dFdy, dot, log2, max, texture, textureSize, uv, vec2 } from 'three/tsl';
import { type Group, type Mesh, MeshStandardNodeMaterial, type MeshStandardMaterial } from 'three/webgpu';
type N = any; // eslint-disable-line
/** Hair cards in two layers: a solid core that writes depth, and soft see-through tips over it. Alpha is raised in the smaller mip levels, so hair does not get thinner with distance. */
export function softHair(scene: Group, tips: boolean) {
  const found: Mesh[] = []; scene.traverse((o) => { const m = o as Mesh; if (m.isMesh && /^(hair|beard)$/.test((m.material as MeshStandardMaterial).name) && (m.material as MeshStandardMaterial).map) found.push(m); });
  for (const m of found) {
    const src = m.material as MeshStandardMaterial, make = (soft: boolean) => {
      const n = new MeshStandardNodeMaterial(); n.name = src.name; n.map = src.map; n.map!.anisotropy = 8; n.normalMap = src.normalMap; n.normalScale.copy(src.normalScale); n.color.copy(src.color); n.roughness = Math.max(0.5, src.roughness); n.metalness = 0; n.vertexColors = src.vertexColors; n.side = src.side;
      const a = (texture(src.map!) as N).a, px = (uv() as N).mul(vec2(textureSize(texture(src.map!) as N, 0 as N) as N)), dx = dFdx(px) as N, dy = dFdy(px) as N, lod = (max(log2(max(dot(dx, dx), dot(dy, dy)) as N) as N, 0) as N).mul(0.5);
      n.opacityNode = a.mul(lod.mul(0.28).add(1)).clamp(0, 1); if (soft) { n.transparent = true; n.depthWrite = false; n.alphaTest = 0.03; } else n.alphaTest = tips ? 0.5 : 0.38; return n;
    };
    m.material = make(false); if (tips) { const t = m.clone() as Mesh; t.name = m.name + 'Tips'; t.material = make(true); t.renderOrder = 3; t.userData.tips = true; m.parent!.add(t); }
  }
}
