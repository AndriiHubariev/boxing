"""
Builds the rigged boxer used by the game and exports it to src/assets/models/boxer.glb.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
      --python blender/build_boxer.py -- "$PWD/src/assets/models/boxer.glb" [preview.png]

Conventions (Blender space): character faces -Y, its LEFT side is +X, Z is up, metres.
Bone lengths match the game's IK (src/fighter/FighterModel.ts reads them from the file).
The game drives every bone procedurally, so no animations are exported.
"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '//boxer.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

H = 1.09            # hip centre height in the rest pose (ankles land at ~0.08)
UPPER, FORE, HAND = .28, .25, .09
THIGH, SHIN = .45, .46
GLOVE_OFF = .045    # glove centre past the wrist along the forearm

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def v(x, y, z):
    return Vector((x, y, z))


A_DIR = {s: v(s * .7, -.08, -.7).normalized() for s in (1, -1)}   # A-pose arms
SIDES = {'L': 1, 'R': -1}

# ---------------------------------------------------------------- skeleton
J = {}  # joint positions
J['hips'], J['spine'], J['chest'] = v(0, 0, H), v(0, 0, H + .12), v(0, 0, H + .30)
J['neck'], J['head'], J['head_end'] = v(0, 0, H + .53), v(0, -.01, H + .62), v(0, -.01, H + .86)
for s, sx in SIDES.items():
    d = A_DIR[sx]
    J['upperarm_' + s] = v(sx * .2, 0, H + .47)
    J['forearm_' + s] = J['upperarm_' + s] + d * UPPER
    J['hand_' + s] = J['forearm_' + s] + d * FORE
    J['hand_end_' + s] = J['hand_' + s] + d * HAND
    J['thigh_' + s] = v(sx * .1, 0, H - .1)
    J['shin_' + s] = J['thigh_' + s] + v(0, 0, -THIGH)
    J['foot_' + s] = J['shin_' + s] + v(0, 0, -SHIN)
    J['foot_end_' + s] = J['foot_' + s] + v(0, -.15, -.06)

BONES = [  # name, parent, tail joint (None = small stub upward), deform
    ('hips', None, 'spine', True), ('spine', 'hips', 'chest', True), ('chest', 'spine', 'neck', True),
    ('neck', 'chest', 'head', True), ('head', 'neck', 'head_end', True), ('head_end', 'head', None, False),
]
for s in SIDES:
    BONES += [
        ('upperarm_' + s, 'chest', 'forearm_' + s, True), ('forearm_' + s, 'upperarm_' + s, 'hand_' + s, True),
        ('hand_' + s, 'forearm_' + s, 'hand_end_' + s, True), ('hand_end_' + s, 'hand_' + s, None, False),
        ('thigh_' + s, 'hips', 'shin_' + s, True), ('shin_' + s, 'thigh_' + s, 'foot_' + s, True),
        ('foot_' + s, 'shin_' + s, 'foot_end_' + s, True), ('foot_end_' + s, 'foot_' + s, None, False),
    ]

arm_data = bpy.data.armatures.new('BoxerRig')
rig = bpy.data.objects.new('BoxerRig', arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = {}
for name, parent, tail, deform in BONES:
    b = arm_data.edit_bones.new(name)
    b.head = J[name]
    if tail:
        b.tail = J[tail]
    else:
        prev = J[name] - J[parent]
        b.tail = J[name] + prev.normalized() * .04
    b.use_deform = deform
    if parent:
        b.parent = eb[parent]
        b.use_connect = False
    eb[name] = b
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- body (skin modifier)
pts, radii, edges = [], [], []


def P(pos, r):
    pts.append(pos)
    radii.append(r if isinstance(r, tuple) else (r, r))
    return len(pts) - 1


def chain(ids):
    for a, b in zip(ids, ids[1:]):
        edges.append((a, b))


pelvis = P(v(0, 0, H - .05), (.175, .125))
torso = [pelvis, P(v(0, 0, H + .1), (.155, .115)), P(v(0, -.005, H + .22), (.17, .12)),
         P(v(0, -.015, H + .34), (.215, .135)), P(v(0, 0, H + .45), (.2, .115)),
         P(v(0, 0, H + .53), (.068, .068)), P(v(0, -.005, H + .63), (.058, .058))]
chain(torso)
for s, sx in SIDES.items():
    d = A_DIR[sx]
    sh, el, wr = J['upperarm_' + s], J['forearm_' + s], J['hand_' + s]
    arm = [torso[4], P(sh + v(-sx * .01, 0, -.01), .088), P(sh + d * .12, .072), P(el - d * .02, .052),
           P(el + d * .08, .062), P(wr - d * .02, .043)]
    chain(arm)
    hp, kn, an = J['thigh_' + s], J['shin_' + s], J['foot_' + s]
    leg = [pelvis, P(hp, .12), P(hp + (kn - hp) * .45, .105), P(kn + v(0, 0, .02), .07),
           P(kn + (an - kn) * .3 + v(0, .012, 0), .075), P(an + v(0, 0, .0), .048)]
    chain(leg)

me = bpy.data.meshes.new('Body')
me.from_pydata([tuple(p) for p in pts], edges, [])
body = bpy.data.objects.new('Body', me)
scene.collection.objects.link(body)
skin = body.modifiers.new('Skin', 'SKIN')
for i, r in enumerate(radii):
    sv = me.skin_vertices[0].data[i]
    sv.radius = r
    sv.use_root = (i == pelvis)
body.modifiers.new('Sub', 'SUBSURF').levels = 2


def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


apply_all(body)

# ---------------------------------------------------------------- props: head, gloves, shoes


def sphere(name, loc, scale, seg=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return o


def align_z(o, direction):
    """Rotate object so its local Z follows `direction`."""
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(direction)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(rotation=True)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


hc = v(0, -.01, H + .69)
head = join([
    sphere('skull', hc, (.098, .108, .122)),
    sphere('jaw', hc + v(0, -.028, -.065), (.074, .08, .058)),
    sphere('nose', hc + v(0, -.108, -.005), (.016, .03, .03), 12, 8),
    sphere('brow', hc + v(0, -.082, .03), (.072, .03, .022), 16, 8),
    sphere('earL', hc + v(.098, .005, -.005), (.014, .028, .034), 12, 8),
    sphere('earR', hc + v(-.098, .005, -.005), (.014, .028, .034), 12, 8),
], 'Head')

gloves = []
for s, sx in SIDES.items():
    d = A_DIR[sx]
    wr = J['hand_' + s]
    g = sphere('glove_' + s, (0, 0, 0), (.086, .082, .112), 28, 18)
    th = sphere('thumb_' + s, (sx * -.0 + .0, -.075, -.01), (.03, .03, .055), 14, 10)
    cuff = bpy.ops.mesh.primitive_cylinder_add(radius=.058, depth=.1, vertices=24, location=(0, 0, -.1))
    cuff = bpy.context.active_object
    glove = join([g, th, cuff], 'Glove_' + s)
    align_z(glove, d)
    glove.location = wr + d * GLOVE_OFF
    bpy.ops.object.transform_apply(location=True)
    gloves.append((s, glove))

shoes = []
for s, sx in SIDES.items():
    an = J['foot_' + s]
    bpy.ops.mesh.primitive_cube_add(location=an + v(0, -.04, -.03))
    sh = bpy.context.active_object
    sh.name = 'Shoe_' + s
    sh.scale = (.048, .118, .055)
    bpy.ops.object.transform_apply(scale=True)
    bev = sh.modifiers.new('Bevel', 'BEVEL')
    bev.width, bev.segments = .04, 5
    sh.modifiers.new('Sub', 'SUBSURF').levels = 1
    apply_all(sh)
    shoes.append((s, sh))

# ---------------------------------------------------------------- materials


def mat(name, rgb, rough=.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m


M = {n: mat(n, c, r) for n, c, r in [
    ('skin', (.55, .32, .22), .5), ('trunks', (.05, .15, .65), .45), ('waistband', (.9, .9, .9), .4),
    ('gloves', (.05, .15, .65), .25), ('shoes', (.02, .02, .025), .45), ('socks', (.9, .9, .9), .8),
    ('hair', (.03, .02, .015), .9)]}


def set_mats(obj, names):
    obj.data.materials.clear()
    for n in names:
        obj.data.materials.append(M[n])


# body: skin + trunks + waistband + socks, by height; trunks flare out a little
set_mats(body, ['skin', 'trunks', 'waistband', 'socks'])
TR_LO, TR_HI, WB_HI, SOCK = H - .33, H + .05, H + .11, .2
for vert in body.data.vertices:
    co = vert.co
    if TR_LO < co.z < WB_HI:
        cx = 0 if co.z > H - .12 else (.1 if co.x > 0 else -.1)
        k = 1.09
        co.x = cx + (co.x - cx) * k
        co.y *= k
for f in body.data.polygons:
    z = f.center.z
    f.material_index = 2 if TR_HI < z < WB_HI else 1 if TR_LO < z <= TR_HI else 3 if z < SOCK else 0
    f.use_smooth = True

set_mats(head, ['skin', 'hair'])
for f in head.data.polygons:
    c = f.center - hc
    f.material_index = 1 if (c.z > .055 and c.y > -.075) or (c.z > -.01 and c.y > .07) else 0
    f.use_smooth = True
for _, g in gloves:
    set_mats(g, ['gloves'])
    for f in g.data.polygons:
        f.use_smooth = True
for _, sh in shoes:
    set_mats(sh, ['shoes'])
    for f in sh.data.polygons:
        f.use_smooth = True

# ---------------------------------------------------------------- skinning
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')


def rigid(obj, bone):
    grp = obj.vertex_groups.new(name=bone)
    grp.add([vv.index for vv in obj.data.vertices], 1.0, 'REPLACE')


rigid(head, 'head')
for s, g in gloves:
    rigid(g, 'hand_' + s)
for s, sh in shoes:
    rigid(sh, 'foot_' + s)

mesh = join([body, head] + [g for _, g in gloves] + [sh for _, sh in shoes], 'Boxer')
if not any(m.type == 'ARMATURE' for m in mesh.modifiers):
    mesh.modifiers.new('Armature', 'ARMATURE').object = rig
mesh.parent = rig
mesh.data.validate(clean_customdata=False)
mesh.data.update()

print('BONES', [b.name for b in arm_data.bones])
print('VERTS', len(mesh.data.vertices), 'FACES', len(mesh.data.polygons))

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_skins=True,
                          export_yup=True, export_apply=False, export_materials='EXPORT')
print('EXPORTED', OUT)

# ---------------------------------------------------------------- optional preview render
if PREVIEW:
    # pose the rig into a boxing guard for the check render
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='POSE')
    pb = rig.pose.bones
    for s, sx in SIDES.items():
        pb['upperarm_' + s].rotation_mode = 'XYZ'
        pb['upperarm_' + s].rotation_euler = (math.radians(-60), 0, math.radians(sx * 35))
        pb['forearm_' + s].rotation_mode = 'XYZ'
        pb['forearm_' + s].rotation_euler = (math.radians(-110), 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')
    cam_data = bpy.data.cameras.new('Cam')
    cam = bpy.data.objects.new('Cam', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (1.6, -2.6, 1.35)
    cam.rotation_euler = (math.radians(84), 0, math.radians(32))
    scene.camera = cam
    light = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    light.data.energy = 4
    light.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(light)
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 640, 800
    scene.render.filepath = PREVIEW
    world = bpy.data.worlds.new('W')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.15, .16, .2, 1)
    scene.world = world
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', PREVIEW)
