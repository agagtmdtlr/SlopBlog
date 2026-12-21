import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import type { ImageTexture } from '../../../../lib/texture';
import { homeMaterialSpec, type HomeMaterialSpec } from './homeMaterial';
import { ROOM_BOOST } from './roomBoost';

/**
 * 유선 이어폰 (모델 리소스 `handheld/earphones`, 저작권·출처는 `graphics/deskEarphones.ts`와 `credits.ts`). 모델 단위·재질 값은 두 길이 같이 쓴다.
 */
export const EARPHONES = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 매끈한 플라스틱 */
  roughness: 0.3,
  /** 빛줄기 밖에서 묻히지 않게 방 빛(환경 맵)에 곱하는 몫 (키보드의 `roomBoost`와 같은 꾀) */
  roomBoost: ROOM_BOOST.earphones,
} as const;

/** 이어폰 모델 리소스 이름 */
export const EARPHONES_MODEL = { asset: 'handheld/earphones' } as const;

/** 이어폰 재질 값 묶음: 모델에 든 바탕 그림을 입힌 매끈한 플라스틱 (three 길 `deskEarphones.ts`의 `material`과 같은 값, 슬롯 재질) */
export function earphonesSpec(map: ImageTexture | null): HomeMaterialSpec {
  return homeMaterialSpec({
    color: [1, 1, 1],
    roughness: EARPHONES.roughness,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: 'plasticGlossy',
    metersPerUnit: 0.09,
    map,
    roomBoost: EARPHONES.roomBoost,
    slotted: true,
  });
}
