import { boxGeometry, cylinderGeometry, extrudeGeometry, mergeGeometries, Shape, shapeGeometry, type Geometry } from '../geometry';
import { roundedRect, tvDarkBoxes, tvKnobs, tvLegs, tvScreenDepths, tvWoodBoxes, TV_SHAPE, type TvBox } from './tvShape';

type At = readonly [number, number, number];

/**
 * 텔레비전 부품 지오메트리의 three 없는 판 (`lib/geometry`, docs/content/meadow.md "텔레비전 모양"). three판 `tvGraphics.ts`와 같은 도형·자리·차례다:
 * 부품마다 놓고 uv를 지운 뒤 색인 없는 지오메트리로 바꿔 합친다.
 */
function mergeParts(parts: readonly (readonly [Geometry, At?])[]): Geometry {
  const prepared = parts.map(([geometry, at]) => {
    if (at) geometry.translate(at[0], at[1], at[2]);
    geometry.deleteAttribute('uv');
    return geometry.index ? geometry.toNonIndexed() : geometry;
  });
  return mergeGeometries(prepared);
}

const boxPart = ({ center, size }: TvBox): [Geometry, At] => [
  boxGeometry({ width: size[0], height: size[1], depth: size[2] }),
  center,
];

const shapeOf = (points: [number, number][]): Shape => new Shape(points);

/** 텔레비전을 칠하는 색마다 나눈 지오메트리: 나무, 은색 테·손잡이, 검은 판, 화면 유리 */
export interface TvParts {
  wood: Geometry;
  trim: Geometry;
  dark: Geometry;
  screen: Geometry;
}

/** 부품 지오메트리를 새로 만든다 (좌표는 `tvShape.ts`의 한 변 1인 상자 안). `legs`가 false면 다리 없이 몸통만 */
export function createTvParts({ legs = true }: { legs?: boolean } = {}): TvParts {
  const { x, y, width, height, cornerRadius, bezel, bezelDepth } = TV_SHAPE.screen;
  const wood = mergeParts([
    ...tvWoodBoxes().map(boxPart),
    ...(legs ? tvLegs() : []).map(({ center, length, topRadius, bottomRadius }): [Geometry, At] => [
      cylinderGeometry({ radiusTop: topRadius, radiusBottom: bottomRadius, height: length, radialSegments: 16 }),
      center,
    ]),
  ]);
  const frame = shapeOf(roundedRect(width + 2 * bezel, height + 2 * bezel, cornerRadius + bezel));
  frame.holes.push(shapeOf(roundedRect(width, height, cornerRadius)));
  const { knobRadius, knobDepth } = TV_SHAPE.panel;
  const trim = mergeParts([
    [extrudeGeometry(frame, { depth: bezelDepth, bevelEnabled: false, curveSegments: 8 }), [x, y, tvScreenDepths().bezelBack]],
    ...tvKnobs().map((center): [Geometry, At] => [
      cylinderGeometry({ radiusTop: knobRadius, radiusBottom: knobRadius, height: knobDepth, radialSegments: 16 }).rotateX(Math.PI / 2),
      center,
    ]),
  ]);
  const dark = mergeParts(tvDarkBoxes().map(boxPart));
  const screen = mergeParts([[shapeGeometry(shapeOf(roundedRect(width, height, cornerRadius))), [x, y, tvScreenDepths().glass]]]);
  return { wood, trim, dark, screen };
}
