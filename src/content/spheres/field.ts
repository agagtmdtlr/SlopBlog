import { FIELD_MATERIALS } from './objects/materials';
import { pickField, type SphereField, type SphereFieldSpec } from './objects/sphereField';
import { TUNED } from './tuning';

/** 구체 들판의 배치 (docs/content/spheres.md). */

/** 튜닝 `field` 페이지의 값을 배치 값으로 */
export function fieldSpec(): SphereFieldSpec {
  const f = TUNED.field;
  return {
    count: f.count,
    seed: f.seed,
    halfSize: f.halfSize,
    clusterCount: f.clusterCount,
    clusterShare: f.clusterShare,
    clusterSpread: f.clusterSpread,
    radius: f.radius,
    shapeShare: f.shapeShare,
    palette: [f.paletteA, f.paletteB, f.paletteC, f.paletteD, f.paletteE],
    scatterColor: f.scatterColor,
    materialWeights: FIELD_MATERIALS.map((material) => TUNED.materials[material.id]),
  };
}

/** 배치를 구(임포스터 층)와 메시 모양(인스턴싱 층)으로 나눈다. */
export function splitField(field: SphereField): { spheres: SphereField; shapes: SphereField } {
  return { spheres: pickField(field, (kind) => kind === 0), shapes: pickField(field, (kind) => kind !== 0) };
}
