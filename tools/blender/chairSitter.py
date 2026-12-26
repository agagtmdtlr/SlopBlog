"""의자에 앉을 점토 캐릭터의 기본 몸 (리소스 handheld/chair-sitter, docs/content/home/chairSitter.md).
만들기: npm run assets:build -- handheld/chair-sitter
직접:   blender --background --factory-startup --python-exit-code 1 --python tools/blender/chairSitter.py -- --out <path.glb> [--preview <dir>] [--fast]

맨몸의 기본 몸을 서 있는 기본 자세(리깅의 쉬는 자세)로 빚는다. 옷은 별도 메시로 나중에 입힌다 (2026-12-26 사용자: 맨몸으로 기본 모델부터).
비율은 사용자가 보낸 기본 몸 그림(앞모습)을 재어 적었다: 키를 100%로 두고 머리 끝에서 턱까지 19.5%, 목 가는 원통, 어깨 폭 좁고 둥글게 처짐,
몸통은 허리 없이 거의 일정한 너비 ±10.5%에 배만 살짝, 가랑이 61.5%, 다리는 굵기가 거의 같은 원통, 손 길이 약 14%의 큰 손, 넓고 납작한 발.
(눈·코·입·귀 모양은 참고 그림과 다르게: 작은 단추코, 처진 눈꺼풀, 작은 앞니, 낮고 작은 귀.)

둥근 덩어리(양 끝 굵기가 다른 캡슐)를 겹쳐 놓고 고해상도 복셀 리메시로 한 덩이 점토로 합친 뒤, 부드럽게 하고 손으로 누른 듯한 요철을 주고,
사이트용으로 줄여 낸다 (`--fast`는 모양만 볼 때 성기게).
머리는 목 자리에 원점을 둔 `sitter_head` 노드라 고개를 돌릴 수 있고, 눈·이·입속은 그 자식이다.

단위: 미터. Blender z 위, 앞이 +y. 키 1.78m. 원점은 두 발 가운데 바닥.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def option(name, fallback=None):
    return argv[argv.index(name) + 1] if name in argv else fallback


OUT = os.path.abspath(option("--out", ".assets/build/handheld/chair-sitter.glb"))
PREVIEW = option("--preview")
FAST = "--fast" in argv
os.makedirs(os.path.dirname(OUT), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
V = Vector

HEIGHT = 1.78


def zp(pct):
    """키 위에서 pct% 지점의 높이 (m)"""
    return (100 - pct) * HEIGHT / 100


# ---- 서 있는 기본 자세의 관절 (오른쪽 반, 왼쪽은 거울). 참고 그림을 잰 값 ----
HIP = V((0.12, 0.0, 0.74))
KNEE = V((0.122, 0.02, zp(78)))
ANKLE = V((0.118, -0.005, zp(94)))
HEEL = V((0.118, -0.07, 0.055))
BALL = V((0.135, 0.165, 0.045))
SHOULDER = V((0.255, 0.0, zp(36)))
ELBOW = V((0.34, 0.0, zp(47)))
WRIST = V((0.362, 0.025, zp(58)))
NECK = V((0, 0.0, zp(26)))                 # 고개 돌림 축 (머리 노드 원점)

COLORS = {
    "sitter_skin": (0.74, 0.52, 0.49, 1),
    "sitter_eye": (0.95, 0.93, 0.88, 1),
    "sitter_pupil": (0.02, 0.02, 0.02, 1),
    "sitter_teeth": (0.93, 0.90, 0.80, 1),
    "sitter_mouth": (0.22, 0.05, 0.06, 1),
}
MATERIALS = {}
for name, color in COLORS.items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.55 if name == "sitter_skin" else 0.25
    if "Subsurface Weight" in bsdf.inputs and name == "sitter_skin":
        bsdf.inputs["Subsurface Weight"].default_value = 0.08
    MATERIALS[name] = mat


def mirrored(p):
    return V((-p.x, p.y, p.z))


def capsule(bm, p0, p1, r0, r1, squash=(1.0, 1.0), rings=16, segments=24):
    """양 끝 굵기가 다른 캡슐. squash는 굵기의 (옆[월드 x], 앞[축과 옆에 수직]) 비율"""
    p0, p1 = V(p0), V(p1)
    axis = p1 - p0
    a = axis.normalized() if axis.length > 1e-6 else V((0, 0, 1))
    side = V((1, 0, 0)) if abs(a.x) < 0.9 else V((0, 1, 0))
    u = (side - a * side.dot(a)).normalized()
    v = a.cross(u).normalized()
    geom = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    for vert in geom["verts"]:
        d = vert.co.copy()
        base, r = (p1, r1) if d.z > 1e-6 else (p0, r0)
        vert.co = base + (u * d.x * squash[0] + v * d.y * squash[1] + a * d.z) * r


def ball(bm, c, r, squash=(1, 1, 1)):
    geom = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
    for vert in geom["verts"]:
        vert.co = V((c.x + vert.co.x * r * squash[0], c.y + vert.co.y * r * squash[1], c.z + vert.co.z * r * squash[2]))


def new_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


def displace(obj, scale, strength, seed):
    tex = bpy.data.textures.new(f"lumps{seed}", "CLOUDS")
    tex.noise_scale = scale
    tex.noise_depth = 2
    mod = obj.modifiers.new("lumps", "DISPLACE")
    mod.texture, mod.strength, mod.mid_level = tex, strength, 0.5
    bpy.ops.object.modifier_apply(modifier=mod.name)


def clay(obj, voxel, target_tris, smooth=3, seed=0):
    """겹친 덩어리를 한 덩이 점토로: 고해상도 복셀 리메시로 합치고 부드럽게 한 뒤, 손으로 누른 요철(큰 눌림 + 잔 손자국)을 주고, 사이트용으로 줄인다"""
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    obj.data.remesh_voxel_size = voxel * (2.5 if FAST else 1.0)
    bpy.ops.object.voxel_remesh()
    mod = obj.modifiers.new("smooth", "SMOOTH")
    mod.factor, mod.iterations = 0.6, smooth * (1 if FAST else 2)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    displace(obj, 0.09, 0.0035, seed)        # 손으로 누른 완만한 눌림
    displace(obj, 0.035, 0.0016, seed + 25)  # 엄지로 누른 자국
    displace(obj, 0.014, 0.0009, seed + 50)  # 손가락 자국 같은 잔 요철
    now = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if now > target_tris:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = target_tris / now
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def assign(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(MATERIALS[material])


# ---------------------------------------------------------------- 몸 (살): 목 아래 전부
bm = bmesh.new()
# 몸통: 허리 없는 통나무, 너비 거의 일정(±10.5%), 배만 살짝
capsule(bm, V((0, 0, 0.74)), V((0, 0, 0.80)), 0.175, 0.17, (1.18, 0.74))                    # 엉덩이 (가랑이 위)
ball(bm, V((-0.07, -0.045, 0.79)), 0.105, (1, 0.8, 1.0))                                       # 엉덩이 살
ball(bm, V((0.07, -0.045, 0.79)), 0.105, (1, 0.8, 1.0))
capsule(bm, V((0, 0, 0.80)), V((0, 0, 1.12)), 0.168, 0.168, (1.12, 0.72))                   # 몸통
ball(bm, V((0, 0.05, 0.93)), 0.13, (1.1, 0.55, 1.25))                                      # 살짝 나온 배
capsule(bm, V((0, 0, 1.12)), V((0, 0.0, 1.26)), 0.168, 0.14, (1.12, 0.72))                  # 가슴 위
for sign in (1, -1):
    f = (lambda p: p) if sign == 1 else mirrored
    capsule(bm, V((0, 0.0, 1.295)), f(V((0.2, 0.0, 1.195))), 0.046, 0.07)                      # 목에서 어깨로 처진 선
    ball(bm, f(V((0.205, 0.0, 1.17))), 0.066, (1.0, 0.95, 1.0))                              # 둥근 어깨
capsule(bm, V((0, 0.005, 1.29)), V((0, 0.01, 1.44)), 0.052, 0.048)                           # 가는 목
for sign in (1, -1):
    f = (lambda p: p) if sign == 1 else mirrored
    capsule(bm, f(SHOULDER + V((0.01, 0, 0.0))), f(ELBOW), 0.066, 0.056)                                          # 윗팔
    ball(bm, f(ELBOW), 0.058)                                                                # 팔꿈치
    capsule(bm, f(ELBOW), f(WRIST), 0.057, 0.04)                                             # 아래팔
    capsule(bm, f(HIP), f(KNEE), 0.085, 0.07, (1, 1.04))                                     # 허벅지
    capsule(bm, f(KNEE), f(ANKLE + V((0, 0, 0.02))), 0.07, 0.056)                            # 정강이 (굵기 거의 같은 원통)
    ball(bm, f(V((KNEE.x, KNEE.y - 0.025, zp(84))) ), 0.06, (0.92, 1.0, 1.5))                # 종아리 살짝
    # 큰 손 (길이 약 14% = 25cm): 두툼한 손바닥, 힘 뺀 채 앞으로 말린 굵은 손가락
    palm_end = WRIST + V((0.008, 0.016, -0.115))
    capsule(bm, f(WRIST), f(palm_end), 0.05, 0.072, (1.3, 0.78))
    ball(bm, f(WRIST + V((0.0, 0.0, -0.075))), 0.06, (1.15, 0.8, 1.0))                       # 손바닥 도톰한 살
    for k, dx in enumerate((-0.046, -0.016, 0.016, 0.046)):
        length = (0.1, 0.122, 0.116, 0.092)[k]
        base = palm_end + V((dx * 0.95, 0.004, 0.0))
        j1 = base + V((dx * 0.1, 0.012, -length * 0.5))
        j2 = j1 + V((dx * 0.1, 0.04, -length * 0.3))
        j3 = j2 + V((-0.004, 0.032, length * 0.1))                                              # 끝은 안쪽으로 말려 올라온다
        capsule(bm, f(base), f(j1), 0.0245, 0.0225)
        ball(bm, f(j1), 0.0225)
        capsule(bm, f(j1), f(j2), 0.0225, 0.0195)
        ball(bm, f(j2), 0.0195)
        capsule(bm, f(j2), f(j3), 0.0195, 0.0165)
    t0 = WRIST + V((-0.045, 0.03, -0.055))
    t1 = t0 + V((-0.01, 0.055, -0.045))
    t2 = t1 + V((-0.004, 0.035, -0.02))
    capsule(bm, f(t0), f(t1), 0.03, 0.024)
    ball(bm, f(t1), 0.024)
    capsule(bm, f(t1), f(t2), 0.024, 0.019)
    # 발: 넓고 길고 납작, 또렷한 발가락 다섯 (살짝 바깥을 향한다)
    capsule(bm, f(ANKLE), f(HEEL), 0.058, 0.054, (1.0, 0.9))
    capsule(bm, f(HEEL + V((0, 0.01, 0.0))), f(BALL), 0.054, 0.066, (1.25, 0.6))
    ball(bm, f(BALL), 0.066, (1.25, 0.95, 0.66))
    for k, dx in enumerate((-0.05, -0.026, -0.002, 0.021, 0.043)):
        toe = (0.085, 0.078, 0.07, 0.062, 0.054)[k]
        a = BALL + V((dx, 0.04, -0.004))
        capsule(bm, f(a), f(a + V((dx * 0.12, toe, -0.006))), 0.0225, 0.0195)
        ball(bm, f(a + V((dx * 0.12, toe, -0.006))), 0.0195, (1, 1, 0.85))
body = new_object("sitter_skin", bm)
clay(body, 0.0035, 36000, seed=5)
assign(body, "sitter_skin")

# ---------------------------------------------------------------- 머리: 위가 좁고 뺨·턱이 넓은 긴 민머리, 작은 단추코, 처진 눈꺼풀 (월레스와 다른 얼굴)
hc = lambda x, y, z: V((x, y, z)) - NECK   # 월드 좌표 → 머리 안 좌표
bm = bmesh.new()
ball(bm, hc(0, 0.012, 1.652), 0.118, (1.0, 1.05, 1.27))             # 머리 윗부분
ball(bm, hc(0, 0.025, 1.53), 0.148, (1.0, 0.92, 0.8))              # 뺨 (가장 넓다)
ball(bm, hc(0, 0.045, 1.462), 0.09, (1.0, 0.85, 0.8))              # 턱
for sign in (1, -1):
    ball(bm, hc(sign * 0.158, -0.005, 1.6), 0.05, (0.42, 0.8, 1.1))  # 귀: 작고 낮게 (참고 그림보다 작다)
head = new_object("sitter_head", bm)
clay(head, 0.003, 12000, smooth=4, seed=6)
assign(head, "sitter_skin")
head.location = NECK  # 머리 모양은 이미 목 기준 좌표다

# 얼굴 부품은 머리 표면에서 앞으로 쏜 광선으로 자리를 잡는다 (표면에 붙게)
bvh = BVHTree.FromObject(head, bpy.context.evaluated_depsgraph_get())


def surface(x, z, fallback=0.13):
    """머리 안 좌표 (x, z)에서 앞(+y)에서 쏜 광선이 닿는 표면의 y"""
    hit = bvh.ray_cast(V((x, 1.0, z)), V((0, -1, 0)))
    return hit[0].y if hit[0] is not None else fallback


def face_ball(name, material, c, r, squash=(1, 1, 1)):
    bm_ = bmesh.new()
    ball(bm_, c, r, squash)
    obj = new_object(name, bm_)
    for p in obj.data.polygons:
        p.use_smooth = True
    assign(obj, material)
    obj.parent = head
    return obj


def face_blob(name, material, x, z, r, sink, squash=(1, 1, 1)):
    """얼굴 표면 (x, z)에 반쯤 박힌 덩어리"""
    return face_ball(name, material, V((x, surface(x, z) - r * sink, z)), r, squash)


# 눈꺼풀·코·볼살은 머리와 한 덩이로 보이게 머리 메시에 더한 뒤 다시 매끈하게 하지 않고 따로 둔다 (같은 살 재질)
eye_z = 1.628 - NECK.z
nose_z = 1.555 - NECK.z
mouth_z = 1.488 - NECK.z
for sign, tag in ((1, "r"), (-1, "l")):
    ex = sign * 0.046
    eye = face_blob(f"sitter_eye_{tag}", "sitter_eye", ex, eye_z, 0.03, 0.45, (1, 0.9, 1))
    pupil_y = eye.data.vertices[0].co.y
    face_ball(f"sitter_pupil_{tag}", "sitter_pupil", V((ex, surface(ex, eye_z) + 0.007, eye_z - 0.003)), 0.012, (1, 0.6, 1))
    face_blob(f"sitter_lid_{tag}", "sitter_skin", ex, eye_z + 0.024, 0.031, 0.45, (1.25, 0.6, 0.55))
face_blob("sitter_nose", "sitter_skin", 0.0, nose_z, 0.034, 0.35, (1.0, 0.95, 1.0))
face_blob("sitter_mouth", "sitter_mouth", 0.0, mouth_z, 0.05, 0.8, (1.0, 0.3, 0.28))
for sx in (-0.0085, 0.0085):
    face_blob("sitter_teeth", "sitter_teeth", sx, mouth_z + 0.004, 0.0125, 0.55, (0.85, 0.45, 1.3))

tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (body, head)}
zs=[(o.matrix_world @ v.co).z for o in (body, head) for v in o.data.vertices]
print("ZRANGE", min(zs), max(zs))
print("TRIS", tris, "total", sum(tris.values()), flush=True)


# ---------------------------------------------------------------- 보기와 내보내기
def render_views():
    """참고 그림(앞·비스듬한 앞·뒤)과 같은 각도·크기로 점토 재질과 조명을 넣어 찍는다"""
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24 if FAST else 64
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 448, 756
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.color_mode = "RGBA"
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.93, 0.93, 0.93, 1)
    bg.inputs[1].default_value = 0.05
    for name, loc, energy, size in (("key", (3, 4, 4.5), 230, 2.5), ("fill", (-4, 3, 2), 35, 4), ("rim", (0, -4, 3), 90, 3)):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "AREA"))
        light.data.energy, light.data.size = energy, size
        light.location = loc
        light.rotation_euler = (V((0, 0, 0.9)) - V(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(light)
    floor_mesh = bmesh.new()
    bmesh.ops.create_grid(floor_mesh, x_segments=1, y_segments=1, size=6)
    floor = new_object("floor", floor_mesh)
    fm = bpy.data.materials.new("floor")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.9, 0.9, 0.9, 1)
    floor.data.materials.append(fm)
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.ortho_scale = HEIGHT * 756 / 680
    scene.collection.objects.link(cam)
    scene.camera = cam
    center_z = HEIGHT / 2 - 0.009
    for view, azimuth in (("front", 0), ("front34", 32), ("back", 180)):
        a = math.radians(azimuth)
        direction = V((math.sin(a), math.cos(a), 0))
        cam.location = V((0, 0, center_z)) + direction * 8
        cam.rotation_euler = (V((0, 0, center_z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f"body_{view}.png")
        bpy.ops.render.render(write_still=True)
    for name in ("camera", "floor", "key", "fill", "rim"):
        bpy.data.objects.remove(bpy.data.objects[name])


if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    render_views()

bpy.ops.object.select_all(action="DESELECT")
for obj in scene.objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_yup=True, export_materials="EXPORT")
print("OUT", OUT, os.path.getsize(OUT), "bytes", flush=True)
