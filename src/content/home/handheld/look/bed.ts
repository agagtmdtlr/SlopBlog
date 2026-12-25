import { Shape, extrudeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { SPECKLES } from '../deskPaint';
import { LAMINATE_SIZES } from '../paintJobs';
import { newCanvas } from '../../canvasArt';
import { BEDDING_MODEL, type HeightField } from './beddingModel';
import { BED_ITEMS, backpackNode, handheldConsoleNode, restOn, tabletNode } from './bedItems';
import { mergeByMaterial } from './chair';
import { DESK, SceneParts, drawLaminate, drawSpeckle, finishMaterial, planarUv, textureOf } from './studentDesk';

/**
 * 책상 오른쪽 싱글 침대 (2026-12-23 사용자 요청: 메인 씬 방 책상 오른쪽에 테마에 어울리는 침대, 같은 날 사용자가 보낸 레퍼런스 사진을 따라 다시 꾸밈).
 * 위 모서리가 둥근 낮은 나무 머리판(2026-12-25 사용자 요청)이 달린 낮은 나무 받침(밝은 참나무 라미네이트) 위에 두툼한 매트리스, 머리는 뒤 벽에 붙였다. 받침과 매트리스는 코드로 짓는다 (`bedNode`).
 * 그 위 이불(머리 쪽은 비스듬히 접혀 안감이 보인다)·발치 쪽을 덮은 체크무늬 담요·베개 둘은 Blender 천 시뮬레이션으로 떨어뜨려 굳힌 모양이다
 * (2026-12-23 사용자 요청: 물리 시뮬레이션 적용, 리소스 `handheld/bed-bedding`, `beddingModel.ts`·`loadBedding`). 담요 위에 던져 둔 가방·태블릿·휴대용 게임기는 `bedItems.ts`.
 * 바닥에 놓이므로 배치 파일의 놓이는 곳은 방 바닥(`room`)이다 (`deskLayout.ts`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 침대 가운데 바닥, x 오른쪽, y 머리 쪽(돌림 0이면 머리가 뒤 벽 쪽), z 위.
 * 책상 오른쪽 끝(`DESK_EDGES.right`)과 오른쪽 벽(`ROOM.right`) 사이에 들어가도록 폭을 좁은 싱글(약 85cm)로 잡았다.
 * 굽는 스크립트(`tools/blender/bedBedding.py`)의 침대 치수는 아래 값과 같아야 한다 (`bedBedding.test.mjs`가 본다).
 */
export const BED = {
  /** 바깥 치수: 폭(약 85cm)·길이(약 194cm) */
  width: 9.4,
  length: 21.5,
  /** 나무 받침: 다리 높이, 옆 레일 아래·위 (약 23cm), 매트리스 아래·위 (두께 약 25cm, 윗면 약 49cm) */
  leg: 0.6,
  rail: [0.6, 2.6],
  mattress: [2.6, 5.4],
  /**
   * 머리판: 폭, 아래·위 높이(윗끝은 바닥에서 약 68cm, 매트리스 위로 약 19cm), 앞·뒤 면(매트리스 끝과 뒤 벽 사이 3cm 틈), 위 모서리 반지름, 모 깎기.
   * 구운 베개·이불(뒤쪽 끝 y 10.16)에 닿지 않아 다시 굽지 않는다
   */
  headboard: { width: 9.5, z: [2.5, 7.5], y: [10.56, 10.82], corner: 0.9, bevel: 0.05 },
  /** 이불 윗면의 대략 높이 (물건이 담요에 닿는지 볼 때와 카메라 시험 기준) */
  duvet: { top: 6.05 },
  /** 베개 색 (앞 베개 옅은 잿빛, 벽에 기댄 베개 녹슨 갈색, sRGB) */
  pillows: [0xd9d6d0, 0xa65a2e] as const,
  /** 담요 위 물건 자리 (침대 좌표 x·y, z축 돌림 rad, `bedItems.ts`): 가방은 길게 눕히고, 태블릿·게임기는 비스듬히 */
  items: {
    backpack: { x: -1.9, y: -3.6, turn: 1.4 },
    tablet: { x: 1.9, y: 1.4, turn: -0.3 },
    console: { x: 2.2, y: -4.2, turn: 0.5 },
  },
  /** 나무(받침·머리판·머리맡 선반) 라미네이트에 곱하는 색(sRGB)과 방 빛 배율: 붉은 방 빛에서 빨갛게 타지 않고 갈색 나무로 보이게 붉은 기를 덜고 그만큼 빛을 더 받는다 */
  wood: { color: 0xaee0e2, fill: 5.5 },
  /** 시트, 이불 안감 (sRGB) */
  sheet: 0xe4e2dc,
  lining: 0xe9e4da,
} as const;

let sharedWood: Material | undefined;

/** 침대 나무 재질 (받침·머리판과 머리맡 선반 `bedShelf.ts`가 함께 쓴다) */
export function bedWood(): Material {
  sharedWood ??= finishMaterial({ color: BED.wood.color, map: textureOf(drawLaminate(LAMINATE_SIZES.side)), roughness: 0.45, wear: 'laminate', boost: DESK.bodyBoost, fill: BED.wood.fill });
  return sharedWood;
}

/** 침대 받침과 매트리스 scene 노드 하나 (재질마다 합친 메시). 이불·담요·베개·물건은 `loadBedding`이 나중에 붙인다. 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskNodes.ts`) */
export function bedNode(): Node {
  const { width: w, length: l, rail, mattress } = BED;
  // 창빛을 등진 면이 많아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const wood = bedWood();
  const sheet = finishMaterial({ color: BED.sheet, roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });

  const parts = new SceneParts();
  const x = (inset: number): [number, number] => [-w / 2 + inset, w / 2 - inset];

  // 낮은 나무 받침: 네 귀 다리, 둘레 레일, 매트리스를 받치는 판
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const px: [number, number] = sx < 0 ? [-w / 2, -w / 2 + 0.6] : [w / 2 - 0.6, w / 2];
      const py: [number, number] = sy < 0 ? [-l / 2, -l / 2 + 0.6] : [l / 2 - 0.6, l / 2];
      parts.box(px, py, [0, BED.leg + 0.05], wood, 0.06);
    }
  for (const side of [-1, 1]) {
    parts.box(side < 0 ? [-w / 2, -w / 2 + 0.3] : [w / 2 - 0.3, w / 2], [-l / 2, l / 2], rail, wood, 0.08);
    parts.box(x(0.3), side < 0 ? [-l / 2, -l / 2 + 0.3] : [l / 2 - 0.3, l / 2], rail, wood, 0.08);
  }
  parts.box(x(0.3), [-l / 2 + 0.3, l / 2 - 0.3], [rail[1] - 0.45, rail[1]], wood);

  // 매트리스(시트)
  parts.box(x(0.25), [-l / 2 + 0.2, l / 2 - 0.2], mattress, sheet, 0.5);

  // 머리판
  const board = new Mesh(planarUv(headboardGeometry(), DESK.tile), wood);
  board.castShadow = true;
  parts.group.add(board);

  const bed = mergeByMaterial(parts.group);
  bed.name = 'bed';
  return bed;
}

/** 머리판: 위 두 모서리를 둥글린 판 (침대 좌표). 둘레 모를 조금 깎는다 */
export function headboardGeometry(): Geometry {
  const { width, z, y, corner, bevel } = BED.headboard;
  const half = width / 2 - bevel;
  const [bottom, top] = [z[0] + bevel, z[1] - bevel];
  const shape = new Shape();
  shape.moveTo(-half, bottom);
  shape.lineTo(half, bottom);
  shape.absarc(half - corner, top - corner, corner, 0, Math.PI / 2);
  shape.absarc(-half + corner, top - corner, corner, Math.PI / 2, Math.PI);
  shape.lineTo(-half, bottom);
  const geometry = extrudeGeometry(shape, { depth: y[1] - y[0] - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  // 돌출 방향(+z)을 벽 쪽 반대(−y)로 눕히며 윤곽을 세운다
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y[1] - bevel, 0);
  return geometry;
}

/** 구운 천 메시 이름 → 재질 (`loadBedding`이 입힌다). 이불 겉은 줄무늬 그림, 안감·베개는 색, 담요는 체크 그림 */
export function beddingMaterials(): Record<string, Material> {
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const fabric = (color: number) => finishMaterial({ color, roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit });
  const { meshes } = BEDDING_MODEL;
  return {
    [meshes.duvet]: finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.bedQuilt)), roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit }),
    [meshes.lining]: fabric(BED.lining),
    [meshes.plaid]: finishMaterial({ map: textureOf(drawPlaid(512)), roughness: 0.97, surface: SURFACE_KINDS.fabric, doubleSided: true, sheen: 0.05, sheenRoughness: 0.6, ...lit }),
    [meshes.pillowA]: fabric(BED.pillows[0]),
    [meshes.pillowB]: fabric(BED.pillows[1]),
  };
}

/** 담요 위에 던져 둔 가방·태블릿·휴대용 게임기 (2026-12-23 사용자 요청, 상표 없음): 구운 천 윗면 높이(`surface`)에 눕힌다 */
export function bedItemsNode(surface: HeightField): Node {
  const top = (x: number, y: number) => surface.at(x, y);
  const { backpack, tablet, console: handheld } = BED_ITEMS;
  const items = new Node('bedItems');
  items.add(
    restOn(backpackNode(), BED.items.backpack, [backpack.length / 2, backpack.width / 2], top, true),
    restOn(tabletNode(), BED.items.tablet, [tablet.length / 2, tablet.width / 2], top),
    restOn(handheldConsoleNode(), BED.items.console, [handheld.panel / 2 + handheld.grip, handheld.width / 2], top),
  );
  return items;
}

/**
 * 낡은 체크무늬 담요 그림 (레퍼런스 사진의 녹슨 갈색·남색·크림 체크): 바탕 위에 가로·세로 띠를 반투명으로 겹쳐 짠 무늬처럼 만들고 보풀 점을 흩뿌린다.
 * 띠 간격이 그림 크기를 나누어 되풀이해도 이음매가 없다
 */
export function drawPlaid(size: number): HTMLCanvasElement {
  const canvas = newCanvas(size);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.fillStyle = '#8c4a2f';
  g.fillRect(0, 0, size, size);
  const unit = size / 4;
  const bands: [number, number, string][] = [
    [0.05, 0.34, 'rgba(40, 52, 78, 0.55)'],
    [0.47, 0.08, 'rgba(232, 214, 170, 0.5)'],
    [0.62, 0.16, 'rgba(70, 40, 30, 0.45)'],
    [0.86, 0.04, 'rgba(214, 160, 70, 0.6)'],
  ];
  for (let k = 0; k < 4; k++)
    for (const [at, width, color] of bands) {
      g.fillStyle = color;
      g.fillRect(k * unit + at * unit, 0, width * unit, size);
      g.fillRect(0, k * unit + at * unit, size, width * unit);
    }
  // 짠 결: 가는 사선 줄
  g.strokeStyle = 'rgba(255, 240, 210, 0.05)';
  g.lineWidth = 1;
  for (let i = -size; i < size; i += 4) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + size, size);
    g.stroke();
  }
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = i % 2 ? 'rgba(255, 235, 200, 0.06)' : 'rgba(30, 20, 15, 0.07)';
    g.fillRect((i * 97.31) % size, (i * 57.17 + (i % 13) * 11) % size, 1.5, 1.5);
  }
  return canvas;
}
