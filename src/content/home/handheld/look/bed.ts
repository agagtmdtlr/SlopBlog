import { Mesh, type Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { SPECKLES } from '../deskPaint';
import { LAMINATE_SIZES } from '../paintJobs';
import { newCanvas } from '../../canvasArt';
import { duvetGeometry, duvetSurface, endLine, foldGeometry, pillowGeometry, type DuvetSpec } from './bedding';
import { BED_ITEMS, backpackNode, handheldConsoleNode, restOn, tabletNode } from './bedItems';
import { mergeByMaterial } from './chair';
import { DESK, SceneParts, drawLaminate, drawSpeckle, finishMaterial, textureOf } from './studentDesk';

/**
 * 책상 오른쪽 싱글 침대 (2026-12-23 사용자 요청: 메인 씬 방 책상 오른쪽에 테마에 어울리는 침대, 같은 날 사용자가 보낸 레퍼런스 사진을 따라 다시 꾸밈).
 * 머리판 없는 낮은 나무 받침(밝은 참나무 라미네이트) 위에 두툼한 매트리스, 머리는 뒤 벽에 붙였다.
 * 옅은 잿빛 이불이 자고 일어난 듯 구겨져 있고(머리 쪽은 비스듬히 접혀 안감이 보인다), 그 위 발치 쪽 절반을 낡은 체크무늬 담요가 같은 주름을 따라 덮는다.
 * 베개 둘: 옅은 잿빛 베개는 비스듬히 눕고, 녹슨 갈색 베개는 오른쪽 벽 모서리 쪽에서 뒤 벽에 기대 세웠다. 담요 위에 던져 둔 가방·태블릿·휴대용 게임기(`bedItems.ts`, 상표 없음).
 * 이불·담요·베개 모양은 `bedding.ts`. 코드로만 짓고 리소스는 없다. 바닥에 놓이므로 배치 파일의 놓이는 곳은 방 바닥(`room`)이다 (`deskLayout.ts`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 침대 가운데 바닥, x 오른쪽, y 머리 쪽(돌림 0이면 머리가 뒤 벽 쪽), z 위.
 * 책상 오른쪽 끝(`DESK_EDGES.right`)과 오른쪽 벽(`ROOM.right`) 사이에 들어가도록 폭을 좁은 싱글(약 85cm)로 잡았다.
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
   * 이불 (`bedding.ts`의 `DuvetSpec`): 윗면 높이(매트리스 위로 두께만큼), 아랫단 높이(창 쪽 왼쪽이 더 길게 늘어진다),
   * 머리 쪽 접힌 줄이 매트리스 머리 끝에서 떨어진 거리, 접힌 줄 비스듬함, 접어 넘긴 자락 길이(왼쪽·오른쪽), 주름 씨앗
   */
  duvet: { top: 6.05, hem: [3.0, 3.6] as const, headGap: 4.2, foldSlant: 0.55, foldDepth: [2.3, 1.3] as const, seed: 23 },
  /** 체크무늬 담요: 이불 위로 띄운 두께, 아랫단 높이(이불보다 낮게 늘어진다), 위쪽 끝 줄(발치에서 이불 길이의 몫, 오른쪽으로 갈수록 머리 쪽으로 가는 만큼), 그림 한 장 길이 */
  plaid: { lift: 0.16, hem: [2.75, 3.25] as const, reach: 0.58, slant: 1.6, tile: 5 },
  /**
   * 베개 둘: 반폭·반깊이·반높이, 가운데 자리(침대 머리 끝에서 떨어진 거리, x, 매트리스 윗면에서 높이), z축 돌림(rad), 앞뒤 기울기(rad, −면 뒤가 들림), 색.
   * 앞 베개는 비스듬히 눕고, 뒤 베개는 오른쪽 벽 모서리 쪽에서 뒤 벽에 기대 세웠다
   */
  pillows: [
    { half: [3.1, 1.15, 0.6] as const, back: 2.0, x: -0.9, rise: 0.47, turn: 0.18, tilt: -0.12, color: 0xd9d6d0 },
    { half: [2.5, 1.0, 0.55] as const, back: 1.05, x: 2.1, rise: 1.15, turn: -0.25, tilt: -1.05, color: 0xa65a2e },
  ],
  /** 담요 위 물건 자리 (침대 좌표 x·y, z축 돌림 rad, `bedItems.ts`): 가방은 길게 눕히고, 태블릿·게임기는 비스듬히 */
  items: {
    backpack: { x: -1.9, y: -3.6, turn: 1.4 },
    tablet: { x: 1.9, y: 1.4, turn: -0.3 },
    console: { x: 2.2, y: -4.2, turn: 0.5 },
  },
  /** 이불 줄무늬 그림 한 장이 덮는 길이 */
  quiltTile: 8,
  /** 시트, 이불 안감 (sRGB) */
  sheet: 0xe4e2dc,
  lining: 0xe9e4da,
} as const;

/** 침대 위 이불 모양 값 (`bedding.ts`) */
export function bedDuvetSpec(): DuvetSpec {
  const { width: w, length: l, duvet } = BED;
  return {
    halfWidth: w / 2 + 0.08,
    top: duvet.top,
    radius: 0.55,
    foot: -l / 2 + 0.3,
    head: l / 2 - duvet.headGap,
    hem: duvet.hem,
    foldSlant: duvet.foldSlant,
    foldDepth: duvet.foldDepth,
    seed: duvet.seed,
    tile: BED.quiltTile,
    // 오른쪽은 벽에 붙어 자락이 거의 벌어지지 않는다
    sideFold: [1, 0.15],
  };
}

/** 이불 위 발치 쪽을 덮는 체크무늬 담요 모양 값: 이불과 같은 주름(같은 `foot`·`head`·`seed`)을 따라 두께만큼 위에 얹힌다 */
export function bedPlaidSpec(): DuvetSpec {
  const duvet = bedDuvetSpec();
  const { plaid } = BED;
  return { ...duvet, hem: plaid.hem, tile: plaid.tile, lift: plaid.lift, extent: { y: duvet.foot + (duvet.head - duvet.foot) * plaid.reach, slant: plaid.slant } };
}

/** 베개를 놓는 자리 (침대 좌표): 가운데, 돌림 (x 기울기, z 돌림), 반치수 */
export function bedPillowPoses(): { position: [number, number, number]; tilt: number; turn: number; half: readonly [number, number, number] }[] {
  return BED.pillows.map((p) => ({ position: [p.x, BED.length / 2 - p.back, BED.mattress[1] + p.rise], tilt: p.tilt, turn: p.turn, half: p.half }));
}

/** 담요가 덮은 곳은 담요 윗면, 아니면 이불 윗면 (물건을 얹는 높이). 담요 끝 줄 바로 앞은 이불 높이로 본다 */
export function bedTopSurface(): (x: number, y: number) => number {
  const duvet = duvetSurface(bedDuvetSpec());
  const plaidSpec = bedPlaidSpec();
  const clampX = (x: number) => Math.max(-plaidSpec.halfWidth, Math.min(plaidSpec.halfWidth, x));
  return (x, y) => duvet(x, y) + (y < endLine(plaidSpec, clampX(x)) - 0.3 ? BED.plaid.lift : 0);
}

/** 침대 scene 노드 하나 (재질마다 합친 메시). 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskNodes.ts`) */
export function bedNode(): Node {
  const { width: w, length: l, rail, mattress } = BED;
  // 창빛을 등진 면이 많아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const wood = finishMaterial({ map: textureOf(drawLaminate(LAMINATE_SIZES.side)), roughness: 0.45, wear: 'laminate', ...lit });
  const fabric = (color: number) => finishMaterial({ color, roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const sheet = fabric(BED.sheet);
  const lining = finishMaterial({ color: BED.lining, roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit });
  const quilt = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.bedQuilt)), roughness: 0.95, surface: SURFACE_KINDS.fabric, doubleSided: true, ...lit });
  const plaid = finishMaterial({ map: textureOf(drawPlaid(512)), roughness: 0.97, surface: SURFACE_KINDS.fabric, doubleSided: true, sheen: 0.05, sheenRoughness: 0.6, ...lit });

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

  // 베개 둘
  for (const [i, pose] of bedPillowPoses().entries()) {
    const mesh = new Mesh(pillowGeometry({ halfWidth: pose.half[0], halfDepth: pose.half[1], halfHeight: pose.half[2], seed: BED.duvet.seed + 5 + i * 7 }), fabric(BED.pillows[i].color));
    mesh.setPosition(...pose.position).setRotation(pose.tilt, 0, pose.turn);
    parts.group.add(mesh);
  }

  // 이불과 접은 자락, 그 위 발치 쪽을 덮은 체크무늬 담요
  const spec = bedDuvetSpec();
  parts.group.add(new Mesh(duvetGeometry(spec), quilt), new Mesh(foldGeometry(spec), lining), new Mesh(duvetGeometry(bedPlaidSpec()), plaid));

  // 담요 위에 올려 둔 가방·태블릿·휴대용 게임기 (2026-12-23 사용자 요청, 상표 없음)
  const surface = bedTopSurface();
  const { backpack, tablet, console: handheld } = BED_ITEMS;
  parts.group.add(
    restOn(backpackNode(), BED.items.backpack, [backpack.length / 2, backpack.width / 2], surface, true),
    restOn(tabletNode(), BED.items.tablet, [tablet.length / 2, tablet.width / 2], surface),
    restOn(handheldConsoleNode(), BED.items.console, [handheld.panel / 2 + handheld.grip, handheld.width / 2], surface),
  );

  const bed = mergeByMaterial(parts.group);
  bed.name = 'bed';
  return bed;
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
