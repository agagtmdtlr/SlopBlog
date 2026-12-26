"""의자에 앉을 부품 분리형 로봇 (리소스 handheld/chair-robot, docs/content/home/chairRobot.md).
만들기: npm run assets:build -- handheld/chair-robot
직접:   blender --background --factory-startup --python-exit-code 1 --python tools/blender/chairRobot.py -- --out <path.glb> [--preview <dir>] [--samples 48]

사용자 그림(2026-12-26, 분해도)을 따른다: 크림색 CRT 모니터 머리, 가슴(렌즈 하나)·원통 허리 관절·골반, 볼 어깨와 윗팔·원통 팔꿈치·아래팔·손,
볼 고관절과 허벅지·원통 무릎·정강이·볼 발목·두꺼운 신발 발. 겉판은 곡면 한 덩이(단면 로프트)로 만든다 (사용자: 각진 덧댐이 어색하다, 곡면으로 형태를). 디테일은 (사용자: 각 부품의 디테일을 살리자): 겉판 분할선, 환기 홈, 관절 고리, 손가락 마디, 신발 밑창 홈.
기본 카메라가 뒤를 보므로 뒤통수·등·어깨를 더 챙긴다. 홈은 그림 없이 얇은 짙은 띠로 내고, 관절마다 같은 재질 부품을 합쳐 그리기 횟수를 줄인다.
부품마다 따로 메시이고 관절마다 빈 노드(`robot_<관절>`)에 부모로 달린다 (스킨 변형 없음). 페이지는 관절 노드를 돌려 자세를 만든다.
기본 자세는 서 있는 A포즈다 (팔을 살짝 벌림).

단위: 미터. Blender z 위, 앞이 +y. 원점은 두 발 사이 바닥 가운데. 키 약 1.75m.
다리 길이(고관절 → 무릎 0.41, 무릎 → 발목 0.425, 발목 높이 0.105)는 의자 좌판 윗면(0.4725)에 앉으면 허벅지가 수평이고 발이 바닥에 닿게 맞췄다
(look/chair.ts의 `CHAIR.seat.top`과 같아야 한다).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def option(name, fallback=None):
    return argv[argv.index(name) + 1] if name in argv else fallback


OUT = os.path.abspath(option("--out", ".assets/build/handheld/chair-robot.glb"))
PREVIEW = option("--preview")
SAMPLES = int(option("--samples", "48"))
os.makedirs(os.path.dirname(OUT), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
V = Vector

# ---- 치수 (m) ----
SEAT_TOP = 0.4725
THIGH, SHIN, ANKLE_Z = 0.41, 0.425, 0.105
HIP_Z = ANKLE_Z + SHIN + THIGH        # 0.94
HIP_X = 0.095
WAIST_Z = HIP_Z + 0.08
CHEST_J = WAIST_Z + 0.05
NECK_Z = CHEST_J + 0.29
SHOULDER = V((0.255, 0.0, CHEST_J + 0.2))
UPPER, FORE = 0.28, 0.27
# 머리는 상자 치수를 아래 값으로 적고 턱 높이를 기준으로 줄인다 (2026-12-26 사용자 요청: 사람 비율. 머리 높이가 키의 약 1/7.5)
HEAD_SCALE, CHIN_Z = 0.76, 0.045
# 책상(75cm)에 팔을 올리려고 좌판을 올린 높이 (모델 단위). look/chair.ts의 `CHAIR.lift` × 0.09 × 의자 배율 ÷ 의자 배율
LIFT = 0.144

COLORS = {
    "robot_cream": ((0.80, 0.76, 0.66, 1), 0.55),
    "robot_taupe": ((0.42, 0.38, 0.33, 1), 0.6),
    "robot_dark": ((0.2, 0.2, 0.21, 1), 0.5),
    "robot_screen": ((0.42, 0.5, 0.48, 1), 0.2),
    "robot_lens": ((0.12, 0.13, 0.14, 1), 0.15),
}
MATS = {}
for name, (color, rough) in COLORS.items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    MATS[name] = mat


def joint(name, parent, world, rot=(0, 0, 0)):
    """관절 빈 노드. world는 서 있는 자세의 월드 위치, 위치는 부모 기준으로 저장한다"""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "SPHERE"
    obj.empty_display_size = 0.02
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = V(world) - (JOINT_WORLD[parent.name] if parent else V((0, 0, 0)))
    obj.rotation_euler = rot
    JOINT_WORLD[name] = V(world)
    return obj


JOINT_WORLD = {}


def finish(name, joint_obj, bm, material, sharp=48):
    """bmesh를 부품 메시로 만든다: 부드러운 노멀, sharp도보다 꺾인 곳만 날을 세운다"""
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.set_sharp_from_angle(angle=math.radians(sharp))
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = joint_obj
    mesh.materials.append(MATS[material])
    return obj


def skin(name, joint_obj, rings, material, caps=(True, True), closed=False, sharp=48):
    """점 고리들을 차례로 이어 곡면 한 덩이를 만든다 (로프트)"""
    bm = bmesh.new()
    rows = [[bm.verts.new(q) for q in ring] for ring in rings]
    n = len(rows[0])
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for low, high in pairs:
        for i in range(n):
            bm.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]))
    if not closed:
        if caps[0]:
            bm.faces.new(rows[0])
        if caps[1]:
            bm.faces.new(rows[-1])
    return finish(name, joint_obj, bm, material, sharp)


def squircle(theta, a, b, n):
    """초타원 둘레의 점 (n=2 타원, 클수록 네모에 가깝다)"""
    c, s = math.cos(theta), math.sin(theta)
    return math.copysign(abs(c) ** (2 / n), c) * a, math.copysign(abs(s) ** (2 / n), s) * b


def spline(table, u):
    """[(u, 값...)] 표를 부드럽게 잇는다 (Catmull-Rom)"""
    k = 0
    while k < len(table) - 2 and u > table[k + 1][0]:
        k += 1
    p0, p1, p2, p3 = table[max(k - 1, 0)], table[k], table[k + 1], table[min(k + 2, len(table) - 1)]
    t = (u - p1[0]) / (p2[0] - p1[0])
    return [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            for a, b, c, d in zip(p0[1:], p1[1:], p2[1:], p3[1:])]


class Shell:
    """z를 따라 단면이 바뀌는 겉판. table = [(u, 반폭 a, 반깊이 b, 지수 n, 가운데 y)], 아래·위 가장자리는 둘레 각의 함수라 파낼 수 있다"""

    def __init__(self, table, lo, hi, x=0.0, front=1.0):
        self.table, self.lo, self.hi, self.x, self.front = table, lo, hi, x, front

    def at(self, u, theta, out=0.0):
        a, b, n, cy = spline(self.table, u)
        x, y = squircle(theta, a + out, b + out, n)
        if y > 0:
            y *= self.front
        z0, z1 = self.lo(theta), self.hi(theta)
        return V((self.x + x, cy + y, z0 + (z1 - z0) * u))

    def build(self, name, joint_obj, material, steps=12, seg=28, lip=True):
        rings = [[self.at(i / steps, k * math.tau / seg) for k in range(seg)] for i in range(steps + 1)]
        if lip:
            # 끝은 안으로 접어 겉판 두께와 관절이 들어가는 오목한 자리를 만든다
            def inset(ring, scale, dz):
                c = sum(ring, V((0, 0, 0))) / len(ring)
                return [V((c.x + (q.x - c.x) * scale, c.y + (q.y - c.y) * scale, q.z + dz)) for q in ring]
            low, high = rings[0], rings[-1]
            rings = [inset(low, 0.7, 0.018), inset(low, 0.8, 0.0)] + rings + [inset(high, 0.8, 0.0), inset(high, 0.7, -0.018)]
        return skin(name, joint_obj, rings, material)


def tube(name, joint_obj, points, radius, material="robot_dark", closed=False, seg=4):
    """점을 잇는 가는 관: 겉판에 반쯤 묻으면 새긴 이음선이 되고, 굵으면 테두리가 된다"""
    rings = []
    count = len(points)
    side = None
    for i, q in enumerate(points):
        ahead = points[(i + 1) % count if closed else min(i + 1, count - 1)]
        back = points[(i - 1) % count if closed else max(i - 1, 0)]
        t = (ahead - back).normalized()
        if side is None:
            side = t.orthogonal().normalized()
        side = (side - t * side.dot(t)).normalized()
        up = t.cross(side)
        rings.append([q + (side * math.cos(k * math.tau / seg) + up * math.sin(k * math.tau / seg)) * radius for k in range(seg)])
    return skin(name, joint_obj, rings, material, closed=closed, sharp=80)


def seam(name, joint_obj, shell, u, th0, th1, radius=0.0022, material="robot_dark", steps=20, closed=False):
    """겉판 표면을 따라 새긴 선 (u, θ는 숫자이거나 0..1의 함수)"""
    pts = []
    for i in range(steps if closed else steps + 1):
        t = i / steps
        pts.append(shell.at(u(t) if callable(u) else u, th0 + (th1 - th0) * t, -radius * 0.45))
    return tube(name, joint_obj, pts, radius, material, closed)


def turned(name, joint_obj, profile, center, material, axis="x", seg=18):
    """돌려 깎은 부품: profile = [(축 방향 거리, 반지름)]"""
    rings = []
    for d, r in profile:
        ring = []
        for k in range(seg):
            c, s = math.cos(k * math.tau / seg) * r, math.sin(k * math.tau / seg) * r
            q = {"x": (d, c, s), "y": (s, d, c), "z": (c, s, d)}[axis]
            ring.append(V(center) + V(q))
        rings.append(ring)
    return skin(name, joint_obj, rings, material, sharp=55)


def drum(name, joint_obj, radius, width, center, material, axis="x", bevel=None):
    """모서리가 둥근 원판·원기둥"""
    e = bevel if bevel is not None else min(radius, width) * 0.28
    h = width / 2
    profile = [(-h, radius - e), (-h + e * 0.3, radius - e * 0.3), (-h + e, radius), (h - e, radius), (h - e * 0.3, radius - e * 0.3), (h, radius - e)]
    return turned(name, joint_obj, profile, center, material, axis)


def ball(name, joint_obj, radius, center, material, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=radius)
    for v in bm.verts:
        v.co = V((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + V(center)
    return finish(name, joint_obj, bm, material, 80)


def capsule(name, joint_obj, start, end, r0, r1, material, seg=8):
    """양 끝이 둥근 막대 (손가락 마디)"""
    start, end = V(start), V(end)
    d = (end - start).normalized()
    side = d.orthogonal().normalized()
    up = d.cross(side)
    rings = []
    for c, r, tip in ((start, r0, -1), (end, r1, 1)):
        arc = [(math.cos(a), math.sin(a)) for a in (math.radians(80), math.radians(40), 0.0)]
        if tip > 0:
            arc.reverse()
        for w, h in arc:
            rings.append([c + d * (tip * h * r) + (side * math.cos(k * math.tau / seg) + up * math.sin(k * math.tau / seg)) * (w * r) for k in range(seg)])
    return skin(name, joint_obj, rings, material, sharp=70)


# ---------------------------------------------------------------- 뼈대 (관절 노드)
root = joint("robot_root", None, (0, 0, 0))
pelvis = joint("robot_pelvis", root, (0, 0, HIP_Z))
waist = joint("robot_waist", pelvis, (0, 0, WAIST_Z))
chest = joint("robot_chest", waist, (0, 0, CHEST_J))
neck = joint("robot_neck", chest, (0, 0, NECK_Z))
J = {}
for s, tag in ((1, "r"), (-1, "l")):
    sh = joint(f"robot_shoulder_{tag}", chest, (s * SHOULDER.x, 0, SHOULDER.z))
    el = joint(f"robot_elbow_{tag}", sh, (s * SHOULDER.x, 0, SHOULDER.z - UPPER - 0.03))
    wr = joint(f"robot_wrist_{tag}", el, (s * SHOULDER.x, 0, SHOULDER.z - UPPER - FORE - 0.06))
    hp = joint(f"robot_hip_{tag}", pelvis, (s * HIP_X, 0, HIP_Z))
    kn = joint(f"robot_knee_{tag}", hp, (s * HIP_X, 0, HIP_Z - THIGH))
    an = joint(f"robot_ankle_{tag}", kn, (s * HIP_X, 0, ANKLE_Z))
    J[tag] = dict(sh=sh, el=el, wr=wr, hp=hp, kn=kn, an=an, s=s)

# ---------------------------------------------------------------- 부품
# 분해도의 곡면을 따라 겉판마다 곡면 한 덩이로 만들고, 이음선은 표면에 얕게 새긴 선으로만 둔다
FRONT = math.pi / 2  # 겉판 둘레 각: 앞(+y)


def flat(z):
    return lambda theta: z


# 가슴: 위가 넓고 아래로 모이는 달걀 덩어리. 크림 겉판의 아래 가장자리는 곡선이고 그 아래로 회갈색 속몸이 보인다
chest_core = Shell([(0, 0.075, 0.055, 2.2, 0), (0.3, 0.12, 0.084, 2.4, 0), (0.7, 0.158, 0.1, 2.6, 0), (1, 0.165, 0.095, 2.8, 0)], flat(0.0), flat(0.16))
chest_core.build("robot_chest_core", chest, "robot_taupe", lip=False)
chest_shell = Shell(
    [(0, 0.158, 0.108, 2.5, 0), (0.18, 0.18, 0.12, 2.6, 0.002), (0.45, 0.193, 0.123, 2.8, 0.002), (0.7, 0.19, 0.114, 2.9, 0), (0.87, 0.165, 0.095, 2.7, -0.002), (0.96, 0.12, 0.07, 2.4, -0.002), (1, 0.075, 0.05, 2.0, 0)],
    lambda th: 0.05 + 0.055 * abs(math.cos(th)) ** 2 + (0.02 if math.sin(th) < 0 else 0.0) * abs(math.sin(th)), flat(0.318), front=1.07)
chest_shell.build("robot_chest_shell", chest, "robot_cream", steps=14, seg=36, lip=False)
seam("robot_chest_edge_seam", chest, chest_shell, 0.1, 0, math.tau, closed=True, steps=36, radius=0.0028)
for side in (-1, 1):
    # 앞 가슴판: 어깨에서 내려와 가운데로 모이는 선
    seam(f"robot_chest_front_seam{side}", chest, chest_shell, lambda t: 0.78 - 0.5 * t ** 1.6, FRONT + side * 1.15, FRONT + side * 0.32)
    # 등판: 날개뼈처럼 휜 선과 아래 환기 홈
    seam(f"robot_chest_back_seam{side}", chest, chest_shell, lambda t: 0.82 - 0.55 * t ** 1.4, -FRONT - side * 1.0, -FRONT - side * 0.16)
    for k in range(3):
        seam(f"robot_chest_back_vent{side}{k}", chest, chest_shell, 0.34 + k * 0.075, -FRONT - side * 0.6, -FRONT - side * 0.24, radius=0.0032, steps=10)
seam("robot_chest_front_low", chest, chest_shell, 0.28, FRONT - 0.32, FRONT + 0.32)
seam("robot_chest_back_low", chest, chest_shell, 0.27, -FRONT - 0.16, -FRONT + 0.16)
# 렌즈: 겉판에 박힌 고리
turned("robot_chest_lens_ring", chest, [(0.092, 0.036), (0.128, 0.034), (0.134, 0.028), (0.128, 0.022)], (0.078, 0, 0.215), "robot_taupe", "y")
ball("robot_chest_lens", chest, 0.02, (0.078, 0.128, 0.215), "robot_lens", (1, 0.55, 1))
# 목 자리 고리와 어깨 연결
turned("robot_chest_collar", chest, [(0.296, 0.078), (0.318, 0.072), (0.324, 0.062), (0.31, 0.05)], (0, 0, 0), "robot_taupe", "z")
for side in (-1, 1):
    turned(f"robot_chest_socket{side}", chest, [(side * 0.155, 0.058), (side * 0.19, 0.055), (side * 0.197, 0.044), (side * 0.188, 0.03)], (0, 0, 0.2), "robot_taupe", "x")

# 허리: 짙은 기둥에 가로 원통, 양 끝 크림 뚜껑
drum("robot_waist_joint", waist, 0.062, 0.12, (0, 0, 0.0), "robot_dark", "z")
drum("robot_waist_bar", waist, 0.042, 0.17, (0, 0.012, 0.0), "robot_taupe", "x")
for side in (-1, 1):
    drum(f"robot_waist_cap{side}", waist, 0.049, 0.038, (side * 0.098, 0.012, 0.0), "robot_cream", "x", 0.014)

# 골반: 다리 자리가 곡선으로 파인 그릇 모양
pelvis_shell = Shell(
    [(0, 0.052, 0.056, 2.2, 0), (0.25, 0.102, 0.088, 2.4, 0), (0.55, 0.136, 0.099, 2.6, 0), (0.8, 0.14, 0.095, 2.6, 0), (0.93, 0.124, 0.083, 2.5, 0), (1, 0.082, 0.058, 2.2, 0)],
    lambda th: -0.082 + 0.062 * abs(math.cos(th)) ** 2, flat(0.056), front=1.05)
pelvis_shell.build("robot_pelvis_shell", pelvis, "robot_cream", seg=36, lip=False)
seam("robot_pelvis_belt", pelvis, pelvis_shell, 0.7, 0, math.tau, closed=True, steps=36)
for side in (-1, 1):
    seam(f"robot_pelvis_front_seam{side}", pelvis, pelvis_shell, lambda t: 0.66 - 0.58 * t ** 1.3, FRONT + side * 0.85, FRONT + side * 0.08)
    seam(f"robot_pelvis_back_seam{side}", pelvis, pelvis_shell, lambda t: 0.66 - 0.58 * t ** 1.3, -FRONT - side * 0.85, -FRONT - side * 0.08)
turned("robot_pelvis_socket", pelvis, [(0.035, 0.07), (0.056, 0.064), (0.06, 0.05)], (0, 0, 0), "robot_dark", "z")

# 목: 주름 진 짙은 관
turned("robot_neck_joint", neck, [(-0.05, 0.042), (-0.026, 0.046), (-0.018, 0.035), (-0.008, 0.046), (0.0, 0.035), (0.01, 0.046), (0.02, 0.036), (0.05, 0.04)], (0, 0, 0), "robot_dark", "z")

# CRT 머리 (치수는 줄이기 전 값): 모서리가 크게 둥글고 뒤로 갈수록 좁아지는 상자를 앞뒤로 로프트한다
HEAD_SEG = 36


def head_ring(y, a, b, n, z):
    return [V((x, y, z + q)) for x, q in (squircle(k * math.tau / HEAD_SEG, a, b, n) for k in range(HEAD_SEG))]


HEAD_TABLE = [(-0.205, 0.062, 0.058, 2.6, 0.19), (-0.2, 0.098, 0.092, 3.2, 0.19), (-0.182, 0.118, 0.11, 3.8, 0.192), (-0.13, 0.136, 0.124, 4.2, 0.194),
              (-0.098, 0.146, 0.132, 4.4, 0.196), (-0.07, 0.17, 0.15, 4.6, 0.199), (-0.03, 0.18, 0.156, 4.8, 0.2), (0.1, 0.182, 0.157, 5.0, 0.2), (0.14, 0.178, 0.153, 5.0, 0.2), (0.158, 0.168, 0.143, 5.0, 0.2)]
skin("robot_head", neck, [head_ring(*row) for row in HEAD_TABLE]
     + [head_ring(0.164, 0.156, 0.131, 5.0, 0.2), head_ring(0.164, 0.142, 0.11, 5.0, 0.232), head_ring(0.142, 0.13, 0.098, 5.0, 0.232)], "robot_cream", caps=(True, False))
# 화면: 둥근 테와 볼록한 유리
tube("robot_head_bezel", neck, head_ring(0.163, 0.143, 0.111, 5.0, 0.232), 0.0085, "robot_taupe", closed=True, seg=6)
skin("robot_head_screen", neck, [head_ring(0.143 + 0.03 * (1 - t * t), 0.132 * t, 0.1 * t, 4.5 if t > 0.6 else 3.0, 0.232) for t in (1, 0.93, 0.8, 0.62, 0.42, 0.2)], "robot_screen", caps=(False, True))
# 앞 아래: 스피커 홈, 단추, 다이얼
for k in range(4):
    capsule(f"robot_head_speaker{k}", neck, (-0.118 + k * 0.016, 0.163, 0.07), (-0.118 + k * 0.016, 0.163, 0.098), 0.0036, 0.0036, "robot_dark", 8)
capsule("robot_head_button", neck, (-0.03, 0.163, 0.084), (-0.008, 0.163, 0.084), 0.007, 0.007, "robot_taupe")
drum("robot_head_dial_a", neck, 0.015, 0.022, (0.045, 0.17, 0.084), "robot_taupe", "y")
drum("robot_head_dial_b", neck, 0.022, 0.026, (0.096, 0.17, 0.084), "robot_taupe", "y")
# 뒤: 둥근 덮개의 홈과 단자
for k in range(5):
    z = 0.16 + k * 0.018
    capsule(f"robot_head_vent{k}", neck, (-0.052, -0.205, z + 0.02), (0.052, -0.205, z + 0.02), 0.0042, 0.0042, "robot_dark", 8)
drum("robot_head_jack", neck, 0.013, 0.018, (0.026, -0.204, 0.145), "robot_taupe", "y")
capsule("robot_head_port", neck, (-0.04, -0.204, 0.145), (-0.012, -0.204, 0.145), 0.0065, 0.0065, "robot_dark")
# 옆: 둥근 스피커 덮개와 아래 홈
for side in (-1, 1):
    turned(f"robot_head_side_ring{side}", neck, [(side * 0.165, 0.074), (side * 0.19, 0.07), (side * 0.198, 0.056), (side * 0.19, 0.048)], (0, 0.01, 0.22), "robot_taupe", "x")
    drum(f"robot_head_side_cap{side}", neck, 0.047, 0.03, (side * 0.188, 0.01, 0.22), "robot_cream", "x", 0.012)
    drum(f"robot_head_side_pin{side}", neck, 0.015, 0.02, (side * 0.203, 0.01, 0.22), "robot_taupe", "x")
    for k in range(3):
        z = 0.085 + k * 0.018
        capsule(f"robot_head_side_vent{side}{k}", neck, (side * 0.179, -0.04, z), (side * 0.179, 0.04, z), 0.004, 0.004, "robot_dark", 8)


def limb(name, joint_obj, table, z_low, z_high, notch_low, notch_high):
    """팔다리 겉판: 가운데가 볼록하고 끝이 가늘며, 관절이 드는 양옆을 둥글게 파낸다"""
    shell = Shell(table, lambda th: z_low + notch_low * math.cos(th) ** 4, lambda th: z_high - notch_high * math.cos(th) ** 4)
    shell.build(name, joint_obj, "robot_cream", steps=12)
    return shell


def clevis(name, joint_obj, k):
    """팔꿈치·무릎: 짙은 축을 낀 두 원판과 위아래 연결대"""
    drum(f"{name}_axle", joint_obj, 0.03 * k, 0.076 * k, (0, 0, 0), "robot_dark", "x")
    for side in (-1, 1):
        drum(f"{name}_disc{side}", joint_obj, 0.044 * k, 0.022 * k, (side * 0.038 * k, 0, 0), "robot_taupe", "x", 0.008)
        drum(f"{name}_hub{side}", joint_obj, 0.018 * k, 0.012 * k, (side * 0.053 * k, 0, 0), "robot_cream", "x")
    for end in (-1, 1):
        drum(f"{name}_link{end}", joint_obj, 0.022 * k, 0.05 * k, (0, 0, end * 0.04 * k), "robot_taupe", "z")


for tag, j in J.items():
    s = j["s"]
    # 어깨: 몸에서 나온 짙은 볼과 둥근 원판
    ball(f"robot_shoulder_ball_{tag}", j["sh"], 0.032, (-s * 0.058, 0, 0), "robot_dark")
    drum(f"robot_shoulder_disc_{tag}", j["sh"], 0.055, 0.072, (0, 0, 0), "robot_taupe", "y", 0.022)
    drum(f"robot_shoulder_hub_{tag}", j["sh"], 0.026, 0.09, (0, 0, 0), "robot_cream", "y")
    drum(f"robot_shoulder_stem_{tag}", j["sh"], 0.027, 0.06, (0, 0, -0.05), "robot_dark", "z")
    upper = limb(f"robot_upper_arm_{tag}", j["sh"], [(0, 0.041, 0.041, 2.2, 0), (0.25, 0.049, 0.05, 2.3, 0), (0.65, 0.058, 0.058, 2.4, 0), (0.9, 0.056, 0.056, 2.3, 0), (1, 0.043, 0.043, 2.1, 0)], -0.265, -0.052, 0.038, 0.012)
    seam(f"robot_upper_arm_seam_{tag}", j["sh"], upper, 0.3, 0, math.tau, closed=True, steps=24)

    clevis(f"robot_elbow_{tag}", j["el"], 1.0)
    fore = limb(f"robot_forearm_{tag}", j["el"], [(0, 0.038, 0.038, 2.2, 0), (0.18, 0.047, 0.045, 2.3, 0), (0.58, 0.057, 0.054, 2.4, 0), (0.86, 0.052, 0.05, 2.3, 0), (1, 0.04, 0.04, 2.1, 0)], -0.262, -0.045, 0.012, 0.038)
    seam(f"robot_forearm_seam_{tag}", j["el"], fore, 0.24, 0, math.tau, closed=True, steps=24)
    seam(f"robot_forearm_line_{tag}", j["el"], fore, lambda t: 0.26 + 0.42 * t, -FRONT, -FRONT + 0.001)

    # 손: 짙은 볼 손목, 둥근 손바닥, 두 마디 손가락
    ball(f"robot_wrist_ball_{tag}", j["wr"], 0.03, (0, 0, 0), "robot_dark")
    drum(f"robot_wrist_cuff_{tag}", j["wr"], 0.026, 0.026, (0, 0, -0.03), "robot_taupe", "z")
    Shell([(0, 0.046, 0.017, 2.6, 0), (0.25, 0.05, 0.024, 2.8, 0), (0.75, 0.042, 0.026, 2.6, 0), (1, 0.024, 0.018, 2.2, 0)], flat(-0.115), flat(-0.037)).build(f"robot_palm_{tag}", j["wr"], "robot_cream", steps=10, seg=24, lip=False)
    for k in range(4):
        x = -0.033 + k * 0.022
        reach = 0.0 if k in (1, 2) else 0.008
        ball(f"robot_knuckle_{tag}{k}", j["wr"], 0.0095, (x, 0, -0.117), "robot_dark")
        capsule(f"robot_finger_{tag}{k}a", j["wr"], (x, 0, -0.124), (x, 0.003, -0.146), 0.0098, 0.009, "robot_taupe")
        ball(f"robot_joint_{tag}{k}", j["wr"], 0.0078, (x, 0.004, -0.155), "robot_dark")
        capsule(f"robot_finger_{tag}{k}b", j["wr"], (x, 0.006, -0.163), (x, 0.014, -0.184 + reach), 0.0088, 0.0074, "robot_cream")
    ball(f"robot_thumb_root_{tag}", j["wr"], 0.014, (-s * 0.044, 0.012, -0.058), "robot_dark")
    capsule(f"robot_thumb_{tag}a", j["wr"], (-s * 0.052, 0.016, -0.066), (-s * 0.064, 0.022, -0.09), 0.012, 0.01, "robot_taupe")
    capsule(f"robot_thumb_{tag}b", j["wr"], (-s * 0.066, 0.024, -0.1), (-s * 0.064, 0.032, -0.122), 0.0098, 0.008, "robot_cream")

    # 다리: 볼 고관절, 볼록한 허벅지와 정강이, 원통 무릎
    ball(f"robot_hip_ball_{tag}", j["hp"], 0.058, (0, 0, -0.004), "robot_taupe")
    drum(f"robot_hip_pin_{tag}", j["hp"], 0.02, 0.13, (0, 0, -0.004), "robot_dark", "x")
    thigh = limb(f"robot_thigh_{tag}", j["hp"], [(0, 0.05, 0.05, 2.2, 0), (0.22, 0.058, 0.06, 2.3, 0), (0.62, 0.07, 0.074, 2.5, 0.002), (0.9, 0.069, 0.07, 2.4, 0), (1, 0.052, 0.054, 2.2, 0)], -0.362, -0.046, 0.042, 0.018)
    seam(f"robot_thigh_seam_{tag}", j["hp"], thigh, 0.27, 0, math.tau, closed=True, steps=24)
    seam(f"robot_thigh_line_{tag}", j["hp"], thigh, lambda t: 0.3 + 0.45 * t, FRONT, FRONT + 0.001)

    clevis(f"robot_knee_{tag}", j["kn"], 1.18)
    shin = limb(f"robot_shin_{tag}", j["kn"], [(0, 0.042, 0.042, 2.2, 0), (0.3, 0.05, 0.052, 2.3, -0.002), (0.66, 0.064, 0.068, 2.4, -0.006), (0.9, 0.058, 0.06, 2.3, 0), (1, 0.045, 0.047, 2.1, 0)], -0.378, -0.052, 0.016, 0.042)
    seam(f"robot_shin_seam_{tag}", j["kn"], shin, 0.24, 0, math.tau, closed=True, steps=24)
    seam(f"robot_shin_line_{tag}", j["kn"], shin, lambda t: 0.26 + 0.44 * t, FRONT, FRONT + 0.001)

    # 신발: 둥근 앞코와 비스듬한 발등, 두꺼운 밑창 (발목 관절이 원점, 바닥은 z = -ANKLE_Z)
    drum(f"robot_ankle_ball_{tag}", j["an"], 0.042, 0.082, (0, 0, -0.004), "robot_dark", "x", 0.016)
    drum(f"robot_ankle_hub_{tag}", j["an"], 0.02, 0.1, (0, 0, -0.004), "robot_taupe", "x")

    def along_y(rows, seg=24, n=2.7):
        """[(y, 반폭, 아래 z, 위 z)] 단면을 앞뒤로 잇는다"""
        return [[V((x, y, (lo + hi) / 2 + q)) for x, q in (squircle(k * math.tau / seg, a, (hi - lo) / 2, n) for k in range(seg))] for y, a, lo, hi in rows]

    skin(f"robot_foot_{tag}", j["an"], along_y([(-0.082, 0.03, -0.07, -0.05), (-0.072, 0.052, -0.08, -0.032), (-0.04, 0.064, -0.082, -0.022), (0.02, 0.068, -0.082, -0.02),
                                                (0.07, 0.069, -0.082, -0.032), (0.13, 0.067, -0.082, -0.046), (0.18, 0.058, -0.082, -0.046), (0.208, 0.042, -0.08, -0.054), (0.218, 0.02, -0.076, -0.064)]), "robot_cream")
    skin(f"robot_sole_{tag}", j["an"], along_y([(-0.09, 0.034, -0.098, -0.082), (-0.078, 0.06, -0.105, -0.074), (-0.03, 0.07, -0.105, -0.072), (0.03, 0.066, -0.102, -0.072),
                                                (0.1, 0.076, -0.105, -0.07), (0.17, 0.07, -0.105, -0.07), (0.212, 0.052, -0.103, -0.072), (0.228, 0.024, -0.094, -0.078)], n=3.2), "robot_taupe", sharp=60)
    tube(f"robot_toe_line_{tag}", j["an"], [V((0.0686 * math.cos(a), 0.11 + 0.012 * math.sin(a), -0.079 + 0.038 * max(0.0, math.sin(a)) ** 0.6)) for a in (math.pi * i / 20 for i in range(13))], 0.0026)
    turned(f"robot_ankle_cuff_{tag}", j["an"], [(-0.04, 0.05), (-0.018, 0.047), (-0.014, 0.036)], (0, -0.004, 0), "robot_taupe", "z")


# 머리 부품(디테일 포함)을 턱 기준으로 줄인다. 목 부품은 그대로
chin = V((0, 0, CHIN_Z))
for obj in scene.objects:
    if obj.type == "MESH" and obj.name.startswith("robot_head"):
        for v in obj.data.vertices:
            v.co = chin + (v.co - chin) * HEAD_SCALE


def merge_parts():
    """관절마다 같은 재질 부품을 메시 하나로 합친다 (그리기 횟수를 줄인다. 관절별 분리는 그대로)"""
    groups = {}
    for obj in [o for o in scene.objects if o.type == "MESH"]:
        groups.setdefault((obj.parent.name, obj.data.materials[0].name), []).append(obj)
    for (joint_name, material), objs in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        objs[0].name = f"{joint_name}_{material[len('robot_'):]}_mesh"


# ---------------------------------------------------------------- 자세 (보기용)
def pose_sit():
    """앉은 자세 (페이지의 `look/chairSitter.ts` 값과 같게 맞춘다): 책상 높이에 맞춰 좌판을 올리고(`CHAIR.lift`) 아래팔을 상판에 올린다"""
    pelvis.location = V((0, -0.06, SEAT_TOP + LIFT + 0.06))
    for tag, j in J.items():
        j["hp"].rotation_euler = (math.radians(70), 0, 0)
        j["kn"].rotation_euler = (math.radians(-70), 0, 0)
        j["sh"].rotation_euler = (math.radians(78), 0, 0)
        j["el"].rotation_mode = "YXZ"  # 페이지(three 순서 XYZ)와 같게 안쪽 모으기를 먼저 건다
        j["el"].rotation_euler = (math.radians(13), math.radians((-4 if j["s"] > 0 else 14) * j["s"]), 0)
    waist.rotation_euler = (math.radians(-4), 0, 0)
    neck.rotation_euler = (math.radians(8), 0, 0)


def pose_stand():
    for tag, j in J.items():
        j["sh"].rotation_euler = (0, math.radians(-14 * j["s"]), 0)
        j["el"].rotation_mode = "XYZ"
        j["el"].rotation_euler = (math.radians(12), 0, 0)
        j["hp"].rotation_euler = (0, math.radians(-2 * j["s"]), 0)


def explode():
    """분해도: 관절마다 떼어 놓는다 (참고 그림과 나란히 보는 그림). 돌려주는 함수가 되돌린다"""
    saved = {o: (o.location.copy(), o.rotation_euler.copy()) for o in scene.objects if o.type == "EMPTY"}
    neck.location.z += 0.14
    pelvis.location.z -= 0.0
    waist.location.z += 0.04
    chest.location.z += 0.09
    for j in J.values():
        s = j["s"]
        j["sh"].location.x += s * 0.07
        j["sh"].rotation_euler = (0, math.radians(-52 * s), 0)
        j["el"].location.z -= 0.08
        j["el"].rotation_euler = (0, 0, 0)
        j["wr"].location.z -= 0.07
        j["hp"].location += V((s * 0.09, 0, -0.08))
        j["hp"].rotation_euler = (0, math.radians(-42 * s), 0)
        j["kn"].location.z -= 0.09
        j["an"].location.z -= 0.08

    def restore():
        for o, (loc, rot) in saved.items():
            o.location, o.rotation_euler = loc, rot

    return restore


if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 560, 760
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.93, 0.93, 0.93, 1)
    bg.inputs[1].default_value = 0.35
    for name, loc, energy, size in (("key", (3, 4, 4.5), 260, 2.5), ("fill", (-4, 3, 2), 50, 4), ("rim", (0, -4, 3), 110, 3)):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "AREA"))
        light.data.energy, light.data.size = energy, size
        light.location = loc
        light.rotation_euler = (V((0, 0, 0.9)) - V(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(light)
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "VERTICAL"
    scene.collection.objects.link(cam)
    scene.camera = cam

    def shot(name, az, el, scale, target):
        cam.data.ortho_scale = scale
        a, e = math.radians(az), math.radians(el)
        direction = V((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
        cam.location = V(target) + direction * 8
        cam.rotation_euler = (V(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f"{name}.png")
        bpy.ops.render.render(write_still=True)

    pose_stand()
    shot("robot_front", 0, 0, 2.05, (0, 0, 0.9))
    shot("robot_front34", 32, 4, 2.05, (0, 0, 0.9))
    shot("robot_back", 180, 0, 2.05, (0, 0, 0.9))
    shot("close_back", 152, 14, 0.95, (0, 0, 1.27))
    shot("close_front", 30, 8, 0.95, (0, 0, 1.3))
    shot("close_low", 40, 18, 0.9, (0.1, 0.05, 0.4))
    restore = explode()
    scene.render.resolution_x, scene.render.resolution_y = 1344, 1000
    shot("exploded", 0, 4, 2.25, (0, 0, 0.82))
    restore()
    scene.render.resolution_x, scene.render.resolution_y = 560, 760
    # 앉은 자세: 좌판과 등받이를 흉내 낸 상자와 함께 (의자 치수는 look/chair.ts)
    pose_sit()

    def block(name, size, loc):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + V(loc)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        m = bpy.data.materials.new(name)
        m.diffuse_color = (0.25, 0.32, 0.4, 1)
        obj.data.materials.append(m)
        return obj

    seat = block("ref_seat", (0.42, 0.405, 0.075), (0, 0.018, SEAT_TOP + LIFT - 0.0375))
    back = block("ref_back", (0.39, 0.05, 0.31), (0, -0.235, 0.7 + LIFT))
    table = block("ref_desk", (1.3, 0.8, 0.04), (0, 0.72, 0.862))
    floor = block("ref_floor", (3, 3, 0.01), (0, 0, -0.005))
    shot("robot_sit_side", 90, 4, 1.7, (0, 0.1, 0.8))
    shot("robot_sit_rear", 160, 14, 1.9, (0, 0, 0.85))
    shot("robot_sit_front34", 35, 10, 1.9, (0, 0, 0.85))
    for o in (seat, back, table, floor):
        bpy.data.objects.remove(o)
    pose_stand()
    for name in ("camera", "key", "fill", "rim"):
        bpy.data.objects.remove(bpy.data.objects[name])

merge_parts()
bpy.ops.object.select_all(action="DESELECT")
for obj in scene.objects:
    obj.select_set(True)
tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == "MESH" for p in o.data.polygons)
print("TRIS", tris, "PARTS", sum(1 for o in scene.objects if o.type == "MESH"), flush=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_yup=True, export_materials="EXPORT")
print("OUT", OUT, os.path.getsize(OUT), "bytes", flush=True)
