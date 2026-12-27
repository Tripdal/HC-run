import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
/** Writes dist/sw.js with the list of all files, so the game also starts without a network. */
const offline = (): Plugin => { let out = 'dist'; return { name: 'offline', apply: 'build', configResolved(c) { out = path.resolve(c.root, c.build.outDir); }, closeBundle() {
  const files: string[] = [], h = createHash('sha256'), walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else { const r = path.relative(out, p).replaceAll('\\', '/'); if (r === 'sw.js' || r.endsWith('.map') || /^avatars\/(?!.*\.lod).*\.glb$/.test(r)) continue; files.push(r); h.update(r).update(fs.readFileSync(p)); } } }; walk(out);
  fs.writeFileSync(path.join(out, 'sw.js'), fs.readFileSync('src/sw.js', 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files.sort()))); } }; };
const three = ['three', 'three/webgpu', 'three/tsl'], ex = ['tsl/display/GTAONode.js', 'tsl/display/BloomNode.js', 'tsl/display/DepthOfFieldNode.js', 'tsl/display/FXAANode.js', 'tsl/display/MotionBlur.js', 'tsl/display/radialBlur.js', 'tsl/display/SSRNode.js', 'tsl/display/TRAANode.js', 'csm/CSMShadowNode.js', 'loaders/GLTFLoader.js', 'loaders/KTX2Loader.js', 'loaders/HDRLoader.js', 'libs/meshopt_decoder.module.js', 'libs/meshopt_simplifier.module.js', 'utils/SkeletonUtils.js', 'utils/BufferGeometryUtils.js'].map((f) => 'three/addons/' + f);
export default defineConfig({
  base: './', plugins: [offline()],
  optimizeDeps: { include: [...three, ...ex, '@dimforge/rapier3d-compat', 'qrcode'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' }, watch: { ignored: ['**/shots/**', '**/data/**', '**/input/**', '**/assets-src/**', '**/tools/**'] } },
});
