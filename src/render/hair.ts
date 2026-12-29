import { cameraViewMatrix, diffuseColor, dFdx, dFdy, dot, float, log2, max, mix, modelNormalMatrix, normalView, normalViewGeometry, positionViewDirection, smoothstep, tangentLocal, texture, textureSize, uv, varying, vec2, vec3, vec4, vertexColor } from 'three/tsl';
import { type Group, type Mesh, MeshStandardNodeMaterial, type MeshStandardMaterial, PhysicalLightingModel } from 'three/webgpu';
type N = any; // eslint-disable-line
/** Light on hair. Diffuse light wraps round the head, a thin shine runs along the strand (not across it, and never per triangle), and some light comes through from behind.
 *  The normals are those of the head or beard under the hair, so both faces of a card are lit the same: with three's usual flip on back faces every second card turned black and hair looked like chips. */
class HairLight extends PhysicalLightingModel {
  private along: N; constructor(along: N) { super(); this.along = along; }
  override direct({ lightDirection, lightColor, reflectedLight }: N) {
    const L = lightDirection as N, V = positionViewDirection as N, nl = dot(normalView as N, L) as N, c = diffuseColor.rgb as N, wrap = nl.add(0.35).div(1.35).clamp(0, 1) as N;
    reflectedLight.directDiffuse.addAssign(lightColor.mul(c).mul(wrap.mul(0.27)));
    const back = dot(V, L.negate()).clamp(0, 1).pow(5).mul(0.16) as N; reflectedLight.directDiffuse.addAssign(lightColor.mul(c).mul(back)); if (!this.along) return;
    const H = L.add(V).normalize() as N, lobe = (shift: number, e: number) => { const t = this.along.add((normalView as N).mul(shift)).normalize(), th = dot(t, H) as N; return max(float(1).sub(th.mul(th)) as N, 0).sqrt().pow(e) as N; }, lum = dot(c, vec3(0.33)) as N, on = nl.add(0.25).div(1.25).clamp(0, 1) as N;
    reflectedLight.directSpecular.addAssign(lightColor.mul(on).mul(c.mul(lobe(0.1, 22)).mul(0.2).add(vec3(0.007).mul(lobe(-0.08, 90)).mul(lum.mul(12).clamp(0.15, 1)))));
  }
}
class HairMaterial extends MeshStandardNodeMaterial { along: N = null; override setupLightingModel() { return new HairLight(this.along) as N; } }

/** Hair cards in two layers: a solid core that writes depth, and soft see-through tips over it. Alpha is raised in the smaller mip levels, so hair does not get thinner with distance. */
export function softHair(scene: Group, tips: boolean) {
  const found: Mesh[] = []; scene.traverse((o) => { const m = o as Mesh; if (m.isMesh && /^(hair|beard)$/.test((m.material as MeshStandardMaterial).name) && (m.material as MeshStandardMaterial).map) found.push(m); });
  const groomed = found.some((m) => m.geometry.attributes.tangent);
  for (const m of found) {
    const src = m.material as MeshStandardMaterial, strand = !!m.geometry.attributes.tangent, brow = groomed && !strand, make = (soft: boolean) => {
      const n = new HairMaterial(); n.name = src.name; n.map = src.map; n.map!.anisotropy = 8; n.color.copy(src.color); n.roughness = 0.85; n.metalness = 0; n.vertexColors = src.vertexColors; n.side = src.side; n.normalNode = normalViewGeometry as N;
      if (strand) n.along = (varying(cameraViewMatrix.mul(vec4((modelNormalMatrix as N).mul(tangentLocal), 0)).xyz as N) as N).normalize();
      const a = (texture(src.map!) as N).a, px = (uv() as N).mul(vec2(textureSize(texture(src.map!) as N, 0 as N) as N)), dx = dFdx(px) as N, dy = dFdy(px) as N, lod = (max(log2(max(dot(dx, dx), dot(dy, dy)) as N) as N, 0) as N).mul(0.5);
      const va = src.vertexColors ? (vertexColor() as N).a : float(1); const loose = smoothstep(0.24, 0.26, (uv() as N).x) as N; // the first two columns of the strand texture are the dense under-layer: it stays closed at any distance
      n.opacityNode = a.mul(va).mul(lod.mul(strand ? mix(0.6, 0.18, loose) : 0.28).add(1)).clamp(0, 1).mul(brow ? 0.8 : 1); if (soft) { n.transparent = true; n.depthWrite = false; n.alphaTest = 0.03; if (brow) { n.polygonOffset = true; n.polygonOffsetFactor = n.polygonOffsetUnits = -2; } } else { n.alphaTest = tips ? 0.5 : 0.38; if (strand && tips) n.alphaTestNode = float(0.5).add(lod.mul(0.06).clamp(0, 0.2).mul(loose)) as N; } return n;
    };
    if (!tips && strand && (m.geometry.index?.count ?? 0) > 150000) m.userData.noShadow = true; // on phones a full beard would cost more in the shadows than all houses in view
    if (brow) { m.material = make(true); m.renderOrder = 3; m.castShadow = false; continue; } // brow hairs are thinner than a pixel: only soft, over the painted brows
    m.material = make(false); if (tips) { const t = m.clone() as Mesh; t.name = m.name + 'Tips'; t.material = make(true); t.renderOrder = 3; t.userData.tips = true; m.parent!.add(t); }
  }
}
