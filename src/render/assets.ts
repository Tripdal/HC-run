import { type BufferGeometry, type Group, type Mesh, type MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture, type WebGPURenderer, type DataTexture, EquirectangularReflectionMapping } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface TexSet { d: Texture; n: Texture; o: Texture }
export interface Part { geometry: BufferGeometry; material: MeshStandardMaterial }

/** Loads and caches everything. `progress` counts bytes of finished files. */
export class Assets {
  base = import.meta.env.BASE_URL; ktx: KTX2Loader; gltf: GLTFLoader; aniso = 8; onProgress: (done: number, total: number) => void = () => {};
  private done = 0; private total = 0; private models = new Map<string, Promise<Part[]>>(); private tex = new Map<string, Promise<Texture>>();
  constructor(renderer: WebGPURenderer) {
    this.ktx = new KTX2Loader().setTranscoderPath(this.base + 'basis/').detectSupport(renderer); this.gltf = new GLTFLoader().setKTX2Loader(this.ktx).setMeshoptDecoder(MeshoptDecoder);
  }
  private track<T>(p: Promise<T>): Promise<T> { this.total++; this.onProgress(this.done, this.total); return p.then((v) => { this.done++; this.onProgress(this.done, this.total); return v; }); }
  texture(name: string, srgb = false): Promise<Texture> {
    let p = this.tex.get(name); if (p) return p;
    p = this.track(this.ktx.loadAsync(`${this.base}tex/${name}.ktx2`).then((t) => { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = this.aniso; if (srgb) t.colorSpace = SRGBColorSpace; return t as Texture; }));
    this.tex.set(name, p); return p;
  }
  async set(name: string): Promise<TexSet> { const [d, n, o] = await Promise.all([this.texture(name + '_d', true), this.texture(name + '_n'), this.texture(name + '_o')]); return { d, n, o }; }
  /** A model flattened to world-space parts, ready for instancing. */
  model(name: string): Promise<Part[]> {
    let p = this.models.get(name); if (p) return p;
    p = this.track(this.gltf.loadAsync(`${this.base}models/${name}.glb`).then((g) => {
      const out: Part[] = []; g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.morphAttributes = {}; geo.deleteAttribute('skinIndex'); geo.deleteAttribute('skinWeight'); const mat = m.material as MeshStandardMaterial; for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = this.aniso; out.push({ geometry: geo, material: mat }); });
      return out;
    }));
    this.models.set(name, p); return p;
  }
  scene(url: string): Promise<Group> { return this.track(this.gltf.loadAsync(url).then((g) => g.scene as unknown as Group)); }
  hdr(name: string): Promise<DataTexture> { return this.track(new HDRLoader().loadAsync(`${this.base}sky/${name}.hdr`).then((t) => { t.mapping = EquirectangularReflectionMapping; return t; })); }
  image(url: string): Promise<Texture> { return this.track(new TextureLoader().loadAsync(this.base + url).then((t) => { t.colorSpace = SRGBColorSpace; return t; })); }
}
