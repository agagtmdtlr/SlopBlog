import { Vector3 } from 'three';
import { PBR_SCREEN_LIGHTS, type PbrScreenLights } from '../../../../lib/shading';
import { SCREEN_SHADOW } from './screenShadow';
import { TUNED } from '../tuning';

/**
 * 모니터 화면 빛 (2026-12-13 사용자 요청: 창빛·방 빛은 줄이고 모니터 화면 빛이 장면의 주인공 빛이 되게).
 * 두 CRT 화면을 공용 PBR의 화면 빛(앞쪽으로만 퍼지는 작은 면 광원)으로 넣는다. 빛 색은 화면 그림의 평균색을 따른다.
 * 세기·판 크기는 튜닝 `screenLight.intensity`·`size`다 (노을 창빛과 함께 보이게, 2026-12-13 사용자 요청).
 * 두 모니터 빛은 그림자를 드리운다 (`screenShadow.ts`, 2026-12-17 사용자 요청). 천장 등은 그림자 없이 비춘다.
 */

/** 판 크기 (월드, 튜닝 `screenLight.size`, 기본 화면 너비의 반쯤 1.6). 화면 바로 앞이 지나치게 밝지 않게 한다. 재질이 그리기마다 읽는다 */
const SIZE = {
  get value(): number {
    return TUNED.screenLight.size;
  },
  set value(_: number) {
    // 값은 튜닝에서만 바꾼다
  },
};

/** 모든 책상 소품 PBR 재질이 함께 참조하는 화면 빛. `handheldView`가 매 프레임 모니터 자리·방향·화면색을 넣는다 */
export const SCREEN_LIGHTS: PbrScreenLights & { count: { value: number } } = {
  count: { value: 0 },
  positions: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  normals: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3(0, 0, 1)),
  colors: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
  size: SIZE,
  shadow: SCREEN_SHADOW,
};

export { SCREEN_SAMPLE, averageLinearColor } from '../look/screenColor';
