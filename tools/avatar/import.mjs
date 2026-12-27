// MetaPerson (or any Mixamo-style) avatar -> game avatar. Runs only on this computer.
// npm run import-avatar -- <file.zip or .glb> [name, default "player"]
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'
import { Document, Logger, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { compactPrimitive, meshopt, prune, weldPrimitive } from '@gltf-transform/functions'; import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp'

const SIDE = ['Left', 'Right'], TREE = { Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck' }
for (const s of SIDE) Object.assign(TREE, { [s + 'Eye']: 'Head', [s + 'Shoulder']: 'Spine2', [s + 'Arm']: s + 'Shoulder', [s + 'ForeArm']: s + 'Arm', [s + 'Hand']: s + 'ForeArm', [s + 'Fingers']: s + 'Hand', [s + 'Fingers2']: s + 'Fingers', [s + 'Thumb']: s + 'Hand', [s + 'UpLeg']: 'Hips', [s + 'Leg']: s + 'UpLeg', [s + 'Foot']: s + 'Leg' })
const BONES = Object.keys(TREE), MORPHS = { eyeBlinkLeft: ['eyeBlinkLeft'], eyeBlinkRight: ['eyeBlinkRight'], eyeWide: ['eyeWideLeft', 'eyeWideRight'], jawOpen: ['jawOpen'], mouthSmile: ['mouthSmileLeft', 'mouthSmileRight'], mouthFrown: ['mouthFrownLeft', 'mouthFrownRight'], mouthFunnel: ['mouthFunnel'], browUp: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'], browDown: ['browDownLeft', 'browDownRight'] }
const HERO = { Skin: 46000, Eyes: 5000, Cornea: 1500, Teeth: 4000, Hair: 45000, Top: 14000, Bottom: 7000, Shoes: 6000, Extra: 6000 }, LOD = { Skin: 3600, Eyes: 500, Teeth: 260, Hair: 3200, Top: 1900, Bottom: 1300, Shoes: 700, Extra: 700 }
const MAT = { Skin: 'skin', Eyes: 'eye', Cornea: 'cornea', Teeth: 'teeth', Hair: 'hair', Top: 'cloth_top', Bottom: 'cloth_bottom', Shoes: 'shoes', Extra: 'accessory' }, SIZE = { Skin: 2048, Eyes: 512, Hair: 1024, Top: 1024, Bottom: 1024 }

const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
const at = (m, v, w) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * w, m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * w, m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * w]
/** Mixamo names, with or without the "mixamorig:" prefix, to the names in docs/AVATAR_CONTRACT.md. */
export function boneName(raw) {
  const n = raw.replace(/^.*?:/, '').replace(/^mixamorig\d*_?/i, ''); if (n in TREE) return n; const f = n.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)(\d)/); if (f) return f[1] + (f[2] === 'Thumb' ? 'Thumb' : f[3] === '1' ? 'Fingers' : 'Fingers2'); return null
}
/** What a mesh is, from the mesh, node and material names. */
export function kindOf(name) {
  const n = name.toLowerCase(); if (/cornea/.test(n)) return 'Cornea'; if (/lash|brow|hair|beard|must|stubble/.test(n)) return 'Hair'; if (/eyeball|\beye|_eye|lefteye|righteye/.test(n)) return 'Eyes'; if (/teeth|tongue|mouth/.test(n)) return 'Teeth'; if (/shoe|sneaker|boot|loafer|sandal|heel/.test(n)) return 'Shoes'
  if (/glass|\bhat|_hat|hats|cap\b|earring|necklace|watch/.test(n)) return 'Extra'; if (/bottom|jean|pant|trouser|short|skirt|legging/.test(n)) return 'Bottom'; if (/avatar(head|body)|\bhead|\bbody|skin/.test(n)) return 'Skin'; return 'Top'
}
/** Picks the .glb out of a .zip without extra programs. */
export function glbFrom(file) {
  const b = fs.readFileSync(file); if (b.toString('latin1', 0, 4) === 'glTF') return b; if (b.readUInt32LE(0) !== 0x04034b50) throw new Error('This is neither a .glb nor a .zip file. In MetaPerson Creator choose the GLB format.')
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('The zip file is damaged. Download it again.'); let p = b.readUInt32LE(e + 16); const all = []
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) { const m = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); all.push(name); if (!/\.glb$/i.test(name)) continue; const d = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(d, d + size); return m === 0 ? raw : zlib.inflateRawSync(raw) }
  throw new Error(`No .glb inside the zip (found: ${all.slice(0, 6).join(', ')}). In MetaPerson Creator choose the GLB format.`)
}

const reader = async () => { await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]); return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }) }

/** Reads the source into plain arrays: world space, metres, feet on the floor, contract bones. */
function flatten(src, log) {
  const root = src.getRoot(), W = new Map(), up = new Map(), scene = root.getDefaultScene() ?? root.listScenes()[0]; const walk = (n, m, p) => { const w = mul(m, n.getMatrix()); W.set(n, w); up.set(n, p); for (const c of n.listChildren()) walk(c, w, n) }; for (const n of scene.listChildren()) walk(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], null)
  const resolve = (n) => { for (let q = n; q; q = up.get(q)) { const b = boneName(q.getName()); if (b) return b } return 'Hips' }, pos = {}; for (const [n, w] of W) { const b = boneName(n.getName()); if (b && !n.getMesh() && (!pos[b] || /Middle/.test(n.getName()))) pos[b] = [w[12], w[13], w[14]] }
  const miss = BONES.filter((b) => !pos[b] && !/Fingers|Thumb|Eye|Spine2|Shoulder/.test(b)); if (miss.length) throw new Error(`The skeleton is not usable, missing: ${miss.join(', ')}. Export the full body, not only the head.`)
  const parts = []; for (const [node, world] of W) {
    const mesh = node.getMesh(); if (!mesh) continue; const skin = node.getSkin(), joints = skin?.listJoints() ?? [], ibm = skin?.getInverseBindMatrices(), J = joints.map((j, i) => mul(W.get(j), ibm ? ibm.getElement(i, []) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])), jb = joints.map((j) => BONES.indexOf(resolve(j))), names = mesh.getExtras().targetNames ?? []
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), C = p.getAttribute('COLOR_0'), n = P.getCount(), o = { kind: kindOf([mesh.getName(), node.getName(), p.getMaterial()?.getName() ?? ''].join(' ')), mat: p.getMaterial(), n, P: new Float32Array(n * 3), N: new Float32Array(n * 3), U: new Float32Array(n * 2), C: C ? new Float32Array(n * 4).fill(1) : null, J: new Uint8Array(n * 4), W: new Float32Array(n * 4), I: p.getIndices() ? Uint32Array.from(p.getIndices().getArray()) : Uint32Array.from({ length: n }, (_, i) => i), M: {} }
      const sets = [0, 1].map((k) => [p.getAttribute('JOINTS_' + k), p.getAttribute('WEIGHTS_' + k)]).filter(([a, b]) => a && b), lin = [], solo = BONES.indexOf(resolve(node)), e = [], f = []
      for (let i = 0; i < n; i++) {
        const sum = new Map(); let M = world; if (sets.length && J.length) { M = new Array(16).fill(0); let t = 0; for (const [a, b] of sets) { a.getElement(i, e); b.getElement(i, f); for (let k = 0; k < 4; k++) if (f[k] > 0) { t += f[k]; for (let q = 0; q < 16; q++) M[q] += J[e[k]][q] * f[k]; sum.set(jb[e[k]], (sum.get(jb[e[k]]) ?? 0) + f[k]) } } if (t > 0) M = M.map((v) => v / t); else { M = world; sum.set(solo, 1) } } else sum.set(solo, 1)
        lin.push(M); o.P.set(at(M, P.getElement(i, e), 1), i * 3); if (N) { const v = at(M, N.getElement(i, e), 0), l = Math.hypot(...v) || 1; o.N.set(v.map((x) => x / l), i * 3) } if (U) o.U.set(U.getElement(i, e).slice(0, 2), i * 2); if (C) o.C.set(C.getElement(i, []), i * 4); const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), t = top.reduce((a, v) => a + v[1], 0); top.forEach(([b, w], k) => { o.J[i * 4 + k] = b; o.W[i * 4 + k] = w / t })
      }
      const key = (s) => s.replace(/^.*\./, '').replace(/_L$/, 'Left').replace(/_R$/, 'Right').replace(/_/g, '').toLowerCase(), T = p.listTargets(); for (const [to, from] of Object.entries(MORPHS)) for (const s of from) { const k = names.findIndex((x) => key(x) === s.toLowerCase()), D = k >= 0 ? T[k]?.getAttribute('POSITION') : null; if (!D) continue; const d = (o.M[to] ??= new Float32Array(n * 3)); for (let i = 0; i < n; i++) { const v = at(lin[i], D.getElement(i, e), 0); d[i * 3] += v[0]; d[i * 3 + 1] += v[1]; d[i * 3 + 2] += v[2] } }
      parts.push(o)
    }
  }
  if (!parts.length) throw new Error('The file has no meshes.')
  let lo = Infinity, hi = -Infinity; for (const o of parts) for (let i = 1; i < o.P.length; i += 3) { lo = Math.min(lo, o.P[i]); hi = Math.max(hi, o.P[i]) } const h = hi - lo, k = h > 10 ? 0.01 : 1, fix = (v) => [v[0] * k, (v[1] - lo) * k, v[2] * k]; if (h * k < 1.2 || h * k > 2.3) throw new Error(`Unexpected body height ${(h * k).toFixed(2)} m.`)
  for (const o of parts) { for (let i = 0; i < o.P.length; i += 3) o.P.set(fix([o.P[i], o.P[i + 1], o.P[i + 2]]), i); for (const d of Object.values(o.M)) for (let i = 0; i < d.length; i++) d[i] *= k } for (const b in pos) pos[b] = fix(pos[b])
  const mid = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t); pos.Spine2 ??= mid(pos.Spine1, pos.Neck, 0.5); for (const s of SIDE) { pos[s + 'Shoulder'] ??= mid(pos.Neck, pos[s + 'Arm'], 0.35); const e = pos[s + 'ForeArm'], w = pos[s + 'Hand']; pos[s + 'Fingers'] ??= mid(e, w, 1.35); pos[s + 'Fingers2'] ??= mid(e, w, 1.5); pos[s + 'Thumb'] ??= mid(e, w, 1.2); pos[s + 'Eye'] ??= [pos.Head[0] + (s === 'Left' ? 0.032 : -0.032), pos.Head[1] + 0.07, pos.Head[2] + 0.08] }
  const face = parts.filter((o) => o.kind === 'Skin').flatMap((o) => Object.keys(o.M)), lost = Object.keys(MORPHS).filter((m) => !face.includes(m)); if (lost.length) log(`Note: no facial expressions for ${lost.join(', ')}. Turn on "ARKit blendshapes" in the export to get them.`); log(`height ${(h * k).toFixed(2)} m, parts: ${parts.map((o) => o.kind).join(', ')}`); return { parts, pos }
}

async function write(flat, dst, lod, io) {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.WARN)), buf = doc.createBuffer(), scene = doc.createScene(), skin = doc.createSkin(), acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), bone = {}; doc.createExtension(EXTTextureWebP).setRequired(true)
  for (const b of BONES) { const p = TREE[b], v = flat.pos[b], q = p ? flat.pos[p] : [0, 0, 0]; bone[b] = doc.createNode(b).setTranslation([v[0] - q[0], v[1] - q[1], v[2] - q[2]]); if (p) bone[p].addChild(bone[b]); else scene.addChild(bone[b]); skin.addJoint(bone[b]) } skin.setSkeleton(bone.Hips).setInverseBindMatrices(acc('MAT4', new Float32Array(BONES.flatMap((b) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...flat.pos[b].map((v) => -v), 1]))))
  const parts = flat.parts.filter((o) => !lod || o.kind !== 'Cornea'), total = {}, count = {}, mats = new Map(), tex = new Map(); for (const o of parts) total[o.kind] = (total[o.kind] ?? 0) + o.I.length / 3
  for (const o of parts) {
    const i = (count[o.kind] = (count[o.kind] ?? 0) + 1), mesh = doc.createMesh(o.kind + (i > 1 ? i : '')), key = o.kind + '|' + (o.mat ? flat.parts.findIndex((q) => q.mat === o.mat) : ''); let m = mats.get(key)
    if (!m) {
      const s = o.mat; m = doc.createMaterial(MAT[o.kind]).setDoubleSided(s?.getDoubleSided() || ['Hair', 'Top', 'Bottom', 'Shoes', 'Extra'].includes(o.kind)); mats.set(key, m); if (s) { m.setBaseColorFactor(s.getBaseColorFactor()).setMetallicFactor(s.getMetallicFactor()).setRoughnessFactor(s.getRoughnessFactor()).setAlphaMode(s.getAlphaMode()).setAlphaCutoff(s.getAlphaCutoff()) } if (o.kind === 'Hair') m.setAlphaMode('MASK').setAlphaCutoff(0.38); if (o.kind === 'Skin') m.setAlphaMode('OPAQUE'); if (o.kind === 'Cornea') m.setAlphaMode('BLEND')
      if (s) for (const [k, get, set] of [['base', 'getBaseColorTexture', 'setBaseColorTexture'], ['nrm', 'getNormalTexture', 'setNormalTexture'], ['mr', 'getMetallicRoughnessTexture', 'setMetallicRoughnessTexture']]) {
        const t = s[get](); if (!t?.getImage() || (lod && k !== 'base')) continue; const px = Math.round((SIZE[o.kind] ?? 512) / (lod ? 4 : k === 'mr' ? 2 : 1)), id = k + px; if (!tex.has(t)) tex.set(t, {}); const c = tex.get(t); c[id] ??= doc.createTexture(k).setMimeType('image/webp').setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).resize(px, px, { fit: 'inside', withoutEnlargement: true }).webp({ quality: k === 'nrm' ? 88 : lod ? 78 : 86, alphaQuality: 90 }).toBuffer())); m[set](c[id])
      } if (lod) m.setMetallicFactor(0).setRoughnessFactor(0.75)
    }
    const p = doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', o.I.slice())).setAttribute('POSITION', acc('VEC3', o.P.slice())).setAttribute('NORMAL', acc('VEC3', o.N.slice())).setAttribute('TEXCOORD_0', acc('VEC2', o.U.slice())).setAttribute('JOINTS_0', acc('VEC4', o.J.slice())).setAttribute('WEIGHTS_0', acc('VEC4', o.W.slice())); if (o.C) p.setAttribute('COLOR_0', acc('VEC4', o.C.slice())); const list = Object.keys(o.M).length ? Object.keys(MORPHS) : []
    for (const k of list) p.addTarget(doc.createPrimitiveTarget(k).setAttribute('POSITION', acc('VEC3', (o.M[k] ?? new Float32Array(o.n * 3)).slice()))); if (list.length) mesh.setExtras({ targetNames: list }).setWeights(list.map(() => 0))
    const now = o.I.length / 3, want = Math.max(60, Math.floor(((lod ? LOD : HERO)[o.kind] * now) / total[o.kind])); if (now > want) { if (!list.length) weldPrimitive(p); const I = Uint32Array.from(p.getIndices().getArray()), P = new Float32Array(p.getAttribute('POSITION').getArray()); let [r] = MeshoptSimplifier.simplify(I, P, 3, want * 3, lod ? 1 : 0.02, []); if (lod && r.length > want * 3 * 1.4) [r] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, want * 3, 1); p.setIndices(acc('SCALAR', new Uint32Array(r))); compactPrimitive(p) }
    mesh.addPrimitive(p); scene.addChild(doc.createNode(mesh.getName()).setMesh(mesh).setSkin(skin))
  }
  await doc.transform(prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 })); await io.write(dst, doc); let n = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) n += p.getIndices().getCount() / 3; return { tris: n, mb: +(fs.statSync(dst).size / 1e6).toFixed(2) }
}

/** Converts `file` and installs it as `name`. The avatar it replaces moves to data/avatars/.previous. */
export async function importAvatar(file, name, data, log = console.log) {
  if (!/^[\w-]{1,40}$/.test(name)) throw new Error('The name may contain only letters, digits, - and _'); const io = await reader(); let src; try { src = await io.readBinary(new Uint8Array(glbFrom(file))) } catch (e) { throw /draco/i.test(e.message) ? new Error('The file uses Draco compression. Export it without compression.') : e }
  const flat = flatten(src, log), dir = path.join(data, 'avatars'), tmp = path.join(dir, '.cache'), files = [name + '.glb', name + '.lod.glb', name + '.thumb.webp']; fs.mkdirSync(tmp, { recursive: true }); const hero = await write(flat, path.join(tmp, files[0]), false, io), lod = await write(flat, path.join(tmp, files[1]), true, io); if (hero.mb > 6 || lod.mb > 1) log('Warning: larger than planned, loading will be slower.')
  const had = files.filter((f) => fs.existsSync(path.join(dir, f))); if (had.length) { const old = path.join(dir, '.previous'); fs.mkdirSync(old, { recursive: true }); for (const f of had) fs.copyFileSync(path.join(dir, f), path.join(old, f)); log('The avatar used until now is saved in ' + old) }
  for (const f of files.slice(0, 2)) fs.renameSync(path.join(tmp, f), path.join(dir, f)); return { hero, lod, files: files.map((f) => path.join(dir, f)), eye: flat.pos.LeftEye[1] }
}

const GREY = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><rect width="320" height="320" fill="#d6dee6"/><circle cx="160" cy="130" r="58" fill="#8b98a5"/><path d="M50 320c0-75 50-110 110-110s110 35 110 110z" fill="#8b98a5"/></svg>'
/** Menu picture, drawn with Chromium when Playwright is there, otherwise a grey figure. */
async function thumb(glb, out, eye) {
  let pw; for (const r of [import.meta.url, '/opt/node22/lib/node_modules/']) try { pw ??= createRequire(r)('playwright') } catch { /* next */ }
  if (pw) try {
    const { createServer } = await import('node:http'), root = path.resolve(import.meta.dirname, '../..'), page = `<body style="margin:0"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">import * as T from 'three';import{GLTFLoader}from'three/addons/loaders/GLTFLoader.js';import{MeshoptDecoder}from'three/addons/libs/meshopt_decoder.module.js';import{RoomEnvironment}from'three/addons/environments/RoomEnvironment.js';const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(320,320);document.body.append(r.domElement);const s=new T.Scene();s.background=new T.Color(0xd6dee6);s.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture;s.environmentIntensity=.6;const d=new T.DirectionalLight(0xfff0dc,2.2);d.position.set(1,2,3);s.add(d);const g=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/a.glb');g.scene.traverse(o=>o.frustumCulled=false);s.add(g.scene);const c=new T.PerspectiveCamera(20,1,.05,10);c.position.set(-.45,${eye},1.55);c.lookAt(0,${eye - 0.05},0);r.render(s,c);document.title='ok'</script>`
    const srv = createServer((q, a) => { const u = decodeURIComponent(q.url); if (u === '/') return a.setHeader('content-type', 'text/html').end(page); const f = u === '/a.glb' ? glb : path.resolve(root, '.' + u); if (u !== '/a.glb' && !f.startsWith(path.join(root, 'node_modules'))) return a.writeHead(404).end(); fs.readFile(f, (e, b) => (e ? a.writeHead(404).end() : a.setHeader('content-type', /js$/.test(f) ? 'text/javascript' : 'model/gltf-binary').end(b))) }).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r)); const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    try { const p = await b.newPage({ viewport: { width: 320, height: 320 } }); await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction(() => document.title === 'ok', null, { timeout: 40000 }); await sharp(await p.screenshot()).webp({ quality: 86 }).toFile(out); return 'picture' } finally { await b.close(); srv.close() }
  } catch (e) { console.log('No menu picture from the browser:', e.message.split('\n')[0]) }
  await sharp(Buffer.from(GREY)).webp().toFile(out); return 'grey figure'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, name = 'player'] = process.argv.slice(2); if (!file) { console.log('Usage: npm run import-avatar -- <file.zip or .glb> [name]'); process.exit(1) }
  try { const r = await importAvatar(file, name, process.env.DATA_DIR ?? 'data'); console.log(`game avatar ${r.hero.tris} triangles, ${r.hero.mb} MB; distant version ${r.lod.tris}, ${r.lod.mb} MB`); console.log('menu picture:', await thumb(r.files[0], r.files[2], r.eye)); console.log(`Done. Start the game and pick "${name}".`) } catch (e) { console.log('Not imported:', e.message); process.exit(1) }
}
