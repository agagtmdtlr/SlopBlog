import { fbm, gradientNoise, surfaceNormal, type SphereHeightField, type Vec3 } from '../../lib/heightField';
import { createRandom } from '../../lib/math/random';

/**
 * 저절로 자라는 숲 (docs/content/planet/objects.md "숲"). 2026-12-21 사용자 결정: 숲은 자동으로 자라고 건물은 손으로 놓는다.
 * 구 위에 고르게 흩은 후보 자리마다 높이·기울기·뭉치 노이즈·씨앗으로 나무를 세울지 정한다. 같은 땅·규칙·씨앗이면 늘 같은 숲이다.
 * 땅을 고치면 다시 뿌린다. GPU와 DOM에 의존하지 않는다.
 */

export type TreeKind = 'pine' | 'roundTree';

/** 나무 한 그루 */
export interface Tree {
  readonly kind: TreeKind;
  /** 표면 방향 (단위 벡터, 가운데가 원점) */
  readonly direction: Vec3;
  /** 돌린 방향 (라디안) */
  readonly heading: number;
  /** 크기 (1이 손으로 놓는 나무의 기본 크기) */
  readonly size: number;
  /** 잎 색 흔들림 (-1~1) */
  readonly tint: number;
}

/** 숲 규칙 (튜닝 `forest` 페이지) */
export interface ForestRules {
  readonly enabled: boolean;
  readonly seed: number;
  /** 구 전체에 흩는 후보 자리 수 */
  readonly candidates: number;
  /** 알맞은 자리에 나무가 설 몫 (0~1) */
  readonly density: number;
  /** 뭉치 노이즈의 문턱 (-1~1). 클수록 숲이 작은 무리로 갈라진다 */
  readonly clump: number;
  /** 뭉치 노이즈 크기 (구 반지름 1에 들어가는 무늬 수) */
  readonly clumpScale: number;
  /** 나무가 서는 가장 낮은 높이 (해수면 위) */
  readonly shore: number;
  /** 나무가 서는 가장 높은 높이 (해수면 위) */
  readonly treeLine: number;
  /** 이 높이 (해수면 위)부터 뾰족한 나무가 많아진다 */
  readonly pineLine: number;
  /** 나무가 서는 가장 가파른 기울기 (법선과 위의 cos, 1이 평지) */
  readonly flatness: number;
  readonly sizeMin: number;
  readonly sizeMax: number;
  /** 손으로 놓은 소품 둘레에서 비우는 거리 (구 반지름 1의 호 길이) */
  readonly clear: number;
}

/** 한 번에 세우는 나무의 가장 많은 수 (그리기 비용 상한) */
export const MAX_TREES = 6000;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * 숲을 뿌린다. `seaLevel`은 바탕 반지름에서의 해수면, `keepOut`은 비울 소품 자리의 표면 방향들이다.
 * 후보는 피보나치 나선으로 고르게 흩고 씨앗으로 조금 흔든다 (한 칸 간격의 0.35배까지)
 */
export function scatterForest(field: SphereHeightField, rules: ForestRules, seaLevel: number, keepOut: readonly Vec3[] = [], radius = 1): Tree[] {
  if (!rules.enabled || rules.density <= 0) return [];
  const count = Math.max(1, Math.round(rules.candidates));
  const seed = Math.round(rules.seed);
  const random = createRandom(seed * 7919 + 101);
  const noise = gradientNoise(seed + 4049);
  const spacing = Math.sqrt((4 * Math.PI) / count);
  const jitter = spacing * 0.35;
  const clearCos = Math.cos(rules.clear);
  const trees: Tree[] = [];
  for (let i = 0; i < count && trees.length < MAX_TREES; i++) {
    // 난수는 자리마다 같은 수만큼 뽑아 규칙이 바뀌어도 다른 자리의 운이 밀리지 않게 한다
    const jx = random() * 2 - 1;
    const jy = random() * 2 - 1;
    const luck = random();
    const kindLuck = random();
    const sizeLuck = random();
    const heading = random() * Math.PI * 2;
    const tint = random() * 2 - 1;

    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const a = i * GOLDEN_ANGLE;
    let d: Vec3 = [Math.cos(a) * ring, y, Math.sin(a) * ring];
    // 접평면 두 축으로 흔든다
    const e1: Vec3 = Math.abs(d[1]) < 0.9 ? normalize([d[2], 0, -d[0]]) : normalize([0, -d[2], d[1]]);
    const e2: Vec3 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    d = normalize([d[0] + (e1[0] * jx + e2[0] * jy) * jitter, d[1] + (e1[1] * jx + e2[1] * jy) * jitter, d[2] + (e1[2] * jx + e2[2] * jy) * jitter]);

    const above = field.heightAt(d) - seaLevel;
    if (above < rules.shore || above > rules.treeLine) continue;
    if (keepOut.some((k) => dot(k, d) > clearCos)) continue;
    const s = rules.clumpScale;
    const clump = fbm(noise, d[0] * s, d[1] * s, d[2] * s, 3);
    // 문턱 위로 0.25만큼에 걸쳐 숲이 짙어지고, 나무 띠 위 끝에서는 성기게 된다
    const edge = 1 - smoothstep(rules.treeLine * 0.75, rules.treeLine, above);
    const chance = rules.density * smoothstep(rules.clump, rules.clump + 0.25, clump) * edge;
    if (luck >= chance) continue;
    const normal = surfaceNormal(field, radius, d);
    if (dot(normal, d) < rules.flatness) continue;
    // 높을수록 뾰족한 나무가 많다
    const pineShare = 0.2 + 0.7 * smoothstep(rules.pineLine * 0.6, rules.pineLine * 1.4, above);
    const kind: TreeKind = kindLuck < pineShare ? 'pine' : 'roundTree';
    const size = (rules.sizeMin + (rules.sizeMax - rules.sizeMin) * sizeLuck) * (0.75 + 0.25 * edge);
    trees.push({ kind, direction: d, heading, size, tint });
  }
  return trees;
}

function normalize([x, y, z]: Vec3): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
