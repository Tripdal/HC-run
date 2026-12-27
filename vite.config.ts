import { defineConfig } from 'vite';
const three = ['three', 'three/webgpu', 'three/tsl'], ex = ['tsl/display/GTAONode.js', 'tsl/display/BloomNode.js', 'tsl/display/DepthOfFieldNode.js', 'tsl/display/FXAANode.js', 'tsl/display/MotionBlur.js', 'tsl/display/radialBlur.js', 'tsl/display/SSRNode.js', 'tsl/display/TRAANode.js', 'csm/CSMShadowNode.js', 'loaders/GLTFLoader.js', 'loaders/KTX2Loader.js', 'loaders/HDRLoader.js', 'libs/meshopt_decoder.module.js', 'utils/SkeletonUtils.js', 'utils/BufferGeometryUtils.js'].map((f) => 'three/addons/' + f);
export default defineConfig({
  base: './',
  optimizeDeps: { include: [...three, ...ex, '@dimforge/rapier3d-compat', 'qrcode'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' }, watch: { ignored: ['**/shots/**', '**/data/**', '**/input/**', '**/assets-src/**', '**/tools/**'] } },
});
