import { dFdx, dFdy, exp, float, max, texture, uv, vec2, vec3, vertexColor } from 'three/tsl';
import { type Group, type Mesh, type MeshPhysicalMaterial, MeshPhysicalNodeMaterial } from 'three/webgpu';
type N = any; // eslint-disable-line
/** Eyes that stay alive in the game's light. Sun and sky hardly reach into the socket and the screen space occlusion darkens it again, so the eye gets a small share of its own colour back,
 *  and one catch light that is drawn from the texture coordinates: never thinner than a pixel, so it does not vanish in the mip levels like a painted one. */
export function clearEyes(scene: Group) {
  scene.traverse((o) => {
    const m = o as Mesh, s = m.material as MeshPhysicalMaterial; if (!m.isMesh || s.name !== 'eye' || !s.map) return;
    const n = new MeshPhysicalNodeMaterial(); n.name = s.name; n.map = s.map; n.map.anisotropy = 8; n.color.copy(s.color); n.roughness = Math.max(0.55, s.roughness); n.roughnessMap = s.roughnessMap; n.metalness = 0; n.vertexColors = s.vertexColors; n.side = s.side; n.specularIntensity = s.specularIntensity ?? 1;
    const base = (texture(s.map) as N).rgb.mul(s.vertexColors ? (vertexColor() as N).rgb : vec3(1)) as N, p = uv() as N, px = max(dFdx(p).length() as N, dFdy(p).length() as N) as N, r = max(float(0.0135), px.mul(0.85)) as N; // 1 mm of the eye is 0.024 in uv
    const d = p.sub(vec2(0.474, 0.468)).length().div(r) as N, spot = exp(d.mul(d).negate()).mul(float(0.028).div(px).clamp(0, 1).pow(2)) as N;
    n.emissiveNode = base.mul(0.1).add(vec3(1, 0.96, 0.9).mul(spot.mul(3.4))) as N; m.material = n;
  });
}
