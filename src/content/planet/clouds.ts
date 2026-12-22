import { createRandom } from '../../lib/math/random';

/**
 * 행성 둘레를 도는 구름 띠 (docs/content/planet.md "구름 띠", 4단계 디오라마 연출). 씨앗으로 구름 자리와 뭉게 모양을 정하고,
 * 구름은 행성 축(+Y) 둘레를 저마다 조금 다른 빠르기로 돈다. GPU와 DOM에 의존하지 않는다.
 */

/** 구름 한 덩이를 이루는 뭉게 하나 (구름 자리 기준, 크기 1 단위: x가 옆, y가 위(바깥), z가 앞) */
export interface Puff {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/** 구름 한 덩이 */
export interface Cloud {
  /** 처음 자리 (도) */
  readonly latitude: number;
  readonly longitude: number;
  /** 긴 쪽이 향하는 방향 (라디안) */
  readonly heading: number;
  /** 가운데에서 구름 가운데까지 (바탕 반지름 1 기준) */
  readonly orbit: number;
  /** 크기 (월드 단위, 뭉게 단위에 곱한다) */
  readonly size: number;
  /** 도는 빠르기 (라디안/초, 행성 축 둘레) */
  readonly speed: number;
  readonly puffs: readonly Puff[];
}

/** 구름 규칙 (튜닝 `clouds` 페이지) */
export interface CloudRules {
  readonly enabled: boolean;
  readonly seed: number;
  readonly count: number;
  /** 땅 바탕(반지름 1) 위 구름 높이 */
  readonly height: number;
  /** 구름마다 높이를 흔드는 양 */
  readonly heightJitter: number;
  /** 구름 크기 (월드 단위) */
  readonly size: number;
  /** 구름이 떠다니는 위도 띠 (적도에서 ± 도) */
  readonly band: number;
  /** 도는 빠르기 (라디안/초) */
  readonly speed: number;
}

/** 해 그림자 상자 안에 들도록 구름 바깥 끝을 이 반지름 아래로 둔다 (`graphics/gpu/planetGpuScene.ts`의 상자 반폭 `SHADOW_HALF` 1.32) */
export const CLOUD_LIMIT = 1.3;

/** 구름 띠를 만든다. 같은 규칙·씨앗이면 늘 같다 */
export function cloudBand(rules: CloudRules): Cloud[] {
  if (!rules.enabled) return [];
  const random = createRandom(Math.round(rules.seed) * 6151 + 17);
  const count = Math.max(0, Math.round(rules.count));
  const clouds: Cloud[] = [];
  for (let i = 0; i < count; i++) {
    // 경도는 고르게 나누고 조금 흔들어 한쪽에 몰리지 않게 한다
    const longitude = ((i + 0.5 + (random() - 0.5) * 0.7) / count) * 360 - 180;
    const latitude = (random() * 2 - 1) * rules.band;
    const heading = Math.PI / 2 + (random() - 0.5) * 0.6;
    const size = rules.size * (0.7 + random() * 0.6);
    const orbit = Math.min(1 + rules.height + (random() * 2 - 1) * rules.heightJitter, CLOUD_LIMIT - size * 1.2);
    const speed = rules.speed * (0.8 + random() * 0.4);
    const puffs: Puff[] = [];
    const n = 3 + Math.floor(random() * 3);
    for (let p = 0; p < n; p++) {
      const t = n === 1 ? 0 : p / (n - 1) - 0.5;
      // 가운데가 크고 높은 뭉게, 양끝이 작고 낮은 뭉게
      const middle = 1 - Math.abs(t) * 1.2;
      puffs.push({
        x: t * 1.6 + (random() - 0.5) * 0.25,
        y: middle * 0.25 + (random() - 0.5) * 0.1,
        z: (random() - 0.5) * 0.45,
        radius: 0.42 + middle * 0.3 + random() * 0.12,
      });
    }
    clouds.push({ latitude, longitude, heading, orbit, size, speed, puffs });
  }
  return clouds;
}
