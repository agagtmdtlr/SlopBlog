import { BoxGeometry, type BufferGeometry, Group, type Material, Mesh } from 'three';
import { resourceCache, resourceKey } from '../../../../lib/resourceCache';
import { cachedGeometry } from '../../../../lib/resourceCache/graphics/geometry';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { homeMaterial } from './homeMaterial';
import { DESK, finishSpec, studentDeskNode, type FinishOptions } from '../look/studentDesk';
import { homeThreeObject } from './homeThree';

export {
  DESK,
  DESK_COLORS,
  DESK_EDGES,
  SceneParts,
  drawLaminate,
  drawSpeckle,
  finishMaterial,
  finishSpec,
  knitColorMap,
  knitNormalMap,
  planarUv,
  studentDeskNode,
  textureOf,
  type FinishOptions,
} from '../look/studentDesk';

/**
 * 학생 책상의 three 길 (치수·그림·재질 값 묶음·모양은 `look/studentDesk.ts` 한 벌).
 * 아직 옮기지 않은 소품이 쓰는 three 재질(`finish`)과 상자 묶음(`Parts`)도 여기 남는다.
 */

/** 면 방향에 맞춰 판 좌표를 그대로 UV로 쓴다 (three 판, `look/studentDesk.ts`의 `planarUv`와 같은 식) */
function planarUvThree(geometry: BufferGeometry, tile: number): BufferGeometry {
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const [u, v] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ay >= ax ? [p.getX(i), p.getZ(i)] : [p.getY(i), p.getZ(i)];
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** 책상·방·벽 소품 재질 (three 길) */
export function finish(o: FinishOptions): Material {
  return homeMaterial(finishSpec(o));
}

/** 상자를 모아 짓는 three 묶음 (아직 옮기지 않은 소품용. 옮긴 소품은 `SceneParts`) */
export class Parts {
  readonly group = new Group();

  /** 상자: x·y·z 범위 (판 좌표) */
  box(x: readonly [number, number], y: readonly [number, number], z: readonly [number, number], material: Material, radius = 0, tile: number = DESK.tile): Mesh {
    const w = x[1] - x[0];
    const d = y[1] - y[0];
    const h = z[1] - z[0];
    const corner = Math.min(radius, w / 2, d / 2, h / 2);
    const q = (value: number) => Math.round(value * 1e5) / 1e5;
    const geometry =
      radius > 0
        ? cachedGeometry(
            resourceCache(),
            { id: `home/rbox-${q(w)}x${q(d)}x${q(h)}-${q(corner)}`, key: resourceKey(q(w), q(d), q(h), q(corner)) },
            () => new RoundedBoxGeometry(q(w), q(d), q(h), 4, q(corner)),
          )
        : new BoxGeometry(w, d, h);
    geometry.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
    const mesh = new Mesh(planarUvThree(geometry, tile), material);
    mesh.castShadow = true;
    this.group.add(mesh);
    return mesh;
  }
}

export interface StudentDesk {
  /** 책상 (상판·서랍장·옆판·가림판). 편집기에서 고르는 대상 */
  readonly desk: Group;
}

export function createStudentDesk(): StudentDesk {
  return { desk: homeThreeObject(studentDeskNode()) as Group };
}
