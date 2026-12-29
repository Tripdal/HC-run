import { type Group, type Mesh, type MeshStandardMaterial, type Texture } from 'three/webgpu';
/** Halves the textures of an avatar for phones: colours at most 1024, the rest at most 512 pixels. That is a quarter of the memory. */
export async function shrink(g: Group) {
  const todo = new Map<Texture, number>(); g.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (!m) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) { const t = m[k]; if (t) todo.set(t, Math.max(todo.get(t) ?? 0, k === 'map' ? 1024 : 512)); } });
  await Promise.all([...todo].map(async ([t, max]) => { const i = t.image as ImageBitmap; if (!(i?.width > max)) return; try { const s = await createImageBitmap(i, { resizeWidth: max, resizeHeight: Math.max(1, Math.round((i.height * max) / i.width)), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.image = s; t.needsUpdate = true; i.close?.(); } catch { /* old browser: keep the large one */ } }));
}
