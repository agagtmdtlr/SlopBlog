import { Matrix4, type Vec3 } from '../../../../lib/math';
import { TextureRef } from '../../../../lib/scene';
import { POSE } from '../layout';
import { TUNED } from '../tuning';
import { WINDOW } from './room';

/**
 * 메인 방 빛 가운데 three 없는 몫 (docs/plans/webgpuPort/homePort.md "빛"): 해 방향, 창빛 가림 그림의 자리, gpu 길이 재질에 꽂는 그림 이름표와 방 빛 세기.
 * three 길 광원 묶음(`graphics/materials.ts`의 `HOME_LIGHTS`)과 창빛 그림(`graphics/windowLight.ts`)이 같은 값을 쓴다.
 * 판 좌표: x 오른쪽, y 안쪽(벽 쪽), z 위. 월드는 판을 x축으로 −`POSE.tiltX` 눕힌 것이다.
 */

/**
 * 해가 있는 쪽 (판 좌표, 정규화). 왼쪽 앞에서 낮게(약 22°) 들어와 빛이 책상을 오른쪽 뒤로 비스듬히 가로질러 뒤 벽에 닿는다.
 * 값은 튜닝 `windowSun.direction`(기본 (-0.871, -0.317, 0.375))이고 처음 한 번 읽는다 (가림 그림·그림자를 이 방향으로 맞추므로 바꾸면 다시 불러온다).
 */
export const SUN_ON_DESK: Vec3 = unit(TUNED.windowSun.direction);

/** 길이 1로 (three `Vector3.normalize`와 같은 셈: 제곱합의 제곱근의 역수를 곱한다) */
function unit([x, y, z]: readonly number[]): Vec3 {
  const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
  return [x * k, y * k, z * k];
}

/** 창빛 가림 그림이 덮는 창 면 범위: 창 구멍 둘레에 여백을 두어 커튼 자락이 다 들어오게 한다 */
const MARGIN = 1.5;
export const WINDOW_MASK_AREA = {
  y: [WINDOW.y[0] - MARGIN, WINDOW.y[1] + MARGIN],
  z: [WINDOW.z[0] - MARGIN, WINDOW.z[1] + MARGIN],
} as const;

/**
 * 월드 자리 → 창빛 가림 그림 uv: 판 좌표 한 점을 해 쪽으로 곧게 거슬러 창 면(x = `WINDOW.wallX`)에 닿은 y·z를 그림 범위로 나눈다.
 * 판 좌표 p: 창 면 y = p.y + a (wallX − p.x), z = p.z + b (wallX − p.x) (a = sun.y / sun.x, b = sun.z / sun.x)
 */
export function windowMaskMatrix(sun: Vec3 = SUN_ON_DESK): Matrix4 {
  const a = sun[1] / sun[0];
  const b = sun[2] / sun[0];
  const w = WINDOW.wallX;
  const { y, z } = WINDOW_MASK_AREA;
  const ku = 1 / (y[1] - y[0]);
  const kv = 1 / (z[1] - z[0]);
  const onDesk = new Matrix4().set(-a * ku, ku, 0, (a * w - y[0]) * ku, -b * kv, 0, kv, (b * w - z[0]) * kv, 0, 0, 0, 0, 0, 0, 0, 1);
  // 월드 → 판 좌표: 책상 판은 x축으로 −tiltX 눕혀 있다 (`deskScene.ts`)
  return onDesk.multiply(new Matrix4().makeRotationX(POSE.tiltX));
}

/**
 * 창으로 든 노을이 공기 중에 보이는 빛 상자 (책상 판 좌표, 게임기 너비 1). z는 책상 면에서 위로 잰 높이.
 * 왼쪽 창 벽에서 책상 위 공간을 지나 뒤 벽까지 덮는다 (2026-12-13, 방과 창을 만들며 게임기 둘레에서 넓혔다). 후처리 빛줄기가 두 길에서 읽는다.
 */
export const LIGHT_SHAFT_BOX = { x: [-8.5, 14], y: [-9, 4.2], z: [0, 15] } as const;

/** gpu 길 재질이 꽂는 그림 이름표: 방 환경 큐브 맵과 창빛 가림 그림. 그리는 쪽이 실제 그림을 단다 */
export const HOME_ENVIRONMENT = new TextureRef('home room environment', 'cube');
export const HOME_LIGHT_MASK = new TextureRef('home window light mask');
/**
 * 커튼 뒤 창 구멍 그림 (커튼 비침이 직사광 가림으로 읽는다: 창이면 노을이 배어 나오고 벽이면 어둡다, three 길 `curtainLightMask`).
 * 자리는 창빛 가림 그림과 같은 행렬(`windowMaskMatrix`)이다. gpu 길 보기가 이 이름표에 그림을 단다
 */
export const HOME_CURTAIN_MASK = new TextureRef('home curtain light mask');

/** 방 빛(환경 맵) 세기와 가장 흐린 밉 단계. gpu 길 보기가 튜닝(`windowSun.room`)과 구운 큐브로 고친다 */
export const HOME_ROOM = {
  intensity: { value: 0 },
  maxLod: { value: 8 },
};
