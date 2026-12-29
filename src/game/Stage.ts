import { pixelRange, Sharpness } from '../render/sharpness.ts';
import { ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, NoColorSpace, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGPURenderer, type Group, type Texture } from 'three/webgpu';
import { asin, atan, cameraPosition, clamp, dot, float, mix, normalize, positionWorld, positionWorldDirection, pow, smoothstep, texture, uniform, vec2, vec3, fog as fogFn, vec4 } from 'three/tsl';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { Track } from '../sim/Track.ts';
import type { Race } from '../sim/Race.ts';
import { Assets, type Part } from '../render/assets.ts';
import { Materials, uTime } from '../render/materials.ts';
import { World } from '../render/World.ts';
import { drawAtlas } from '../render/atlas.ts';
import { bindRibs } from '../render/skinFix.ts';
import { softHair } from '../render/hair.ts';
import { clearEyes } from '../render/eyes.ts';
import { lodReady } from '../render/lod.ts';
import { Climate, uDusk } from '../render/season.ts';
import { Post } from '../render/Post.ts';
import { Fx } from '../render/Fx.ts';
import { CameraRig } from '../render/CameraRig.ts';
import type { Quality } from '../render/quality.ts';
import { BlackWatch, pickGL, rescue } from '../render/rescue.ts';
import { shrink } from '../render/shrink.ts';
import { ITEM_IDS, ITEMS, type ItemId } from '../config/items.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
export const SUN = new Vector3(0.81, 0, 0.59).normalize().multiplyScalar(Math.cos(0.4)).add(new Vector3(0, Math.sin(0.4), 0)).normalize();
const BLUE = new Color(0x6d86d8), SKY = new Color(0x86b4ff), WARM = new Color(0xe08a4a);
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Renderer, scene, light and town. Shared by the game and the big screen. */
export class Stage {
  renderer!: WebGPURenderer; scene = new Scene(); cam = new PerspectiveCamera(60, 1, 0.12, 1600); q: Quality; track = new Track(); assets!: Assets; mats = new Materials(this.track); world: World; climate!: Climate; private amb = new HemisphereLight(0xffe2c4, 0xffe2c4, 0.12); post!: Post; fx!: Fx; rig: CameraRig; sun = new DirectionalLight(0xffd3a0, 6.2); private csm: CSMShadowNode | null = null; private csmFov = 0; models = new Map<ItemId, Part[]>(); time = 0; backend = ''; private host: HTMLElement; private ro: (() => void) | null = null;
  constructor(q: Quality, host: HTMLElement) { this.q = q; this.host = host; this.world = new World(this.track, q, this.mats); this.climate = new Climate(this.track, q.particles); this.scene.add(this.climate.fall); this.rig = new CameraRig(this.cam, this.track); }

  async init() {
    const force = pickGL(); this.renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance', forceWebGL: force } as N); const r = this.renderer; r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 0.62; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; await r.init(); const old = r.onDeviceLost; r.onDeviceLost = (i: N) => { old.call(r, i); this.fail(`lost ${i?.message ?? ''}`); }; this.backend = (r.backend as N).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; this.host.prepend(r.domElement); this.assets = new Assets(r); this.assets.aniso = this.q.anisotropy;
    this.ro = () => this.resize(); addEventListener('resize', this.ro); this.resize(); this.scene.add(this.world.root); this.light();
  }
  /** The picture is gone: restart in an easier mode, or say so when there is none. */
  onDead: () => void = () => {}; private watch = new BlackWatch();
  private fail(why: string) { rescue({ q: this.q.name, gl: this.backend !== 'WebGPU' }, why, () => this.onDead()); }
  /** Call after a rendered frame of the running game. */
  look(dt: number) { if (this.watch.check(this.renderer.domElement, dt)) this.fail('black picture'); }
  lookSoon() { this.watch.soon(); }
  sharp = new Sharpness(1, 1); private screen = '';
  /** Size of the drawn picture and speed, shown in the settings. */
  picture() { const c = this.renderer.domElement; return `${c.width}×${c.height}${this.sharp.fps ? `, ${this.sharp.fps} fps` : ''}`; }
  resize() { const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight; const phone = matchMedia('(pointer: coarse)').matches, wish = phone ? (this.q.name === 'dev' ? 1.3 : 1.8) : this.q.pixelRatio, key = `${w} ${h} ${devicePixelRatio}`; if (key !== this.screen) { this.screen = key; this.sharp = new Sharpness(...pixelRange(w, h, Math.min(devicePixelRatio, 3), wish, phone)); } this.renderer.setPixelRatio(this.sharp.ratio); this.renderer.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.csmFov = 0; }
  private light() {
    const s = this.sun, q = this.q; s.position.copy(SUN).multiplyScalar(140); s.castShadow = true; s.shadow.mapSize.set(q.shadowSize, q.shadowSize); s.shadow.bias = -0.00035; s.shadow.normalBias = 0.035; s.shadow.radius = 2.2; const c = s.shadow.camera, e = 34; c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 420; this.scene.add(s, s.target);
    if (q.cascades > 1) { this.csm = new CSMShadowNode(s, { cascades: q.cascades, maxFar: q.shadowFar, mode: 'practical', lightMargin: 120 }); this.csm.fade = true; (s.shadow as N).shadowNode = this.csm; } this.scene.add(this.amb);
  }
  private async sky() {
    const [env, img] = await Promise.all([this.assets.hdr('env'), this.assets.image('sky/sky.jpg')]); this.scene.environment = env; this.scene.environmentIntensity = 0.7; img.colorSpace = NoColorSpace; img.anisotropy = 4; const sunDir = uniform(SUN);
    const skyC = (dir: N): N => { const el = asin(clamp(dir.y, -1, 1)) as N, u = atan(dir.z, dir.x).mul(1 / (2 * Math.PI)).add(0.5) as N, v = float(0.5).sub(el.div(Math.PI)).div(0.5596) as N; const c = (texture(img, vec2(u, float(1).sub(v.min(0.995))), float(0)) as N).rgb; return c.mul(c).mul(6); };
    const skyG = (c: N): N => { const l = dot(c, vec3(0.3, 0.5, 0.2)) as N; return mix(vec3(l), c, 1.5).max(0).mul(0.62).mul(mix(vec3(0.82, 0.9, 1.12), vec3(1.16, 0.98, 0.78), smoothstep(0.25, 1.6, l))); };
    const d = normalize(positionWorldDirection as N) as N, k = clamp(dot(d, sunDir), 0, 1) as N; const W = this.climate, day = skyG(skyC(d)) as N, el = (d.y as N).max(0) as N, night = mix(vec3(0.36, 0.2, 0.3), vec3(0.028, 0.05, 0.15), smoothstep(-0.02, 0.42, el)).add(vec3(0.32, 0.15, 0.1).mul(smoothstep(0.3, 0.0, el)).mul(smoothstep(-0.2, 1, dot(d, sunDir)))) as N, cloud = dot(day, vec3(0.33)) as N, star = smoothstep(0.985, 1, texture(this.mats.noise as Texture, vec2(atan(d.z, d.x).mul(2.6), d.y.mul(3.4)), float(0)).a as N).mul(smoothstep(0.12, 0.4, el)) as N;
    this.scene.backgroundNode = vec4(mix(mix(day.mul(W.sky), mix(vec3(0.16, 0.34, 0.86), vec3(0.62, 0.8, 1.05), smoothstep(0.55, 0.0, el)).mul(cloud.mul(0.3).add(0.62)).add(vec3(0.75).mul(smoothstep(0.5, 1.5, cloud))), W.blue), night.mul(cloud.mul(0.5).add(0.75)).add(star.mul(0.7)), uDusk).add(mix(vec3(1, 0.6, 0.27), vec3(1, 0.86, 0.66), W.blue).mul(pow(k, 900).mul(30).add(pow(k, 90).mul(0.8)).add(pow(k, 14).mul(0.22))).mul(W.glow)), 1) as N;
    const w = (positionWorld as N).sub(cameraPosition), dist = w.length() as N, wd = w.div(dist) as N, ks = clamp(dot(wd, sunDir), 0, 1) as N, fc = mix(mix(mix(vec3(0.42, 0.43, 0.48).mul(W.sky).mul(1.12), vec3(0.42, 0.52, 0.68), W.blue), mix(vec3(1.2, 0.66, 0.31), vec3(0.95, 0.88, 0.78), W.blue), pow(ks, 2.6).mul(W.glow.min(1))), vec3(0.13, 0.12, 0.22), uDusk) as N, hgt = smoothstep(60, -8, (positionWorld as N).y) as N; const f = float(1).sub(dist.mul(mix(0.0006, 0.0015, hgt)).mul(W.haze).mul(mix(1, 1.6, pow(ks, 4))).negate().exp()) as N; this.scene.fogNode = (fogFn as N)(fc, clamp(f, 0, 0.86)); this.scene.background = new Color(0x8899aa);
  }
  /** First part: everything needed for the start. The rest streams in while the menu or the first seconds run. */
  async loadFirst(race: Race) {
    const a = this.assets, S = (n: string) => a.set(n), tex = Promise.all(['road', 'square', 'mosaic', 'roof', 'stone', 'plaster', 'damaged', 'planks'].map(S)), sky = this.sky(), items = Promise.all(ITEM_IDS.map(async (id) => { this.models.set(id, await a.model(ITEMS[id].model)); }));
    const [road, square, mosaic, roof, stone, plaster, damaged, planks] = await tex, k = this.q.name === 'high' || this.q.name === 'ultra' ? 1 : 0.5; await document.fonts?.load("700 40px 'Barlow Condensed'").catch(() => {}); this.mats.build({ road, square, mosaic, roof, stone, plaster, damaged, planks }, await drawAtlas(k, tick), k); this.world.buildGround(this.mats); await Promise.all([this.world.buildTown(this.mats, tick), sky, items]); this.fx = new Fx(this.mats.noise, this.q.particles); this.scene.add(this.fx.root); await lodReady; await this.world.buildProps(a, race); this.post = new Post(this.renderer, this.scene, this.cam, this.q); this.rig.onCut = () => { this.post.cutFrames = 2; };
  }
  async loadRest() { const plan = this.world.decor.plan(); await Promise.all([this.world.buildLandmarks(this.assets), this.world.buildTrees(this.assets), this.world.decor.build(this.assets, plan)]); await this.world.buildCrowd(this.assets); }
  avatarScene(url: string): Promise<Group> { return this.assets.scene(url).then(async (g) => { const low = this.q.name === 'dev' || this.q.name === 'light'; if (low) await shrink(g); softHair(g, !/\.lod\./.test(url) && !low); clearEyes(g); bindRibs(g); return g; }); }

  /** Sun, sky and weather of the month at metre `s`. */
  private season(dt: number, s: number) { const c = this.climate, k = uDusk.value; c.update(dt, s); this.sun.intensity = 6.2 * c.sunK; const b = c.blue.value * (1 - k); this.sun.color.setHex(0xffd3a0).lerp(c.sunCol, 0.75 + b * 0.25); this.scene.environmentIntensity = 0.7 * c.env * (1 - b * 0.22); /* clear days: warm sun, cool light from the sky in the shade */ this.amb.intensity = 0.12 + b * 0.75 + k * 1.15; this.amb.color.setHex(0xffe2c4).lerp(SKY, b).lerp(BLUE, k); this.amb.groundColor.setHex(0xffe2c4).lerp(WARM, k); if (this.post) this.post.sunK = c.glow.value; }
  render(dt: number, race: Race | null, focus: Vector3) {
    this.time += dt; uTime.value = this.time; this.world.update(dt, race, focus, this.time, this.cam.position); this.season(dt, race && !race.finished && focus.distanceToSquared(race.pos) < 900 ? race.progress : this.climate.find(focus)); this.fx.update(dt);
    if (!this.csm) { this.sun.target.position.copy(focus); this.sun.position.copy(SUN).multiplyScalar(140).add(focus); } else if (this.csm.camera && Math.abs(this.cam.fov - this.csmFov) > 1.5) { this.csmFov = this.cam.fov; this.csm.updateFrustums(); }
    this.post.render(SUN);
  }
}
