import { type Spring, stepSpring } from './cameraShake';

/**
 * 메인 카메라 둘러보기 (2026-12-23 사용자 요청: 책상 오른쪽에 침대를 놓았으니 카메라를 조금 돌려 볼 수 있게).
 * 빈 곳(누를 물건이 아닌 벽·바닥·책상 판·침대)을 끌면 카메라가 제자리에서 고개를 돌린다. 마우스와 터치 모두 된다. three.js·DOM 없이 각(라디안)만 낸다.
 * 화면 속 장면이 손가락을 따라가게 돌린다 (오른쪽으로 끌면 왼쪽을 본다). 놓으면 그 자리에 머문다 (페이지를 다시 열면 처음 구도).
 * 각은 `ShakePose`와 같은 뜻이다: `yaw` +는 왼쪽, `pitch` +는 위. 좌우는 책상 면 법선 둘레로 돌려 벽 세로선이 기울지 않는다 (`graphics/gpu/homeCamera.ts`).
 * docs/content/home/room.md "카메라"
 */
export const CAMERA_LOOK = {
  /**
   * 처음 구도에서 돌 수 있는 범위 (rad). 오른쪽으로 55°면 침대와 그 위 뒤 벽·오른쪽 벽의 포스터 무더기가 보이고 (2026-12-23 사용자 요청으로 침대 쪽 벽에
   * 포스터를 붙이며 40°에서 넓혔다), 왼쪽은 창 쪽으로 조금(7°)만. 위아래는 아래로 20°(침대 매트리스 가운데까지), 위로 10°(포스터 윗줄까지).
   * 이 안에서는 방 벽·천장·바닥만 보여 방 밖이 드러나지 않는다.
   */
  yaw: [-(55 * Math.PI) / 180, (7 * Math.PI) / 180],
  pitch: [-(20 * Math.PI) / 180, (10 * Math.PI) / 180],
  /** 끈 자리를 따라가는 용수철 (Hz, 감쇠비 1: 출렁임 없이 부드럽게 따라온다) */
  frequency: 4,
  damping: 1,
  /** 목표와 이만큼(rad) 안이고 이보다 느리면(rad/s) 다 따라온 것으로 보고 멈춘다 */
  settle: 0.0002,
  /** 이만큼(px) 넘게 움직여야 끌기로 본다 (빈 곳을 살짝 누른 것은 돌리지 않는다) */
  dragStart: 4,
} as const;

/** 둘러보기 한 축: 지금 각·빠르기(`x`·`v`)와 목표 */
export interface LookAxis extends Spring {
  goal: number;
}

/** 둘러보기 상태 (좌우·위아래) */
export interface CameraLook {
  readonly yaw: LookAxis;
  readonly pitch: LookAxis;
}

export const createCameraLook = (): CameraLook => ({ yaw: { x: 0, v: 0, goal: 0 }, pitch: { x: 0, v: 0, goal: 0 } });

const clamp = (value: number, [min, max]: readonly number[]) => Math.max(min, Math.min(max, value));

/**
 * 끈 거리로 정한 목표 각. `start`는 누를 때의 목표, `dx`·`dy`는 그때부터 끈 거리(px, 아래가 +),
 * `pixelsPerRadian`은 화면 가운데에서 1 라디안이 차지하는 픽셀(그림 너비 ÷ 가로 시야)이라 장면이 손가락을 따라간다.
 */
export function dragLook(start: { readonly yaw: number; readonly pitch: number }, dx: number, dy: number, pixelsPerRadian: number): { yaw: number; pitch: number } {
  const scale = Math.max(1, pixelsPerRadian);
  return { yaw: clamp(start.yaw + dx / scale, CAMERA_LOOK.yaw), pitch: clamp(start.pitch + dy / scale, CAMERA_LOOK.pitch) };
}

/** 목표를 정한다. `still`(움직임 줄이기)이면 따라가지 않고 바로 그 각으로 */
export function aimLook(look: CameraLook, goal: { readonly yaw: number; readonly pitch: number }, still: boolean): void {
  look.yaw.goal = clamp(goal.yaw, CAMERA_LOOK.yaw);
  look.pitch.goal = clamp(goal.pitch, CAMERA_LOOK.pitch);
  if (!still) return;
  for (const axis of [look.yaw, look.pitch]) {
    axis.x = axis.goal;
    axis.v = 0;
  }
}

/** `dt`초 목표를 따라간다. 아직 움직이면 true (다 따라왔으면 목표에 맞춰 멈춘다) */
export function stepLook(look: CameraLook, dt: number): boolean {
  let moving = false;
  for (const axis of [look.yaw, look.pitch]) {
    if (Math.abs(axis.x - axis.goal) < CAMERA_LOOK.settle && Math.abs(axis.v) < CAMERA_LOOK.settle) {
      moving ||= axis.x !== axis.goal || axis.v !== 0;
      axis.x = axis.goal;
      axis.v = 0;
      continue;
    }
    stepSpring(axis, axis.goal, dt, CAMERA_LOOK.frequency, CAMERA_LOOK.damping);
    moving = true;
  }
  return moving;
}

/** 세로 시야(rad)와 가로세로 비로 가로 시야 (rad) */
export const horizontalFov = (fovY: number, aspect: number): number => 2 * Math.atan(Math.tan(fovY / 2) * aspect);
