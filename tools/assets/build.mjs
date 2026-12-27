// Turns raw downloads in assets-src/ into game files in public/: KTX2 textures and Meshopt GLBs.
// node tools/assets/build.mjs [filter or =exact,names]
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, KHRTextureBasisu, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, join, flatten, getBounds, normals } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const SRC = 'assets-src', OUT = 'public', filter = process.argv[2], want = (n) => (filter[0] === '=' ? filter.slice(1).split(',').includes(n) : n.includes(filter)); fs.mkdirSync(`${OUT}/tex`, { recursive: true }); fs.mkdirSync(`${OUT}/models`, { recursive: true });
const report = [];
const raw = async (img, size) => { const { data, info } = await img.resize(size, size, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
const ktx = async (img, size, kind, q = 170) => encodeToKTX2(new Uint8Array(1), { isUASTC: false, qualityLevel: kind === 'n' ? 230 : q, compressionLevel: 2, generateMipmap: true, isNormalMap: kind === 'n', isPerceptual: kind === 'd', isSetKTX2SRGBTransferFunc: kind === 'd', isKTX2File: true, imageDecoder: () => raw(img, size) });
const fresh = (o, ...i) => fs.existsSync(o) && i.every((f) => fs.statSync(f).mtimeMs < fs.statSync(o).mtimeMs) && fs.statSync('tools/assets/build.mjs').mtimeMs < fs.statSync(o).mtimeMs && !filter;

/** id, size, optional grade {saturation, brightness}, tint-neutral plaster gets desaturated so the game can colour it */
const TEX = [
  ['cobblestone_floor_08', 'road', 2048], ['patterned_cobblestone', 'square', 2048, { brightness: 1.7, saturation: 0.8 }], ['cobblestone_03', 'mosaic', 1024, { brightness: 1.35 }],
  ['clay_roof_tiles_03', 'roof', 1024], ['medieval_blocks_03', 'stone', 1024], ['plastered_wall_04', 'plaster', 1024, { brightness: 1.35, saturation: 0.1 }], ['damaged_plaster', 'damaged', 1024],
  ['weathered_brown_planks', 'planks', 1024],
];
for (const [id, name, size, grade] of TEX) {
  const d = `${SRC}/tex/${id}`; if (!fs.existsSync(`${d}/Diffuse.jpg`)) { console.log('missing', id); continue; } if (filter && !want(name)) continue;
  if (!fresh(`${OUT}/tex/${name}_o.ktx2`, `${d}/Diffuse.jpg`)) {
    let c = sharp(`${d}/Diffuse.jpg`); if (grade) c = sharp(await c.modulate(grade).toBuffer());
    fs.writeFileSync(`${OUT}/tex/${name}_d.ktx2`, await ktx(c, size, 'd')); fs.writeFileSync(`${OUT}/tex/${name}_n.ktx2`, await ktx(sharp(`${d}/nor_gl.jpg`), size, 'n'));
    // R = ambient occlusion, G = roughness, B = height
    const half = size / 2, arm = await raw(sharp(`${d}/arm.jpg`), half), h = await raw(sharp(fs.existsSync(`${d}/Displacement.jpg`) ? `${d}/Displacement.jpg` : `${d}/arm.jpg`).normalise(), half); for (let i = 0; i < arm.data.length; i += 4) arm.data[i + 2] = h.data[i];
    fs.writeFileSync(`${OUT}/tex/${name}_o.ktx2`, await ktx(sharp(arm.data, { raw: { width: half, height: half, channels: 4 } }), half, 'o', 200));
  }
  report.push([name, ['d', 'n', 'o'].reduce((a, k) => a + fs.statSync(`${OUT}/tex/${name}_${k}.ktx2`).size, 0)]);
}

// tree cards from tools/assets/trees.py + trees_atlas.py
if ((!filter || filter === 'trees') && fs.existsSync(`${SRC}/impostor/trees_d.png`)) for (const k of ['d', 'n']) { const im = sharp(`${SRC}/impostor/trees_${k}.png`), { data } = await im.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); fs.writeFileSync(`${OUT}/tex/trees_${k}.ktx2`, await encodeToKTX2(new Uint8Array(1), { isUASTC: false, qualityLevel: 200, compressionLevel: 2, generateMipmap: true, isPerceptual: k === 'd', isSetKTX2SRGBTransferFunc: k === 'd', isKTX2File: true, imageDecoder: async () => ({ data: new Uint8Array(data), width: 3072, height: 512 }) })); report.push(['trees_' + k, fs.statSync(`${OUT}/tex/trees_${k}.ktx2`).size]); }
/** file, output, target box (m) [w,h,d] or height, triangle target, texture size, options */
const M = 'mint/', P = 'model/';
const MODELS = [
  [M + 'refrigerator', 'fridge', [0.64, 1.45, 0.62], 5000, 1024], [M + 'double_door_refrigerator', 'fridge2', [0.86, 1.6, 0.7], 5000, 1024], [M + 'front_load_washing_machine', 'washer', [0.6, 0.8, 0.58], 6000, 1024],
  [M + 'flat_screen_tv', 'tv', [1.15, 0.72, 0.26], 4000, 1024], [M + 'vintage_crt_television', 'crt', [0.72, 0.62, 0.48], 6000, 1024], [M + 'modern_gray_sofa', 'sofa', [1.8, 0.78, 0.82], 7000, 1024], [M + 'chesterfield_sofa', 'chesterfield', [1.85, 0.72, 0.84], 8000, 1024],
  [M + 'black_microwave_oven', 'microwave', [0.56, 0.34, 0.42], 3500, 1024], [M + 'vintage_horn_gramophone', 'gramophone', [0.52, 0.74, 0.52], 8000, 1024], [M + 'frying_pan', 'pan', 0.075, 3000, 256],
  [M + 'istanbul_nostalgic_tram', 'tram', 4.6, 20000, 1024], [M + 'baroque_church', 'church', 52, 20000, 1024], [M + 'cathedral', 'cathedral', 70, 14000, 1024], [M + 'clock_tower', 'clocktower', 44, 12000, 1024],
  [M + 'wooden_market_stall', 'stall', [2.7, 2.6, 2.0], 7000, 1024], [M + 'patio_umbrella', 'umbrella', 2.6, 5000, 512], [M + 'pigeon', 'pigeon', 0.3, 1200, 256],
  [M + 'orange_traffic_cone', 'cone', 0.64, 900, 256], [M + 'city_commuter_bicycle', 'bicycle', 1.05, 9000, 512], [M + 'horse_drawn_carriage', 'carriage', 2.5, 14000, 1024], [M + 'accordion_player', 'p_accordion', 1.76, 9000, 1024],
  [M + 'tourist_with_camera', 'p_tourist', 1.8, 8000, 1024], [M + 'photographer_character', 'p_photographer', 1.79, 8000, 1024], [M + 'restaurant_waiter_character', 'p_waiter', 1.82, 8000, 1024], [M + 'chef_in_white_uniform', 'p_chef', 2.0, 8000, 1024],
  [M + 'old_man_in_suit', 'p_oldman', 1.74, 8000, 1024], [M + 'redhead_woman', 'p_redhead', 1.7, 8000, 1024], [M + 'realistic_young_man', 'p_youngman', 1.8, 8000, 1024], [M + 'beagle_dog', 'dog', 0.55, 5000, 512],
  [M + 'street_newsstand_kiosk', 'kiosk', 2.9, 9000, 1024], [M + 'mint_green_retro_scooter', 'scooter', 1.15, 9000, 1024], [M + 'park_bench', 'bench', 0.9, 5000, 512], [M + 'rainbow_hot_air_balloon', 'balloon', 22, 6000, 512],
  [M + 'classical_marble_statue', 'statue1', 2.4, 9000, 512], [M + 'greek_goddess_marble_statue', 'statue2', 2.4, 9000, 512], [M + 'food_cart', 'foodcart', 2.4, 8000, 512],
  [P + 'street_lamp_01', 'lamp', 3.9, 6000, 512], [P + 'wine_barrel_01', 'barrel', [0.62, 0.84, 0.62], 2500, 512], [P + 'wooden_crate_01', 'crate', [0.72, 0.56, 0.56], 1500, 512], [P + 'wicker_basket_01', 'basket', [0.52, 0.4, 0.52], 3000, 512],
  [P + 'planter_box_01', 'planter', [0.9, 0.7, 0.9], 3000, 512], [P + 'potted_plant_02', 'plant', 1.1, 7000, 512], [P + 'outdoor_table_chair_set_01', 'table', 0.86, 9000, 512], [P + 'water_manhole_cover', 'manhole', 0.03, 1500, 512], [P + 'food_apple_01', 'apple', 0.09, 160, 128], [P + 'horse_statue_01', 'horse', 3.2, 9000, 512],
  // things bought during the year
  [M + 'gym_treadmill', 'treadmill', [0.72, 1.15, 1.35], 6000, 512], [M + 'valentine_teddy_bear', 'teddy', [0.86, 0.98, 0.74], 6000, 512], [M + 'drip_coffee_maker', 'coffee', [0.36, 0.46, 0.4], 4500, 512], [M + 'canister_vacuum_cleaner', 'vacuum', [0.5, 0.62, 0.72], 6000, 512],
  [M + 'red_push_lawn_mower', 'mower', [0.62, 0.86, 1.15], 7000, 512], [M + 'stand_mixer', 'mixer', [0.36, 0.46, 0.5], 5000, 512], [M + 'charcoal_kettle_grill', 'grill', [0.72, 1.0, 0.72], 6000, 512], [M + 'hard_shell_rolling_suitcase', 'suitcase', [0.56, 0.82, 0.34], 4500, 512],
  [M + 'wall_air_conditioner', 'aircon', [1.0, 0.36, 0.3], 2500, 512], [M + 'hard_cooler_box', 'cooler', [0.7, 0.5, 0.46], 3500, 512], [M + 'gaming_pc_tower', 'pc', [0.3, 0.6, 0.58], 4000, 512], [M + 'gaming_chair', 'chair', [0.74, 1.3, 0.74], 6000, 512],
  [M + 'wrapped_gift_box', 'gift', [0.8, 0.8, 0.8], 5000, 512], [M + 'potted_christmas_tree', 'minitree', [0.95, 1.7, 0.95], 9000, 512],
  // decoration of the months
  [M + 'snowman', 'snowman', 1.75, 5000, 512], [M + 'skis', 'skis', 1.8, 3000, 512], [M + 'new_year_champagne_bottle', 'champagne', 1.9, 3000, 512], [M + 'wooden_winter_sled', 'sled', 0.42, 2500, 256], [M + 'snow_covered_spruce_tree', 'spruce', 5.2, 9000, 512],
  [M + 'red_heart_balloon', 'heart', 1.6, 2500, 256], [M + 'heart_balloon_bunch', 'hearts', 2.5, 7000, 256], [M + 'red_rose_bouquet', 'roses', 1.15, 7000, 512], [M + 'potted_daffodils', 'daffodils', 0.75, 6000, 512], [M + 'watering_can', 'can', 0.55, 3000, 256], [M + 'wheelbarrow', 'barrow', 0.8, 5000, 512],
  [M + 'painted_easter_egg', 'egg', [0.66, 0.88, 0.66], 2500, 512], [M + 'chocolate_easter_bunny', 'bunny', 1.7, 5000, 512], [M + 'potted_tulips', 'tulips', 0.75, 6000, 512], [M + 'lamb', 'lamb', 0.72, 5000, 512], [M + 'garden_gnome', 'gnome', 0.95, 4500, 512], [M + 'yellow_gerbera_daisy_pot', 'gerbera', 0.7, 6000, 512],
  [M + 'party_balloon_bunch', 'balloons', 2.6, 6000, 256], [M + 'ice_cream_vendor', 'icecream', 2.3, 9000, 1024], [M + 'ice_cream_truck', 'icetruck', 2.5, 10000, 1024], [M + 'palm_tree', 'palm', 5.6, 9000, 512], [M + 'wooden_sun_lounger', 'lounger', 0.85, 3500, 512], [M + 'pink_flamingo', 'flamingo', 1.5, 4000, 512], [M + 'surfboard', 'surfboard', 0.6, 1800, 512], [M + 'life_buoy_ring', 'buoy', 0.17, 2500, 256],
  [M + 'camping_tent', 'tent', 1.5, 4000, 512], [M + 'potted_sunflower', 'sunflower', 1.5, 6000, 512], [M + 'whole_watermelon', 'melon', 0.42, 1200, 256], [M + 'hay_bale', 'hay', 0.85, 6000, 512],
  [M + 'school_bus', 'schoolbus', 2.7, 10000, 1024], [M + 'desk_globe', 'globe', 1.5, 5000, 512], [M + 'stack_of_books', 'books', [0.8, 0.86, 0.72], 3000, 512], [M + 'yellow_pencil', 'pencil', 2.4, 1500, 256], [M + 'chalkboard_easel', 'chalkboard', 1.6, 3000, 512], [M + 'school_backpack', 'backpack', 0.8, 5000, 512],
  [M + 'pumpkin', 'pumpkin', [0.76, 0.6, 0.76], 3000, 512], [M + 'carved_jack_o_lantern', 'jack', 0.62, 3500, 512], [M + 'scarecrow', 'scarecrow', 2.0, 7000, 512], [M + 'ghost', 'ghost', 1.7, 3000, 256],
  [M + 'cardboard_box', 'carton', [0.74, 0.58, 0.58], 1200, 512], [M + 'shopping_bag', 'bag', 0.85, 2500, 512], [M + 'delivery_van', 'van', 2.35, 9000, 1024],
  [M + 'decorated_christmas_tree', 'xtree', 5.0, 16000, 1024], [M + 'christmas_reindeer', 'reindeer', 1.7, 7000, 512], [M + 'cartoon_santa_claus', 'santa', 1.95, 7000, 512], [M + 'nutcracker', 'nutcracker', 2.3, 7000, 512], [M + 'stack_of_wrapped_presents', 'presents', [0.8, 0.7, 0.7], 4500, 512], [M + 'candy_cane', 'candycane', 2.0, 2000, 256], [M + 'christmas_wreath', 'wreath', 1.1, 6000, 512], [M + 'gingerbread_house', 'ginger', 1.7, 7000, 512], [M + 'wooden_santa_sleigh', 'sleigh', 1.3, 5000, 512], [M + 'carousel', 'carousel', 7.5, 18000, 1024],
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const [src, name, box, tris, tex] of MODELS) {
  if (filter && !want(name)) continue; const base = `${SRC}/${src}`, f = fs.existsSync(`${base}.glb`) ? `${base}.glb` : `${base}/${path.basename(src)}.gltf`; if (!fs.existsSync(f)) { console.log('missing', src); continue; }
  const o = `${OUT}/models/${name}.glb`; if (fresh(o, f)) { report.push([name, fs.statSync(o).size]); continue; }
  const doc = await io.read(f); const root = doc.getRoot(); for (const a of root.listAnimations()) a.dispose();
  await doc.transform(dedup(), flatten(), join(), weld());
  let n = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) n += p.getIndices().getCount() / 3;
  if (n > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / n, error: 0.02, lockBorder: false }));
  const scene = root.listScenes()[0], b = getBounds(scene), sz = b.max.map((v, i) => v - b.min[i]), sc = Array.isArray(box) ? box.map((v, i) => v / sz[i]) : [1, 1, 1].fill(box / sz[1]);
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2], wrap = doc.createNode(name).setScale(sc).setTranslation(c.map((v, i) => -v * sc[i]));
  for (const k of scene.listChildren()) { scene.removeChild(k); wrap.addChild(k); } scene.addChild(wrap); await doc.transform(flatten(), join(), prune({ keepAttributes: false }));
  // normalise materials: opaque, KTX2 textures
  const mats = new Map(); for (const m of root.listMaterials()) { mats.set(m.getBaseColorTexture(), 'd'); mats.set(m.getNormalTexture(), 'n'); mats.set(m.getMetallicRoughnessTexture(), 'o'); if (m.getOcclusionTexture()) mats.set(m.getOcclusionTexture(), 'o'); if (m.getEmissiveTexture()) mats.set(m.getEmissiveTexture(), 'd'); if (m.getAlphaMode() === 'BLEND') m.setAlphaMode('MASK').setAlphaCutoff(0.4); }
  doc.createExtension(KHRTextureBasisu).setRequired(true); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  for (const t of root.listTextures()) { const k = mats.get(t) ?? 'd', im = sharp(Buffer.from(t.getImage())), s = k === 'd' ? tex : Math.max(128, tex / 2); t.setImage(await ktx(im, s, k)).setMimeType('image/ktx2').setURI(''); }
  await io.write(o, doc); let q = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) q += p.getIndices().getCount() / 3;
  report.push([name, fs.statSync(o).size, q, sc.map((v) => +v.toFixed(3)).join('/')]);
}
for (const r of report) console.log(r[0].padEnd(16), (r[1] / 1024).toFixed(0).padStart(6) + ' KB', r[2] ?? '', r[3] ?? '');
console.log('total MB', (report.reduce((a, r) => a + r[1], 0) / 1048576).toFixed(1));
