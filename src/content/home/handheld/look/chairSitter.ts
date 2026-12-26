import { SURFACE_KINDS } from '../../../../lib/shading';
import type { Node } from '../../../../lib/scene';
import { DESK, finishMaterial, type FinishOptions } from './studentDesk';

/**
 * 의자에 앉은 부품 분리형 로봇 (2026-12-26 사용자 요청: 의자에 앉은 캐릭터, 클레이 사람에서 관절별로 나뉜 로봇으로 바꿨다).
 * 크림색 CRT 모니터 머리와 볼·원통 관절 팔다리 (`tools/blender/chairRobot.py`가 굽는 리소스 `handheld/chair-robot`).
 * 스킨 변형 없이 부품이 관절 노드(`robot_<관절>`)의 자식이라, 노드를 돌려 자세를 만든다. 서 있는 A포즈로 구워 두고 여기서 앉힌다.
 * 모델 원점·축이 의자 `swivel`과 같아 크기만 키워 붙이면 의자와 함께 돈다. 걸린 가디건(`CHAIR.garment`) 자리를 대신한다:
 * `SITTER.enabled`를 거짓으로 하면 다시 가디건이 걸린다. docs/content/home/chairRobot.md
 */
export const SITTER = {
  enabled: true,
  asset: 'handheld/chair-robot',
  /** 모델 단위(미터) → 월드 (1 = 9cm) */
  scale: 1 / DESK.metersPerUnit,
  /** 방 빛 배율: 뒷모습이 보이는 몸이 창을 등지고 있어 의자 천처럼 더 받는다 */
  fill: 1.6,
  /** 스톱모션처럼 끊어 움직이는 초당 장면 수 */
  fps: 12,
} as const;

const DEG = Math.PI / 180;

/**
 * 앉은 자세 (m·rad). 골반이 좌판 위에 놓이고, 좌판을 책상에 맞춰 올린 만큼(`CHAIR.lift`) 허벅지가 앞으로 20° 내려가 발이 바닥에 닿는다
 * (스크립트의 `pose_sit`와 같다)
 */
export const SEATED = {
  /** 골반 관절 위치 (glTF y 위·z 뒤. Blender의 (0, -0.06, 좌판+0.06)). 올린 높이는 의자 `swivel`이 준다 */
  pelvis: { y: 0.4725 + 0.06, z: 0.06 },
  hip: 70 * DEG,
  knee: -70 * DEG,
  waist: -4 * DEG,
  neck: 8 * DEG,
} as const;

/** 팔 자세: 어깨·팔꿈치를 앞으로 드는 각, 아래팔을 안쪽으로 모으는 각(오른쪽·왼쪽) */
export const ARMS = {
  /** 아래팔을 상판에 올린다. 오른팔은 머그컵을 비켜 곧게 뻗어 손이 키보드 앞에 놓이고, 왼팔은 시계를 비켜 살짝만 모은다 */
  desk: { shoulder: 78 * DEG, elbow: 13 * DEG, inRight: -4 * DEG, inLeft: 14 * DEG },
  /** 의자를 돌릴 때: 팔을 가슴 앞으로 접어 책상을 가르지 않는다 */
  folded: { shoulder: 10 * DEG, elbow: 140 * DEG, inRight: 15 * DEG, inLeft: 15 * DEG },
  /** 의자를 이만큼 돌리면 다 접는다. 팔꿈치가 먼저 접혀 손이 상판 위로 빠진다 */
  foldAt: 12 * DEG,
  elbowAt: 7 * DEG,
} as const;

const ease = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

/** 의자를 돌린 각 → 지금 팔 각 */
export function armPose(turn: number): { shoulder: number; elbow: number; inRight: number; inLeft: number } {
  const { desk, folded } = ARMS;
  const w = ease(Math.abs(turn) / ARMS.foldAt);
  const we = ease(Math.abs(turn) / ARMS.elbowAt);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return {
    shoulder: mix(desk.shoulder, folded.shoulder, w),
    elbow: mix(desk.elbow, folded.elbow, we),
    inRight: mix(desk.inRight, folded.inRight, w),
    inLeft: mix(desk.inLeft, folded.inLeft, w),
  };
}

/** 관절 노드 이름 → 노드 (이름이 `robot_`로 시작하는 노드) */
export function robotJoints(root: Node): Map<string, Node> {
  const joints = new Map<string, Node>();
  root.traverse((node) => {
    if (node.name.startsWith('robot_')) joints.set(node.name, node);
  });
  return joints;
}

/** 의자를 돌린 각에 맞춰 두 팔을 놓는다. 없는 관절은 건너뛴다 */
export function poseArms(joints: ReadonlyMap<string, Node>, turn: number): void {
  const pose = armPose(turn);
  for (const tag of ['r', 'l']) {
    joints.get(`robot_shoulder_${tag}`)?.setRotation(pose.shoulder, 0, 0);
    joints.get(`robot_elbow_${tag}`)?.setRotation(pose.elbow, 0, tag === 'r' ? -pose.inRight : pose.inLeft);
  }
}

/** 서 있는 A포즈로 구운 로봇을 앉힌다. 없는 관절은 건너뛴다 */
export function sitRobot(joints: ReadonlyMap<string, Node>): void {
  const set = (name: string, x: number) => joints.get(name)?.setRotation(x, 0, 0);
  joints.get('robot_pelvis')?.setPosition(0, SEATED.pelvis.y, SEATED.pelvis.z);
  for (const tag of ['r', 'l']) {
    set(`robot_hip_${tag}`, SEATED.hip);
    set(`robot_knee_${tag}`, SEATED.knee);
  }
  set('robot_waist', SEATED.waist);
  set('robot_neck', SEATED.neck);
  poseArms(joints, 0);
}

/** 부품 재질 이름(Blender 재질) → 값. 색은 sRGB 16진 */
const PARTS: Record<string, FinishOptions & { color: number }> = {
  robot_cream: { color: 0xd8cfb7, roughness: 0.55, surface: SURFACE_KINDS.plastic, boost: DESK.bodyBoost },
  robot_taupe: { color: 0xa39b8f, roughness: 0.6, surface: SURFACE_KINDS.plastic, boost: DESK.bodyBoost },
  robot_dark: { color: 0x55565a, roughness: 0.5, surface: SURFACE_KINDS.plastic, boost: DESK.bodyBoost },
  robot_screen: { color: 0x8fa39e, roughness: 0.22, surface: SURFACE_KINDS.glossyPlastic, boost: DESK.bodyBoost },
  robot_lens: { color: 0x25272a, roughness: 0.15, surface: SURFACE_KINDS.glossyPlastic, boost: DESK.bodyBoost },
};

/** Blender 재질 이름 → 값. 모르는 이름은 겉판(크림) */
export function sitterFinish(material: string): FinishOptions {
  const part = PARTS[material] ?? PARTS.robot_cream;
  return { ...part, fill: DESK.fillBoost * SITTER.fill };
}

/** 재질 이름 → scene 재질 (같은 이름은 한 재질을 같이 쓴다) */
export function sitterMaterials(): (material: string) => ReturnType<typeof finishMaterial> {
  const made = new Map<string, ReturnType<typeof finishMaterial>>();
  return (name) => {
    const key = name in PARTS ? name : 'robot_cream';
    let material = made.get(key);
    if (!material) made.set(key, (material = finishMaterial(sitterFinish(key))));
    return material;
  };
}

/**
 * 고개 움직임 (스톱모션: `SITTER.fps`마다 한 장씩 끊어 바뀐다). 모니터 머리가 천천히 좌우를 둘러보고 가끔 끄덕인다. 라디안, 목 관절에 더한다.
 * 의자 돌림 범위(±40°) 안에서 책상 쪽(모니터)을 보는 쪽으로 조금 쏠려 있다.
 */
export function sitterHeadPose(seconds: number): { yaw: number; pitch: number } {
  const t = Math.floor(seconds * SITTER.fps) / SITTER.fps;
  return {
    yaw: 0.12 * Math.sin(t * 0.5) + 0.05 * Math.sin(t * 1.3 + 1),
    pitch: 0.05 * Math.max(0, Math.sin(t * 0.8 + 2)) ** 2,
  };
}
