import type { Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { SPECKLES } from '../deskPaint';
import { mergeByMaterial } from './chair';
import { DESK, DESK_COLORS, SceneParts, drawLaminate, drawSpeckle, finishMaterial, textureOf } from './studentDesk';
import { LAMINATE_SIZES } from '../paintJobs';

/**
 * 책상과 한 벌인 90년대 싱글 침대 (2026-12-23 사용자 요청: 메인 씬 방 책상 오른쪽에 테마에 어울리는 침대).
 * 책상(`studentDesk.ts`)처럼 아이보리 플라스틱 몸통에 둥근 갈색 PVC 테두리를 두르고, 머리판 안쪽에는 상판과 같은 참나무 라미네이트를 끼웠다.
 * 크림색 시트를 씌운 매트리스, 빛바랜 푸른 줄무늬 이불(머리 쪽을 접어 안감이 보인다), 베개 하나, 발치에 개어 둔 겨자색 담요(의자 가디건 고무단 색).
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
  /** 이불 윗면, 이불이 옆으로 늘어진 끝 높이 */
  duvet: { top: 5.05, hem: 3.3 },
  /** 이불 줄무늬 그림 한 장이 덮는 길이 */
  quiltTile: 8,
  /** 시트·베개 크림, 이불 안감, 담요 겨자 (sRGB) */
  sheet: 0xe9e1cf,
  pillow: 0xf1e9d7,
  lining: 0xe2d6bd,
  throw: 0xc79238,
} as const;

/** 침대 scene 노드 하나 (재질마다 합친 메시). 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskNodes.ts`) */
export function bedNode(): Node {
  const { width: w, length: l, board, rail, mattress, duvet } = BED;
  // 의자처럼 창빛을 등진 면이 많아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const ivory = finishMaterial({ color: DESK_COLORS.ivory, roughness: 0.4, surface: SURFACE_KINDS.plastic, wear: 'painted', ...lit });
  const pvc = finishMaterial({ color: DESK_COLORS.pvc, roughness: 0.32, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const laminate = finishMaterial({ map: textureOf(drawLaminate(LAMINATE_SIZES.side)), roughness: 0.3, wear: 'laminate', ...lit });
  const fabric = (color: number) => finishMaterial({ color, roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const quilt = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.bedQuilt)), roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const sheet = fabric(BED.sheet);
  const pillow = fabric(BED.pillow);
  const lining = fabric(BED.lining);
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

  // 매트리스(시트), 베개
  parts.box(x(0.3), [footY + board + 0.05, headY - board - 0.05], mattress, sheet, 0.45);
  parts.box(x(1.25), [headY - 3.3, headY - 0.85], [mattress[1] - 0.1, mattress[1] + 1.05], pillow, 0.5);

  // 이불: 매트리스를 덮고 옆으로 늘어진다. 머리 쪽 끝은 접어 넘겨 안감이 보이고, 발치에는 겨자색 담요를 개어 둔다
  const duvetHead = headY - 3.7;
  parts.box(x(0.12), [footY + board + 0.15, duvetHead], [duvet.hem, duvet.top], quilt, 0.5, BED.quiltTile);
  parts.box(x(0.08), [duvetHead - 0.9, duvetHead + 0.25], [duvet.top - 0.15, duvet.top + 0.3], lining, 0.35);
  parts.box(x(0.04), [footY + board + 0.9, footY + board + 3.9], [duvet.hem + 0.5, duvet.top + 0.4], blanket, 0.32);

  const bed = mergeByMaterial(parts.group);
  bed.name = 'bed';
  return bed;
}
