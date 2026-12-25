import { CatmullRomCurve3, Shape, boxGeometry, cylinderGeometry, extrudeGeometry, isClockWise, tubeGeometry } from '../../../../lib/geometry';
import { Matrix4, Vector2, Vector3 } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { mergeByMaterial } from './chair';
import { finishMaterial } from './studentDesk';

/**
 * 모니터 뒤 벽 위에 단 벽걸이형 에어컨 (2026-12-13 사용자 요청: 모니터 뒤쪽 벽 위에 벽걸이형 에어컨, 사용자가 보낸 사진 참고).
 * 사진처럼 오래된 크림색 분리형 실내기다: 긴 둥근 상자 몸통, 비스듬히 깎인 양쪽 끝 뚜껑, 매끈하게 빛나는 앞판, 조금 누렇게 바랜 아래 띠와
 * 그 오른쪽 작은 표시창, 아래쪽에 살짝 열린 은색 바람 날개, 창 쪽(왼쪽) 밑에서 벽을 타고 내려가 벽 덮개로 들어가는 흰 배관 호스.
 * 상표·로고는 넣지 않는다 (docs/rules.md "컨셉"). 리소스 없음. 꺼져 있다 (표시창이 어둡다).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 몸통 세로 가운데의 벽면 가운데, x 오른쪽, y 위, z 벽에서 방 쪽. 뒤 벽 자리(`wall`)에 놓는다 (`deskLayout.ts`).
 */
export const AIRCON = {
  /** 몸통: 너비 약 86cm, 높이 약 28cm, 벽에서 앞판까지 약 19cm */
  width: 9.6,
  height: 3.1,
  depth: 2.15,
  /** 양쪽 끝 뚜껑 두께와 비스듬히 깎은 모서리 크기 */
  cap: 0.42,
  bevel: 0.07,
  /** 매끈한 앞판이 덮는 높이 범위 (원점 기준 y), 그 아래 누런 띠 범위 */
  panel: [-0.5, 1.2] as const,
  band: [-1.02, -0.5] as const,
  /** 표시창: 너비, 높이, 몸통 안쪽 오른쪽 끝에서 띄운 거리 */
  display: { width: 1.5, height: 0.24, right: 0.55 },
  /** 바람 날개: 앞 아래 턱 바로 뒤에서 앞 아래로 열린 판 (깊이 z, 높이 y 두 끝), 두께 */
  louver: { from: [1.6, -1.12] as const, to: [2.02, -1.44] as const, thickness: 0.05 },
  /**
   * 배관 호스: 반지름, 몸통 밑에서 내려간 길이, 벽 덮개 반지름, 몸통 끝에서 안쪽으로 들어온 x,
   * 나오는 쪽 (−1 왼쪽 = 창 쪽, 1 오른쪽. 2026-12-25 사용자 요청: 배수구를 창문 쪽으로)
   */
  hose: { radius: 0.16, drop: 3.6, cover: 0.38, inset: 0.15, side: -1 },
  /** sRGB: 몸통·뚜껑·호스(크림색), 앞판(조금 더 흰), 아래 띠(누렇게 바램), 틈·표시창(짙음), 날개(은색) */
  colors: { shell: 0xebe5d3, panel: 0xf3efe4, band: 0xe4d8b8, dark: 0x1b1e21, trim: 0xc8cbc9 },
  /** 방 빛 배율: 벽지(1.6)보다 조금 더 받아 저녁 방 천장 가까이에서도 크림색이 읽히게 */
  fill: 1.9,
} as const;

/** 앞면이 벽에서 나온 깊이 (원점 기준 높이 y): 가운데가 조금 불룩하고 위아래로 갈수록 살짝 들어간다 */
export function airconFrontZ(y: number): number {
  return AIRCON.depth - 0.05 - 0.07 * ((y - 0.25) / 1.3) ** 2;
}

/** 몸통 옆모습 (모양 x = 벽에서 나온 깊이, 모양 y = 높이). 시계 반대 방향 */
export function airconProfile(): Shape {
  const h = AIRCON.height / 2;
  const [lipY] = AIRCON.band;
  const points: [number, number][] = [
    [0, -h],
    [1.25, -h + 0.04],
    // 바람이 나오는 틈: 밑면 뒤 끝에서 앞 아래 턱 안쪽으로 파인 홈
    [1.5, -1.32],
    [1.62, -1.08],
    [airconFrontZ(lipY) - 0.12, lipY - 0.02],
  ];
  // 앞면: 아래 턱에서 위 둥근 모서리 시작까지
  const topY = 1.2;
  for (let i = 0; i <= 8; i++) {
    const y = lipY + ((topY - lipY) * i) / 8;
    points.push([airconFrontZ(y), y]);
  }
  // 위 앞 모서리를 둥글게
  const r = h - topY;
  const cx = airconFrontZ(topY) - r;
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    points.push([cx + Math.cos(a) * r, topY + Math.sin(a) * r]);
  }
  points.push([0, h]);
  return new Shape(points);
}

/** 굵기 `thickness`의 띠 모양: 앞면을 따라 높이 `from`~`to`, 바깥으로 `out`만큼 나온다 (앞판·아래 띠) */
function frontStrip(from: number, to: number, out: number): Shape {
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const y = from + ((to - from) * i) / 8;
    outer.push([airconFrontZ(y) + out, y]);
    inner.unshift([airconFrontZ(y) - 0.06, y]);
  }
  return new Shape([...outer, ...inner]);
}

/** 두 점을 잇는 두께 `thickness`의 판 (바람 날개) */
function slab(a: readonly [number, number], b: readonly [number, number], thickness: number): Shape {
  const dir = new Vector2(b[0] - a[0], b[1] - a[1]).normalize();
  const n = new Vector2(-dir.y, dir.x).multiplyScalar(thickness);
  const points: [number, number][] = [
    [a[0], a[1]],
    [b[0], b[1]],
    [b[0] + n.x, b[1] + n.y],
    [a[0] + n.x, a[1] + n.y],
  ];
  if (isClockWise(points.map(([x, y]) => new Vector2(x, y)))) points.reverse();
  return new Shape(points);
}

/** 옆모습 `shape`를 x 방향으로 `from`~`to`까지 밀어 낸 메시 (그룹 좌표) */
function sweep(shape: Shape, from: number, to: number, material: Material, bevel = 0): Mesh {
  const length = to - from - bevel * 2;
  const geometry = extrudeGeometry(shape, {
    depth: length,
    curveSegments: 6,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  // 모양 (깊이, 높이, 민 길이) → 그룹 (x, y, z): y축으로 −90° 돌리면 민 길이가 −x, 깊이가 z가 된다
  geometry.applyMatrix4(new Matrix4().makeTranslation(from + bevel + length, 0, 0).multiply(new Matrix4().makeRotationY(-Math.PI / 2)));
  return new Mesh(geometry, material);
}

/** 호스와 벽 덮개의 x (그룹 좌표) */
export const hoseX = (): number => AIRCON.hose.side * (AIRCON.width / 2 - AIRCON.hose.inset);

/** 몸통 한쪽 끝 밑에서 벽으로 붙어 내려가는 배관 호스의 길 (그룹 좌표) */
export function hosePath(): CatmullRomCurve3 {
  const { height, hose } = AIRCON;
  const h = height / 2;
  const x = hoseX();
  return new CatmullRomCurve3([
    new Vector3(x - hose.side * 0.75, -h + 0.1, 0.85),
    new Vector3(x - hose.side * 0.3, -h - 0.2, 0.65),
    new Vector3(x, -h - 0.65, 0.35),
    new Vector3(x, -h - hose.drop * 0.55, hose.radius + 0.05),
    new Vector3(x, -h - hose.drop, hose.radius + 0.05),
  ]);
}

/** 벽걸이 에어컨 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (뒤 벽, `deskNodes.ts`). */
export function airconNode(): Node {
  const { width, height, cap, bevel, panel, band, display, louver, hose, colors } = AIRCON;
  const lit = { boost: 1, fill: AIRCON.fill };
  const shell = finishMaterial({ color: colors.shell, roughness: 0.5, surface: SURFACE_KINDS.plastic, ...lit });
  const gloss = finishMaterial({ color: colors.panel, roughness: 0.16, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const yellowed = finishMaterial({ color: colors.band, roughness: 0.42, surface: SURFACE_KINDS.plastic, ...lit });
  const dark = finishMaterial({ color: colors.dark, roughness: 0.2, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  // 날개는 얇은 판이라 윤나는 금속이면 해·천장 등을 비스듬히 받아 밝은 선으로 번쩍인다 (빛 샘처럼 보여 2026-12-26 사용자 지적): 거칠고 금속기를 낮춘다
  const trim = finishMaterial({ color: colors.trim, roughness: 0.6, metallic: 0.25, surface: SURFACE_KINDS.plastic, ...lit });

  const parts = new Node('aircon');
  const inner = width / 2 - cap;
  const profile = airconProfile();
  // 몸통과 양쪽 끝 뚜껑 (뚜껑은 몸통보다 조금 크고 모서리를 비스듬히 깎았다)
  parts.add(sweep(profile, -inner, inner, shell));
  const capShape = new Shape(profile.getPoints().map((p) => [p.x * 1.02, p.y * 1.015]));
  parts.add(sweep(capShape, -width / 2, -inner, shell, bevel));
  parts.add(sweep(capShape, inner, width / 2, shell, bevel));
  // 앞판(매끈)과 그 아래 누런 띠
  parts.add(sweep(frontStrip(panel[0] + 0.02, panel[1], 0.03), -inner + 0.04, inner - 0.04, gloss));
  parts.add(sweep(frontStrip(band[0], band[1], 0.02), -inner + 0.04, inner - 0.04, yellowed));
  // 아래 띠 오른쪽의 작은 표시창 (꺼져 있다)
  const lcd = new Mesh(boxGeometry({ width: display.width, height: display.height, depth: 0.05 }), dark);
  const displayY = (band[0] + band[1]) / 2;
  lcd.setPosition(inner - display.right - display.width / 2, displayY, airconFrontZ(displayY) + 0.03);
  parts.add(lcd);
  // 바람이 나오는 틈 안쪽 (짙은 그늘)과 살짝 열린 은색 바람 날개
  const throat = new Mesh(boxGeometry({ width: inner * 2 - 0.1, height: 0.18, depth: 0.3 }), dark);
  throat.setPosition(0, -1.22, 1.62);
  parts.add(throat);
  parts.add(sweep(slab(louver.from, louver.to, louver.thickness), -inner + 0.1, inner - 0.1, trim));
  // 배관 호스와 벽으로 들어가는 둥근 덮개
  parts.add(new Mesh(tubeGeometry(hosePath(), { tubularSegments: 40, radius: hose.radius, radialSegments: 10 }), shell));
  const cover = new Mesh(cylinderGeometry({ radiusTop: hose.cover, radiusBottom: hose.cover * 1.08, height: 0.22, radialSegments: 24 }), shell);
  cover.setRotation(Math.PI / 2, 0, 0).setPosition(hoseX(), -height / 2 - hose.drop, 0.11);
  parts.add(cover);

  const group = mergeByMaterial(parts);
  // 짙은 틈·표시창과 얇은 날개는 그림자 깊이 그림에 그리지 않는다 (몸통 그림자에 묻힌다)
  for (const mesh of group.children) {
    if (mesh.kind === 'mesh' && ((mesh as Mesh).material === dark || (mesh as Mesh).material === trim)) (mesh as Mesh).castShadow = false;
  }
  return group;
}
