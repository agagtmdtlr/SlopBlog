import { ExtrudeGeometry, Group, Mesh, Shape, ShapeGeometry } from 'three';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { PbrMaterial } from './pbr';
import { ROOM_BOOST } from './materials';
import { homeMaterial } from './homeMaterial';
import { homeMaterialSpec } from '../look/homeMaterial';
import type { ImageTexture } from '../../../../lib/texture';
import { linearHex } from '../../../../lib/math/color';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { paintDeskMatArt } from './deskMatArt';
import { canvasImage } from './canvasTexture';
import { newCanvas } from '../../canvasArt';

/**
 * 키보드 밑에 깐 긴 천 장패드 (2026-12-11 사용자 요청). 윗면에 노을 풍경 일러스트를 인쇄한 모습이다.
 * 그림은 리소스 없이 캔버스에 직접 그린다 (`deskMatArt.ts`, 2026-12-13 사용자 요청: 지금 테마에 어울리는 그림으로. 전에는 남의 일러스트 사진).
 * 둥근 모서리 판(옆면은 짙은 고무)에 인쇄면을 얹고, 가장자리는 짙은 박음질 띠로 두른다.
 *
 * 자리: 그룹 원점은 장패드 가운데 바닥, x는 오른쪽, y는 뒤, z는 위다. 키보드가 장패드 위에 있으면 두께만큼 들려 놓인다 (`deskObjects.ts`).
 */
export const DESK_MAT = {
  /** 크기 (월드 1 = 9cm): 약 77 × 39cm, 그림 캔버스 비율(2048 × 1038)과 같다 */
  width: 8.6,
  depth: 8.6 * (1038 / 2048),
  /** 두께 (약 3mm) */
  thickness: 0.033,
  /** 모서리 반지름 */
  radius: 0.12,
  /** 박음질 띠 굵기 (그림 픽셀) */
  rim: 14,
  /** 천의 거칠기 */
  roughness: 0.85,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (키보드의 `roomBoost`와 같은 꾀) */
  roomBoost: ROOM_BOOST.mat,
  /** 인쇄면 바탕색 배수: 방 빛만으로는 그림이 검게 묻혀, 그림 밝기를 이만큼 곱한다 (노을 그림의 평균 밝기는 전 사진과 거의 같게 맞췄다) */
  printGain: 6,
  /** 옆면 고무 색, 박음질 색 (sRGB) */
  colors: { side: 0x1b1a1d, rim: '#18171a' },
} as const;

const CANVAS = { width: 2048, height: 1038 } as const;

/** 둥근 모서리 직사각형 (가운데 원점) */
function roundedRect(width: number, depth: number, radius: number): Shape {
  const x = width / 2;
  const y = depth / 2;
  const r = radius;
  const shape = new Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

/** 인쇄면 캔버스: 노을 일러스트에 박음질 띠 */
function drawPrint(): HTMLCanvasElement {
  const canvas = newCanvas(CANVAS.width, CANVAS.height);
  const g = canvas.getContext('2d')!;
  paintDeskMatArt(g, CANVAS.width, CANVAS.height);
  g.strokeStyle = DESK_MAT.colors.rim;
  g.lineWidth = DESK_MAT.rim * 2;
  g.strokeRect(0, 0, CANVAS.width, CANVAS.height);
  return canvas;
}

export interface DeskMat {
  readonly group: Group;
  /** 그림을 다 칠했을 때. 지금은 만들 때 바로 칠하므로 곧 풀린다 (부르는 쪽이 다시 그린다) */
  readonly loaded: Promise<void>;
  /** 재질 슬롯: 인쇄면 (그림은 그대로) */
  readonly slots: DeskSlots;
}

function material(options: { color?: number; gain?: number; map?: ImageTexture; roughness: number; surface: number }): PbrMaterial {
  const gain = options.gain ?? 1;
  const [r, g, b] = linearHex(options.color ?? 0xffffff);
  return homeMaterial(
    homeMaterialSpec({ color: [r * gain, g * gain, b * gain], roughness: options.roughness, surface: options.surface, map: options.map, roomBoost: DESK_MAT.roomBoost, slotted: true }),
  );
}

/** 책상 위 장패드: 고무 판과 인쇄면. 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다 */
export function createDeskMat(): DeskMat {
  const group = new Group();
  group.name = 'desk-mat';
  const { width, depth, thickness, radius } = DESK_MAT;
  const outline = roundedRect(width, depth, radius);

  // 옆면 고무: 윗면 바로 아래까지
  const body = new Mesh(
    new ExtrudeGeometry(outline, { depth: thickness - 0.002, bevelEnabled: false, curveSegments: 6 }),
    material({ color: DESK_MAT.colors.side, roughness: 0.7, surface: SURFACE_KINDS.plastic }),
  );
  group.add(body);

  // 인쇄면: 모양 좌표를 0~1 UV로 바꾼다
  const top = new ShapeGeometry(outline, 6);
  const position = top.attributes.position;
  const uv = top.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / depth + 0.5);
  uv.needsUpdate = true;
  const texture = canvasImage(drawPrint(), { anisotropy: 8 });
  const loaded = Promise.resolve();
  const print = new Mesh(top, material({ map: texture, gain: DESK_MAT.printGain, roughness: DESK_MAT.roughness, surface: SURFACE_KINDS.fabric }));
  print.position.z = thickness;
  group.add(print);

  return { group, loaded, slots: { deskMatPrint: deskSlot('deskMatPrint', print.material) } };
}
