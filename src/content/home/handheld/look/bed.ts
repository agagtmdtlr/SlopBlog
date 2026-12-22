import { roundedBoxGeometry } from '../../../../lib/geometry';
import { Mesh, type Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { SPECKLES } from '../deskPaint';
import { duvetGeometry, duvetSurface, foldGeometry, pillowGeometry, type DuvetSpec } from './bedding';
import { BED_ITEMS, backpackNode, handheldConsoleNode, restOn, tabletNode } from './bedItems';
import { mergeByMaterial } from './chair';
import { DESK, DESK_COLORS, SceneParts, drawLaminate, drawSpeckle, finishMaterial, planarUv, textureOf } from './studentDesk';
import { LAMINATE_SIZES } from '../paintJobs';

/**
 * 책상과 한 벌인 90년대 싱글 침대 (2026-12-23 사용자 요청: 메인 씬 방 책상 오른쪽에 테마에 어울리는 침대).
 * 책상(`studentDesk.ts`)처럼 아이보리 플라스틱 몸통에 둥근 갈색 PVC 테두리를 두르고, 머리판 안쪽에는 상판과 같은 참나무 라미네이트를 끼웠다.
 * 크림색 시트를 씌운 매트리스, 자고 일어난 듯 구겨진 빛바랜 푸른 줄무늬 이불(머리 쪽을 비스듬히 접어 안감이 보인다), 비스듬히 놓인 푹신한 베개 하나,
 * 발치에 조금 틀어 개어 둔 겨자색 담요(의자 가디건 고무단 색), 이불 위에 던져 둔 가방·태블릿·휴대용 게임기(`bedItems.ts`, 상표 없음). 이불·베개 모양은 `bedding.ts` (2026-12-23 사용자 요청: 자연스럽게 구겨지고 비뚤게).
 * 코드로만 짓고 리소스는 없다. 상표 없음. 바닥에 놓이므로 배치 파일의 놓이는 곳은 방 바닥(`room`)이다 (`deskLayout.ts`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 침대 가운데 바닥, x 오른쪽, y 머리 쪽(돌림 0이면 머리판이 뒤 벽에 붙는다), z 위.
 * 책상 오른쪽 끝(`DESK_EDGES.right`)과 오른쪽 벽(`ROOM.right`) 사이에 들어가도록 폭을 좁은 싱글(약 85cm)로 잡았다.
 */
export const BED = {
  /** 바깥 치수: 폭(약 85cm)·길이(약 194cm) */
  width: 9.4,
  length: 21.5,
  /** 머리판 윗끝(약 85cm), 발판 윗끝(약 42cm), 판 두께 */
  head: 9.4,
  foot: 4.7,
  board: 0.45,
  /** 옆 레일 위·아래, 매트리스 아래·위 (매트리스 윗면 약 41cm) */
  rail: [1.0, 3.2],
  mattress: [2.0, 4.55],
  /**
   * 이불 (`bedding.ts`의 `DuvetSpec`): 윗면 높이(매트리스 위로 두께만큼), 아랫단 높이(창 쪽 왼쪽이 더 길게 늘어진다. 옆 레일 바깥으로 걸친다),
   * 머리 쪽 접힌 줄이 매트리스 머리 끝에서 떨어진 거리, 접힌 줄 비스듬함, 접어 넘긴 자락 길이(왼쪽·오른쪽), 주름 씨앗
   */
  duvet: { top: 5.15, hem: [2.4, 3.0] as const, headGap: 3.7, foldSlant: 0.55, foldDepth: [2.3, 1.3] as const, seed: 23 },
  /** 베개 모양·놓임: 반폭·반깊이·반높이, 가운데 자리(머리판에서 떨어진 거리, x), z축 돌림(rad), 앞뒤 기울기(rad, 뒤가 들림) */
  pillowShape: { half: [3.3, 1.2, 0.6] as const, back: 2.7, x: 0.45, turn: 0.23, tilt: -0.1 },
  /** 발치 담요를 비튼 각 (rad) */
  throwTurn: -0.06,
  /** 이불 위 물건 자리 (침대 좌표 x·y, z축 돌림 rad, `bedItems.ts`): 가방은 길게 눕히고, 태블릿·게임기는 비스듬히 */
  items: {
    backpack: { x: -1.9, y: -2.6, turn: 1.4 },
    tablet: { x: 1.9, y: 1.6, turn: -0.3 },
    console: { x: 2.2, y: -3.4, turn: 0.5 },
  },
  /** 이불 줄무늬 그림 한 장이 덮는 길이 */
  quiltTile: 8,
  /** 시트·베개 크림, 이불 안감, 담요 겨자 (sRGB) */
  sheet: 0xe9e1cf,
  pillow: 0xf1e9d7,
  lining: 0xe2d6bd,
  throw: 0xc79238,
} as const;

/** 침대 위 이불 모양 값 (`bedding.ts`) */
export function bedDuvetSpec(): DuvetSpec {
  const { width: w, length: l, board, duvet } = BED;
  return {
    halfWidth: w / 2 + 0.08,
    top: duvet.top,
    radius: 0.55,
    foot: -l / 2 + board + 0.15,
    head: l / 2 - duvet.headGap,
    hem: duvet.hem,
    foldSlant: duvet.foldSlant,
    foldDepth: duvet.foldDepth,
    seed: duvet.seed,
    tile: BED.quiltTile,
  };
}

/** 베개를 놓는 자리 (침대 좌표): 가운데와 돌림 (x 기울기, z 돌림) */
export function bedPillowPose(): { position: [number, number, number]; tilt: number; turn: number } {
  const p = BED.pillowShape;
  return { position: [p.x, BED.length / 2 - BED.board - p.back, BED.mattress[1] + p.half[2] * 0.7], tilt: p.tilt, turn: p.turn };
}

/** 침대 scene 노드 하나 (재질마다 합친 메시). 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskNodes.ts`) */
export function bedNode(): Node {
  const { width: w, length: l, board, rail, mattress, duvet } = BED;
  // 의자처럼 창빛을 등진 면이 많아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const ivory = finishMaterial({ color: DESK_COLORS.ivory, roughness: 0.4, surface: SURFACE_KINDS.plastic, wear: 'painted', ...lit });
  const pvc = finishMaterial({ color: DESK_COLORS.pvc, roughness: 0.32, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const laminate = finishMaterial({ map: textureOf(drawLaminate(LAMINATE_SIZES.side)), roughness: 0.3, wear: 'laminate', ...lit });
  const fabric = (color: number) => finishMaterial({ color, roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const sheet = fabric(BED.sheet);
  const pillow = fabric(BED.pillow);
  const lining = finishMaterial({ color: BED.lining, roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit });
  const quiltCloth = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.bedQuilt)), roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit });
  const blanket = fabric(BED.throw);

  const parts = new SceneParts();
  const x = (inset: number): [number, number] => [-w / 2 + inset, w / 2 - inset];
  const headY = l / 2;
  const footY = -l / 2;

  // 머리판: 아이보리 판 위에 둥근 PVC 갓, 매트리스 쪽 면에 참나무 라미네이트 판
  parts.box(x(0), [headY - board, headY], [0, BED.head - 0.3], ivory, 0.15);
  parts.box(x(-0.08), [headY - board - 0.08, headY + 0.02], [BED.head - 0.45, BED.head], pvc, 0.22);
  parts.box(x(0.7), [headY - board - 0.08, headY - board + 0.02], [mattress[1] + 0.4, BED.head - 0.9], laminate, 0.04, DESK.tile);
  // 발판: 낮은 아이보리 판과 PVC 갓
  parts.box(x(0), [footY, footY + board], [0, BED.foot - 0.3], ivory, 0.15);
  parts.box(x(-0.08), [footY - 0.02, footY + board + 0.08], [BED.foot - 0.45, BED.foot], pvc, 0.22);
  // 옆 레일과 그 사이 받침판
  for (const side of [-1, 1]) {
    const outer = (side * w) / 2;
    parts.box(side < 0 ? [outer, outer + 0.35] : [outer - 0.35, outer], [footY + board, headY - board], rail, ivory, 0.1);
  }
  parts.box(x(0.35), [footY + board, headY - board], [rail[0] + 0.6, mattress[0]], ivory);

  // 매트리스(시트)
  parts.box(x(0.3), [footY + board + 0.05, headY - board - 0.05], mattress, sheet, 0.45);

  // 베개: 머리판 앞에 비스듬히 돌려 뒤쪽이 조금 들리게 놓는다
  const p = BED.pillowShape;
  const pillowMesh = new Mesh(pillowGeometry({ halfWidth: p.half[0], halfDepth: p.half[1], halfHeight: p.half[2], seed: BED.duvet.seed + 5 }), pillow);
  const pose = bedPillowPose();
  pillowMesh.setPosition(...pose.position).setRotation(pose.tilt, 0, pose.turn);
  parts.group.add(pillowMesh);

  // 이불: 구겨진 한 장이 매트리스를 덮고 옆으로 늘어지며, 머리 쪽은 비스듬히 접어 넘겨 안감이 보인다
  const spec = bedDuvetSpec();
  parts.group.add(new Mesh(duvetGeometry(spec), quiltCloth), new Mesh(foldGeometry(spec), lining));

  // 이불 위에 올려 둔 가방·태블릿·휴대용 게임기 (2026-12-23 사용자 요청, 상표 없음)
  const surface = duvetSurface(spec);
  const { backpack, tablet, console: handheld } = BED_ITEMS;
  parts.group.add(
    restOn(backpackNode(), BED.items.backpack, [backpack.length / 2, backpack.width / 2], surface, true),
    restOn(tabletNode(), BED.items.tablet, [tablet.length / 2, tablet.width / 2], surface),
    restOn(handheldConsoleNode(), BED.items.console, [handheld.panel / 2 + handheld.grip, handheld.width / 2], surface),
  );

  // 발치에 개어 둔 담요 (조금 틀어 놓았다)
  const throwGeometry = planarUv(roundedBoxGeometry({ width: w - 0.7, height: 3, depth: 0.8, segments: 4, radius: 0.32 }), DESK.tile);
  throwGeometry.rotateZ(BED.throwTurn).translate(0.15, footY + board + 2.4, duvet.top + 0.05);
  parts.group.add(new Mesh(throwGeometry, blanket));

  const bed = mergeByMaterial(parts.group);
  bed.name = 'bed';
  return bed;
}
