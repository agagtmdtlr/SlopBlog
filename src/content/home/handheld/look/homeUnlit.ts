import { Material } from '../../../../lib/scene';
import type { ImageTexture } from '../../../../lib/texture';
import type { LiveRgb, Rgb } from './homeMaterial';

/**
 * 빛을 받지 않는 소품 재질 값 묶음 (웹캠 표시등 따위). 색은 선형 RGB이고, 그리는 동안 바뀌면 `{ value }` 객체로 넘긴다.
 * scene 재질은 공용 `unlit` 타입이고, three 길은 `userData.homeUnlit`을 `MeshBasicMaterial`로 바꾼다 (`graphics/homeThree.ts`).
 * 톤 매핑을 건너뛰는지(`toneMapped: false`, 밝게 빛나는 점)와 더하기 섞기(`blending: 'additive'`, gpu 길은 셰이더가 알파를 곱한다)는 두 길이 같다.
 */
export interface HomeUnlitSpec {
  readonly color: Rgb | LiveRgb;
  /** 톤 매핑을 거치는지 (기본 true) */
  readonly toneMapped?: boolean;
  /** 색 그림 (물컵 바닥 그늘) */
  readonly map?: ImageTexture;
  /** 불투명도와 반투명으로 섞는지 (기본 1, 섞지 않는다) */
  readonly opacity?: number;
  readonly transparent?: boolean;
  /** 깊이를 쓰는지 (기본 true) */
  readonly depthWrite?: boolean;
  /** 섞는 법 (기본 보통 섞기. `additive`는 더하기, 시계 숫자 빛 번짐) */
  readonly blending?: 'additive';
  readonly label?: string;
}

/** 메인 방 빛 안 받는 재질 타입 이름 (gpu 길 `graphics/gpu/homeTypes.ts`의 `HOME_UNLIT_TYPE`, 셰이더 글을 three 길 번들에 넣지 않으려고 이름만 둔다) */
export const HOME_UNLIT_MATERIAL = 'home.unlit';

export function homeUnlitMaterial(spec: HomeUnlitSpec): Material {
  const material = new Material(HOME_UNLIT_MATERIAL, {}, spec.label ?? 'home-unlit');
  material.userData.homeUnlit = spec;
  if (spec.opacity !== undefined) material.set('opacity', spec.opacity);
  if (spec.toneMapped === false) material.set('toneMapped', 0);
  if (spec.blending === 'additive') material.set('additive', 1);
  if (spec.map) material.setTexture('map', spec.map).define('MAP', true);
  syncHomeUnlitMaterial(material);
  return material;
}

/** 바뀌는 색을 지금 값으로 다시 넣는다 */
export function syncHomeUnlitMaterial(material: Material): void {
  const spec = material.userData.homeUnlit as HomeUnlitSpec | undefined;
  if (!spec) return;
  material.set('color', 'value' in spec.color ? spec.color.value.slice(0, 3) : spec.color);
}
