import { Box3, Group, Matrix4, Mesh, Vector3 } from 'three';
import { surfaceAxes } from '../../../lib/editable';
import type { SphereHeightField } from '../../../lib/heightField';
import { pickIndex, type PropKind } from '../../../lib/props';
import { ACCENT_ROUGHNESS, PROP_LINEAR, PropShapes, type BuiltProp } from '../../../lib/props/graphics/propShapes';
import type { KindDef, Kinds, Spot } from '../../../lib/sceneObjects';
import { type SceneLights } from '../../../lib/shading';
import { PLANET_RADIUS } from '../objects/terrain';
import { KIND_SPECS, type RockShape, type SizeShape } from '../placement';

/**
 * 손으로 놓는 소품 (docs/content/planet.md "소품"). 모양은 공용 소품(`lib/props`, 어느 씬에서나 쓴다)이고,
 * 한 칸 `UNIT`(월드 단위)으로 짓고 모양 값 `size`로 키운다.
 * 자리는 위도·경도·방향이고, 높이는 그 자리 땅(`SphereHeightField`)을 따라 땅을 고치면 `refit`으로 다시 앉는다.
 */

/** 소품 모양의 한 칸 (월드 단위). 작은 집이 약 3칸 높이다 */
export const UNIT = 0.012;
/** 비탈에서 떠 보이지 않게 땅에 묻는 깊이 (칸) */
const SINK = 0.25;

/** 파스텔 색 (선형). 저절로 자라는 숲도 나무 색을 여기서 가져간다 (`lib/props`) */
export const COLORS = PROP_LINEAR;
export { treeParts } from '../../../lib/props/graphics/propShapes';

/** 행성에서 바꿀 수 있는 색 부분: 집 지붕은 id로 셋 중 하나, 나머지는 종류의 색 */
const accentColor = (kind: PropKind, id: string): readonly [number, number, number] =>
  kind === 'house'
    ? COLORS.roofs[pickIndex(id, COLORS.roofs.length)]
    : kind === 'lighthouse'
      ? COLORS.towerRed
      : kind === 'pine'
        ? COLORS.pine
        : kind === 'roundTree'
          ? COLORS.leaf
          : COLORS.rock;

/** 소품 한 개: 모양 무리와 그 크기 */
export interface Prop {
  readonly group: Group;
  readonly size: number;
}

/** 위도·경도·방향의 땅 위 행렬 (모양의 y가 위, x가 옆, -z가 앞) */
export function propMatrix(field: SphereHeightField, [latitude, longitude, heading]: Spot, size: number, out = new Matrix4()): Matrix4 {
  const { up, front, side } = surfaceAxes(latitude, longitude, heading);
  const r = PLANET_RADIUS + field.heightAt(up) - SINK * UNIT * size;
  const scale = UNIT * size;
  const x = new Vector3(...side).multiplyScalar(scale);
  const y = new Vector3(...up).multiplyScalar(scale);
  const z = new Vector3(...front).multiplyScalar(-scale);
  return out.makeBasis(x, y, z).setPosition(up[0] * r, up[1] * r, up[2] * r);
}

/** 손으로 놓는 소품의 모양과 재질. 재질은 색마다 한 벌을 함께 쓴다 */
export class PlanetProps {
  readonly kinds: Kinds;
  private readonly shapes: PropShapes;
  private readonly built: BuiltProp[] = [];

  constructor(
    private readonly field: SphereHeightField,
    lights: SceneLights,
  ) {
    const shapes = (this.shapes = new PropShapes(lights));
    const built = this.built;
    const place = (prop: Prop, spot: Spot) => {
      prop.group.matrixAutoUpdate = false;
      propMatrix(this.field, spot, prop.size, prop.group.matrix);
      prop.group.matrixWorldNeedsUpdate = true;
    };
    const kind = <P extends SizeShape>(name: PropKind, seedOf: (params: P) => number = () => 1): KindDef<P, Prop> => ({
      ...(KIND_SPECS[name] as never as KindDef<P, Prop>),
      params: KIND_SPECS[name].params as never,
      build({ id, params }, spot) {
        const made = shapes.build(name, shapes.material(accentColor(name, id), ACCENT_ROUGHNESS[name]), seedOf(params));
        built.push(made);
        const prop = { group: made.group, size: params.size };
        prop.group.name = id;
        place(prop, spot);
        return prop;
      },
      place,
      bounds({ group }) {
        group.updateWorldMatrix(true, true);
        const box = new Box3();
        const toGroup = group.matrixWorld.clone().invert();
        const part = new Box3();
        group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.geometry.computeBoundingBox();
          box.union(part.copy(o.geometry.boundingBox!).applyMatrix4(new Matrix4().multiplyMatrices(toGroup, o.matrixWorld)));
        });
        return { min: box.min.toArray(), max: box.max.toArray(), matrix: group.matrixWorld.elements };
      },
    });
    this.kinds = {
      house: kind('house'),
      lighthouse: kind('lighthouse'),
      pine: kind('pine'),
      roundTree: kind('roundTree'),
      rock: kind<RockShape>('rock', (params) => params.seed),
    };
  }

  dispose(): void {
    for (const built of this.built) built.dispose();
    this.shapes.dispose();
  }
}
