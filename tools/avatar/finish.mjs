// raw avatar GLB -> compressed GLB. usage: node finish.mjs in.glb out.glb 0|1(lod)
// Output needs MeshoptDecoder (EXT_meshopt_compression) and EXT_texture_webp (built into GLTFLoader).
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, simplifyPrimitive, textureCompress, weld, weldPrimitive, compactPrimitive } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { statSync } from 'node:fs'
const [, , src, dst, l] = process.argv, lod = l === '1'
await MeshoptEncoder.ready; await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(src), root = doc.getRoot()
// triangle budgets per mesh
const T = lod ? { Skin: 3600, Eyes: 500, Teeth: 260, Top: 1900, UnderTop: 500, Bottom: 1300, Shoes: 700, Hat: 700, Mask: 900, Glasses: 500 }
  : { Teeth: 2200, Top: 9500, UnderTop: 3000, Bottom: 5000, Shoes: 3800, Hat: 5000, Glasses: 3500 }
const tris = p => p.getIndices().getCount() / 3
for (const n of root.listNodes()) if (lod && n.getMesh()?.getName() === 'Cornea') n.dispose()
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  const t = T[m.getName()]; if (!t || tris(p) <= t) continue
  weldPrimitive(p)
  if (lod && m.getName() === 'Shoes') { // many loose shells (laces, eyelets): topology-free simplification
    const pos = p.getAttribute('POSITION'), P = new Float32Array(pos.getCount() * 3), I = Uint32Array.from(p.getIndices().getArray()), e = []
    for (let i = 0; i < pos.getCount(); i++) P.set(pos.getElement(i, e), i * 3)
    const [ix] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, t * 3, 1); p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(ix)).setBuffer(root.listBuffers()[0])); compactPrimitive(p); continue
  }
  simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: t / tris(p), error: lod ? 1 : .01, lockBorder: false }); compactPrimitive(p)
}
await doc.transform(prune({ keepAttributes: true }), dedup())
const size = { skin: lod ? 512 : 2048, hair: lod ? 256 : 1024, beard: lod ? 512 : 1024, eye: lod ? 128 : 512, cloth_top: lod ? 512 : 1024, cloth_bottom: lod ? 256 : 1024, shoes: lod ? 256 : 512, accessory: lod ? 256 : 512 }
const done = new Set()
for (const mt of root.listMaterials()) {
  if (lod) { mt.setNormalTexture(null); if (mt.getName() !== 'skin') mt.setMetallicRoughnessTexture(null); if (mt.getName() !== 'skin' && mt.getName() !== 'accessory') mt.setMetallicFactor(0), mt.setRoughnessFactor(.75) }
  for (const [k, t] of [['base', mt.getBaseColorTexture()], ['nrm', mt.getNormalTexture()], ['mr', mt.getMetallicRoughnessTexture()]]) {
    if (!t || done.has(t)) continue; done.add(t)
    let s = size[mt.getName()] ?? 512; if (k === 'mr') s = Math.min(s, 1024); if (k === 'nrm' && mt.getName() !== 'skin') s = Math.min(s, 1024)
    const im = sharp(Buffer.from(t.getImage())); const w = (await im.metadata()).width
    t.setImage(await im.resize(Math.min(s, w)).webp({ quality: k === 'nrm' ? 88 : lod ? 78 : 86, alphaQuality: 90, effort: 5 }).toBuffer()).setMimeType('image/webp')
  }
}
const { EXTTextureWebP } = await import('@gltf-transform/extensions'); doc.createExtension(EXTTextureWebP).setRequired(true)
await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: !lod && root.listMeshes().some(m => m.getName() === 'Beard') ? 8 : 10, quantizeTexcoord: 12, quantizeWeight: 8 }))
await io.write(dst, doc)
let n = 0; const by = {}; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { n += tris(p); by[m.getName()] = tris(p) }
console.log(dst.split('/').pop(), 'tris', n, 'MB', (statSync(dst).size / 1e6).toFixed(2), JSON.stringify(by))
