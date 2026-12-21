import { cylinderGeometry, roundedBoxGeometry, sphereGeometry } from '../../../../lib/geometry';
import { linearHex } from '../../../../lib/math';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { digitSegments, type Segment } from '../clockFace';
import { caseSceneMaterial } from './caseMaterial';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';
import { MONITOR } from './monitor';

/**
 * 주인공 모니터 밑에 깐 90년대 가로형 데스크톱 컴퓨터 본체 (2026-12-13 사용자 요청: 가로형 본체 위에 모니터).
 * 모니터·스피커와 같은 회백색 케이스이고, 앞판 오른쪽에 5.25" CD-ROM 칸과 3.5" 플로피 칸, 왼쪽에 빨간 숫자 두 자리 MHz 표시창,
 * 표시등 셋(전원 초록·터보 노랑 켜짐, HDD 꺼짐), 열쇠 구멍, 리셋·터보·전원 버튼이 있고, 아래 띠에 통풍 틈이 있다. 상표·로고는 넣지 않는다.
 * 모니터는 배치 파일에서 본체 높이(`COMPUTER.height`)만큼 들어 올려 그 위에 놓는다 (`layout.json`의 `monitor` 다섯째 값).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 본체 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤, z는 위다 (앞면이 −y).
 */
export const COMPUTER = {
  /** 몸체 크기: 너비 43cm, 깊이 39cm, 높이 14cm (고무발 포함) */
  width: 4.8,
  depth: 4.35,
  height: 1.55,
  /** 고무발 높이, 몸체 모서리 반지름, 앞판 두께 */
  foot: 0.04,
  radius: 0.05,
  bezel: 0.14,
  /** 앞판 색은 케이스 색에 이 몫을 곱한다 (앞판이 조금 더 누렇게 바랬다) */
  bezelTint: [0.97, 0.95, 0.9] as const,
  /** 드라이브 앞면 색 (선형, 케이스보다 조금 짙은 회백색) */
  driveColor: [0.72, 0.69, 0.62] as const,
  /** sRGB 색: 틈·구멍, 버튼, 고무발, 열쇠 구멍 */
  colors: { slot: 0x1a1918, button: 0xd9d2c2, foot: 0x141313, lock: 0x8a8880 },
  /** 표시창에 보이는 클럭 (MHz) */
  mhz: 66,
  /** 표시등 sRGB (전원, 터보, HDD) */
  leds: { power: 0x5dff6a, turbo: 0xffd23a, hdd: 0x4a2a12 },
} as const;

/** 7세그먼트 한 획의 자리 (숫자 칸 0~1 좌표: x, y, 너비, 높이) */
const SEGMENT_BOXES: Readonly<Record<Segment, readonly [number, number, number, number]>> = {
  a: [0.18, 0.0, 0.64, 0.1],
  b: [0.82, 0.06, 0.12, 0.42],
  c: [0.82, 0.52, 0.12, 0.42],
  d: [0.18, 0.9, 0.64, 0.1],
  e: [0.06, 0.52, 0.12, 0.42],
  f: [0.06, 0.06, 0.12, 0.42],
  g: [0.18, 0.45, 0.64, 0.1],
};

/** MHz 표시창 그림: 짙은 붉은 유리 뒤에 숫자 두 자리, 꺼진 획은 옅게 비친다 */
function drawMhzDisplay(value: number): HTMLCanvasElement {
  const canvas = newCanvas(128, 80);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#160404';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const digits = String(Math.max(0, Math.min(99, Math.round(value))))
    .padStart(2, ' ')
    .split('');
  const cell = { w: 42, h: 60, top: 10, left: [18, 68] };
  digits.forEach((char, i) => {
    const lit = char === ' ' ? new Set<Segment>() : digitSegments(Number(char));
    for (const [segment, [x, y, w, h]] of Object.entries(SEGMENT_BOXES) as [Segment, readonly number[]][]) {
      ctx.fillStyle = lit.has(segment) ? '#ff3b26' : '#3a0c08';
      ctx.fillRect(cell.left[i] + x * cell.w, cell.top + y * cell.h, w * cell.w, h * cell.h);
    }
  });
  return canvas;
}

/** 가로형 컴퓨터 본체 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (`placeOnDesk`). */
export function computerNode(): Node {
  const { width, depth, height, foot, radius, bezel, bezelTint, colors, leds } = COMPUTER;
  const group = new Node('computer');
  const bodyHeight = height - foot;
  const midZ = foot + bodyHeight / 2;

  const shell = caseSceneMaterial({ color: MONITOR.caseColor, emissive: MONITOR.caseFill, surface: SURFACE_KINDS.plastic, roughness: MONITOR.roughness });
  const front = caseSceneMaterial({
    color: [MONITOR.caseColor[0] * bezelTint[0], MONITOR.caseColor[1] * bezelTint[1], MONITOR.caseColor[2] * bezelTint[2]],
    emissive: MONITOR.caseFill,
    surface: SURFACE_KINDS.plastic,
    roughness: MONITOR.roughness,
  });
  const drive = caseSceneMaterial({ color: COMPUTER.driveColor, emissive: MONITOR.caseFill, surface: SURFACE_KINDS.plastic, roughness: 0.5 });
  const slot = caseSceneMaterial({ srgb: colors.slot, surface: -1, roughness: 0.9, wear: 'rubber' });
  const button = caseSceneMaterial({ srgb: colors.button, emissive: MONITOR.caseFill, surface: SURFACE_KINDS.plastic, roughness: 0.4 });

  const box = (w: number, d: number, h: number, r: number, material: typeof shell, x: number, y: number, z: number, shadow = false) => {
    const mesh = new Mesh(roundedBoxGeometry({ width: w, height: d, depth: h, segments: 2, radius: r }), material);
    mesh.setPosition(x, y, z);
    if (shadow) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    group.add(mesh);
    return mesh;
  };

  // 몸체(뚜껑 덮개)와 앞판. 뚜껑 아래 끝을 따라 옆·뒤에 얇은 이음 틈이 돈다.
  box(width, depth - bezel, bodyHeight, radius, shell, 0, bezel + (depth - bezel) / 2, midZ, true);
  box(width - 0.02, bezel + 0.02, bodyHeight, radius, front, 0, bezel / 2, midZ, true);
  box(width + 0.006, depth - bezel - 0.06, 0.014, 0.004, slot, 0, bezel + (depth - bezel) / 2, foot + 0.28);

  // 고무발 넷
  const feet = caseSceneMaterial({ srgb: colors.foot, surface: -1, roughness: 0.9, wear: 'rubber' });
  for (const sx of [-1, 1]) for (const y of [0.35, depth - 0.35]) box(0.4, 0.3, foot + 0.01, 0.01, feet, sx * (width / 2 - 0.4), y, (foot + 0.01) / 2);

  // 앞판에서 조금 나온 것들은 y = −d/2에 둔다 (앞판 앞면이 y = 0)
  const out = (d: number) => -d / 2 + 0.005;

  // 오른쪽: 5.25" CD-ROM 칸 (트레이 틈, 꺼내기 버튼, 꺼진 표시등)
  const driveX = width / 2 - 1.15;
  const cdZ = foot + bodyHeight - 0.36;
  box(1.64, 0.04, 0.46, 0.01, drive, driveX, out(0.04), cdZ);
  box(1.36, 0.02, 0.025, 0.004, slot, driveX - 0.06, out(0.06), cdZ + 0.08);
  box(0.16, 0.05, 0.06, 0.01, button, driveX + 0.6, out(0.07), cdZ - 0.12);
  box(0.06, 0.03, 0.025, 0.006, slot, driveX + 0.36, out(0.06), cdZ - 0.12);
  // 3.5" 플로피 칸: 칸 덮개 위에 플로피 앞면 (넣는 틈, 꺼내기 버튼, 표시등)
  const floppyZ = cdZ - 0.5;
  box(1.64, 0.03, 0.32, 0.01, drive, driveX, out(0.03), floppyZ);
  box(1.12, 0.03, 0.04, 0.006, slot, driveX - 0.1, out(0.05), floppyZ + 0.04);
  box(0.16, 0.05, 0.05, 0.01, button, driveX + 0.56, out(0.07), floppyZ - 0.07);
  box(0.06, 0.03, 0.025, 0.006, slot, driveX - 0.58, out(0.05), floppyZ - 0.08);

  // 왼쪽: MHz 표시창, 표시등 셋, 열쇠 구멍, 리셋·터보 버튼, 큰 전원 버튼
  const panelX = -width / 2 + 0.95;
  const displayZ = foot + bodyHeight - 0.4;
  box(0.66, 0.03, 0.36, 0.02, slot, panelX - 0.2, out(0.03), displayZ);
  const texture = canvasImage(drawMhzDisplay(COMPUTER.mhz), { anisotropy: 4 });
  const display = new Mesh(
    roundedBoxGeometry({ width: 0.56, height: 0.02, depth: 0.29, segments: 1, radius: 0.005 }),
    homeUnlitMaterial({ color: [1, 1, 1], map: texture, toneMapped: false, label: 'computer-mhz' }),
  );
  display.setPosition(panelX - 0.2, out(0.05), displayZ);
  group.add(display);

  const ledZ = displayZ - 0.36;
  [leds.power, leds.turbo, leds.hdd].forEach((color, i) => {
    const led = new Mesh(
      sphereGeometry({ radius: 0.03, widthSegments: 12, heightSegments: 8 }),
      homeUnlitMaterial({ color: linearHex(color), toneMapped: false, label: 'computer-led' }),
    );
    led.setPosition(panelX - 0.42 + i * 0.22, -0.01, ledZ);
    group.add(led);
  });

  const lock = new Mesh(
    cylinderGeometry({ radiusTop: 0.09, radiusBottom: 0.09, height: 0.04, radialSegments: 24 }),
    caseSceneMaterial({ srgb: colors.lock, surface: SURFACE_KINDS.metal, roughness: 0.35 }),
  );
  lock.setPosition(panelX + 0.5, -0.01, displayZ);
  group.add(lock);
  box(0.025, 0.02, 0.09, 0.004, slot, panelX + 0.5, -0.03, displayZ);

  const lowZ = ledZ - 0.3;
  box(0.16, 0.06, 0.1, 0.015, button, panelX - 0.42, out(0.06), lowZ);
  box(0.16, 0.06, 0.1, 0.015, button, panelX - 0.12, out(0.06), lowZ);
  const power = box(0.36, 0.1, 0.24, 0.03, button, panelX + 0.42, out(0.1), lowZ + 0.02);
  power.castShadow = true;

  // 아래 띠: 통풍 틈 한 줄
  const ventZ = foot + 0.14;
  for (let i = 0; i < 18; i++) box(0.16, 0.02, 0.035, 0.006, slot, -width / 2 + 0.45 + i * 0.23, out(0.015), ventZ);

  return group;
}
