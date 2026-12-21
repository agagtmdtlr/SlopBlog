import type { Vec3 } from '../../../../lib/math';

/**
 * 모니터 화면 빛 그림자 가운데 three 없는 몫 (docs/plans/webgpuPort/homePort.md "빛"): 그림 크기, 카메라 값, 읽는 값, 화면 자리에서 카메라를 놓는 셈.
 * three 길(`graphics/screenShadow.ts`, 깊이 그림 한 장을 가로 칸으로 나눈다)과 gpu 길(`graphics/gpu/screenShadow.ts`, lib `PanelShadowFeature`의 층)이 같은 값을 쓴다.
 * 왜 이렇게 놓는지는 `graphics/screenShadow.ts` 머리 설명에 있다 (2026-12-17 사용자 요청).
 */
export const SCREEN_SHADOW_LOOK = {
  /** 그림자를 쓰는 모니터 수 (앞쪽 화면 빛부터). three 길 `PBR_SCREEN_SHADOWS`와 같다 (`screenShadow.test.ts`가 맞춰 본다) */
  monitors: 2,
  /** 모니터 하나의 깊이 그림 한 변 (픽셀). 화면 빛은 넓은 판 광원이라 그림자가 무르고, 모바일 메모리를 아끼려 작게 둔다 */
  tile: 512,
  /** 카메라 시야각 (도). 원근 카메라는 180°를 못 보므로 `tilt`만큼 아래로 기울여 위로 20°부터 바로 아래를 넘는 곳까지 덮는다 */
  fov: 130,
  /** 카메라를 책상 쪽으로 기울이는 각 (도, 2026-12-17 사용자 지적: 모니터 빛이 책상 아래까지 닿았다) */
  tilt: 45,
  /** 카메라를 화면 앞으로 띄우는 거리 (월드, 1 = 9cm). 화면 유리와 앞 베젤이 깊이 그림을 덮지 않게 한다 */
  lift: 0.25,
  near: 0.1,
  /** 방 맞은편 벽까지 (월드). 방 상자는 `room.ts`의 `ROOM` */
  far: 40,
  /** 깊이 치우침. 원근 깊이라 먼 곳의 깊이 칸이 커서 비교 여유는 거의 법선 쪽 밀기로 준다 */
  bias: 0.0002,
  /** 법선 쪽으로 밀어 읽는 거리 (월드) */
  normalBias: 0.04,
} as const;

/** 화면 빛 그림자 카메라 하나: 보는 자리, 보는 곳, 위쪽 (월드) */
export interface ScreenShadowPose {
  readonly eye: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
}

/**
 * 화면 빛 자리(월드 화면 가운데)와 앞쪽(`normal`)에서 그림자 카메라를 놓는다: 앞으로 `lift`만큼 띄우고, `deskUp`(책상 면 법선) 반대쪽으로 `tilt`만큼 기울여 본다.
 * 위쪽은 `deskUp`이다. 셈은 three 길이 하던 순서 그대로다 (앞쪽 정규화 → 띄운 자리 → 그 자리에서 cos·sin만큼 더한 곳을 본다).
 */
export function screenShadowPose(position: Vec3, normal: Vec3, deskUp: Vec3): ScreenShadowPose {
  // three `Vector3.normalize`와 같은 셈: 길이의 역수를 곱한다
  const inverse = 1 / (Math.sqrt(normal[0] * normal[0] + normal[1] * normal[1] + normal[2] * normal[2]) || 1);
  const forward: Vec3 = [normal[0] * inverse, normal[1] * inverse, normal[2] * inverse];
  const { lift } = SCREEN_SHADOW_LOOK;
  const eye: Vec3 = [position[0] + forward[0] * lift, position[1] + forward[1] * lift, position[2] + forward[2] * lift];
  const tilt = (SCREEN_SHADOW_LOOK.tilt * Math.PI) / 180;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const target: Vec3 = [eye[0] + forward[0] * c - deskUp[0] * s, eye[1] + forward[1] * c - deskUp[1] * s, eye[2] + forward[2] * c - deskUp[2] * s];
  return { eye, target, up: [deskUp[0], deskUp[1], deskUp[2]] };
}
