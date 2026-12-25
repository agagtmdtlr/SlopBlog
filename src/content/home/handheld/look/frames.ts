import { boxGeometry, mergeGeometries, planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';
import { posterCellUv, posterPaper } from './posterWall';

/**
 * 벽에 거는 액자 (2026-12-25 사용자 요청: "메인씬에 모니터 뒤쪽 벽이 밋밋해서 위 이미지처럼 구성을 개선하고 싶어").
 * 검은 나무 테와 크림색 대지로 그림 한 장을 두른다. 모니터 뒤 포스터(`poster.ts`), 벽 선반 밑 작은 액자 네 점(`framedPrintsNode`), 벽시계(`wallClock.ts`)가 함께 쓴다.
 * 작은 액자 그림은 포스터 무더기 아틀라스(`posterWall.ts`)의 칸을 골라 쓴다. 그림을 새로 올리지 않고 재질도 무더기와 같다. 리소스 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: x 오른쪽, y 위, z 벽에서 방 쪽. 그림자는 받기만 한다.
 */
export const FRAME = {
  /** 나무 테 폭과 벽에서 나온 두께 */
  bar: 0.17,
  depth: 0.2,
  /** 그림 둘레 대지 폭 (그림 짧은 변에 대한 몫) */
  mat: 0.045,
  /** 대지·그림이 놓이는 깊이 (테 안쪽으로 들어가 있다) */
  sheet: 0.08,
  art: 0.095,
  /** 아틀라스 칸 가장자리에서 잘라 내는 몫 (칸에 그린 모서리 테이프가 액자 안에 남지 않게) */
  crop: 0.085,
  /** 방 빛 배율 (`poster.ts`의 종이와 비슷하게) */
  fill: 2,
} as const;

const ATLAS = paletteAtlas(
  {
    wood: { color: 0x2a2622, roughness: 0.38, metal: 0 },
    mat: { color: 0xddd2b8, roughness: 0.8, metal: 0 },
  },
  2,
);

/** 액자 테와 대지 재질. 모든 액자가 함께 써 정적 묶음 하나로 그려진다 */
let shared: Material | null = null;
const frameMaterial = (): Material => (shared ??= paletteSceneMaterial(ATLAS.maps(), 'painted', FRAME.fill));

/** 그림 `width` × `height`를 두른 액자의 바깥 크기 */
export function frameSize(width: number, height: number): { width: number; height: number } {
  const around = 2 * (FRAME.bar + FRAME.mat * Math.min(width, height));
  return { width: width + around, height: height + around };
}

/** 액자 하나의 테 넷과 대지 판 (원점은 벽면의 액자 가운데) */
export function frameGeometry(width: number, height: number): Geometry {
  const outer = frameSize(width, height);
  const { bar, depth, sheet } = FRAME;
  const parts: Geometry[] = [];
  const box = (w: number, h: number, x: number, y: number) => {
    const part = boxGeometry({ width: w, height: h, depth });
    part.translate(x, y, depth / 2);
    parts.push(ATLAS.paintFlat(part, 'wood'));
  };
  for (const side of [-1, 1]) {
    box(outer.width, bar, 0, (side * (outer.height - bar)) / 2);
    box(bar, outer.height - 2 * bar, (side * (outer.width - bar)) / 2, 0);
  }
  const mat = planeGeometry({ width: outer.width - 2 * bar, height: outer.height - 2 * bar });
  mat.translate(0, 0, sheet);
  parts.push(ATLAS.paintFlat(mat, 'mat'));
  return mergeGeometries(parts);
}

/** 액자 메시 */
export function frameMesh(geometry: Geometry): Mesh {
  const mesh = new Mesh(geometry, frameMaterial());
  mesh.name = 'frame';
  mesh.receiveShadow = true;
  return mesh;
}

/** 작은 액자 한 점: 가운데(그룹 좌표), 그림 크기, 기운 각, 포스터 아틀라스 칸, 칸을 가로로 눕히는지 */
export interface PrintSlot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly turn: number;
  readonly cell: number;
  readonly sideways: boolean;
}

/** 벽 선반 밑과 큰 포스터 오른쪽 아래의 액자 네 점 (그룹 원점은 무리 가운데쯤) */
export const PRINTS: readonly PrintSlot[] = [
  { x: -2.45, y: -1.75, width: 2.0, height: 2.67, turn: 0.012, cell: 47, sideways: false },
  { x: -0.45, y: 2.0, width: 1.75, height: 2.33, turn: -0.01, cell: 5, sideways: false },
  { x: 2.05, y: 1.95, width: 1.75, height: 2.33, turn: 0.015, cell: 35, sideways: false },
  { x: 1.1, y: -1.95, width: 3.6, height: 2.7, turn: -0.012, cell: 12, sideways: true },
];

/** 작은 액자 네 점의 그림 판 (아틀라스 칸을 uv로 고른다) */
export function printGeometry(slots: readonly PrintSlot[]): Geometry {
  return mergeGeometries(
    slots.map(({ x, y, width, height, turn, cell, sideways }) => {
      const part = planeGeometry({ width, height }).toNonIndexed();
      const uv = part.attribute('uv');
      const [u0, v0, u1, v1] = posterCellUv(cell);
      for (let i = 0; i < uv.count; i++) {
        const [fu, fv] = [0, 1].map((k) => FRAME.crop + (1 - 2 * FRAME.crop) * uv.get(i, k));
        const [a, b] = sideways ? [fv, 1 - fu] : [fu, fv];
        uv.set(i, 0, u0 + (u1 - u0) * a);
        uv.set(i, 1, v0 + (v1 - v0) * b);
      }
      uv.markChanged();
      part.rotateZ(turn);
      part.translate(x, y, FRAME.art);
      return part;
    }),
  );
}

/** 작은 액자 네 점 (scene 노드, 그리기 둘) */
export function framedPrintsNode(): Node {
  const frames = mergeGeometries(
    PRINTS.map(({ x, y, width, height, turn }) => {
      const part = frameGeometry(width, height);
      part.rotateZ(turn);
      part.translate(x, y, 0);
      return part;
    }),
  );
  const art = new Mesh(printGeometry(PRINTS), posterPaper());
  art.name = 'prints';
  art.receiveShadow = true;
  const group = new Node('framedPrints');
  group.add(frameMesh(frames), art);
  return group;
}
