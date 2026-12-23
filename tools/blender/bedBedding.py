"""침대 위 이불·담요·베개 (리소스 handheld/bed-bedding, docs/content/home/bed.md "이불과 베개").
만들기: npm run assets:build -- handheld/bed-bedding
직접:   blender --background --factory-startup --python-exit-code 1 --python tools/blender/bedBedding.py -- --out <path.glb> [--preview <dir>] [--save-blend]
        (맞춰 볼 때: --only pillows|duvet|plaid 까지만, --frames N)

침대(매트리스·나무 받침·뒤 벽·오른쪽 벽)를 부딪히는 물체로 놓고 Blender 천 시뮬레이션으로 차례로 떨어뜨린다:
베개 둘(바람 든 천) → 이불(머리 쪽을 접어 놓은 한 장) → 그 위에 던진 체크 담요. 앞 단계가 굳은 모양이 다음 단계의 부딪힘이 된다.
페이지는 굳은 모양만 읽는다 (실행 중 시뮬레이션 없음).

단위: 미터. 원점·축은 침대 그룹과 같다: 원점은 침대 가운데 바닥, x 오른쪽, y 머리 쪽(뒤 벽), z 위.
침대 치수는 src/content/home/handheld/look/bed.ts의 `BED`와 같아야 한다 (월드 1 = 9cm).
메시 이름: duvet(이불 겉, 줄무늬 그림 uv), lining(접어 넘긴 안감), plaid(체크 담요, uv), pillow_a(앞 베개), pillow_b(벽에 기댄 베개).
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.noise import noise

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def option(name, fallback=None):
    return argv[argv.index(name) + 1] if name in argv else fallback


OUT = os.path.abspath(option("--out", ".assets/build/handheld/bed-bedding.glb"))
PREVIEW = option("--preview")
ONLY = option("--only", "plaid")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

# ---- 침대 치수 (look/bed.ts의 BED, 월드 1 = 9cm) ----
U = 0.09
BED_W, BED_L = 9.4 * U, 21.5 * U
MATTRESS = {"x": (BED_W / 2 - 0.25 * U), "y": (BED_L / 2 - 0.2 * U), "z": (2.6 * U, 5.4 * U), "bevel": 0.5 * U}
RAIL = {"z": (0.6 * U, 2.6 * U), "side": 0.3 * U}
WALL_X = BED_W / 2 + 0.4 * U       # 오른쪽 벽 (침대 오른쪽 가장자리에서 0.4칸)
WALL_Y = BED_L / 2 + 0.1 * U       # 뒤 벽
TOP = MATTRESS["z"][1]

FRAMES = int(option("--frames", "100"))
EDGE = float(option("--edge", "0.02"))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 200
scene.render.fps = 25
rng = random.Random(23)


# ---------------------------------------------------------------- 부딪히는 것
def collider(obj, friction=12, thickness=0.004, damping=0.6):
    obj.modifiers.new("collision", "COLLISION")
    c = obj.collision
    c.thickness_outer = thickness
    c.thickness_inner = 0.03
    c.cloth_friction = friction
    c.damping = damping
    c.use_culling = False
    return obj


def box(name, x, y, z, bevel=0.0, **kw):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    size = [b - a for a, b in (x, y, z)]
    middle = Vector([(a + b) / 2 for a, b in (x, y, z)])
    for v in bm.verts:
        v.co = Vector([v.co[i] * size[i] for i in range(3)]) + middle
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=4, profile=0.5, affect="EDGES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return collider(obj, **kw)


mx, my = MATTRESS["x"], MATTRESS["y"]
bed_parts = [
    box("mattress", (-mx, mx), (-my, my), MATTRESS["z"], MATTRESS["bevel"], friction=35),
    box("rail_l", (-BED_W / 2, -BED_W / 2 + RAIL["side"]), (-BED_L / 2, BED_L / 2), (0.0, RAIL["z"][1])),
    box("rail_r", (BED_W / 2 - RAIL["side"], BED_W / 2), (-BED_L / 2, BED_L / 2), (0.0, RAIL["z"][1])),
    box("rail_foot", (-BED_W / 2, BED_W / 2), (-BED_L / 2, -BED_L / 2 + RAIL["side"]), (0.0, RAIL["z"][1])),
    box("rail_head", (-BED_W / 2, BED_W / 2), (BED_L / 2 - RAIL["side"], BED_L / 2), (0.0, RAIL["z"][1])),
    box("floor", (-3, 3), (-3, 3), (-0.2, 0.0), friction=30),
    box("wall_back", (-3, 3), (WALL_Y, WALL_Y + 0.3), (-0.2, 3), friction=8),
    box("wall_right", (WALL_X, WALL_X + 0.3), (-3, 3), (-0.2, 3), friction=8),
]


# ---------------------------------------------------------------- 천 만들기·풀기
def cloth_on(obj, *, quality=8, mass=0.3, tension=20, compression=20, shear=10, bending=0.5, damping=(6, 6, 4, 0.8), air=1.5, self_collision=True, self_distance=0.006, distance=0.006, hold=None, friction=6):
    modifier = obj.modifiers.new("cloth", "CLOTH")
    s = modifier.settings
    s.quality = quality
    s.mass = mass
    s.air_damping = air
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness = tension, compression, shear, bending
    s.tension_damping, s.compression_damping, s.shear_damping, s.bending_damping = damping
    s.use_dynamic_mesh = True
    c = modifier.collision_settings
    c.collision_quality = 5
    c.distance_min = distance
    c.use_self_collision = self_collision
    c.self_distance_min = self_distance
    c.self_friction = friction
    modifier.point_cache.frame_start, modifier.point_cache.frame_end = 1, 200
    return modifier


def run(objects, frames=FRAMES, settle_from=None):
    """프레임을 돌려 마지막 점 자리를 돌려준다 (개체별)"""
    last = {}
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
        if settle_from and frame == settle_from:
            for o in objects:
                o.modifiers["cloth"].settings.air_damping = 5
        if frame == frames or frame % 40 == 0:
            graph = bpy.context.evaluated_depsgraph_get()
            now = {o.name: [v.co.copy() for v in o.evaluated_get(graph).data.vertices] for o in objects}
            speed = max((a - b).length for o in objects for a, b in zip(now[o.name], last.get(o.name, now[o.name])))
            print(f"FRAME {frame} {', '.join(f'{k} z {min(p.z for p in v):.3f}..{max(p.z for p in v):.3f}' for k, v in now.items())} move {speed * 1000:.1f}mm", flush=True)
            last = now
    return last


def freeze(name, points, faces, friction=40):
    """굳은 천을 안 움직이는 부딪힘 물체로 바꾼다 (다음 천이 위에 얹힌다)"""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], faces)
    mesh.validate()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return collider(obj, friction=friction, thickness=0.006)


def remove(obj):
    mesh = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(mesh)


# ---------------------------------------------------------------- 1. 베개
def pillow(name, size, volume, center, euler, cuts=12):
    """바람 든 천 베개: 모서리가 둥근 납작 상자에 압력을 준 천. `size`는 가로(x)·깊이(y)·높이(z), 자리는 매트리스 위"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    # 둥글게: 단위 정육면체 점을 구 쪽으로 반쯤 밀고, 크기에 맞춘다
    for v in bm.verts:
        p = v.co.copy()
        sphere = p.normalized() * 0.5
        v.co = p.lerp(sphere, 0.55)
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.rotation_euler = euler
    obj.location = center
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.select_set(False)
    m = cloth_on(obj, quality=10, mass=0.25, tension=25, compression=25, shear=15, bending=2.0, self_collision=False, distance=0.008)
    s = m.settings
    s.use_pressure = True
    s.uniform_pressure_force = float(option("--pressure", "2.0"))
    s.use_pressure_volume = True
    s.target_volume = volume
    s.pressure_factor = 1.0
    s.air_damping = 2.5
    return obj


# 자리: 앞 베개는 비스듬히 눕고, 뒤 베개는 오른쪽 벽 모서리 쪽에서 뒤 벽에 기대 세운다 (look/bed.ts `BED.pillows`)
PILLOW_A = {"size": (0.60, 0.38, 0.13), "center": (-0.04, WALL_Y - 0.38, TOP + 0.10), "euler": (math.radians(-6), 0, 0.18)}
PILLOW_B = {"size": (0.48, 0.36, 0.12), "center": (0.10, WALL_Y - 0.20, TOP + 0.24), "euler": (math.radians(-62), 0, -0.2)}
pillows = [
    pillow("pillow_a", PILLOW_A["size"], float(option("--vol-a", "0.020")), PILLOW_A["center"], PILLOW_A["euler"]),
    pillow("pillow_b", PILLOW_B["size"], float(option("--vol-b", "0.0125")), PILLOW_B["center"], PILLOW_B["euler"]),
]
pillow_faces = {o.name: [tuple(p.vertices) for p in o.data.polygons] for o in pillows}
settled = run(pillows, int(option("--pillow-frames", "70")), 40)
frozen_pillows = []
for o in pillows:
    name = o.name
    pts = settled[name]
    remove(o)
    frozen_pillows.append((name, pts, pillow_faces[name]))
for name, pts, faces in frozen_pillows:
    freeze("frozen_" + name, pts, faces)
results = {name: (pts, faces) for name, pts, faces in frozen_pillows}
print("PILLOWS_DONE", flush=True)


# ---------------------------------------------------------------- 천 한 장 (이불·담요)
def sheet(name, width, length, fold=None, start_z=0.0, hang=0.0):
    """직사각 천 한 장을 격자로 짓는다. 앞쪽(발치) 가장자리가 y 0, 길이 `length`. `fold=(줄 y, 왼쪽 길이, 오른쪽 길이)`면 그 줄에서 머리 쪽을 뒤로 접어 놓은 채 시작한다.
    돌려주는 것: 점 목록(시작 자리), 면, 점마다 펼친 자리(uv·쉬는 길이), 접힌 쪽 점 번호"""
    nx = max(2, round(width / EDGE))
    points, flat, folded = [], [], set()
    rows = []
    if fold:
        fy, depth_l, depth_r = fold
        base_rows = max(2, round(fy / EDGE))
        rows = [fy * i / base_rows for i in range(base_rows + 1)]
        fold_rows = max(2, round(max(depth_l, depth_r) / EDGE))
    else:
        base_rows = max(2, round(length / EDGE))
        rows = [length * i / base_rows for i in range(base_rows + 1)]
        fold_rows = 0
    index = {}
    for i in range(nx + 1):
        s_ = -width / 2 + width * i / nx
        k = i / nx
        column = list(rows)
        if fold:
            depth = depth_l + (depth_r - depth_l) * k
            column += [fy + depth * j / fold_rows for j in range(1, fold_rows + 1)]
        for j, t in enumerate(column):
            is_fold = bool(fold) and t > fold[0] + 1e-9
            if is_fold:
                y = 2 * fold[0] - t
                z = start_z + 0.012 + (t - fold[0]) * 0.0
            else:
                y, z = t, start_z
            index[(i, j)] = len(points)
            points.append(Vector((s_, y, z)))
            flat.append(Vector((s_, t, 0.0)))
            if is_fold:
                folded.add(len(points) - 1)
    faces = []
    count = len(column)
    for i in range(nx):
        for j in range(count - 1):
            a, b, c, d = index[(i, j)], index[(i + 1, j)], index[(i + 1, j + 1)], index[(i, j + 1)]
            faces += [(a, b, c), (a, c, d)]
    return points, faces, flat, folded


def sheet_object(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], faces)
    mesh.validate()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


def drop(name, points, faces, flat, *, squeeze=(1.0, 1.0), around=(0.0, 0.0), frames=FRAMES, params=None):
    """천을 떨어뜨려 굳은 점 자리를 얻는다. `squeeze`: 처음 모양을 이 배로 오므려 시작하고 쉬는 길이는 `points` 그대로 둔다
    (떨어지는 동안 천이 제 크기로 늘어 남는 천이 주름·접힘으로 쌓인다)"""
    start = [Vector((around[0] + (p.x - around[0]) * squeeze[0], around[1] + (p.y - around[1]) * squeeze[1], p.z)) for p in points]
    obj = sheet_object(name, start, faces)
    if squeeze != (1.0, 1.0):
        obj.shape_key_add(name="start")
        rest = obj.shape_key_add(name="rest")
        for frame, value in ((1, 0.0), (12, 0.0), (int(frames * 0.5), 1.0)):
            rest.value = value
            rest.keyframe_insert("value", frame=frame)
        for k, p in enumerate(points):
            rest.data[k].co = p
    modifier = cloth_on(obj, **(params or {}))
    last = run([obj], frames, int(frames * 0.6))
    out = last[obj.name]
    remove(obj)
    return out


def tidy(points, faces):
    """시뮬레이션의 잔 떨림을 한 번 고른다 (이웃 평균을 조금 섞는다)"""
    near = [[] for _ in points]
    for f in faces:
        for a in f:
            for b in f:
                if a != b:
                    near[a].append(b)
    return [p.lerp(sum((points[n] for n in set(ns)), Vector()) / max(1, len(set(ns))), 0.35) if ns else p for p, ns in zip(points, near)]


if ONLY == "pillows":
    sheets = {}
else:
    # ---- 2. 이불: 매트리스 위, 머리 쪽을 비스듬히 접어 놓고 떨어뜨린다 ----
    width, fold_y = 1.26, 1.74
    pts, faces, flat, folded = sheet("duvet", width, 0.0, fold=(fold_y, 0.20, 0.10), start_z=TOP + 0.12)
    FOOT, CENTER_X = -1.08, -0.12
    for k, p in enumerate(pts):
        p.y += FOOT           # 발치 끝이 침대 발치 레일 밖으로 처지도록
        p.x += CENTER_X       # 창 쪽(왼쪽)이 더 길게 늘어진다
        p.z += noise(Vector((p.x * 3.3, p.y * 3.3, 3.0))) * 0.05 + noise(Vector((p.x * 9, p.y * 9, 7.0))) * 0.018
    for p in flat:
        p.y += FOOT
    duvet_pts = drop("duvet", pts, faces, flat, squeeze=(0.94, 0.88), around=(CENTER_X, FOOT + fold_y / 2), frames=170,
                     params={"quality": 8, "bending": 0.12, "tension": 14, "compression": 3, "mass": 0.5, "damping": (8, 8, 5, 0.8)})
    duvet_pts = tidy(duvet_pts, faces)
    results["duvet"] = (duvet_pts, faces, flat, folded)
    print("DUVET_DONE", flush=True)

if ONLY == "plaid":
    freeze("frozen_duvet", results["duvet"][0], results["duvet"][1])
    pw, pl = 1.26, 0.92
    pts, faces, flat, _ = sheet("plaid", pw, pl, start_z=TOP + 0.50)
    for p in pts:
        p.y += -0.88
        p.x += -0.12
        p.z += noise(Vector((p.x * 3.0, p.y * 3.0, 5.0))) * 0.03
    plaid_pts = drop("plaid", pts, faces, flat, squeeze=(0.95, 0.94), around=(-0.12, -0.88 + pl / 2), frames=120, params={"quality": 8, "bending": 0.25, "tension": 18, "compression": 3, "mass": 0.5, "damping": (8, 8, 5, 0.8)})
    plaid_pts = tidy(plaid_pts, faces)
    results["plaid"] = (plaid_pts, faces, flat, set())
    print("PLAID_DONE", flush=True)


# ---------------------------------------------------------------- 굳히기·내보내기
def build_object(name, points, faces, uv=None, tile=0.72, smooth=True, keep=None):
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in points]
    layer = bm.loops.layers.uv.new("UVMap") if uv else None
    for f in faces:
        if keep and not keep(f):
            continue
        face = bm.faces.new([verts[i] for i in f])
        face.smooth = smooth
        if layer:
            for loop in face.loops:
                u = uv[loop.vert.index]
                loop[layer].uv = (u.x / tile, u.y / tile)
    bm.verts.ensure_lookup_table()
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    return obj


outputs = []
for name, (pts, faces, *_rest) in results.items():
    if name.startswith("pillow"):
        outputs.append(build_object(name, pts, faces))
if "duvet" in results:
    pts, faces, flat, folded = results["duvet"]
    outputs.append(build_object("duvet", pts, faces, uv=flat, tile=0.72, keep=lambda f: not all(i in folded for i in f)))
    outputs.append(build_object("lining", pts, faces, keep=lambda f: all(i in folded for i in f)))
if "plaid" in results:
    pts, faces, flat, _ = results["plaid"]
    outputs.append(build_object("plaid", pts, faces, uv=flat, tile=0.45))

# ---- 검사 ----
def penetration(points, colliders):
    deepest = 0.0
    for obj in colliders:
        inverse = obj.matrix_world.inverted()
        for p in points:
            hit, where, normal, _ = obj.closest_point_on_mesh(inverse @ p)
            if hit:
                deepest = max(deepest, -(inverse @ p - where).dot(normal))
    return deepest


info = {"tris": {o.name: len(o.data.polygons) for o in outputs}}
for o in outputs:
    pts = [v.co for v in o.data.vertices]
    info.setdefault("bounds", {})[o.name] = [[round(f(p[i] for p in pts), 3) for i in range(3)] for f in (min, max)]
    info.setdefault("insideBedMm", {})[o.name] = round(penetration(pts, [x for x in bed_parts if x.name.startswith(("mattress", "rail"))]) * 1000, 2)
print("BEDDING_INFO " + json.dumps(info), flush=True)

for obj in outputs:
    scene.collection.objects.link(obj)
for obj in scene.objects:
    obj.select_set(obj in outputs)
bpy.context.view_layer.objects.active = outputs[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                          export_animations=False, export_materials="NONE", export_morph=False)


# ---- 눈으로 보기 (개발용) ----
def render_views(prefix, views=("main", "top", "head", "side")):
    colors = {"duvet": (0.7, 0.72, 0.8, 1), "lining": (0.95, 0.9, 0.8, 1), "plaid": (0.55, 0.25, 0.2, 1), "pillow_a": (0.85, 0.83, 0.8, 1), "pillow_b": (0.65, 0.35, 0.18, 1)}
    for obj in scene.objects:
        obj.color = colors.get(obj.name, (0.45, 0.4, 0.35, 1))
        if obj.name in ("floor", "wall_back", "wall_right"):
            obj.color = (0.3, 0.28, 0.25, 1)
        if obj.name.startswith("frozen_"):
            obj.hide_render = True
    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light, shading.color_type, shading.cavity_type = "STUDIO", "OBJECT", "BOTH"
    shading.show_cavity = shading.show_shadows = True
    scene.render.resolution_x = scene.render.resolution_y = 800
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    cam.data.lens = 40
    scene.collection.objects.link(cam)
    scene.camera = cam
    eyes = {"main": (-1.5, -2.2, 1.7), "top": (0, -0.1, 2.6), "head": (-0.5, -0.4, 1.3), "side": (-2.3, 0.1, 0.9)}
    targets = {"main": (0, 0.1, 0.4), "top": (0, 0, 0.3), "head": (0.0, 0.7, 0.5), "side": (0, 0.1, 0.4)}
    for view in views:
        cam.location = Vector(eyes[view])
        cam.rotation_euler = (Vector(targets[view]) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f"{prefix}_{view}.png")
        bpy.ops.render.render(write_still=True)


if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    render_views("baked")
if "--save-blend" in argv:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(OUT)[0] + ".blend")
