import { type Cloth, type WindField, bindCloth, createCloth, flutter, gust as windGust } from '../../../../lib/cloth';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { Geometry } from '../../../../lib/geometry';
import { profiler } from '../../../../lib/profiler';
import { type Material, Mesh, Node } from '../../../../lib/scene';
import { newCanvas } from '../../canvasArt';
import { smooth } from '../deskPaint';
import { HOME_TUNING } from '../tuning';
import { weaveField, weaveNormalMap, weaveTexture } from './curtainWeave';
import { homeSceneMaterial } from './homeSceneMaterial';
import { WINDOW } from './room';
import { windowOpenAmount, windowOpening } from './sash';
import { DESK, textureOf } from './studentDesk';
import type { CurtainShadow } from './windowMask';

/**
 * 창가 커튼 (2026-12-13 사용자 요청: 부드러운 면 소재로). 봉에 걸린 자락 두 장이 고르지 않은 둥근 주름으로 늘어지고,
 * 아랫단으로 갈수록 주름이 깊고 넓게 퍼지며, 봉 고리 사이가 살짝 처진다. 창틀 아래 창턱에 닿는 자리는 천이 창턱 앞으로 걸쳐 내려간다.
 * 재질은 공용 PBR에 70년대 레트로 날염 무늬(`PRINT`)와 면의 보풀 광택(`sheen`)과 비침(`translucency`)을 더한 것이다: 커튼 뒤가 창인 자리는 노을빛이 천으로 배어 나오고
 * (창틀·창짝 막대 그림자도 흐리게 비친다), 벽인 자리는 어둡다. 바탕 그림과 노멀 맵은 평직 올·굵은 실 마디·늘어진 잔주름이 있는
 * 면 결 높이 하나로 만든다 (`curtainWeave.ts`, 2026-12-13 사용자 요청: 노멀 맵으로 소재 질감이 더 잘 느껴지게).
 * 창을 열면(오른쪽 짝을 끌어 연다, 끝까지 열면 뒤 절반이 트인다) 든 바람에 천이 휘날린다. 닫혀 있으면 바람이 없어 가만히 늘어진다: 성긴 격자의 공용 천 시뮬레이션(`lib/cloth`, docs/lib/cloth.md)이 움직임을 풀고 주름이 그 위에 얹혀 따라간다.
 * 바람에 밀린 자리는 천이 모여 주름이 깊어진다. 책상에 비친 커튼 그늘도 따라 움직인다 (`animateCurtainShadow`). 움직임 줄이기면 부르지 않아 멈춰 있다.
 * 자리·폭·주름 간격은 `room.ts`의 `WINDOW.curtain`(창빛 그림과 같은 값), 천의 모습은 아래 `CURTAIN`이다. 판 좌표(x 방 쪽, y 안쪽, z 위).
 */
export const CURTAIN = {
  /** 무늬 그림(`PRINT`)이 오기 전의 민무늬 천 색 (sRGB) */
  cloth: 0xb58a62,
  /** 면: 거칠기, 보풀 광택 (선형 회색 몫), 광택 퍼짐, 비침 (뒤에서 든 빛이 배어 나오는 몫) */
  roughness: 1,
  sheen: 0.3,
  sheenRoughness: 0.65,
  translucency: 0.32,
  /** 면 결 한 장이 덮는 길이 (월드, 약 20cm. 결 모양은 `curtainWeave.ts`의 `WEAVE`) */
  weaveTile: 2.2,
  /**
   * 늘어진 모양: 주름 하나를 나누는 칸, 높이 칸 수, 주름마다 깊이·간격이 흔들리는 몫, 아랫단 폭이 넓어지는 몫,
   * 봉 고리 사이 처짐 (월드), 아랫단 주름 마루가 들리는 높이 (월드)
   */
  foldSegments: 14,
  rows: 44,
  jitter: 0.35,
  flare: 0.07,
  scallop: 0.1,
  hemCurl: 0.06,
  /** 창턱: 천이 창턱 앞 끝에서 띄우는 거리 (월드). 창턱 위 이만큼 높이부터 천을 앞으로 내민다 */
  sillGap: 0.05,
  sillReach: 0.9,
  /**
   * 바람 (2026-12-13 사용자 요청: 바람에 휘날리게, 공용 천 시뮬레이션 `lib/cloth`).
   * 창으로 드는 바람의 빠르기 (판 좌표/s, 약 1.1m/s), 가장 잔잔할 때 남는 몫, 옆으로 쏠리는 몫, 자리·때마다 들쭉날쭉한 몫,
   * 세졌다 잦아드는 빠르기 (rad/s), 트인 자리 밖(닫힌 유리·벽 앞)에 닿는 몫, 창을 다 닫았을 때 그 몫에 남는 몫,
   * 창이 열린 몫에 따른 바람 세기 배수 [살짝 열었을 때(0 근처), 끝까지 열었을 때] (2026-12-17 사용자 요청: 활짝 열수록 더 펄럭인다). 모아 둔 뒤 자락은 `gatheredSway`만큼만 받는다.
   */
  wind: { speed: 12, calm: 0.3, across: 0.15, turbulence: 0.45, gustSpeed: 0.5, outside: 0.35, closed: 0, openGain: [0.5, 1.9] },
  gatheredSway: 0.45,
  /**
   * 시뮬레이션 격자: 점 사이 (월드, 약 6cm), 방 쪽으로 나갈 수 있는 끝 (봉 아래 걸린 자리에서 월드, 약 14cm: 옆 의자 등받이에 닿지 않게),
   * 벽 쪽 여유 (주름 깊이를 두고 벽에서 띄움), 천이 모이거나 펴질 때 주름 깊이가 따라 바뀌는 몫
   */
  sim: { spacing: 0.7, reach: 1.6, wallGap: 0.45, gather: 1.2 },
} as const;

/**
 * 날염 무늬 (2026-12-17 사용자 요청: 70년대 레트로 아치·데이지). 그림은 `tools/textures/curtainPrint.py`가 미리 만든 리소스다.
 * `weaves`: 그림 한 장이 덮는 면 결 그림 수 (한 변). 2면 약 40cm이고 무늬 한 칸이 약 13cm다 (사용자가 20·13·7cm를 비교해 고름).
 * `size`: 무늬에 면 결을 곱한 캔버스 한 변 (텍셀)
 */
export const PRINT = { weaves: 2, size: 1024 } as const;
/** 무늬 그림 한 장이 덮는 길이 (월드) */
const PRINT_TILE = CURTAIN.weaveTile * PRINT.weaves;

/** 창턱 (`WINDOW.sill`, `window.ts`가 만든다): 방 쪽 앞 끝 x, 윗면 z, y 범위 */
const SILL = {
  front: WINDOW.wallX + WINDOW.sill.reach,
  top: WINDOW.z[0] + WINDOW.sill.rise,
  y: [WINDOW.y[0] - WINDOW.sill.overhang, WINDOW.y[1] + WINDOW.sill.overhang],
} as const;

/** 커튼 노드 (`curtainNodes`): 자락 두 장을 단 `curtain` 무리, 시뮬레이션, 책상에 비칠 그늘 */
export interface CurtainNodes {
  readonly root: Node;
  readonly panels: readonly CurtainPanel[];
  /** 무늬 그림을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /**
   * 바람에 흔들린다 (초). 부르지 않으면 바람 없이 늘어진 모양 그대로다.
   * 책상에 비친 커튼 그늘을 다시 그릴 때(천이 눈에 띄게 움직였고 초에 몇 번만)는 그늘 층 값을 돌려준다 (창빛 가림 그림이 `CurtainShadow`로 그린다)
   */
  update(seconds: number): readonly CurtainShadow[] | null;
}

/**
 * 커튼을 scene 노드로 짓는다 (docs/plans/webgpuPort/homePort.md "빛"). 재질은 공용 PBR에 날염 무늬·면 결 노멀 맵·보풀 광택·비침,
 * 커튼 뒤 창 구멍 그림(`lightMask: 'curtain'`)을 단 한 벌이고 두 길이 같이 쓴다.
 */
export function curtainNodes(): CurtainNodes {
  const root = new Node('curtain');
  // 높이 마당은 그림이 저장본에 없을 때만 만든다 (한 번 만든 것은 둘이 나눠 쓴다)
  let field: ReturnType<typeof weaveField> | undefined;
  const weave = () => (field ??= weaveField());
  const { map, average, loaded } = printTexture(weave);
  const base: [number, number, number] = [1 / average, 1 / average, 1 / average];
  const material = homeSceneMaterial({
    baseColor: base,
    roughness: CURTAIN.roughness,
    metersPerUnit: DESK.metersPerUnit,
    map,
    // 면 결 요철: 바탕 그림과 같은 높이로 만든 노멀 맵. 세기는 튜닝 `curtain.weave`(편집기 "커튼 → 결 요철 세기")
    normalMap: weaveNormalMap(CURTAIN.weaveTile * DESK.metersPerUnit, weave, PRINT.weaves),
    normalScale: HOME_TUNING.uniform('curtain', 'weave'),
    // 천이 바람에 움직여 정점 자리가 옮겨 가므로 결 그림과 같은 uv로 읽는다 (uv 1 = 약 40cm, 그림 한 장 약 6cm)
    wear: { kind: 'fabric', extra: { uvScale: (PRINT_TILE * DESK.metersPerUnit) / 0.06 } },
    sheen: [CURTAIN.sheen, CURTAIN.sheen, CURTAIN.sheen],
    sheenRoughness: CURTAIN.sheenRoughness,
    translucency: [CURTAIN.translucency, CURTAIN.translucency, CURTAIN.translucency],
    // 커튼 뒤 창 구멍: 창이면 노을이 비치고 벽이면 어둡다
    lightMask: 'curtain',
    doubleSided: true,
  });
  const { panels } = WINDOW.curtain;
  // 가장 넓은 자락이 바람을 다 받고, 모아 둔 좁은 자락은 덜 움직인다
  const widest = Math.max(...panels.map((p) => p.y[1] - p.y[0]));
  const parts = panels.map((panel, i) =>
    curtainPanel(panel.y[0], panel.y[1], panel.fold, panel.depth, i * 7 + 3, panel.y[1] - panel.y[0] < widest ? CURTAIN.gatheredSway : 1, material),
  );
  for (const part of parts) {
    part.mesh.setPosition(WINDOW.curtain.x, 0, 0);
    part.mesh.castShadow = false;
    root.add(part.mesh);
  }
  // 책상에 비친 커튼 그늘: 천이 눈에 띄게 움직였을 때만, 초에 몇 번만 다시 그린다 (창빛 그림을 새로 그리는 값이 커서)
  const shadows: CurtainShadow[] = parts.map(({ cloth }, i) => ({
    columns: cloth.columns,
    rows: cloth.rows,
    x: cloth.x,
    y: cloth.y,
    z: cloth.z,
    restY: cloth.restY,
    from: panels[i].y[0],
    fold: panels[i].fold,
  }));
  const drawnX = parts.map(({ cloth }) => Float32Array.from(cloth.x));
  const drawnY = parts.map(({ cloth }) => Float32Array.from(cloth.y));
  const moved = () => {
    let most = 0;
    parts.forEach(({ cloth }, p) => {
      for (let k = 0; k < cloth.x.length; k++) most = Math.max(most, Math.abs(cloth.x[k] - drawnX[p][k]), Math.abs(cloth.y[k] - drawnY[p][k]));
    });
    return most > CURTAIN_SHADOW.moved;
  };
  profiler.describe('cloth', '커튼 천의 움직임을 계산한 시간입니다.');
  profiler.describe('drape', '계산한 커튼 천으로 화면에 그릴 고운 모양을 만든 시간입니다.');
  let last = Number.NaN;
  let shadowAt = Number.NEGATIVE_INFINITY;
  return {
    root,
    panels: parts,
    loaded,
    update(seconds) {
      if (seconds === last) return null;
      last = seconds;
      // 프로파일러 구간 (docs/lib/profiler.md "구간 시간"): 천 풀기(`cloth`)와 고운 격자 다시 짓기(`drape`)를 따로 재고 끈다
      profiler.time('cloth', () => {
        for (const part of parts) part.simulate(seconds);
      });
      profiler.time('drape', () => {
        for (const part of parts) part.drape();
      });
      if (Math.abs(seconds - shadowAt) < CURTAIN_SHADOW.interval || !moved()) return null;
      shadowAt = seconds;
      parts.forEach(({ cloth }, p) => {
        drawnX[p].set(cloth.x);
        drawnY[p].set(cloth.y);
      });
      return shadows;
    },
  };
}

/** 커튼 그늘을 다시 그리는 가장 짧은 간격 (초)과, 그만큼은 움직여야 다시 그리는 거리 (월드, 약 3mm) */
const CURTAIN_SHADOW = { interval: 1 / 12, moved: 0.03 } as const;

/**
 * 무늬 그림에 면 결을 곱한 바탕 그림. 무늬가 오기 전과 못 불러왔을 때는 민무늬 천(`CURTAIN.cloth`)이다.
 * `average`는 면 결의 평균 밝기다 (바탕색을 그만큼 나눠 결을 곱해도 색이 어두워지지 않게 한다).
 * R2는 다른 출처라 `crossOrigin`이 있어야 캔버스에 그릴 수 있다 (docs/rules.md "리소스").
 */
function printTexture(weave: () => ReturnType<typeof weaveField>): { map: ReturnType<typeof textureOf>; average: number; loaded: Promise<void> } {
  const { map: cotton, average } = weaveTexture(weave);
  const weaveCanvas = cotton.image as HTMLCanvasElement;
  const canvas = newCanvas(PRINT.size);
  const g = canvas.getContext('2d');
  const paint = (print?: HTMLImageElement) => {
    if (!g) return;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `#${CURTAIN.cloth.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, PRINT.size, PRINT.size);
    if (print) g.drawImage(print, 0, 0, PRINT.size, PRINT.size);
    g.globalCompositeOperation = 'multiply';
    const step = PRINT.size / PRINT.weaves;
    for (let j = 0; j < PRINT.weaves; j++) for (let i = 0; i < PRINT.weaves; i++) g.drawImage(weaveCanvas, i * step, j * step, step, step);
  };
  paint();
  const map = textureOf(canvas);
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = assetUrl('handheld/curtain-print');
  const loaded = image
    .decode()
    .then(() => {
      paint(image);
      map.needsUpdate();
    })
    .catch((error: unknown) => {
      console.warn('커튼 무늬를 불러오지 못했다', error);
    });
  return { map, average, loaded };
}

/** 바람의 세기 0 ~ 1: 느린 두 물결을 겹쳐 세졌다 잦아든다 */
export function gust(seconds: number): number {
  return windGust(seconds, CURTAIN.wind.gustSpeed);
}

/**
 * 창으로 드는 바람 (판 좌표/s). 방 쪽(+x)으로 불고 옆으로 조금 쏠리며, 열린 창의 트인 자리(`windowOpening`, 끝까지 열면 창 뒤 절반) 앞에서 세고
 * 닫힌 유리·벽 앞에서 약하다. 창을 닫아 가면 트인 자리가 좁아지고, 다 닫으면 남는 바람(`outside`)도 `closed` 몫으로 준다
 * (2026-12-14 사용자 요청: 창이 열려야 커튼이 휘날린다. `closed`가 0이라 닫으면 바람이 없어 커튼이 가라앉고 커튼 그늘을 다시 그리지 않는다).
 * 세기는 `gust`로 세졌다 잦아들고, 천을 타고 오르는 물결 두 개로 자리마다 들쭉날쭉하다 (천이 펄럭인다).
 */
export function windAt(y: number, z: number, seconds: number, seed: number, scale: number, out: [number, number, number]): void {
  const { speed, calm, across, turbulence, outside: through, closed, openGain } = CURTAIN.wind;
  const amount = windowOpenAmount();
  const gain = openGain[0] + (openGain[1] - openGain[0]) * smooth(0, 1, amount);
  const open = windowOpening();
  const outside = through * (closed + (1 - closed) * smooth(0, 0.2, amount));
  const inside =
    open.y[1] <= open.y[0]
      ? 0
      : smooth(open.y[0] - 1.5, open.y[0], y) * (1 - smooth(open.y[1], open.y[1] + 1.5, y)) * smooth(open.z[0] - 1.5, open.z[0], z) * (1 - smooth(open.z[1], open.z[1] + 1.5, z));
  const v = speed * gain * scale * (outside + (1 - outside) * inside) * (calm + (1 - calm) * gust(seconds)) * flutter(z, y, seconds, seed, turbulence);
  out[0] = v;
  out[1] = v * across * Math.sin(0.23 * seconds + seed);
  out[2] = 0;
}

/** 시드로 정한 느린 물결 두 개의 합 (-1 ~ 1 둘레). 주름마다 깊이·간격을 흔든다 */
function wobble(seed: number): (s: number) => number {
  const r = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const f1 = 1.1 + r(1) * 0.8;
  const f2 = 2.6 + r(2) * 1.6;
  const p1 = r(3) * Math.PI * 2;
  const p2 = r(4) * Math.PI * 2;
  return (s) => 0.62 * Math.sin(Math.PI * 2 * f1 * s + p1) + 0.38 * Math.sin(Math.PI * 2 * f2 * s + p2);
}

export interface CurtainPanel {
  readonly mesh: Mesh;
  /** 움직임을 푸는 성긴 격자 (자락 좌표: x는 `WINDOW.curtain.x`에서 잰다) */
  readonly cloth: Cloth;
  /** `simulate` 뒤 `drape` */
  update(seconds: number): void;
  /** 성긴 천을 시각까지 푼다 */
  simulate(seconds: number): void;
  /** 성긴 천의 지금 모양으로 고운 격자 자리·법선을 다시 짓는다 */
  drape(): void;
}

/**
 * 자락 한 장: y 범위(봉 쪽 폭), 주름 간격·깊이. 고운 격자(가로 s, 세로 t: 0 아랫단 ~ 1 봉)에 바람 없는 주름 자리를 미리 구해 두고,
 * `update`는 성긴 천 시뮬레이션을 시각까지 푼 뒤 그 격자가 옮겨 간 몫을 고운 격자에 나눠 더하고, 천이 모인 만큼 주름을 깊게 한다.
 * `swayScale`은 이 자락이 받는 바람의 몫이다.
 */
export function curtainPanel(from: number, to: number, fold: number, depth: number, seed: number, swayScale: number, material: Material): CurtainPanel {
  const { rodZ, hemZ } = WINDOW.curtain;
  const c = CURTAIN;
  const width = to - from;
  const center = (from + to) / 2;
  const folds = width / fold;
  const columns = Math.max(4, Math.round(folds * c.foldSegments));
  const rows = c.rows;
  const stride = columns + 1;
  const count = stride * (rows + 1);
  const phaseJitter = wobble(seed);
  const depthJitter = wobble(seed + 1);
  const leanJitter = wobble(seed + 2);

  // 바람 없는 자리 (x는 주름 몫 `foldX`)와 창턱 무게
  const restY = new Float32Array(count);
  const restZ = new Float32Array(count);
  /** 주름 몫 (천이 모이면 깊어진다) */
  const foldX = new Float32Array(count);
  /** 창턱 앞으로 내미는 무게 0 ~ 1 */
  const sillWeight = new Float32Array(count);
  const columnS = new Float32Array(stride);
  const uvs: number[] = [];

  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const rowWidth = width * (1 + c.flare * Math.pow(1 - t, 1.5));
    // 봉 가까이는 고리에 잡혀 주름이 얕고 고르며, 아래로 갈수록 깊고 제각각이다
    const settle = smooth(0, 0.35, 1 - t);
    let arc = 0;
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i <= columns; i++) {
      const s = i / columns;
      columnS[i] = s;
      const phi = Math.PI * 2 * folds * s + c.jitter * 1.2 * phaseJitter(s) * (0.4 + 0.6 * settle);
      const amp = depth * (1 + c.jitter * depthJitter(s) * (0.3 + 0.7 * settle)) * (1.15 - 0.3 * t);
      // 둘째 물결로 주름이 한쪽으로 기운다 (마루가 둥글고 골이 조금 좁다)
      const shape = Math.sin(phi) + 0.18 * Math.sin(2 * phi + 1.2 * leanJitter(s));
      const x = amp * shape;
      const y = center + (s - 0.5) * rowWidth;
      // 고리 사이(방 쪽 마루)가 처지고, 아랫단 마루가 살짝 말려 들린다
      const sag = c.scallop * smooth(0.94, 1, t) * (0.5 + 0.5 * Math.sin(phi));
      const curl = c.hemCurl * Math.pow(1 - t, 10) * (0.5 + 0.5 * Math.sin(phi));
      const z = hemZ + (rodZ - hemZ) * t - sag + curl;
      const k = j * stride + i;
      foldX[k] = x;
      restY[k] = y;
      restZ[k] = z;
      // 창턱: 창턱 윗면 가까이와 그 아래에서, 창턱 y 범위 안이면 천을 창턱 앞 끝보다 앞에 둔다
      const below = 1 - smooth(SILL.top, SILL.top + c.sillReach, z);
      const inside = smooth(SILL.y[0] - 0.3, SILL.y[0], y) * (1 - smooth(SILL.y[1], SILL.y[1] + 0.3, y));
      sillWeight[k] = below * inside;
      if (i > 0) arc += Math.hypot(x - prevX, y - prevY);
      prevX = x;
      prevY = y;
      // 결은 천을 따라 붙는다: 가로는 주름을 따라 잰 길이, 세로는 높이
      uvs.push(arc / PRINT_TILE, (z - hemZ) / PRINT_TILE);
    }
  }

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const index: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * stride + i;
      const b = a + stride;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // 배열을 그대로 감싼다 (`drape`가 고친 값을 `markChanged`로 알린다)
  const geometry = new Geometry();
  geometry.setAttribute('position', positions, 3);
  geometry.setAttribute('normal', normals, 3);
  geometry.setAttribute('uv', new Float32Array(uvs), 2);
  geometry.setIndex(index);

  const sillLocal = SILL.front + c.sillGap - WINDOW.curtain.x;
  const wallLocal = WINDOW.wallX - WINDOW.curtain.x + c.sim.wallGap;

  // 성긴 천: 주름 없이 펴진 자락 (아랫단이 `flare`만큼 넓다). 벽·창턱 뒤로 가지 못하고 방 쪽으로는 `reach`까지만 나간다.
  const cloth = createCloth({
    columns: Math.max(3, Math.round((width * (1 + c.flare)) / c.sim.spacing)),
    rows: Math.max(4, Math.round((rodZ - hemZ) / c.sim.spacing)),
    metersPerUnit: DESK.metersPerUnit,
    rest: (s, t) => [0, center + (s - 0.5) * width * (1 + c.flare * Math.pow(1 - t, 1.5)), hemZ + (rodZ - hemZ) * t],
    bounds: (_x, y, z) => {
      const atSill = z < SILL.top + c.sillReach && y > SILL.y[0] - 0.3 && y < SILL.y[1] + 0.3;
      return [atSill ? Math.max(wallLocal, sillLocal) : wallLocal, c.sim.reach];
    },
  });
  // 고운 점마다 성긴 칸의 자리 (격자 칸 단위, 쌍선형으로 나눠 받는다)
  const cellU = new Float64Array(count);
  const cellV = new Float64Array(count);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      cellU[j * stride + i] = columnS[i] * cloth.columns;
      cellV[j * stride + i] = (j / rows) * cloth.rows;
    }
  }
  const binding = bindCloth(cloth, cellU, cellV);
  const wind: WindField = (_x, y, z, seconds, out) => windAt(y, z, seconds, seed, swayScale, out);

  /** 성긴 천의 지금 모양으로 고운 자리를 채운다 */
  const shape = () => {
    binding.update();
    const { dx: moveX, dy: moveY, dz: moveZ, gather } = binding;
    for (let k = 0; k < count; k++) {
      const dx = moveX[k];
      const dy = moveY[k];
      const dz = moveZ[k];
      // 천이 모이면(1보다 크면) 주름이 깊어지고, 펴지면 얕아진다
      const deepen = Math.min(1.5, Math.max(0.7, 1 + c.sim.gather * (gather[k] - 1)));
      let x = foldX[k] * deepen + dx;
      const weight = sillWeight[k];
      if (weight > 0) {
        // 부드러운 최댓값: 창턱 앞 끝보다 뒤로 가지 않게 둥글게 밀어낸다
        const off = x - sillLocal;
        const lifted = (x + sillLocal + Math.sqrt(off * off + 0.12 * 0.12)) / 2;
        x += (lifted - x) * weight;
      }
      positions[k * 3] = x;
      positions[k * 3 + 1] = restY[k] + dy;
      positions[k * 3 + 2] = restZ[k] + dz;
    }
    // 법선: 격자 이웃 차분 (가로 차분 × 세로 차분, 면 감김 방향과 같다)
    for (let j = 0; j <= rows; j++) {
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, rows);
      for (let i = 0; i <= columns; i++) {
        const i0 = Math.max(i - 1, 0);
        const i1 = Math.min(i + 1, columns);
        const r = (j * stride + i1) * 3;
        const l = (j * stride + i0) * 3;
        const u = (j1 * stride + i) * 3;
        const d = (j0 * stride + i) * 3;
        const sx = positions[r] - positions[l];
        const sy = positions[r + 1] - positions[l + 1];
        const sz = positions[r + 2] - positions[l + 2];
        const tx = positions[u] - positions[d];
        const ty = positions[u + 1] - positions[d + 1];
        const tz = positions[u + 2] - positions[d + 2];
        let nx = sy * tz - sz * ty;
        let ny = sz * tx - sx * tz;
        let nz = sx * ty - sy * tx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const k = (j * stride + i) * 3;
        normals[k] = nx;
        normals[k + 1] = ny;
        normals[k + 2] = nz;
      }
    }
    geometry.markChanged();
  };

  shape();
  // 경계 구는 그릴 때마다 지금 자리로 다시 잰다 (`version`을 보고 다시 계산한다)
  const mesh = new Mesh(geometry, material, 'curtainPanel');
  return {
    mesh,
    cloth,
    update(seconds) {
      cloth.advance(seconds, wind);
      shape();
    },
    simulate(seconds) {
      cloth.advance(seconds, wind);
    },
    drape: shape,
  };
}
