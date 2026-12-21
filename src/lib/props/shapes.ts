import {
  boxGeometry,
  coneGeometry,
  cylinderGeometry,
  dodecahedronGeometry,
  icosahedronGeometry,
  mergeGeometries,
  type Geometry,
} from '../geometry';
import { srgbToLinear } from '../math/color';
import type { Vec3 } from '../math/math';
import { createRandom } from '../math/random';
import { hexRgb, PROP_COLORS, type PropKind } from '.';

/**
 * 공용 소품의 모양, three 없는 판 (docs/lib/props.md "두 그리기 길"): `lib/geometry`로 짓는 조각 목록이다.
 * three 길 `graphics/propShapes.ts`와 같은 도형·자리·색이고, gpu 길(`lib/scene`)이 조각마다 메시를 단다. 칸 단위, 밑동이 원점이다.
 */

/** sRGB 16진 → 선형 RGB */
export const linearHex = (hex: number): Vec3 => {
  const [r, g, b] = hexRgb(hex);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
};

/** 파스텔 색 (선형, three 길 `PROP_LINEAR`와 같다) */
export const PROP_LINEAR_COLORS = {
  wall: linearHex(PROP_COLORS.wall),
  roofs: PROP_COLORS.roofs.map(linearHex),
  door: linearHex(PROP_COLORS.door),
  trunk: linearHex(PROP_COLORS.trunk),
  pine: linearHex(PROP_COLORS.pine),
  leaf: linearHex(PROP_COLORS.leaf),
  rock: linearHex(PROP_COLORS.rock),
  towerWhite: linearHex(PROP_COLORS.towerWhite),
  towerRed: linearHex(PROP_COLORS.towerRed),
  lamp: linearHex(PROP_COLORS.lamp),
} as const;

/** 소품 조각 하나: 도형, 재질(바꿀 수 있는 색 `accent` 또는 고정 색·거칠기), 소품 안 자리 */
export interface PropPart {
  readonly geometry: Geometry;
  readonly material: 'accent' | { readonly color: Vec3; readonly roughness: number };
  readonly position: Vec3;
}

/** 낮은 폴리곤 조각: 면마다 법선을 따로 두고 (색인 없는 도형) 자리를 옮긴다 */
function flatPiece(geometry: Geometry, x = 0, y = 0, z = 0): Geometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.translate(x, y, z);
  return flat.computeVertexNormals();
}

/** 나무 한 그루의 줄기와 잎 도형 (three 길 `treeParts`와 같다) */
export function treeShapes(kind: 'pine' | 'roundTree'): { trunk: Geometry; crown: Geometry } {
  if (kind === 'pine') {
    const tiers: [number, number, number][] = [
      [1.0, 1.6, 1.3],
      [0.8, 1.4, 2.0],
      [0.55, 1.2, 2.6],
    ];
    return {
      trunk: flatPiece(cylinderGeometry({ radiusTop: 0.15, radiusBottom: 0.2, height: 0.9, radialSegments: 6 }), 0, 0.45, 0),
      crown: mergeGeometries(tiers.map(([radius, height, y]) => flatPiece(coneGeometry({ radius, height, radialSegments: 7 }), 0, y, 0))),
    };
  }
  const crown = icosahedronGeometry({ radius: 1.1, detail: 0 }).scale(1, 0.9, 1);
  return {
    trunk: flatPiece(cylinderGeometry({ radiusTop: 0.18, radiusBottom: 0.24, height: 1.1, radialSegments: 6 }), 0, 0.55, 0),
    crown: mergeGeometries([flatPiece(crown, 0, 1.85, 0), flatPiece(icosahedronGeometry({ radius: 0.6, detail: 0 }), 0.55, 2.35, 0.2)]),
  };
}

/** 종류 하나의 조각들 (three 길 `PropShapes.build`와 같은 도형·자리). `seed`는 바위 모양 */
export function propParts(kind: PropKind, seed = 1): PropPart[] {
  const shape = (geometry: Geometry): Geometry => (geometry.index ? geometry.toNonIndexed() : geometry).computeVertexNormals();
  const fixed = (color: Vec3, roughness = 0.8) => ({ color, roughness });
  const c = PROP_LINEAR_COLORS;
  switch (kind) {
    case 'house': {
      // 지붕: 세모 기둥 (옆으로 눕힌 세 모 원기둥, 꼭짓점이 위)
      const roof = cylinderGeometry({ radiusTop: 1.3, radiusBottom: 1.3, height: 2.8, radialSegments: 3, heightSegments: 1, thetaStart: Math.PI / 2 }).rotateZ(Math.PI / 2);
      return [
        { geometry: shape(boxGeometry({ width: 2.4, height: 1.6, depth: 1.8 })), material: fixed(c.wall), position: [0, 0.8, 0] },
        { geometry: shape(roof), material: 'accent', position: [0, 1.6 + 0.65, 0] },
        { geometry: shape(boxGeometry({ width: 0.5, height: 0.8, depth: 0.08 })), material: fixed(c.door), position: [0.4, 0.4, -0.92] },
        { geometry: shape(boxGeometry({ width: 0.35, height: 0.9, depth: 0.35 })), material: fixed(c.wall), position: [-0.7, 2.5, 0.3] },
      ];
    }
    case 'lighthouse':
      return [
        { geometry: shape(cylinderGeometry({ radiusTop: 0.55, radiusBottom: 0.8, height: 4, radialSegments: 10 })), material: fixed(c.towerWhite), position: [0, 2, 0] },
        ...[1.3, 2.7].map((y): PropPart => ({
          geometry: shape(cylinderGeometry({ radiusTop: 0.66 - y * 0.045, radiusBottom: 0.7 - y * 0.045, height: 0.55, radialSegments: 10 })),
          material: 'accent',
          position: [0, y, 0],
        })),
        { geometry: shape(cylinderGeometry({ radiusTop: 0.5, radiusBottom: 0.5, height: 0.6, radialSegments: 10 })), material: fixed(c.lamp, 0.3), position: [0, 4.3, 0] },
        { geometry: shape(coneGeometry({ radius: 0.75, height: 0.7, radialSegments: 10 })), material: 'accent', position: [0, 4.95, 0] },
      ];
    case 'pine':
    case 'roundTree': {
      const { trunk, crown } = treeShapes(kind);
      return [
        { geometry: trunk, material: fixed(c.trunk), position: [0, 0, 0] },
        { geometry: crown, material: 'accent', position: [0, 0, 0] },
      ];
    }
    case 'rock':
      return [{ geometry: shape(rockShape(seed)), material: 'accent', position: [0, 0.35, 0] }];
  }
}

/** 씨앗으로 꼭짓점을 밀어 낸 바위 (three 길 `rockGeometry`와 같은 난수 차례) */
export function rockShape(seed: number): Geometry {
  const geometry = dodecahedronGeometry({ radius: 0.9, detail: 0 });
  const random = createRandom(seed * 977 + 13);
  const position = geometry.attribute('position');
  // 같은 자리의 꼭짓점은 같은 만큼 밀어 틈이 나지 않게 한다
  const pushed = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const x = position.get(i, 0);
    const y = position.get(i, 1);
    const z = position.get(i, 2);
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let push = pushed.get(key);
    if (push === undefined) {
      push = 0.8 + random() * 0.4;
      pushed.set(key, push);
    }
    position.setXYZ(i, x * push * 1.25, y * push * 0.7, z * push);
  }
  return geometry.markChanged();
}
