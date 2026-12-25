import type { SphereHeightField } from '../../lib/heightField';
import { normalize, type Vec3 } from '../../lib/math/math';

/** 초점 구간을 정하는 튜닝 값 (`depthOfField` 페이지) */
export interface FocusRules {
  /** 초점 앞뒤로 선명한 거리. 초점 거리에서 화면에 보이는 높이의 반에 대한 몫 */
  readonly focusFront: number;
  readonly focusDepth: number;
  /** 아무리 다가가도 초점 앞뒤로 이만큼은 선명하다 (바탕 반지름 몫) */
  readonly focusKeep: number;
  /** 새 높이로 초점을 옮기는 시간 (초) */
  readonly focusEase: number;
}

/** 흐림을 맞춘 초점 거리: 처음 구도에서 행성 앞면까지. 이 거리에서 조리개 배율이 1이다 */
const REFERENCE_DISTANCE = 4.2;

/** 이번 프레임의 초점 */
export interface Focus {
  /** 선명한 구간 (카메라에서 잰 거리) */
  readonly near: number;
  readonly far: number;
  /** 조리개 배율. 초점 거리를 따라 커져, 다가가도 물러나도 화면에서 흐려지는 모습이 비슷하다 */
  readonly aperture: number;
}

/**
 * 미니어처 흐림의 초점 (docs/content/planet.md "디오라마 연출"): 화면 가운데에 놓인 땅이나 바다에 맞춘다.
 * 카메라는 늘 행성 가운데를 보므로 그 자리는 카메라 바로 아래다. 앞을 지나는 구름에는 맞추지 않는다. GPU와 DOM에 의존하지 않는다.
 */
export class PlanetFocus {
  /** 지금 초점이 놓인 높이 (행성 가운데에서 잰 반지름). 처음에는 곧바로 맞춘다 */
  private radius: number | null = null;

  constructor(
    private readonly field: SphereHeightField,
    private readonly planetRadius: number,
  ) {}

  /** 한 프레임 나아간 초점. `fovY`는 라디안 */
  update(seconds: number, eye: Vec3, fovY: number, seaLevel: number, rules: FocusRules): Focus {
    const surface = this.planetRadius + Math.max(seaLevel, this.field.heightAt(normalize(eye) as Vec3));
    // 산등성이를 넘을 때 초점이 튀지 않게 높이만 천천히 따라간다. 다가가고 물러나는 거리는 바로 따른다
    const follow = rules.focusEase > 0 ? 1 - Math.exp(-seconds / rules.focusEase) : 1;
    this.radius = this.radius === null ? surface : this.radius + (surface - this.radius) * follow;
    const distance = Math.hypot(...eye) - this.radius;
    const halfHeight = distance * Math.tan(fovY / 2);
    const keep = rules.focusKeep * this.planetRadius;
    return {
      near: distance - Math.max(keep, rules.focusFront * halfHeight),
      far: distance + Math.max(keep, rules.focusDepth * halfHeight),
      aperture: distance / (REFERENCE_DISTANCE * this.planetRadius),
    };
  }
}
