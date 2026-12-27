"""Photoscanned trees -> billboard atlas (colour + alpha, normals). Run with the Blender python module (bpy)."""
import bpy, sys, math, os, numpy as np
from mathutils import Vector
R, OUT, VIEWS = 512, 'assets-src/impostor', (0, 70, 150); os.makedirs(OUT, exist_ok=True)
for name in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'assets-src/model/{name}/{name}.gltf'); sc = bpy.context.scene
    ms = [o for o in sc.objects if o.type == 'MESH']; bb = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]; lo = Vector(map(min, zip(*bb))); hi = Vector(map(max, zip(*bb))); size = max(hi.z - lo.z, hi.x - lo.x, hi.y - lo.y) * 1.02; cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = size; cam.data.clip_end = 1000
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = R; vl = sc.view_layers[0]; vl.use_pass_diffuse_color = True; vl.use_pass_normal = True; vl.use_pass_ambient_occlusion = True; sc.world = bpy.data.worlds.new('w')
    sc.cycles.transparent_max_bounces = 16; sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth = '16'
    for v in VIEWS:
        a = math.radians(v); d = Vector((math.sin(a), -math.cos(a), 0)); c = Vector((cx, cy, lo.z + size / 2)); cam.location = c + d * size * 2; cam.rotation_euler = (math.pi / 2, 0, a); sc.render.filepath = f'{OUT}/{name}_{v}.exr'; bpy.ops.render.render(write_still=True)
    print(name, 'size', round(size, 2))
