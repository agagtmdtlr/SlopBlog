import type { Texture } from 'three';
import type { PlasticOptions } from '../../../../lib/handheld/graphics/skin';
import { plasticSpec } from '../look/plastic';
import type { SceneLights } from '../../../../lib/shading';
import type { PbrMaterial } from './pbr';
import { homeMaterial } from './homeMaterial';
import { DUSK } from './duskRoom';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { SUN_SHADOW } from './sunShadow';

/**
 * 모든 파츠가 함께 쓰는 환경 큐브 맵 (공유 uniform). 렌더러가 생긴 뒤 `handheldView`가 노을 지는 방 맵을 그려 넣는다.
 * 넣기 전(세기 0)에는 공용 PBR의 하늘·땅 반구 앰비언트로 비춘다.
 */
export const ENVIRONMENT = {
  map: { value: null as Texture | null },
  maxLod: { value: 8 },
  intensity: { value: 0 },
};


/**
 * 메인 방의 장면 광원 묶음 (`lib/shading`의 `SceneLights`, docs/lib/sceneLights.md). 모든 소품 PBR 재질이 `lights`로 이 묶음 하나를 참조한다.
 * - 해: 왼쪽 창으로 드는 노을빛 (`DUSK`, 색·세기·방향은 튜닝 `windowSun`), 해 그림자(`SUN_SHADOW`), 창 구멍·커튼 가림 그림(`windowLightMask`)
 * - 판 광원: 모니터 화면 빛과 천장 등 (`SCREEN_LIGHTS`, 튜닝 `screenLight`·`ceilingLight`)
 * - 방 빛: 노을 지는 방 환경 맵 (`ENVIRONMENT`, 세기는 튜닝 `windowSun.room`)
 */
export const HOME_LIGHTS: SceneLights = {
  sun: {
    direction: DUSK.sunDirection,
    color: DUSK.sunColor,
    shadow: SUN_SHADOW,
    // 가림 그림은 TSL판 모듈을 받은 뒤에 만든다 (재질을 만들 때 읽는다)
    get mask() {
      return windowLightMask();
    },
  },
  ambient: { sky: DUSK.skyColor, ground: DUSK.groundColor },
  room: ENVIRONMENT,
  panels: SCREEN_LIGHTS,
};

export { ROOM_BOOST } from '../look/roomBoost';

export { plasticSpec } from '../look/plastic';

/** 게임기 플라스틱 재질 (three 길) */
export function plastic(options: PlasticOptions): PbrMaterial {
  return homeMaterial(plasticSpec(options));
}
