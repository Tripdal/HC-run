import { type PerspectiveCamera, RenderPipeline, type Scene, UnsignedByteType, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu';
import { unpackRGBToNormal, packNormalToRGB, dot, float, int, metalness, mix, mrt, normalView, output, pass, renderOutput, roughness, rtt, sample, screenUV, smoothstep, uniform, uv, vec2, vec3, vec4, velocity } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import { radialBlur } from 'three/addons/tsl/display/radialBlur.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import type { Quality } from './quality.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Scene -> AO -> reflections -> light shafts -> TAA -> motion blur -> (depth of field) -> bloom -> tone map -> grade -> FXAA. */
export class Post {
  uBlur = uniform(0.3); uShaft = uniform(0); uSun = uniform(new Vector2(0.5, 0.5)); uFocus = uniform(4); uFocal = uniform(4); uBokeh = uniform(2.2); uFlash = uniform(0); uVig = uniform(0.32); uSat = uniform(1.08);
  private main: RenderPipeline; private cine: RenderPipeline | null = null; useCine = false; private cam: PerspectiveCamera; private tmp = new Vector3();
  constructor(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, q: Quality) {
    this.cam = camera; const sp = pass(scene, camera) as N; const targets: N = { output }; if (q.motionBlur || q.taa) targets.velocity = velocity; if (q.ssr) { targets.normal = packNormalToRGB(normalView); targets.mr = vec2(metalness, roughness); }
    if (Object.keys(targets).length > 1) sp.setMRT(mrt(targets)); if (q.ssr) { sp.getTexture('normal').type = UnsignedByteType; sp.getTexture('mr').type = UnsignedByteType; }
    const beauty = sp.getTextureNode('output'), depth = sp.getTextureNode('depth'), vel = targets.velocity ? sp.getTextureNode('velocity') : null, viewZ = sp.getViewZNode(); let c: N = beauty;
    const nrm = q.ssr ? (sample((u: N) => unpackRGBToNormal(sp.getTextureNode('normal').sample(u))) as N) : null;
    if (q.ao) { const a = ao(depth, nrm, camera) as N; a.resolutionScale = q.name === 'ultra' ? 0.75 : 0.5; a.radius.value = 0.55; a.scale.value = 1.25; a.thickness.value = 1.2; a.distanceExponent.value = 1.2; a.samples.value = q.name === 'ultra' ? 16 : 8; const far = smoothstep(-20, -90, viewZ) as N, k = mix(a.getTextureNode().r, float(1), far) as N; c = vec4(beauty.rgb.mul(mix(vec3(k), vec3(1), beauty.rgb.min(1).mul(0.35))), beauty.a); }
    if (q.ssr) { const mr = sp.getTextureNode('mr'), refl = ssr(beauty, depth, nrm as N, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, camera } as N) as N; refl.maxDistance.value = 14; refl.thickness.value = 0.35; refl.intensity.value = 1; refl.resolutionScale = 0.6; const wet = smoothstep(0.3, 0.05, mr.g) as N, hit = refl.rgb.max(0).dot(vec3(1, 1, 1)).mul(4).clamp(0, 1) as N, k = wet.mul(hit).mul(0.42) as N; c = vec4(mix(c.rgb, refl.rgb.min(4), k), c.a); }
    if (q.godrays) { const mask = rtt(Fnmask(beauty, depth, this.uSun) as N, undefined as N, undefined as N) as N; mask.pixelRatio = 0.5; const rays = radialBlur(mask, { center: this.uSun, weight: float(0.95), decay: float(0.955), count: int(40), exposure: float(2.6) } as N) as N; c = vec4(c.rgb.add(rays.rgb.min(vec3(1.6)).mul(vec3(1, 0.78, 0.5)).mul(this.uShaft)), c.a); }
    if (q.taa) c = traa(c, depth, vel, camera) as N;
    const grade = (x: N): N => {
      let y: N = x; if (q.bloom) y = y.add((bloom(y, q.name === 'ultra' ? 0.3 : 0.26, 0.62, 1.15) as N)); y = renderOutput(y) as N;
      const l = dot(y.rgb, vec3(0.2126, 0.7152, 0.0722)) as N; let g: N = mix(vec3(l), y.rgb, this.uSat); g = g.mul(mix(vec3(0.965, 0.985, 1.05), vec3(1.035, 1.0, 0.95), smoothstep(0.08, 0.7, l))); g = mix(g, g.mul(g).mul(float(3).sub(g.mul(2))), 0.22);
      const v = (screenUV as N).sub(0.5).length() as N; g = g.mul(float(1).sub(smoothstep(0.34, 0.86, v).mul(this.uVig))).add(vec3(1, 0.86, 0.6).mul(this.uFlash)); return vec4(g, 1);
    };
    const blur = (x: N): N => (q.motionBlur && vel ? (motionBlur(rtt(x) as N, clampV(vel.rg.mul(this.uBlur)) as N, int(q.name === 'ultra' ? 12 : 7)) as N) : x);
    const make = (o: N) => { const p = new RenderPipeline(renderer); p.outputColorTransform = false; p.outputNode = (q.taa || q.name === 'dev' ? grade(o) : fxaa(grade(o))) as N; return p; };
    this.main = make(blur(c)); if (q.name !== 'dev' && q.name !== 'light') this.cine = make(dof(blur(c), viewZ, this.uFocus as N, this.uFocal as N, this.uBokeh as N)); void uv;
  }
  /** Call after a camera cut: no blur and no history between two different shots. */
  cutFrames = 0; /** strength of the sun, for the light shafts */ sunK = 1;
  render(sun: Vector3) { this.uBlur.value = this.cutFrames > 0 ? 0 : 0.3; if (this.cutFrames > 0) this.cutFrames--;
    this.cam.updateMatrixWorld(); const p = this.tmp.copy(sun).multiplyScalar(1000).add(this.cam.position).project(this.cam); this.uSun.value.set(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); const f = this.cam.getWorldDirection(new Vector3()).dot(sun); this.uShaft.value = Math.max(0, f - 0.25) * 0.2 * this.sunK;
    (this.useCine && this.cine ? this.cine : this.main).render();
  }
}
/** Long streaks look like a broken picture: limit them to 5 % of the screen. */
function clampV(v: N): N { const l = v.length().max(1e-5) as N; return v.mul(l.min(0.05).div(l)); }
/** Bright sky around the sun, black where something blocks it. */
function Fnmask(beauty: N, depth: N, sun: N): N { const d = (screenUV as N).sub(sun).mul(vec2(1.6, 1)).length() as N; const sky = smoothstep(0.9999, 1, depth.r) as N; return vec4(beauty.rgb.min(3).mul(sky).mul(smoothstep(0.75, 0.0, d)), 1); }
