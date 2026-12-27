"""Blender (bpy) preview renderer for avatars. usage: preview.py out.png spec.json
spec: list of shots {file, pose:{bone:[[axis],deg]...}, morph:{name:w}, yaw, cam:[target_y, height_m] , res:[w,h], persp:{...}}"""
import bpy, sys, json, math, os
from mathutils import Matrix, Vector, Quaternion
out, spec = sys.argv[1], json.load(open(sys.argv[2])); tmp = out + '.shot'
def shot(s, path):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = s.get('samples', 32); sc.cycles.use_denoising = True; sc.render.threads_mode = 'FIXED'; sc.render.threads = s.get('threads', 2)
    sc.cycles.transparent_max_bounces = 8; sc.view_settings.view_transform = s.get('view', 'AgX'); sc.view_settings.look = s.get('look', 'AgX - Medium High Contrast') if s.get('view', 'AgX') == 'AgX' else 'None'
    sc.view_settings.exposure = s.get('exposure', 0)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
    if s.get('hdri'):
        e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(s['hdri']); nt.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = s.get('env', 1)
        mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], e.inputs[0]); mp.inputs['Rotation'].default_value[2] = math.radians(s.get('envrot', 0))
    else: bg.inputs[0].default_value = (.8, .87, 1, 1); bg.inputs[1].default_value = s.get('env', .6)
    if s.get('bgcol'):
        sc.render.film_transparent = True
    bpy.ops.import_scene.gltf(filepath=s['file'])
    if s.get('sss', 1):
        for m in bpy.data.materials:
            if m.name.startswith('skin'): b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Subsurface Weight'].default_value = .25; b.inputs['Subsurface Radius'].default_value = (.0036, .0012, .0007); b.inputs['Subsurface Scale'].default_value = 1
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); arm.rotation_mode = 'XYZ'
    # glTF (x,y,z) -> blender (x,-z,y)
    C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    for b, l in s.get('pose', {}).items():
        R = Matrix.Identity(3)
        for ax, d in l: R = R @ Matrix.Rotation(math.radians(d), 3, Vector(ax))
        pb = arm.pose.bones[b]; pb.rotation_mode = 'QUATERNION'; rest = pb.bone.matrix_local.to_3x3(); Rb = C @ R @ C.transposed()
        pb.rotation_quaternion = (rest.transposed() @ Rb @ rest).to_quaternion()
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.data.shape_keys:
            for k, v in s.get('morph', {}).items():
                if k in o.data.shape_keys.key_blocks: o.data.shape_keys.key_blocks[k].value = v
    e = bpy.data.objects.new('e', None); sc.collection.objects.link(e)
    for o in [o for o in bpy.data.objects if o.parent is None and o != e]: o.parent = e
    e.rotation_euler = (0, 0, math.radians(s.get('yaw', 0)))
    for ang, el, en, col in s.get('suns', [[35, 50, 3, [1, .95, .88]]]):
        l = bpy.data.lights.new('s', 'SUN'); l.energy = en; l.angle = math.radians(s.get('soft', 8)); l.color = col; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (math.radians(90 - el), 0, math.radians(ang)); sc.collection.objects.link(lo)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.clip_start = .01
    sc.render.resolution_x, sc.render.resolution_y = s['res']
    if 'K' in s:   # exact camera: fx in px, principal point, and 4x4 view matrix (OpenCV-like y down) in glTF space
        k = s['K']; W, H = s['res']; cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = k['f'] / W * 36; cam.shift_x = (W / 2 - k['cx']) / W; cam.shift_y = (k['cy'] - H / 2) / W
        V = Matrix(s['V']); M = V.inverted() @ Matrix(((1, 0, 0, 0), (0, -1, 0, 0), (0, 0, -1, 0), (0, 0, 0, 1))); co.matrix_world = C.to_4x4() @ M
    else:
        ty, h = s['cam']; dist = s.get('dist', 6); cam.type = 'PERSP'; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24; cam.lens = 24 / (h / dist); co.location = (s.get('cx', 0), -dist, ty + s.get('dy', 0)); co.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
from PIL import Image
ims = []
for i, s in enumerate(spec):
    p = f'{tmp}{i}.png'; shot(s, p); im = Image.open(p).convert('RGBA'); bgc = Image.new('RGBA', im.size, tuple(s.get('bgcol', [150, 155, 160])) + (255,)); bgc.alpha_composite(im); ims.append(bgc.convert('RGB')); os.remove(p)
cols = int(sys.argv[3]) if len(sys.argv) > 3 else len(ims); W = max(i.width for i in ims); H = max(i.height for i in ims); rows = -(-len(ims) // cols)
S = Image.new('RGB', (W * cols, H * rows), 'white')
for i, im in enumerate(ims): S.paste(im, (i % cols * W, i // cols * H))
S.save(out)
