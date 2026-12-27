import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript tool
import { boneName, importAvatar, kindOf } from '../tools/avatar/import.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-import-')), zip = path.join(dir, 'avatar.zip'), NAMES: Record<string, string> = { Skin: 'AvatarHead', Eyes: 'AvatarLeftEyeball', Cornea: 'AvatarLeftCornea', Teeth: 'AvatarTeethUpper', Brows: 'AvatarEyelashes', Hair: 'HaircutGenerated', Top: 'polo_Getik', Bottom: 'jeans_AZAT', Shoes: 'sneakers_AZAT' };
const SPLIT: Record<string, string> = { eyeWide: 'eyeWideLeft', mouthSmile: 'mouthSmileLeft', mouthFrown: 'mouthFrownRight', browUp: 'browInnerUp', browDown: 'browDownLeft' }; let io: NodeIO;
/** One stored or deflated file in a zip. */
const pack = (name: string, b: Buffer) => { const d = zlib.deflateRawSync(b), n = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22), crc = zlib.crc32(b); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(b.length, 22); l.writeUInt16LE(n.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(n.length, 28); const at = 30 + n.length + d.length; e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([l, n, d, c, n, e]); };

// A built-in character renamed the way MetaPerson names things: Mixamo bones, ARKit expressions, centimetres, turned armature.
beforeAll(async () => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]); io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }); const d = await io.read('public/avatars/default_m1.lod.glb'), r = d.getRoot(), scene = r.listScenes()[0];
  for (const n of r.listNodes()) { if (n.getMesh()) { n.setName(NAMES[n.getName()] ?? n.getName()); continue; } n.setName('mixamorig:' + n.getName().replace(/^(Left|Right)Fingers2$/, '$1HandMiddle2').replace(/^(Left|Right)Fingers$/, '$1HandMiddle1').replace(/^(Left|Right)Thumb$/, '$1HandThumb1')); }
  for (const m of r.listMeshes()) { m.setName(NAMES[m.getName()] ?? m.getName()); const e = m.getExtras() as { targetNames?: string[] }; if (e.targetNames) m.setExtras({ targetNames: e.targetNames.map((x) => SPLIT[x] ?? x) }); } for (const m of r.listMaterials()) m.setName('Material');
  const arm = d.createNode('Armature').setScale([100, 100, 100]); for (const n of scene.listChildren()) arm.addChild(n); scene.addChild(arm); fs.writeFileSync(zip, pack('model/avatar.glb', Buffer.from(await io.writeBinary(d))));
}, 30000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('import of a MetaPerson avatar', () => {
  it('understands their bone and mesh names', () => {
    expect(['mixamorig:LeftForeArm', 'RightHandIndex1', 'mixamorigLeftHandThumb2', 'LeftToeBase'].map(boneName)).toEqual(['LeftForeArm', 'RightFingers', 'LeftThumb', null]);
    expect(['AvatarBody', 'AvatarHead', 'AvatarEyelashes', 'AvatarLeftCornea', 'AvatarRightEyeball', 'AvatarTeethLower', 'HaircutGenerated', 'polo_Getik', 'jeans_AZAT', 'sneakers_AZAT', 'glasses_01'].map(kindOf)).toEqual(['Skin', 'Skin', 'Hair', 'Cornea', 'Eyes', 'Teeth', 'Hair', 'Top', 'Bottom', 'Shoes', 'Extra']);
  });
  it('writes a game avatar that follows the contract and keeps the old one', async () => {
    fs.mkdirSync(path.join(dir, 'avatars')); fs.writeFileSync(path.join(dir, 'avatars/player.glb'), 'old one'); const out = await importAvatar(zip, 'player', dir, () => {}); expect(fs.readFileSync(path.join(dir, 'avatars/.previous/player.glb'), 'utf8')).toBe('old one'); expect(out.lod.tris).toBeLessThan(16000);
    const a = (await io.read('public/avatars/default_m1.lod.glb')).getRoot(), b = (await io.read(path.join(dir, 'avatars/player.glb'))).getRoot(), pos = (r: typeof a, n: string) => r.listNodes().find((x) => x.getName() === n)!.getWorldTranslation();
    for (const n of ['Hips', 'Spine2', 'Head', 'LeftEye', 'LeftHand', 'RightFoot']) pos(a, n).forEach((v, i) => expect(Math.abs(v - pos(b, n)[i]), n).toBeLessThan(0.02)); expect(new Set(b.listMaterials().map((m) => m.getName()))).toEqual(new Set(['skin', 'eye', 'teeth', 'hair', 'cloth_top', 'cloth_bottom', 'shoes']));
    expect((b.listMeshes().find((m) => m.getName() === 'Skin')!.getExtras() as { targetNames: string[] }).targetNames).toEqual(['eyeBlinkLeft', 'eyeBlinkRight', 'eyeWide', 'jawOpen', 'mouthSmile', 'mouthFrown', 'mouthFunnel', 'browUp', 'browDown']);
  }, 60000);
  it('explains a wrong file', async () => { const f = path.join(dir, 'x.zip'); fs.writeFileSync(f, pack('avatar.fbx', Buffer.from('x'))); await expect(importAvatar(f, 'player', dir, () => {})).rejects.toThrow(/GLB format/); });
});
