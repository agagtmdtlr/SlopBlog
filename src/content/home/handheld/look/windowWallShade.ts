import { planeGeometry } from '../../../../lib/geometry';
import { Mesh, type Material } from '../../../../lib/scene';
import { newCanvas } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';

/**
 * 창문 아래 벽의 번진 그늘 (2026-12-25 사용자 요청: 보내 준 이미지처럼). 이 벽에는 그림자를 드리우는 빛이 닿지 않아 액자와 선반이 벽에 그린 것처럼 납작하다.
 * 그래서 액자·종이·선반 밑과 헤드폰 뒤의 흐린 그늘을 그림 한 장에 모아 그리고, 소품마다 제 칸을 벽 바로 앞에 검은 반투명 판으로 얹는다. 소품을 옮기면 그늘도 따라간다.
 */
export const WALL_SHADE = {
  /** 그림 크기 (px) */
  canvas: 512,
  /** 그늘 짙기 */
  opacity: 0.62,
  /** 번짐 (월드) */
  blur: 0.13,
  /** 그늘이 밀리는 쪽: 전구와 천장 등이 오른쪽 위에 있다 */
  offset: [-0.05, -0.08] as const,
} as const;

/** 그늘 칸: 그림 안 자리 (0~1) */
const SHADE_CELLS = {
  collage: [0, 0, 0.75, 0.75],
  headphones: [0.75, 0, 0.25, 0.25],
  recordShelf: [0, 0.75, 0.5, 0.25],
  bookShelf: [0.5, 0.75, 0.5, 0.25],
} as const;
export type ShadeCell = keyof typeof SHADE_CELLS;

/** 그늘을 드리우는 네모: 가운데, 크기, 기운 각, 짙기 (0~1), 번짐 배율 */
export interface ShadeBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly turn?: number;
  readonly strength: number;
  readonly spread?: number;
}
/** 소품 하나의 그늘: 판이 덮는 넓이 [왼쪽, 아래, 오른쪽, 위] (소품 좌표), 벽에서 띄운 거리, 네모들 */
export interface ShadePlan {
  readonly area: readonly [number, number, number, number];
  readonly z: number;
  readonly boxes: readonly ShadeBox[];
}

let canvas: HTMLCanvasElement | null = null;
let material: Material | null = null;
function shadeMaterial(): Material {
  canvas ??= newCanvas(WALL_SHADE.canvas);
  return (material ??= homeUnlitMaterial({
    color: [0, 0, 0],
    toneMapped: false,
    map: canvasImage(canvas, { mipmaps: false, label: 'window wall shade' }),
    opacity: WALL_SHADE.opacity,
    transparent: true,
    depthWrite: false,
    label: 'window wall shade',
  }));
}

/** 소품의 그늘 판 하나. 제 칸에 그늘을 그려 넣는다 */
export function shadeMesh(name: ShadeCell, plan: ShadePlan): Mesh {
  const shared = shadeMaterial();
  const [u, v, du, dv] = SHADE_CELLS[name];
  const [left, bottom, right, top] = plan.area;
  const S = WALL_SHADE.canvas;
  const g = canvas?.getContext('2d');
  if (g) {
    const [sx, sy] = [(du * S) / (right - left), (dv * S) / (top - bottom)];
    g.save();
    g.beginPath();
    g.rect(u * S + 1, v * S + 1, du * S - 2, dv * S - 2);
    g.clip();
    for (const box of plan.boxes) {
      // 네모는 그림 밖에 그리고 번진 그림자만 제자리에 떨어뜨린다
      const away = 4 * S;
      g.save();
      g.shadowColor = `rgba(0, 0, 0, ${box.strength})`;
      g.shadowBlur = 2 * WALL_SHADE.blur * (box.spread ?? 1) * sx;
      g.shadowOffsetX = away;
      g.translate(u * S + (box.x + WALL_SHADE.offset[0] - left) * sx - away, v * S + (top - box.y - WALL_SHADE.offset[1]) * sy);
      g.scale(sx, sy);
      g.rotate(-(box.turn ?? 0));
      g.fillStyle = '#000';
      g.fillRect(-box.width / 2, -box.height / 2, box.width, box.height);
      g.restore();
    }
    g.restore();
  }
  const plane = planeGeometry({ width: right - left, height: top - bottom });
  const uv = plane.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.set(i, 0, u + du * (0.005 + 0.99 * uv.get(i, 0)));
    uv.set(i, 1, 1 - v - dv * (0.005 + 0.99 * (1 - uv.get(i, 1))));
  }
  uv.markChanged();
  plane.translate((left + right) / 2, (bottom + top) / 2, plan.z);
  const mesh = new Mesh(plane, shared, `${name} shade`);
  mesh.castShadow = false;
  mesh.userData.pickable = false;
  return mesh;
}
