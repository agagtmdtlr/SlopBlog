import type { Material } from '../../../../lib/scene';
import { homeMaterialSpec, type HomeMaterialOptions, type HomeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { MONITOR } from './monitor';

/**
 * 모니터 케이스와 한 벌인 회백색 플라스틱 소품(스피커, 컴퓨터 본체, 라디오)의 재질 값 묶음.
 * 방 빛은 모니터와 같은 배율(`MONITOR.roomBoost`)로 받아 남색 그늘에서도 케이스끼리 같은 밝기로 보인다. 색을 주지 않으면 회색이다.
 */
export type CaseMaterialOptions = Pick<HomeMaterialOptions, 'color' | 'srgb' | 'surface' | 'roughness' | 'emissive' | 'map' | 'wear'> & {
  readonly surface: number;
  readonly roughness: number;
  /** 바탕 그림 밝기를 요철로 쓰는 높이 (미터) */
  readonly bump?: number;
};

export function caseMaterialSpec(options: CaseMaterialOptions): HomeMaterialSpec {
  const { bump, ...rest } = options;
  return homeMaterialSpec({ ...rest, emissive: options.emissive ?? [0, 0, 0], map: options.map ?? null, mapBump: bump ?? 0, roomBoost: MONITOR.roomBoost }, [0.5, 0.5, 0.5]);
}

/** 케이스 scene 재질 */
export function caseSceneMaterial(options: CaseMaterialOptions): Material {
  return homeSceneMaterial(caseMaterialSpec(options));
}
