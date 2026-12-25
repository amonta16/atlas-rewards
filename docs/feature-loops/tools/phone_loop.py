"""Blender: one phone playing a screen recording of the app, on the champagne studio backdrop
of the store feature graphic (native/medspa-shell/resources/store/src/feature_scene.py).

    blender -b -P phone_loop.py -- <screenDir> <outDir> [--still N] [--range a:b] [--engine EEVEE|CYCLES] [--samples S] [--raytrace 1]

<screenDir> holds s0000.jpg ... from frames.py (780x1688, 30 fps). The phone sways gently with a
period of exactly the clip length, so the rendered sequence loops without a seam. Writes
<outDir>/r0000.png ... (1200x900), or one frame with --still.
"""
import json, math, os, sys
import bpy, bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SCREENS, OUT = argv[0], argv[1]
opt = {argv[i].lstrip("-"): argv[i + 1] for i in range(2, len(argv) - 1, 2)}
ENGINE = opt.get("engine", "EEVEE").upper()
STILL = int(opt["still"]) if "still" in opt else None
RES = (int(opt.get("w", 1200)), int(opt.get("h", 900)))

meta = json.load(open(os.path.join(SCREENS, "screen.json")))
N = meta["frames"]
ASPECT = meta["height"] / meta["width"]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1, N


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1.0)


def mat_principled(name, color, metallic=0.0, rough=0.5, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
    return m


def mat_screen():
    m = bpy.data.materials.new("screen")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(os.path.join(SCREENS, "s0000.jpg"))
    img.source = "SEQUENCE"
    tex.image = img
    tex.image_user.frame_duration = N
    tex.image_user.frame_start = 1
    tex.image_user.frame_offset = -1  # scene frame 1 -> s0000
    tex.image_user.use_auto_refresh = True
    tex.interpolation = "Cubic"
    emis = nt.nodes.new("ShaderNodeEmission")
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Roughness"].default_value = 0.06
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 0.035  # a little glass reflection
    nt.links.new(tex.outputs["Color"], emis.inputs["Color"])
    nt.links.new(emis.outputs[0], mix.inputs[1])
    nt.links.new(gloss.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m


BODY = mat_principled("body", "#1C1A18", metallic=0.6, rough=0.28, coat=0.6)
BLACK = mat_principled("glass", "#050505", rough=0.12)
BACK = mat_principled("backdrop", "#E9E0D3", rough=0.9)

SW = 0.745                     # screen width
SH = SW * ASPECT               # screen height (iPhone, 780x1688)
BZ = 0.03                      # bezel
PW, PH, PD = SW + 2 * BZ, SH + 2 * BZ, 0.07


def rounded_rect(name, w, h, r, segs=24, uv=False):
    """Flat rounded rectangle in the XZ plane, facing -Y; UVs span the rectangle."""
    pts = []
    for cx, cz, a0 in [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]:
        for i in range(segs + 1):
            a = math.radians(a0 + 90 * i / segs)
            pts.append((cx + r * math.cos(a), 0, cz + r * math.sin(a)))
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new(p) for p in reversed(pts)])
    if uv:
        lay = bm.loops.layers.uv.new()
        for loop in face.loops:
            x, _, z = loop.vert.co
            loop[lay].uv = (x / w + 0.5, z / h + 0.5)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


# phone body
body = rounded_rect("phone", PW, PH, 0.125)
sol = body.modifiers.new("solid", "SOLIDIFY"); sol.thickness = PD; sol.offset = 0
bev = body.modifiers.new("bevel", "BEVEL"); bev.width = 0.02; bev.segments = 6
bev.limit_method = "ANGLE"; bev.angle_limit = math.radians(50)
body.data.materials.append(BODY)
for p in body.data.polygons: p.use_smooth = True

# black glass border, then the screen with rounded corners, then the camera island
glass = rounded_rect("glass", PW - 0.012, PH - 0.012, 0.118)
glass.location = (0, -PD / 2 - 0.0015, 0); glass.data.materials.append(BLACK); glass.parent = body
scr = rounded_rect("screen", SW, SH, 0.1, uv=True)
scr.location = (0, -PD / 2 - 0.0025, 0); scr.data.materials.append(mat_screen()); scr.parent = body
isl_w, isl_h = SW * 250 / 780, SW * 74 / 780
isl = rounded_rect("island", isl_w, isl_h, isl_h / 2)
isl.location = (0, -PD / 2 - 0.0035, SH / 2 - SW * 22 / 780 - isl_h / 2)
isl.data.materials.append(BLACK); isl.parent = body

# gentle sway, one full period over the clip, so frame N+1 == frame 1
BASE_ROT = (2.0, 0.0, -11.0)
for f in range(1, N + 2):
    ph = 2 * math.pi * (f - 1) / N
    body.rotation_euler = (math.radians(BASE_ROT[0] + 1.6 * math.sin(ph + 1.1)), 0, math.radians(BASE_ROT[2] + 5.0 * math.sin(ph)))
    body.location = (0, 0, 0.025 * math.sin(ph + 0.6))
    body.keyframe_insert("rotation_euler", frame=f)
    body.keyframe_insert("location", frame=f)

# backdrop
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 1.0, 0), rotation=(math.radians(90), 0, 0))
bpy.context.object.data.materials.append(BACK)


def area(name, loc, target, size, energy, color="#FFFFFF"):
    bpy.ops.object.light_add(type="AREA", location=loc)
    lt = bpy.context.object; lt.name = name
    lt.data.size = size; lt.data.energy = energy; lt.data.color = srgb(color)[:3]
    lt.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


area("key", (-4.0, -4.0, 3.0), (0, 0, 0), 3.0, 380)
area("fill", (4.5, -4.0, 0.8), (0, 0, 0), 6.0, 170)
area("rim", (1.5, 2.5, 3.5), (0, 0, 0), 2.0, 200, "#FFF4E4")

world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = srgb("#F4F0EA")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.12

bpy.ops.object.camera_add(location=(0.0, -6.3, 0.2))
cam = bpy.context.object; cam.data.lens = 85
cam.rotation_euler = (Vector((0, 0, 0.0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

# render
if ENGINE == "CYCLES":
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device = "CPU"
    for t in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = t; prefs.get_devices()
            if any(d.type == t for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == t
                device = "GPU"; break
        except Exception:
            pass
    scene.cycles.device = device
    scene.cycles.samples = int(opt.get("samples", 96))
    scene.cycles.use_denoising = True
    scene.cycles.seed = 7  # fixed noise pattern: no frame-to-frame shimmer on the still backdrop
else:
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    ee = scene.eevee
    ee.taa_render_samples = int(opt.get("samples", 32))
    for attr, val in (("use_raytracing", opt.get("raytrace") == "1"), ("use_shadows", True), ("shadow_ray_count", 1), ("shadow_step_count", 6)):
        if hasattr(ee, attr): setattr(ee, attr, val)
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.render.resolution_x, scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 15
os.makedirs(OUT, exist_ok=True)
print("ENGINE", scene.render.engine, "frames", N)
if STILL is not None:
    scene.frame_set(STILL)
    scene.render.filepath = os.path.join(OUT, f"still_{STILL:04d}.png")
    bpy.ops.render.render(write_still=True)
else:
    if "range" in opt:
        scene.frame_start, scene.frame_end = map(int, opt["range"].split(":"))
    scene.render.filepath = os.path.join(OUT, "r####")
    bpy.ops.render.render(animation=True)
print("DONE", OUT)
