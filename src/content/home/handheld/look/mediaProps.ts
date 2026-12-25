import { boxGeometry, cylinderGeometry, mergeGeometries, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';
import { DESK, SceneParts, finishMaterial, textureOf } from './studentDesk';
import { shelfLightNode } from './wallGlow';

/**
 * 침대 쪽 소품 (2026-12-23 사용자 요청: "메인씬 침대쪽 오브제 모델 개선 및 배치 구성 개선", 사용자가 보낸 아늑하고 어수선한 방 레퍼런스 사진을 따른다).
 * - 벽 선반(`wallShelfNode`): 침대 머리 위 뒤 벽의 나무 선반. 세워 꽂은 비디오테이프, 눕혀 쌓은 비디오테이프, 카세트, CD 케이스
 * - 상자 위 브라운관 TV(`tvCrateNode`): 침대 옆 바닥에 뒤집어 놓은 플라스틱 우유 상자, 그 위 작은 옛 TV와 비디오테이프 둘
 * - 잡지 더미(`magazinePileNode`): 바닥에 비뚤게 쌓은 잡지
 * - 벽 조명(`wallLampNode`): 뒤 벽에 단 관절 팔 조명, 녹슨 주황 갓과 켜진 전구 (빛은 전구가 스스로 빛나는 것만, 방을 밝히는 광원은 아니다)
 * 테이프 등·잡지 표지는 지어낸 색과 띠뿐이고 실제 제목·상표·로고·인물은 없다 (docs/rules.md "컨셉"). 리소스 없음.
 * 등·표지 그림은 한 장의 아틀라스(`drawMediaAtlas`)에 모으고 소품마다 그 칸을 골라 상자 면에 붙인다 (`atlasBox`). 소품마다 재질별로 합친다.
 * 단위: 월드 1 = 9cm. 벽에 거는 것(선반·조명)은 x 벽을 따라, y 위, z 벽에서 방 쪽. 바닥에 놓는 것(TV·잡지)은 x·y 바닥, z 위.
 */
export const MEDIA = {
  /** 아틀라스: 칸 수(가로·세로)와 칸 크기 px */
  grid: 8,
  cell: 128,
  /** 칸 쓰임: 테이프·케이스 등 0~31, 잡지 표지 32~47, 비디오 뒤판(검은 플라스틱) 48, 종이 옆면 49, 판지 50 */
  spines: 32,
  covers: [32, 48] as const,
  black: 48,
  paper: 49,
  card: 50,
  /** 벽 선반: 길이, 깊이, 판 두께 */
  shelf: { length: 9.0, depth: 1.7, board: 0.25 },
  /** 비디오테이프 (세웠을 때 두께·높이·깊이), 카세트 케이스, CD 케이스 */
  vhs: [0.3, 2.1, 1.15] as const,
  cassette: [0.19, 0.78, 1.22] as const,
  cd: [0.11, 1.38, 1.25] as const,
  /** 우유 상자 (약 34 × 34 × 29cm), TV (앞면 폭·높이, 깊이) */
  crate: { size: 3.8, height: 3.2, color: 0x2f3236 },
  tv: { width: 4.3, height: 3.9, depth: 3.6, color: 0x2b2a2d },
  /** 잡지 한 권 (약 21 × 28cm), 권수 */
  magazine: { width: 2.35, length: 3.1, thickness: 0.07, count: 22 },
  /** 벽 조명 갓 색, 전구 빛 (선형) */
  lamp: { shade: 0xb5582c, glow: [3.2, 2.1, 1.0] as const },
} as const;

/** 방 빛을 책상 몸통처럼 받는다 */
const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };

// ---- 아틀라스 ----

/** 아틀라스 칸의 uv 범위 [u0, v0, u1, v1] (칸 가장자리는 조금 안쪽) */
function cellUv(cell: number): [number, number, number, number] {
  const n = MEDIA.grid;
  const c = cell % n;
  const r = Math.floor(cell / n);
  const inset = 0.006;
  return [c / n + inset, 1 - (r + 1) / n + inset, (c + 1) / n - inset, 1 - r / n - inset];
}

/**
 * 상자 하나: 가운데 (x, y, z), 크기 (가로 x · 세로 y · 깊이 z), 면마다 아틀라스 칸 (+x, −x, +y, −y, +z, −z 차례).
 * `turn`(rad)만큼 `axis` 축으로 돌린다 (가운데 둘레)
 */
export function atlasBox(center: readonly [number, number, number], size: readonly [number, number, number], cells: readonly number[], turn = 0, axis: 'x' | 'y' | 'z' = 'y'): Geometry {
  const geometry = boxGeometry({ width: size[0], height: size[1], depth: size[2] });
  const uv = geometry.attribute('uv');
  for (let face = 0; face < 6; face++) {
    const [u0, v0, u1, v1] = cellUv(cells[face] ?? cells[0]);
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.set(i, 0, u0 + (u1 - u0) * uv.get(i, 0));
      uv.set(i, 1, v0 + (v1 - v0) * uv.get(i, 1));
    }
  }
  uv.markChanged();
  if (turn) {
    if (axis === 'x') geometry.rotateX(turn);
    else if (axis === 'z') geometry.rotateZ(turn);
    else geometry.rotateY(turn);
  }
  geometry.translate(center[0], center[1], center[2]);
  return geometry;
}

/** 아틀라스 그림과 그 재질 (한 번 만들어 소품들이 함께 쓴다) */
let atlasMaterial: Material | null = null;
function mediaMaterial(): Material {
  atlasMaterial ??= finishMaterial({ map: textureOf(drawMediaAtlas()), roughness: 0.55, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  return atlasMaterial;
}

/** 바랜 색 (테이프 등·케이스·표지 바탕) */
const SPINE_COLORS = ['#1f2a44', '#7a2e3a', '#c79238', '#2f5d6b', '#e8e1d0', '#3b2a3f', '#d9643a', '#1d1d1f', '#4b6b8a', '#9b2226', '#556b2f', '#e9c46a'];

/** 등·표지 아틀라스: 테이프 등(색 바탕, 흰 이름표 띠, 읽히지 않는 글줄), 잡지 표지(마스트헤드 띠, 큰 그림 덩어리, 글줄), 검은 플라스틱, 종이, 판지 */
export function drawMediaAtlas(): HTMLCanvasElement {
  const { grid: n, cell: s } = MEDIA;
  const canvas = newCanvas(n * s);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const rand = createRandom(1987);
  const at = (cell: number) => [(cell % n) * s, Math.floor(cell / n) * s] as const;
  for (let cell = 0; cell < MEDIA.spines; cell++) {
    const [x, y] = at(cell);
    g.fillStyle = SPINE_COLORS[Math.floor(rand() * SPINE_COLORS.length)];
    g.fillRect(x, y, s, s);
    // 이름표: 가로로 긴 흰 띠 (등을 세로로 세우면 위아래 방향 띠)
    g.fillStyle = rand() < 0.7 ? '#f1ead8' : '#e8b04a';
    const band = y + s * (0.3 + rand() * 0.2);
    g.fillRect(x + s * 0.08, band, s * 0.84, s * 0.22);
    g.fillStyle = '#2a2622';
    for (let k = 0; k < 3; k++) g.fillRect(x + s * (0.14 + rand() * 0.1), band + s * (0.04 + k * 0.06), s * (0.3 + rand() * 0.4), s * 0.025);
    // 가끔 색 줄 둘
    if (rand() < 0.5) {
      g.fillStyle = SPINE_COLORS[Math.floor(rand() * SPINE_COLORS.length)];
      g.fillRect(x, y + s * 0.12, s, s * 0.06);
      g.fillRect(x, y + s * 0.8, s, s * 0.06);
    }
  }
  for (let cell = MEDIA.covers[0]; cell < MEDIA.covers[1]; cell++) {
    const [x, y] = at(cell);
    g.fillStyle = SPINE_COLORS[Math.floor(rand() * SPINE_COLORS.length)];
    g.fillRect(x, y, s, s);
    g.fillStyle = SPINE_COLORS[Math.floor(rand() * SPINE_COLORS.length)];
    g.beginPath();
    g.arc(x + s * (0.3 + rand() * 0.4), y + s * (0.5 + rand() * 0.15), s * (0.22 + rand() * 0.12), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = rand() < 0.5 ? '#f6efe0' : '#e94f37';
    g.fillRect(x + s * 0.06, y + s * 0.05, s * 0.88, s * 0.17);
    g.fillStyle = '#1d1d1d';
    for (let k = 0; k < 4; k++) g.fillRect(x + s * 0.08, y + s * (0.78 + k * 0.045), s * (0.2 + rand() * 0.4), s * 0.022);
  }
  const fill = (cell: number, color: string) => {
    const [x, y] = at(cell);
    g.fillStyle = color;
    g.fillRect(x, y, s, s);
  };
  fill(MEDIA.black, '#1b1b1e');
  fill(MEDIA.paper, '#ece4d2');
  fill(MEDIA.card, '#b89a6e');
  return canvas;
}

/** 등이 앞(+z)을 보는 상자: 등 칸 하나와 나머지 면 칸 */
const spineFaces = (spine: number, rest: number) => [rest, rest, rest, rest, spine, rest];

// ---- 벽 선반 ----

/** 침대 머리 위 벽 선반과 그 위 테이프·카세트·CD, 판 밑 간접 조명 띠(`wallGlow.ts`) (원점은 선반 판 아래 가운데 벽면) */
export function wallShelfNode(): Node {
  const { length: L, depth: D, board: B } = MEDIA.shelf;
  const rand = createRandom(311);
  const woodTone = finishMaterial({ color: 0x8a6440, roughness: 0.6, surface: SURFACE_KINDS.wood, ...lit });
  const metal = finishMaterial({ color: 0x2a2a2c, roughness: 0.45, metallic: 0.6, wear: 'metal', ...lit });
  const parts = new SceneParts();
  parts.box([-L / 2, L / 2], [0, B], [0, D], woodTone, 0.04);
  // L자 받침 둘
  for (const bx of [-L / 2 + 1.1, L / 2 - 1.1]) {
    parts.box([bx - 0.06, bx + 0.06], [-1.4, 0], [0, 0.1], metal);
    parts.box([bx - 0.06, bx + 0.06], [-0.1, 0], [0, D - 0.15], metal);
    const strut = new Mesh(boxGeometry({ width: 0.1, height: 1.6, depth: 0.08 }), metal);
    strut.setPosition(bx, -0.68, (D - 0.2) / 2).setRotation(Math.atan2(D - 0.3, 1.3), 0, 0);
    parts.group.add(strut);
  }
  const media: Geometry[] = [];
  const top = B;
  let x = -L / 2 + 0.2;
  const spine = () => Math.floor(rand() * MEDIA.spines);
  // 세워 꽂은 비디오테이프 여덟 (끝의 둘은 기울었다)
  const [vt, vh, vd] = MEDIA.vhs;
  for (let i = 0; i < 8; i++) {
    const lean = i >= 6 ? -0.18 * (i - 5) : 0;
    media.push(atlasBox([x + vt / 2 + (lean ? -lean * 0.9 : 0), top + vh / 2 - (lean ? 0.04 : 0), vd / 2 + 0.05 + rand() * 0.08], [vt, vh, vd], spineFaces(spine(), MEDIA.black), lean, 'z'));
    x += vt + 0.02;
  }
  x += 0.35;
  // 눕혀 쌓은 비디오테이프 다섯
  for (let i = 0; i < 5; i++) media.push(atlasBox([x + vh / 2 + (rand() - 0.5) * 0.15, top + vt / 2 + i * vt, vd / 2 + 0.05 + (rand() - 0.5) * 0.1], [vh, vt, vd], spineFaces(spine(), MEDIA.black), (rand() - 0.5) * 0.12, 'y'));
  x += vh + 0.35;
  // 세워 꽂은 카세트 아홉, 그 위에 눕힌 카세트 셋
  const [ct, ch, cd] = MEDIA.cassette;
  const cassetteStart = x;
  for (let i = 0; i < 9; i++) {
    media.push(atlasBox([x + ct / 2, top + ch / 2, cd / 2 + 0.1], [ct, ch, cd], spineFaces(spine(), MEDIA.black)));
    x += ct + 0.01;
  }
  for (let i = 0; i < 3; i++) media.push(atlasBox([(cassetteStart + x) / 2 + (rand() - 0.5) * 0.2, top + ch + ct / 2 + i * ct, cd / 2 + 0.1], [ch * 1.56, ct, cd], spineFaces(spine(), MEDIA.black), (rand() - 0.5) * 0.3, 'y'));
  x += 0.3;
  // CD 케이스 열둘
  const [dt, dh, dd] = MEDIA.cd;
  for (let i = 0; i < 12 && x + dt < L / 2 - 0.1; i++) {
    media.push(atlasBox([x + dt / 2, top + dh / 2, dd / 2 + 0.12], [dt, dh, dd], spineFaces(spine(), MEDIA.card)));
    x += dt + 0.005;
  }
  const group = parts.group;
  const mediaMesh = new Mesh(mergeGeometries(media.map((m) => m.toNonIndexed())), mediaMaterial());
  mediaMesh.castShadow = true;
  group.add(mediaMesh, shelfLightNode(L, D));
  group.name = 'wallShelf';
  return group;
}

// ---- 상자 위 TV ----

/** TV 화면에 송출하는 깃허브 저장소 (2026-12-26 사용자 요청: TV에 깃허브 로고, 누르면 저장소로) */
export const TV_REPO_URL = 'https://github.com/agagtmdtlr/SlopBlog';

/** 깃허브 마크 (Octicons `mark-github`, 16 × 16 좌표) */
const GITHUB_MARK =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z';

/** TV 화면 그림: 어두운 푸른 바탕에 번지는 흰 깃허브 마크와 옛 TV 주사선 */
export function drawTvScreen(): HTMLCanvasElement {
  const w = 256;
  const h = 204;
  const canvas = newCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.62);
  bg.addColorStop(0, '#26303c');
  bg.addColorStop(1, '#0b0f15');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (typeof Path2D !== 'undefined') {
    const size = 112;
    ctx.save();
    ctx.translate((w - size) / 2, (h - size) / 2);
    ctx.scale(size / 16, size / 16);
    const mark = new Path2D(GITHUB_MARK);
    ctx.shadowColor = 'rgba(190, 220, 255, 0.8)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#f3f6fa';
    ctx.fill(mark);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 2);
  return canvas;
}

/** 뒤집어 놓은 우유 상자와 그 위 브라운관 TV (원점은 상자 바닥 가운데, TV 앞면이 −y) */
export function tvCrateNode(): Node {
  return tvCrateParts().group;
}

/** 위 노드와 누를 수 있는 TV 메시들 (화면·앞 틀·몸통). 화면은 깃허브 로고를 송출하고, 누르면 저장소로 간다 */
export function tvCrateParts(): { readonly group: Node; readonly pickables: readonly Mesh[] } {
  const { size: S, height: H, color } = MEDIA.crate;
  const plastic = finishMaterial({ color, roughness: 0.55, surface: SURFACE_KINDS.plastic, ...lit });
  const tvBody = finishMaterial({ color: MEDIA.tv.color, roughness: 0.42, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const glass = finishMaterial({ color: 0x14181c, roughness: 0.06, surface: SURFACE_KINDS.glass, ...lit });
  const parts = new SceneParts();
  const h = S / 2;
  // 상자: 네 귀 기둥, 위·아래 테, 옆면마다 가로대 둘과 세로 살 셋 (틈으로 속이 보인다)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.box([sx * h - (sx > 0 ? 0.3 : 0), sx * h + (sx < 0 ? 0.3 : 0)], [sy * h - (sy > 0 ? 0.3 : 0), sy * h + (sy < 0 ? 0.3 : 0)], [0, H], plastic, 0.05);
  for (const z of [0, H - 0.28, H * 0.36, H * 0.66]) {
    const t = z === 0 || z === H - 0.28 ? 0.28 : 0.14;
    parts.box([-h, h], [-h, -h + 0.12], [z, z + t], plastic);
    parts.box([-h, h], [h - 0.12, h], [z, z + t], plastic);
    parts.box([-h, -h + 0.12], [-h, h], [z, z + t], plastic);
    parts.box([h - 0.12, h], [-h, h], [z, z + t], plastic);
  }
  for (const k of [-0.5, 0, 0.5]) {
    const c = k * S * 0.6;
    parts.box([c - 0.07, c + 0.07], [-h, -h + 0.1], [0, H], plastic);
    parts.box([c - 0.07, c + 0.07], [h - 0.1, h], [0, H], plastic);
    parts.box([-h, -h + 0.1], [c - 0.07, c + 0.07], [0, H], plastic);
    parts.box([h - 0.1, h], [c - 0.07, c + 0.07], [0, H], plastic);
  }
  // 위판 (뒤집은 상자 바닥)
  parts.box([-h, h], [-h, h], [H - 0.12, H], plastic, 0.05);

  // TV: 앞 틀(둥근 모서리), 뒤로 좁아지는 몸통, 살짝 들어간 화면, 아래 단추 띠, 윗면 통풍 홈
  const { width: W, height: TH, depth: TD } = MEDIA.tv;
  const z0 = H;
  const front = -TD / 2;
  const tvFront = parts.box([-W / 2, W / 2], [front, front + 1.1], [z0, z0 + TH], tvBody, 0.22);
  const tvRear = parts.box([-W / 2 + 0.45, W / 2 - 0.45], [front + 1.0, TD / 2], [z0 + 0.35, z0 + TH - 0.3], tvBody, 0.4);
  parts.box([-W / 2 + 0.35, W / 2 - 0.35], [front - 0.02, front + 0.08], [z0 + 0.75, z0 + TH - 0.3], glass, 0.25);
  // 화면 그림: 유리 앞에 살짝 내민 얇은 판 (−y 면에 그림 전체)
  const screen = new Mesh(
    boxGeometry({ width: W - 0.7, height: 0.02, depth: TH - 1.05 }),
    homeUnlitMaterial({ color: [1, 0.93, 0.86], toneMapped: false, map: canvasImage(drawTvScreen(), { anisotropy: 8 }), label: 'tv screen' }),
  );
  screen.setPosition(0, front - 0.02, z0 + 0.75 + (TH - 1.05) / 2);
  parts.group.add(screen);
  parts.box([-W / 2 + 0.4, W / 2 - 0.4], [front - 0.03, front + 0.05], [z0 + 0.2, z0 + 0.6], tvBody, 0.05);
  for (let i = 0; i < 6; i++) parts.box([-W / 2 + 0.6 + i * 0.5, -W / 2 + 0.9 + i * 0.5], [front + 1.4, TD / 2 - 0.4], [z0 + TH - 0.32, z0 + TH - 0.27], glass);
  for (const bx of [W / 2 - 0.9, W / 2 - 0.65]) {
    const button = new Mesh(cylinderGeometry({ radiusTop: 0.07, radiusBottom: 0.07, height: 0.08, radialSegments: 12 }), glass);
    button.setPosition(bx, front - 0.04, z0 + 0.4);
    parts.group.add(button);
  }
  // TV 위 비디오테이프 둘
  const [vt, vh, vd] = MEDIA.vhs;
  const rand = createRandom(77);
  const tapes = [0, 1].map((i) => atlasBox([0.2 + i * 0.15, -0.3 + i * 0.1, z0 + TH + vt / 2 + i * vt], [vh, vd, vt], [MEDIA.black, MEDIA.black, MEDIA.black, Math.floor(rand() * MEDIA.spines), Math.floor(rand() * MEDIA.spines), MEDIA.black], 0.2 + i * 0.25, 'z'));
  const tapeMesh = new Mesh(mergeGeometries(tapes.map((t) => t.toNonIndexed())), mediaMaterial());
  tapeMesh.castShadow = true;
  parts.group.add(tapeMesh);
  parts.group.name = 'tvCrate';
  return { group: parts.group, pickables: [screen, tvFront, tvRear] };
}

// ---- 잡지 더미 ----

/** 바닥에 비뚤게 쌓은 잡지 (원점은 맨 아래 가운데) */
export function magazinePileNode(): Node {
  const { width: w, length: l, thickness: t, count } = MEDIA.magazine;
  const rand = createRandom(1993);
  const pages: Geometry[] = [];
  for (let i = 0; i < count; i++) {
    // 위로 갈수록 더 비뚤고 더 밀려 있다
    const k = i / count;
    const cover = MEDIA.covers[0] + Math.floor(rand() * (MEDIA.covers[1] - MEDIA.covers[0]));
    const box = atlasBox([0, 0, 0], [w, l, t * (0.8 + rand() * 0.5)], [MEDIA.paper, MEDIA.paper, MEDIA.paper, MEDIA.paper, cover, MEDIA.paper]);
    box.rotateZ((rand() - 0.5) * (0.15 + k * 0.5));
    box.translate((rand() - 0.5) * (0.1 + k * 0.4), (rand() - 0.5) * (0.1 + k * 0.4), t / 2 + i * t);
    pages.push(box.toNonIndexed());
  }
  const mesh = new Mesh(mergeGeometries(pages), mediaMaterial());
  mesh.castShadow = true;
  const group = new Node('magazinePile');
  group.add(mesh);
  return group;
}

// ---- 벽 조명 ----

/** 뒤 벽에 단 관절 팔 조명 (원점은 벽 받침판 가운데, 갓은 오른쪽 아래를 본다) */
export function wallLampNode(): Node {
  const metal = finishMaterial({ color: 0x3a3634, roughness: 0.4, metallic: 0.7, wear: 'metal', ...lit });
  const shade = finishMaterial({ color: MEDIA.lamp.shade, roughness: 0.4, metallic: 0.3, doubleSided: true, wear: 'metal', ...lit });
  const bulb = finishMaterial({ color: 0xfff1d6, roughness: 0.2, surface: SURFACE_KINDS.glass, boost: 1, fill: 1, emissive: MEDIA.lamp.glow });
  const group = new Node('wallLamp');
  const rod = (length: number, material: Material, radius = 0.06) => new Mesh(cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height: length, radialSegments: 12 }), material);
  // 받침판 (벽에 붙은 원판)
  const plate = new Mesh(cylinderGeometry({ radiusTop: 0.32, radiusBottom: 0.32, height: 0.1, radialSegments: 20 }), metal);
  plate.setPosition(0, 0, 0.05).setRotation(Math.PI / 2, 0, 0);
  group.add(plate);
  // 팔: 벽에서 나와 위로, 관절에서 꺾여 앞·오른쪽 아래로
  const joint1: [number, number, number] = [0, 0.1, 0.35];
  const joint2: [number, number, number] = [0.7, 1.8, 1.4];
  const head: [number, number, number] = [1.6, 1.2, 2.2];
  const link = (a: readonly number[], b: readonly number[]) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    const mesh = rod(len, metal);
    // 원기둥은 y축으로 서 있다: y를 d 쪽으로 돌린다 (z 돌림 뒤 x 돌림)
    const pitch = Math.atan2(d[2], Math.hypot(d[0], d[1]));
    const yaw = Math.atan2(-d[0], d[1]);
    const holder = new Node().setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2).setRotation(0, 0, yaw);
    mesh.setRotation(pitch, 0, 0);
    holder.add(mesh);
    group.add(holder);
  };
  link([0, 0, 0.1], joint1);
  link(joint1, joint2);
  link(joint2, head);
  for (const at of [joint1, joint2]) {
    const knuckle = new Mesh(sphereGeometry({ radius: 0.11, widthSegments: 12, heightSegments: 8 }), metal);
    knuckle.setPosition(...at);
    group.add(knuckle);
  }
  // 갓: 아래(벽 좌표 −y)와 앞·오른쪽을 본다. 원뿔 갓은 y축으로 서 있으니 아래를 보도록 뒤집고 기울인다
  const aim = new Node().setPosition(...head).setRotation(-0.5, 0, -0.55);
  const cone = new Mesh(cylinderGeometry({ radiusTop: 0.22, radiusBottom: 0.62, height: 0.85, radialSegments: 24, openEnded: true }), shade);
  cone.setPosition(0, -0.3, 0);
  const cap = new Mesh(cylinderGeometry({ radiusTop: 0.12, radiusBottom: 0.22, height: 0.18, radialSegments: 16 }), shade);
  cap.setPosition(0, 0.2, 0);
  const light = new Mesh(sphereGeometry({ radius: 0.2, widthSegments: 16, heightSegments: 10 }), bulb);
  light.setPosition(0, -0.45, 0);
  light.castShadow = false;
  aim.add(cone, cap, light);
  group.add(aim);
  group.traverse((node) => {
    if (node instanceof Mesh && node !== light) node.castShadow = true;
  });
  return group;
}
