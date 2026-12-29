import { MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { abs, atan, attribute, cos, float, Fn, fract, length, normalLocal, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Part } from './assets.ts';
import { uTime } from './uniforms.ts';
type N = any;

/** Where the racer is. The spectators watch the cart. */
export const uRacer = uniform(new Vector3());
/** Spectators are plain models without bones, so the graphics card bends them: they shift their weight, turn after the cart, lean out to see it and jump when it is close. */
export function crowdMaterial(p: Part) {
  const m = new MeshStandardNodeMaterial(), src = p.material; m.map = src.map; m.normalMap = src.normalMap; m.roughnessMap = src.roughnessMap; m.roughness = 1; m.metalness = 0;
  m.positionNode = Fn(() => {
    // org = feet and the way the person faces, ph = a different number for everybody
    const org = attribute('org', 'vec4') as N, ph = attribute('ph', 'float') as N, a = fract(ph.mul(0.731)).toVar() as N, b = fract(ph.mul(0.417)).toVar() as N, T = (uTime as N).add(ph.mul(3.7)).toVar() as N, q = (positionLocal as N).sub(org.xyz).toVar() as N, h = q.y.div(1.75).clamp(0, 1).toVar() as N;
    const to = (uRacer as N).sub(org.xyz).toVar() as N, near = smoothstep(34, 9, length(to)).toVar() as N, fan = near.mul(smoothstep(0.25, 0.6, a)).toVar() as N;
    // the head and chest turn further than the feet
    const d = (atan(to.x, to.z) as N).sub(org.w).toVar() as N, look = (atan(sin(d), cos(d)) as N).clamp(-1.25, 1.25).mul(near).add((sin(T.mul(0.31)) as N).mul(0.3).mul(near.oneMinus())), yaw = look.mul(h.mul(h.oneMinus().mul(0.5).add(1)).mul(0.85).add(0.1)).toVar() as N, c = cos(yaw).toVar() as N, s = sin(yaw).toVar() as N;
    const fwd = vec3(sin(org.w), 0, cos(org.w)).toVar() as N, right = vec3(cos(org.w), 0, sin(org.w).negate()).toVar() as N, x0 = q.dot(right).toVar() as N;
    q.assign(vec3(q.x.mul(c).add(q.z.mul(s)), q.y, q.z.mul(c).sub(q.x.mul(s)))); const n = normalLocal as N; n.assign(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
    // weight from one leg to the other, breathing, leaning towards the street
    const bend = h.mul(h).toVar() as N, sway = (sin(T.mul(a.mul(0.6).add(0.7))) as N).mul(0.035).add((sin(T.mul(a.mul(2).add(4.4))) as N).mul(0.03).mul(fan)); q.addAssign(right.mul(sway.mul(h.mul(0.7).add(bend.mul(0.3))))); q.addAssign(fwd.mul(bend.mul(near.mul(b.mul(0.12).add(0.05)).add((sin(T.mul(0.53)) as N).mul(0.012)))));
    // everybody has an own beat and rests now and then; knees bend before a jump
    const beat = sin(T.mul(a.mul(1.8).add(4.6))).toVar() as N, on = smoothstep(-0.2, 0.3, sin(T.mul(0.6).add(ph))).mul(fan).toVar() as N; q.y.addAssign((beat.max(0) as N).mul(b.mul(0.12).add(0.05)).mul(on)); q.y.subAssign((beat.negate().max(0) as N).mul(h).mul(0.055).mul(on)); q.y.subAssign((sin(T.mul(1.6)) as N).mul(0.006).mul(h));
    // elbows and hands go up and down with the clapping
    const arm = smoothstep(0.17, 0.3, abs(x0)).mul(smoothstep(0.38, 0.5, h)).mul(smoothstep(0.86, 0.76, h)); q.y.addAssign(arm.mul(sin(T.mul(a.mul(3).add(11))) as N).mul(0.045).mul(fan)); void float;
    return q.add(org.xyz);
  })() as never; return m;
}
