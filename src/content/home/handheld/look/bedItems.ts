import { cylinderGeometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { DESK, SceneParts, finishMaterial } from './studentDesk';

/**
 * 침대 이불 위에 올려 둔 물건 셋 (2026-12-23 사용자 요청: 침대 위에 가방, 태블릿, 휴대용 게임기).
 * 모두 지어낸 모양이고 상표·로고·글자를 넣지 않는다 (docs/rules.md "컨셉"). 사용자가 든 상표의 가방·게임기를 따라 하지 않고 흔한 꼴만 빌렸다:
 * - 가방(`backpackNode`): 푹신한 천 데이팩을 등판이 아래로 가게 눕혔다. 버건디 몸통, 짙은 밑판, 앞주머니, 지퍼 줄과 손잡이 고리.
 * - 태블릿(`tabletNode`): 회색 금속 몸통에 꺼진 검은 화면.
 * - 휴대용 게임기(`handheldConsoleNode`): 가운데 화면 판 양옆에 떼어 낼 수 있는 손잡이 둘(겨자·청록), 아날로그 스틱과 단추.
 * 단위: 월드 1 = 9cm. 각 그룹 원점은 바닥 가운데, x 긴 쪽, y 짧은 쪽, z 위. 이불 위에 놓는 셈은 `bed.ts`(`restOn`).
 */
export const BED_ITEMS = {
  /** 가방 (약 44 × 30 × 13cm, 눕힌 두께가 높이) */
  backpack: { length: 4.9, width: 3.3, depth: 1.45, body: 0x8a2f35, trim: 0x2b2a2c },
  /** 태블릿 (약 24.5 × 17 × 0.7cm) */
  tablet: { length: 2.7, width: 1.9, depth: 0.08, body: 0x8d8f93 },
  /** 휴대용 게임기 (약 24 × 10 × 1.4cm): 화면 판 길이, 손잡이 길이, 손잡이 색 (왼쪽·오른쪽) */
  console: { panel: 1.9, grip: 0.39, width: 1.13, depth: 0.15, grips: [0xd9a33a, 0x3f8f8c] as const },
} as const;

/** 이불을 등진 면이 많아 책상 몸통과 같은 배율로 방 빛을 받는다 */
const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };

/** 바닥 가운데가 원점인 둥근 상자 (x·y 반폭, z 아래·위) */
function slab(parts: SceneParts, hx: number, hy: number, z: readonly [number, number], material: Material, radius: number, cx = 0, cy = 0): void {
  parts.box([cx - hx, cx + hx], [cy - hy, cy + hy], z, material, radius);
}

/** z축으로 세운 낮은 원기둥 (밑면 높이 `z`) */
function knob(group: Node, x: number, y: number, z: number, radius: number, height: number, material: Material): void {
  const mesh = new Mesh(cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height, radialSegments: 16 }), material);
  mesh.setPosition(x, y, z + height / 2).setRotation(Math.PI / 2, 0, 0);
  mesh.castShadow = true;
  group.add(mesh);
}

/** 눕힌 데이팩 */
export function backpackNode(): Node {
  const { length: l, width: w, depth: d, body, trim } = BED_ITEMS.backpack;
  const fabric = finishMaterial({ color: body, roughness: 0.85, surface: SURFACE_KINDS.fabric, ...lit });
  const dark = finishMaterial({ color: trim, roughness: 0.7, surface: SURFACE_KINDS.fabric, ...lit });
  const parts = new SceneParts();
  // 몸통 (푹신하게 둥근 모서리), 밑판(아래쪽 끝을 감싼 짙은 천)
  slab(parts, l / 2, w / 2, [0, d], fabric, 0.62);
  slab(parts, 0.26, w / 2 - 0.25, [0.12, d - 0.35], dark, 0.26, -l / 2 + 0.2);
  // 앞주머니와 그 지퍼, 큰 칸 지퍼
  slab(parts, 1.25, 1.2, [d - 0.3, d + 0.38], fabric, 0.34, -0.55);
  slab(parts, 0.035, 1.0, [d + 0.32, d + 0.4], dark, 0, 0.3);
  slab(parts, 0.04, w / 2 - 0.18, [d - 0.1, d + 0.03], dark, 0, l / 2 - 0.85);
  // 지퍼 손잡이 두 개와 위쪽 손잡이 고리
  slab(parts, 0.16, 0.05, [d + 0.36, d + 0.42], dark, 0, 0.45, 0.8);
  slab(parts, 0.16, 0.05, [d + 0.01, d + 0.07], dark, 0, l / 2 - 0.62, -1.2);
  slab(parts, 0.28, 0.22, [0.62, 0.76], dark, 0.05, l / 2 + 0.15);
  // 밑에 깔린 어깨끈 끝이 양옆으로 조금 비어져 나온다
  for (const side of [-1, 1]) slab(parts, 0.55, 0.22, [0, 0.1], dark, 0.05, -l / 2 + 1.0, side * (w / 2 + 0.1));
  parts.group.name = 'backpack';
  return parts.group;
}

/** 꺼진 태블릿 */
export function tabletNode(): Node {
  const { length: l, width: w, depth: d, body } = BED_ITEMS.tablet;
  const metal = finishMaterial({ color: body, roughness: 0.35, metallic: 0.8, wear: 'metal', ...lit });
  const glass = finishMaterial({ color: 0x0c0d10, roughness: 0.08, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const parts = new SceneParts();
  slab(parts, l / 2, w / 2, [0, d], metal, 0.03);
  slab(parts, l / 2 - 0.06, w / 2 - 0.06, [d - 0.005, d + 0.006], glass, 0.02);
  parts.group.name = 'tablet';
  return parts.group;
}

/** 손잡이 둘을 끼운 휴대용 게임기 (상표 없음) */
export function handheldConsoleNode(): Node {
  const { panel, grip, width: w, depth: d, grips } = BED_ITEMS.console;
  const shell = finishMaterial({ color: 0x2a2a2e, roughness: 0.4, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const glass = finishMaterial({ color: 0x0c0d10, roughness: 0.08, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const left = finishMaterial({ color: grips[0], roughness: 0.38, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const right = finishMaterial({ color: grips[1], roughness: 0.38, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const parts = new SceneParts();
  slab(parts, panel / 2, w / 2, [0, d], shell, 0.05);
  slab(parts, panel / 2 - 0.12, w / 2 - 0.1, [d - 0.005, d + 0.006], glass, 0.02);
  // 양옆 손잡이: 바깥 끝이 둥글다
  slab(parts, grip / 2, w / 2, [0, d + 0.02], left, 0.17, -(panel + grip) / 2);
  slab(parts, grip / 2, w / 2, [0, d + 0.02], right, 0.17, (panel + grip) / 2);
  const g = parts.group;
  const top = d + 0.02;
  const lx = -(panel + grip) / 2;
  const rx = (panel + grip) / 2;
  // 스틱 (왼쪽은 위, 오른쪽은 아래), 단추 넷씩 (짙은 회색)
  knob(g, lx, 0.22, top, 0.11, 0.09, shell);
  knob(g, rx, -0.2, top, 0.11, 0.09, shell);
  for (const [cx, cy] of [
    [rx, 0.24],
    [lx, -0.22],
  ] as const)
    for (const [dx, dy] of [
      [0, 0.1],
      [0, -0.1],
      [0.1, 0],
      [-0.1, 0],
    ] as const)
      knob(g, cx + dx, cy + dy, top, 0.035, 0.03, shell);
  g.name = 'handheldConsole';
  return g;
}

/** 이불 위에 놓는 자리 (침대 좌표 x·y, z축 돌림) */
export interface BedRest {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/**
 * 물건을 이불 위에 얹는다: 바닥 5 × 5 자리의 이불 높이로 놓고 기울기를 따라 눕힌다. 푹신한 가방(`soft`)은 평균 높이에 놓아 이불에 묻히고,
 * 얇고 단단한 태블릿·게임기는 가장 높은 곳에 얹혀 주름에 파묻히지 않는다. 돌려준 노드를 침대 그룹에 단다. `half`는 바닥 반폭 (x·y)
 */
export function restOn(item: Node, rest: BedRest, half: readonly [number, number], surface: (x: number, y: number) => number, soft = false): Node {
  const c = Math.cos(rest.turn);
  const s = Math.sin(rest.turn);
  const at = (u: number, v: number) => surface(rest.x + u * c - v * s, rest.y + u * s + v * c);
  const [hx, hy] = half;
  const corners = [at(-hx, -hy), at(hx, -hy), at(-hx, hy), at(hx, hy)];
  const grid: number[] = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) grid.push(at(hx * (i / 2 - 1), hy * (j / 2 - 1)));
  const z = soft ? grid.reduce((sum, h) => sum + h, 0) / grid.length + 0.05 : Math.max(...grid) - 0.02;
  const slopeU = (corners[1] + corners[3] - corners[0] - corners[2]) / (4 * hx);
  const slopeV = (corners[2] + corners[3] - corners[0] - corners[1]) / (4 * hy);
  const place = new Node(`${item.name}-rest`).setPosition(rest.x, rest.y, z).setRotation(0, 0, rest.turn);
  const tilt = new Node().setRotation(Math.atan(slopeV), -Math.atan(slopeU), 0);
  tilt.add(item);
  place.add(tilt);
  return place;
}
