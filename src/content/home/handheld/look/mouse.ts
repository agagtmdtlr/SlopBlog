import { CatmullRomCurve3, Geometry, latheGeometry, tubeGeometry } from '../../../../lib/geometry';
import { Vector2, Vector3 } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { DataTexture } from '../../../../lib/texture';
import { homeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { ROOM_BOOST } from './roomBoost';

/**
 * 옛 키보드 오른쪽 곁에 놓인 80년대 볼 마우스 (2026-12-10 사용자 요청: 코드로 모델링, 볼 마우스, 키보드 곁, 클릭하면 버튼 눌림).
 * 키보드와 같은 누렇게 바랜 베이지 플라스틱이고, 버튼 둘(가운데 홈), 휠·옆 버튼은 없다. 특정 회사의 모양·상표는 따르지 않는다.
 * 손바닥 쪽이 조금 높고 옆 허리가 살짝 들어간 비누 모양 몸체에 위·아래 껍데기 이음선이 돌고, 버튼 자리를 얕게 파 두고,
 * 그 위에 같은 곡면을 따르며 둘레가 둥글고 손가락 자리가 오목한 버튼 판 둘을 얹었다 (2026-12-13 사용자 요청: 마우스 퀄리티를 더 올리기).
 * 손바닥·손가락 끝·쥐는 허리는 손때로 조금 누렇고 반들거린다. 선은 버튼 쪽 끝의 고무 꼭지에서 나와 책상 뒤로 꼬불꼬불 간다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 원점은 마우스 바닥 가운데, x는 오른쪽, y는 버튼 쪽(사용자에게서 멀어지는 쪽), z는 위다.
 * 자리는 배치 파일 `layout.json`의 `mouse` (`deskObjects.ts`가 놓는다).
 */
export const MOUSE = {
  /** 반너비·반길이 (가로 약 6.4cm, 세로 11cm). 반너비는 가운데 줄 값이고 `grip`이 길이를 따라 바꾼다 */
  halfWidth: 0.36,
  halfLength: 0.61,
  /** 바닥 윤곽(위에서 본 모양)의 둥글기: 2면 타원, 클수록 네모 */
  outline: 3.2,
  /**
   * 쥐는 모양: 손바닥 쪽(−y)이 `taper`만큼 넓고 앞이 그만큼 좁으며, `waist`(y)를 가운데로 `spread` 폭에서 `pinch`만큼 허리가 들어간다.
   * 엄지와 약지가 옆을 잡는 자리다
   */
  grip: { taper: 0.05, pinch: 0.05, waist: -0.04, spread: 0.3 },
  /** 옆 벽 높이: 몸체 옆면이 곧게 선 높이. 그 위는 둥글게 휘어 윗면으로 간다 */
  wall: 0.13,
  /** 윗면 높이: 가장 낮은 곳, 가장 높은 곳(손바닥 쪽 봉우리). 봉우리 자리(y)와 폭 */
  top: { low: 0.19, high: 0.37, peak: -0.12, spread: 0.58 },
  /** 윗면 가장자리 둥글기: 클수록 윗면이 판판하고 모서리가 좁다 */
  crown: 3,
  /** 바닥 판: 두께, 안으로 들인 폭 */
  base: { height: 0.022, inset: 0.03 },
  /**
   * 위·아래 껍데기 이음선: 높이 `height`에서 아래 껍데기는 윤곽 몫 `lower`로 조금 들어가 있고, 그 위로 `width` 폭의 홈(윤곽 몫 `groove`)이
   * 돌아간 뒤 위 껍데기가 윤곽(1)까지 나온다. 옛 마우스의 두 쪽 플라스틱이 맞물린 자리다
   */
  seam: { height: 0.078, width: 0.012, lower: 0.986, groove: 0.972 },
  /**
   * 버튼: 앞(버튼 쪽) 끝에서 `start`(y)까지, 가운데 홈 반너비 `gap`, 가장자리 테두리를 남기는 바닥 윤곽 몫 `rim`.
   * 몸체의 버튼 자리는 `recess`만큼 얕게 파여 있고, 버튼은 곡면 위로 `lift`만큼 떠 있으며 `skirt`만큼 내려오는 옆면이 있다.
   * 판 둘레는 반지름 `bevel`로 둥글게 내려가고, 손가락 끝이 닿는 자리(`dish`: 깊이, 가운데 x·y, 반폭 x·y)가 얕게 오목하다
   */
  buttons: {
    start: 0.1,
    gap: 0.014,
    rim: 0.86,
    recess: 0.045,
    lift: 0.006,
    skirt: 0.035,
    bevel: 0.012,
    dish: { depth: 0.006, x: 0.16, y: 0.4, rx: 0.12, ry: 0.2 },
  },
  /**
   * 누르기 (키보드의 `press`와 같은 꼴): 버튼은 뒤끝(`buttons.start`)을 축으로 앞 끝이 `travel`(약 2.7mm, 멀리서도 보이게 과장)만큼 내려간다.
   * 뒤끝은 제자리라 몸체의 파인 경계가 드러나지 않는다. 내려갈 때·올라올 때 빠르기(1/초)
   */
  press: { travel: 0.03, downSpeed: 45, upSpeed: 22 },
  /**
   * 선: 굵기(반지름), 빠져나오는 높이. 선이 몸체를 나오는 자리에는 고무 꼭지(`boot`: 길이, 몸체 쪽·끝 반지름, 마디 수)가 있다
   */
  cable: { radius: 0.018, exitHeight: 0.075, boot: { length: 0.11, rootRadius: 0.034, tipRadius: 0.022, ribs: 3 } },
  /** sRGB 색: 몸체, 버튼, 바닥 판, 선 (몸체는 키보드 케이스와 같다) */
  colors: { body: 0xe3d7bb, button: 0xd9ccad, base: 0x4a443b, cable: 0x3a352f },
  roughness: 0.55,
  /**
   * 오래 쓴 자국 (`grimeAt`, 위에서 내려다본 자리마다 색·거칠기에 곱한다): 손바닥이 얹히는 봉우리 뒤쪽(`palm`), 버튼의 손가락 끝(`fingers`),
   * 옆을 쥐는 허리(`grip`)는 손때로 조금 누렇고 어둡고(`tint`) 반들거린다(`shine`: 거칠기 곱). 그 밖은 햇빛에 바랜 얼룩(`blotch`)만 아주 옅다
   */
  grime: {
    palm: { y: -0.3, rx: 0.3, ry: 0.26, amount: 0.9 },
    fingers: { x: 0.16, y: 0.4, rx: 0.1, ry: 0.14, amount: 0.55 },
    grip: { y: -0.04, ry: 0.22, width: 0.06, amount: 0.55 },
    tint: [0.92, 0.88, 0.8] as const,
    shine: 0.6,
    blotch: 0.02,
  },
  /** 손때 그림 크기 (가로, 세로 텍셀) */
  grimeSize: [48, 80] as const,
  /** 방 빛(환경 맵)을 더 받는 배율 (키보드의 `roomBoost`와 같은 꾀: 노을 그늘에 묻히지 않게) */
  roomBoost: ROOM_BOOST.mouse,
  /**
   * 끌어 옮기기 (2026-12-14 사용자 요청: 마우스를 잡고 끌면 일정 범위 안에서 움직인다): 놓인 자리에서 마우스 제 좌표로 왼쪽(−x)·오른쪽·앞(−y, 손바닥 쪽)·뒤로
   * 갈 수 있는 거리. 네 사분면을 반지름이 다른 타원 조각으로 이어 모서리를 깎는다 (`clampSlide`). 왼쪽은 키보드, 오른쪽은 물컵, 앞은 포스트잇,
   * 뒤는 본체에 닿지 않게 잡았다 (테스트 "끌어 옮기는 범위"). 약 8cm · 2cm · 2cm · 4.5cm다
   */
  slide: { left: 0.9, right: 0.25, front: 0.25, back: 0.5 },
  /**
   * 끌 때 선: 선의 점마다 마우스를 따라가는 몫 (`cablePoints`의 점과 같은 차례). 꼭지 쪽 점은 마우스와 함께 가고, 책상 뒤로 가는 끝은 제자리에 남아
   * 그 사이가 늘어나거나 처진다
   */
  cableFollow: [1, 1, 1, 1, 0.65, 0.4, 0.2, 0.05, 0, 0, 0],
} as const;

/**
 * 끌어 옮긴 자리 (마우스 제 좌표, 놓인 자리에서 비킨 거리)를 범위 안으로 자른다: 사분면마다 반지름이 다른 타원 안이면 그대로, 밖이면 같은 방향의 테두리로
 */
export function clampSlide(x: number, y: number): [number, number] {
  const { left, right, front, back } = MOUSE.slide;
  const rx = x < 0 ? left : right;
  const ry = y < 0 ? front : back;
  const r = Math.hypot(x / rx, y / ry);
  return r <= 1 ? [x, y] : [x / r, y / r];
}

/**
 * 끌어 옮긴 자리를 왼쪽 모니터 포인터 자리(−1~1 네모, x 오른쪽, y 앞 = 화면 위)로 (2026-12-14 사용자 요청: 책상 마우스로 모니터 속 포인터를 움직인다).
 * 사분면마다 범위 타원의 반지름으로 나눠 단위 원에 놓고, 원을 네모로 펴서 (같은 방향으로 늘린다) 범위 테두리가 화면 가장자리에 닿게 한다.
 * 놓인 자리(0, 0)는 화면 가운데다
 */
export function slideToScreen(x: number, y: number): [number, number] {
  const [cx, cy] = clampSlide(x, y);
  const { left, right, front, back } = MOUSE.slide;
  const u = cx / (cx < 0 ? left : right);
  const v = cy / (cy < 0 ? front : back);
  const big = Math.max(Math.abs(u), Math.abs(v));
  if (big < 1e-9) return [0, 0];
  const k = Math.min(1, Math.hypot(u, v)) / big;
  return [Math.max(-1, Math.min(1, u * k)), Math.max(-1, Math.min(1, v * k))];
}

/**
 * `slideToScreen`을 거꾸로: 왼쪽 모니터 포인터 자리(−1~1 네모)에 맞는 끌어 옮긴 자리 (2026-12-14 사용자 요청: 실제 포인터를 화면에 올리면
 * 화면 속 포인터가 따라온다. 책상 마우스도 그 자리로 옮겨 다음에 끌 때 포인터가 튀지 않는다). 네모를 원으로 줄인 뒤 사분면 반지름을 곱한다
 */
export function screenToSlide(u: number, v: number): [number, number] {
  const cu = Math.max(-1, Math.min(1, u));
  const cv = Math.max(-1, Math.min(1, v));
  const big = Math.max(Math.abs(cu), Math.abs(cv));
  if (big < 1e-9) return [0, 0];
  const k = big / Math.hypot(cu, cv);
  const { left, right, front, back } = MOUSE.slide;
  const du = cu * k;
  const dv = cv * k;
  return [du * (du < 0 ? left : right), dv * (dv < 0 ? front : back)];
}

/** 길이 자리 y에서의 반너비: 손바닥 쪽이 조금 넓고 쥐는 자리에서 허리가 들어간다 */
export function halfWidthAt(y: number): number {
  const { taper, pinch, waist, spread } = MOUSE.grip;
  return MOUSE.halfWidth * (1 - taper * (y / MOUSE.halfLength)) * (1 - pinch * Math.exp(-(((y - waist) / spread) ** 2)));
}

/** 바닥 윤곽을 윤곽 몫 `s`로 줄인 고리 위 각 `angle`의 점 (시계 반대 방향). `outlineRadius`가 정확히 `s`다 */
export function outlinePoint(angle: number, s = 1): [number, number] {
  const e = 2 / MOUSE.outline;
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const y = s * MOUSE.halfLength * Math.sign(sn) * Math.abs(sn) ** e;
  return [s * halfWidthAt(y / s) * Math.sign(c) * Math.abs(c) ** e, y];
}

/** 점 (x, y)가 바닥 윤곽 안 어디쯤인지: 가운데 0, 윤곽 위 1 (y 몫이 같은 윤곽 고리에서 잰다) */
export function outlineRadius(x: number, y: number): number {
  const n = MOUSE.outline;
  const ry = Math.abs(y / MOUSE.halfLength);
  // 윤곽 몫 s의 고리는 원래 윤곽을 s배 한 것이라 반너비가 halfWidthAt(y / s)다. s를 몇 번 고쳐 잡으면 맞는다
  let s = (Math.abs(x / MOUSE.halfWidth) ** n + ry ** n) ** (1 / n);
  for (let i = 0; i < 6 && s > 1e-6; i++) s = (Math.abs(x / halfWidthAt(y / s)) ** n + ry ** n) ** (1 / n);
  return s;
}

/** 가운데 줄(x = 0)의 윗면 높이: 손바닥 쪽 봉우리에서 양 끝으로 낮아진다 */
function crestHeight(y: number): number {
  const { low, high, peak, spread } = MOUSE.top;
  return low + (high - low) * Math.exp(-(((y - peak) / spread) ** 2));
}

function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 버튼 자리 안인지 (가운데 홈과 테두리를 뺀 앞쪽) 정도: 1이면 다 파인 곳, 0이면 몸체 그대로 */
function buttonArea(x: number, y: number): number {
  const { start, rim } = MOUSE.buttons;
  // 뒤쪽은 버튼 판 밑에서만 파서 판의 옆면(skirt)이 파인 경계를 가린다 (버튼은 뒤끝을 축으로 돌아 뒤끝이 내려가지 않는다).
  // 둘레는 판 끝 바깥까지 파서, 끝까지 눌러 가장 많이 내려간 앞 끝도 몸체에 묻히지 않는다 (판 둘레를 도는 얕은 홈이 된다)
  return smooth(start + 0.005, start + 0.035, y) * (1 - smooth(rim + 0.005, rim + 0.05, outlineRadius(x, y)));
}

/** 몸체 윗면 높이 (윤곽 안). `carve`면 버튼 자리를 판 높이 */
export function surfaceHeight(x: number, y: number, carve = false): number {
  const d = Math.min(1, outlineRadius(x, y));
  const crown = (1 - d ** MOUSE.crown) ** (1 / MOUSE.crown);
  const z = MOUSE.wall + (crestHeight(y) - MOUSE.wall) * crown;
  return carve ? z - MOUSE.buttons.recess * buttonArea(x, y) : z;
}

/** 위에서 내려다본 자리를 손때 그림 자리(0~1)로: 몸체 윤곽을 조금 넉넉히 덮는다 */
function grimeUv(x: number, y: number): [number, number] {
  return [x / (2.4 * MOUSE.halfWidth) + 0.5, y / (2.2 * MOUSE.halfLength) + 0.5];
}

/** 손때 정도 (0 깨끗함 ~ 1 가장 많이 쓴 곳): 손바닥, 버튼 손가락 끝 둘, 양옆 허리 */
export function grimeAt(x: number, y: number): number {
  const { palm, fingers, grip } = MOUSE.grime;
  const blob = (dx: number, dy: number, rx: number, ry: number) => Math.exp(-((dx / rx) ** 2 + (dy / ry) ** 2));
  const p = palm.amount * blob(x, y - palm.y, palm.rx, palm.ry);
  const f = fingers.amount * Math.max(blob(x - fingers.x, y - fingers.y, fingers.rx, fingers.ry), blob(x + fingers.x, y - fingers.y, fingers.rx, fingers.ry));
  const edge = Math.abs(halfWidthAt(y) - Math.abs(x));
  const g = grip.amount * Math.exp(-((edge / grip.width) ** 2)) * Math.exp(-(((y - grip.y) / grip.ry) ** 2));
  return Math.min(1, Math.max(p, f, g));
}

/** 그림을 덮는 낮은 주파수 얼룩 (−1~1, 같은 자리면 같은 값) */
function blotch(u: number, v: number): number {
  return 0.5 * Math.sin(u * 7.3 + v * 3.1 + 1.7) * Math.sin(v * 5.9 - u * 2.3) + 0.5 * Math.sin(u * 13.1 + 0.4) * Math.sin(v * 11.7 + 2.2);
}

/**
 * 손때 그림 둘: 바탕색에 곱하는 색(sRGB)과 거칠기에 곱하는 그림(초록, glTF 규약). 위에서 내려다본 자리(`grimeUv`)로 읽는다.
 * 텍스처가 아니라 바이트 배열로 돌려줘 테스트가 읽는다
 */
export function grimePixels(): { width: number; height: number; color: Uint8Array; roughness: Uint8Array } {
  const [width, height] = MOUSE.grimeSize;
  const { tint, shine } = MOUSE.grime;
  const color = new Uint8Array(width * height * 4);
  const roughness = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const v = (j + 0.5) / height;
      const x = (u - 0.5) * 2.4 * MOUSE.halfWidth;
      const y = (v - 0.5) * 2.2 * MOUSE.halfLength;
      const g = grimeAt(x, y);
      const b = 1 + MOUSE.grime.blotch * blotch(u * 3, v * 3);
      const k = (j * width + i) * 4;
      for (let c = 0; c < 3; c++) color[k + c] = Math.round(255 * Math.min(1, b * (1 + (tint[c] - 1) * g)));
      color[k + 3] = 255;
      roughness[k] = 255;
      roughness[k + 1] = Math.round(255 * (1 + (shine - 1) * g));
      roughness[k + 2] = 0;
      roughness[k + 3] = 255;
    }
  }
  return { width, height, color, roughness };
}

/** 위에서 내려다본 손때 그림 자리를 uv로 단다 */
function setGrimeUv(geometry: Geometry): void {
  const position = geometry.attribute('position');
  const uv: number[] = [];
  for (let i = 0; i < position.count; i++) uv.push(...grimeUv(position.get(i, 0), position.get(i, 1)));
  geometry.setAttribute('uv', Float32Array.from(uv), 2);
}

/** 몸체 옆면의 고리들: [윤곽 몫, 높이]. 바닥에서 안으로 둥글린 띠, 들어간 아래 껍데기, 이음선 홈, 위 껍데기 벽 */
export function bodyWallProfile(): [number, number][] {
  const { base, wall, seam } = MOUSE;
  const h = seam.height;
  const w = seam.width / 2;
  return [
    [0.955 * seam.lower, base.height],
    [0.98 * seam.lower, base.height + 0.01],
    [seam.lower, base.height + 0.03],
    [seam.lower, h - w - 0.004],
    [seam.groove, h - w],
    [seam.groove, h + w],
    // 위 껍데기 아래 끝: 살짝 둥글린 턱
    [0.994, h + w + 0.003],
    [1, h + w + 0.01],
    [1, wall],
  ];
}

/**
 * 몸체: 바닥 윤곽을 따라 각(`segments`)마다, 옆면 고리(`bodyWallProfile`) → 윗면 둥근 모서리 → 꼭대기 가운데로 가는 고리들로 짠다.
 * 버튼 자리는 얕게 판다. 밑면은 바닥 판이 덮는다.
 */
function bodyGeometry(segments = 120, rings = 40): Geometry {
  const positions: number[] = [];
  // 고리마다 [윤곽 몫 s, 고정 높이(없으면 윗면)]
  const profile: [number, number | null][] = bodyWallProfile();
  for (let k = 1; k <= rings; k++) {
    // 윗면: 윤곽 몫 s = cos(a)^(2/crown)이면 높이 몫이 sin(a)^(2/crown)이라 둥근 모서리에 고리가 몰린다.
    // 그것만으로는 가운데가 성겨 버튼 자리 파기가 버튼 밖으로 번지므로 고른 간격과 반씩 섞는다
    const t = k / rings;
    const a = t * (Math.PI / 2);
    profile.push([0.5 * Math.cos(a) ** (2 / MOUSE.crown) + 0.5 * (1 - t), null]);
  }
  for (let j = 0; j < segments; j++) {
    const angle = (j / segments) * Math.PI * 2;
    for (const [s, fixed] of profile) {
      const [x, y] = outlinePoint(angle, s);
      positions.push(x, y, fixed ?? surfaceHeight(x, y, true));
    }
  }
  const per = profile.length;
  const index: number[] = [];
  for (let j = 0; j < segments; j++) {
    const a = j * per;
    const b = ((j + 1) % segments) * per;
    for (let k = 0; k < per - 1; k++) index.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
  }
  const geometry = new Geometry();
  geometry.setAttribute('position', Float32Array.from(positions), 3);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  setGrimeUv(geometry);
  return geometry;
}

/** 바닥 판: 윤곽을 `inset`만큼 들인 납작한 판 (책상에 닿는 짙은 밑창) */
function baseGeometry(segments = 60): Geometry {
  const { height, inset } = MOUSE.base;
  const positions: number[] = [];
  const index: number[] = [];
  const shrink = MOUSE.seam.lower * 0.955 - inset / MOUSE.halfWidth;
  positions.push(0, 0, height);
  for (let j = 0; j < segments; j++) {
    const [x, y] = outlinePoint((j / segments) * Math.PI * 2, shrink);
    positions.push(x, y, height, x, y, 0);
  }
  for (let j = 0; j < segments; j++) {
    const a = 1 + j * 2;
    const b = 1 + ((j + 1) % segments) * 2;
    index.push(0, a, b, a, a + 1, b + 1, a, b + 1, b);
  }
  const geometry = new Geometry();
  geometry.setAttribute('position', Float32Array.from(positions), 3);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 0~1을 양 끝에 몰리게 고친다 (둥근 모서리를 그릴 점이 판 둘레에 모이게) */
function clusterEnds(t: number, k = 0.85): number {
  return t - (k * Math.sin(2 * Math.PI * t)) / (2 * Math.PI);
}

/** 오른쪽 버튼 판의 앞 끝: 가로 자리 x에서 윤곽 몫 `rim`에 닿는 y (반씩 나눠 찾는다) */
export function buttonFront(x: number): number {
  const { start, rim } = MOUSE.buttons;
  let lo: number = start;
  let hi: number = MOUSE.halfLength;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (outlineRadius(x, mid) < rim) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 오른쪽 버튼 판의 바깥 끝: 뒤끝(y = start)에서 윤곽 몫 `rim`에 닿는 x */
function buttonOuter(): number {
  const { start, rim, gap } = MOUSE.buttons;
  let lo: number = gap;
  let hi = MOUSE.halfWidth * 1.2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (outlineRadius(mid, start) < rim) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 오른쪽 버튼 판 위 점 (x, y)에서 판 둘레까지 거리 (가운데 홈, 뒤끝, 윤곽 몫 `rim` 중 가까운 것) */
export function buttonEdgeDistance(x: number, y: number): number {
  const { start, gap, rim } = MOUSE.buttons;
  const h = 1e-4;
  const r = outlineRadius(x, y);
  const gx = (outlineRadius(x + h, y) - outlineRadius(x - h, y)) / (2 * h);
  const gy = (outlineRadius(x, y + h) - outlineRadius(x, y - h)) / (2 * h);
  return Math.max(0, Math.min(x - gap, y - start, (rim - r) / Math.hypot(gx, gy)));
}

/** 오른쪽 버튼 판 윗면 높이: 곡면 위 `lift`에서 둘레가 반지름 `bevel`로 둥글게 내려가고, 손가락 자리가 얕게 오목하다 */
export function buttonTopHeight(x: number, y: number): number {
  const { lift, bevel, dish } = MOUSE.buttons;
  const d = Math.min(bevel, buttonEdgeDistance(x, y));
  const round = bevel - Math.sqrt(Math.max(0, bevel * bevel - (bevel - d) ** 2));
  const cup = dish.depth * Math.exp(-(((x - dish.x) / dish.rx) ** 2 + ((y - dish.y) / dish.ry) ** 2)) * (d / bevel);
  return surfaceHeight(x, y) + lift - round - cup;
}

/**
 * 버튼 판 하나 (`side` −1 왼쪽, 1 오른쪽): 가운데 홈(x = gap)에서 윤곽 몫 `rim`까지, 뒤끝 `start`에서 앞 끝까지를 격자로 덮는다.
 * 열은 가로 자리, 행은 그 열의 뒤끝에서 앞 끝(`buttonFront`)까지이고, 둘 다 둘레에 몰려 둥근 모서리를 그린다.
 * 바깥 끝 열은 한 점으로 모인다(판의 바깥 뒤 모서리). 둘레에서 `skirt`만큼 내려오는 옆면을 단다.
 */
export function buttonGeometry(side: -1 | 1, columns = 16, rows = 22): Geometry {
  const { start, gap, skirt } = MOUSE.buttons;
  const outer = buttonOuter();
  const grid: [number, number, number][] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const x = gap + (outer - gap) * clusterEnds(c / columns);
      const y = start + (buttonFront(x) - start) * clusterEnds(r / rows);
      grid.push([side * x, y, buttonTopHeight(x, y)]);
    }
  }
  const at = (r: number, c: number) => r * (columns + 1) + c;
  const positions: number[] = grid.flat();
  const index: number[] = [];
  const tri = (a: number, b: number, c: number) => {
    // 오른쪽 판은 x가 바깥으로 갈수록 커지고 왼쪽은 작아진다: 윗면이 위를 보게 감는 방향을 맞춘다
    if (side > 0) index.push(a, b, c);
    else index.push(a, c, b);
  };
  // 바깥 끝 열은 한 점이라 그 칸은 세모 하나다
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      tri(at(r, c), at(r, c + 1), at(r + 1, c + 1));
      if (c < columns - 1) tri(at(r, c), at(r + 1, c + 1), at(r + 1, c));
      else tri(at(r, c), at(r + 1, c + 1), at(r + 1, c));
    }
  }
  // 둘레를 한 바퀴 (오른쪽 판을 위에서 볼 때 시계 반대 방향): 뒤끝 → 바깥 모서리 → 앞 끝 → 가운데 홈
  const ring: number[] = [];
  for (let c = 0; c <= columns; c++) ring.push(at(0, c));
  for (let c = columns - 1; c >= 0; c--) ring.push(at(rows, c));
  for (let r = rows - 1; r >= 1; r--) ring.push(at(r, 0));
  // 옆면: 둘레 점마다 그 아래 점을 더한다. 옆면은 윗면과 꼭짓점을 나누지 않는다 (둥근 모서리가 이미 내려와 있다)
  const top0 = positions.length / 3;
  for (const i of ring) positions.push(grid[i][0], grid[i][1], grid[i][2]);
  const bottom0 = positions.length / 3;
  for (const i of ring) positions.push(grid[i][0], grid[i][1], grid[i][2] - skirt);
  for (let k = 0; k < ring.length; k++) {
    const n = (k + 1) % ring.length;
    tri(bottom0 + k, bottom0 + n, top0 + n);
    tri(bottom0 + k, top0 + n, top0 + k);
  }
  const geometry = new Geometry();
  geometry.setAttribute('position', Float32Array.from(positions), 3);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  setGrimeUv(geometry);
  return geometry;
}

/** 선 고무 꼭지의 반지름 윤곽 [축 자리(0 몸체 안 ~ length), 반지름]: 몸체 쪽 굵은 목, 마디 `ribs`개, 끝으로 가늘어진다 */
export function bootProfile(): [number, number][] {
  const { length, rootRadius, tipRadius, ribs } = MOUSE.cable.boot;
  const points: [number, number][] = [
    [0, rootRadius * 0.6],
    [0.001, rootRadius],
    [0.035, rootRadius],
  ];
  const ribStart = 0.045;
  const ribEnd = length - 0.012;
  for (let i = 0; i < ribs; i++) {
    const a = ribStart + ((ribEnd - ribStart) * (i + 0.5)) / ribs;
    const r = rootRadius + (tipRadius - rootRadius) * ((a - ribStart) / (ribEnd - ribStart));
    points.push([a - 0.008, r * 0.9], [a - 0.004, r], [a + 0.004, r], [a + 0.008, r * 0.9]);
  }
  points.push([length, tipRadius * 0.92], [length + 0.004, MOUSE.cable.radius]);
  return points;
}

/** 손때 그림 둘 (색, 거칠기). 마우스 하나라 만들 때마다 새로 그린다 */
function grimeTextures(): { map: DataTexture; metalRoughMap: DataTexture } {
  const { width, height, color, roughness } = grimePixels();
  const make = (data: Uint8Array, colorSpace: 'srgb' | 'linear') => new DataTexture(data, width, height, 'rgba8unorm', { mipmaps: true, colorSpace });
  return { map: make(color, 'srgb'), metalRoughMap: make(roughness, 'linear') };
}

function material(color: number, roughness: number = MOUSE.roughness, surface?: number, maps?: { map: DataTexture; metalRoughMap: DataTexture }): Material {
  return homeSceneMaterial(homeMaterialSpec({ srgb: color, roughness, surface, roomBoost: MOUSE.roomBoost, map: maps?.map, metalRoughMap: maps?.metalRoughMap, slotted: true }));
}

/**
 * 선이 지나는 점들: 버튼 쪽 끝 가운데의 고무 꼭지에서 곧게 나와 책상에 내려앉고, 곧 오른쪽(+x)으로 꺾여 꼬불꼬불 책상 뒤로 간다.
 * 메인 페이지에서는 마우스 바로 뒤에 오른쪽 스피커가 서 있어(`layout.json`의 `speakerRight`) 그 앞을 지나 오른쪽으로 돌아간다.
 * 마우스를 끌어 (x, y)만큼 옮겼으면 점마다 `cableFollow` 몫만큼 따라간다 (끝은 제자리)
 */
export function cablePoints(x = 0, y = 0): Vector3[] {
  const tip = MOUSE.halfLength;
  const z = MOUSE.cable.exitHeight;
  const out = MOUSE.cable.boot.length;
  const points = [
    new Vector3(0, tip - 0.03, z),
    new Vector3(0, tip + out - 0.03, z - 0.002),
    new Vector3(0.012, tip + out + 0.04, z - 0.025),
    new Vector3(0.07, tip + out + 0.08, 0.022),
    new Vector3(0.25, tip + 0.13, 0.02),
    new Vector3(0.55, tip + 0.05, 0.02),
    new Vector3(0.9, tip + 0.14, 0.02),
    new Vector3(1.05, tip + 0.6, 0.02),
    new Vector3(1.0, tip + 1.2, 0.02),
    new Vector3(1.2, tip + 1.9, 0.02),
    new Vector3(1.05, tip + 2.6, 0.02),
  ];
  points.forEach((p, i) => {
    const follow = MOUSE.cableFollow[i] ?? 0;
    p.x += x * follow;
    p.y += y * follow;
  });
  return points;
}

/** 선 관 (꼭지 없이): 마우스를 끌면 같은 크기로 다시 만들어 정점만 옮겨 담는다 */
function cableTube(x = 0, y = 0): Geometry {
  return tubeGeometry(new CatmullRomCurve3(cablePoints(x, y)), { tubularSegments: 96, radius: MOUSE.cable.radius, radialSegments: 10 });
}

/** 고무 꼭지: 몸체 안에서 시작해 +y로 곧게 나온다. 마우스 몸체와 함께 움직인다 */
function bootGeometry(): Geometry {
  // LatheGeometry는 y축을 돈다: 반지름 윤곽 [축 자리, 반지름]을 [반지름, 축 자리]로 넘긴다
  const lathe = latheGeometry({ points: bootProfile().map(([a, r]) => [r, a] as [number, number]), segments: 14 });
  lathe.translate(0, MOUSE.halfLength - 0.03, MOUSE.cable.exitHeight);
  return lathe;
}

/** 마우스 scene 노드: 놓인 자리(`group`) 안에서 끌려 움직이는 몸(`body`), 버튼 경첩, 선 관(`cable`)과 끌기·누르기 */
export interface MouseNodes {
  readonly group: Node;
  readonly body: Node;
  /** 누를 수 있는 버튼 메시 */
  readonly buttons: readonly Mesh[];
  /** 잡아 끌 수 있는 메시: 몸체·바닥 판·버튼·꼭지 */
  readonly grabbables: readonly Mesh[];
  /** 놓인 자리에 남아 끌 때마다 정점을 다시 만드는 선 관 */
  readonly cable: Mesh;
  readonly bodyMaterial: Material;
  readonly buttonMaterial: Material;
  /** 놓인 자리에서 끌어 옮긴 거리 (마우스 제 좌표 x, y) */
  readonly slide: Readonly<Vector2>;
  /** 끌어 옮긴 자리로 몸을 옮기고 선을 다시 만든다 (범위 안으로 자른다). 자리가 바뀌었으면 true */
  moveTo(x: number, y: number): boolean;
  /** 버튼을 누르고 있는지 정한다. 움직임은 `update`가 따라간다 */
  hold(button: Mesh, held: boolean): void;
  /** 버튼 움직임을 한 프레임 나아간다. 움직인 경첩을 `moved`에 넣고, 아직 움직이는 중이면 true */
  update(dt: number, moved?: (hinge: Node) => void): boolean;
}

/** 책상 위 볼 마우스 (scene 노드). 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다. */
export function mouseNodes(): MouseNodes {
  const { colors } = MOUSE;
  const group = new Node('mouse');
  // 끌어 옮기는 몸: 몸체·바닥 판·버튼·꼭지. 놓인 자리(`group`, 배치 파일·편집기가 옮긴다) 안에서 마우스 제 좌표 x·y로만 움직인다
  const body = new Node('mouse:slide');
  group.add(body);

  const grime = grimeTextures();
  const bodyMaterial = material(colors.body, MOUSE.roughness, SURFACE_KINDS.plastic, grime);
  const shell = new Mesh(bodyGeometry(), bodyMaterial);
  shell.castShadow = true;
  body.add(shell);

  const base = new Mesh(baseGeometry(), material(colors.base, 0.7));
  body.add(base);

  const buttonMaterial = material(colors.button, 0.45, SURFACE_KINDS.plastic, grime);
  const hinges = new Map<Mesh, Node>();
  const buttons = ([-1, 1] as const).map((side) => {
    const button = new Mesh(buttonGeometry(side), buttonMaterial);
    button.name = side < 0 ? 'mouse:left' : 'mouse:right';
    button.castShadow = true;
    // 경첩: 버튼 뒤끝 가운데 줄을 축으로 돈다
    const start = MOUSE.buttons.start;
    const hingeZ = surfaceHeight(0, start);
    const hinge = new Node().setPosition(0, start, hingeZ);
    button.setPosition(-0, -start, -hingeZ);
    hinge.add(button);
    body.add(hinge);
    hinges.set(button, hinge);
    return button;
  });

  // 선: 꼭지는 몸체와 함께 움직이고, 관은 놓인 자리에 남아 끌 때마다 정점을 다시 만든다 (`cableFollow`). 둘은 같은 재질이라 멈추면 함께 묶인다
  const cableMaterial = material(colors.cable, 0.6);
  const boot = new Mesh(bootGeometry(), cableMaterial);
  boot.castShadow = true;
  body.add(boot);
  const cable = new Mesh(cableTube(), cableMaterial);
  cable.castShadow = true;
  group.add(cable);
  const reshapeCable = (x: number, y: number) => {
    const next = cableTube(x, y);
    for (const name of ['position', 'normal'] as const) {
      const into = cable.geometry.attribute(name);
      (into.array as Float32Array).set(next.attribute(name).array as Float32Array);
      into.markChanged();
    }
    cable.geometry.markChanged();
  };

  const slide = new Vector2();
  const moveTo = (tx: number, ty: number): boolean => {
    const [x, y] = clampSlide(tx, ty);
    if (Math.abs(x - slide.x) < 1e-6 && Math.abs(y - slide.y) < 1e-6) return false;
    slide.set(x, y);
    body.setPosition(x, y, 0);
    reshapeCable(x, y);
    return true;
  };

  const held = new Set<Mesh>();
  const { travel, downSpeed, upSpeed } = MOUSE.press;
  /** 끝까지 누른 각 (앞 끝이 `travel`만큼 내려가게, 앞이 +y라 음수) */
  const pressed = -Math.atan2(travel, MOUSE.halfLength - MOUSE.buttons.start);
  const angles = new Map<Node, number>();
  return {
    group,
    body,
    buttons,
    grabbables: [shell, base, ...buttons, boot],
    cable,
    bodyMaterial,
    buttonMaterial,
    slide,
    moveTo,
    hold(button, isHeld) {
      if (isHeld) held.add(button);
      else held.delete(button);
    },
    update(dt, moved) {
      let moving = false;
      for (const button of buttons) {
        const down = held.has(button);
        const hinge = hinges.get(button)!;
        const target = down ? pressed : 0;
        const z = angles.get(hinge) ?? 0;
        if (z === target) continue;
        const k = 1 - Math.exp(-dt * (down ? downSpeed : upSpeed));
        const next = z + (target - z) * k;
        const settled = Math.abs(target - next) < 1e-4 ? target : next;
        angles.set(hinge, settled);
        hinge.setRotation(settled, 0, 0);
        moved?.(hinge);
        if (settled !== target) moving = true;
      }
      return moving;
    },
  };
}

/** 잡아 끄는 셈: 잡은 자리 높이의 판(마우스 놓인 자리 좌표 z)과 광선이 만나는 곳까지 옮긴다 (three 길 `graphics/deskMouse.ts`의 끌기와 같다) */
export interface MouseGrab {
  /** 잡은 곳 (월드) */
  grab(point: readonly [number, number, number]): void;
  /** 광선(월드 원점·방향)을 따라 옮긴다. 자리가 바뀌었으면 true */
  drag(origin: readonly [number, number, number], direction: readonly [number, number, number]): boolean;
  drop(): void;
}

export function mouseGrab(nodes: MouseNodes): MouseGrab {
  const grabAt = { x: 0, y: 0, z: 0 };
  const grabSlide = { x: 0, y: 0 };
  let grabbing = false;
  const toLocal = () => nodes.group.worldMatrix.clone().invert();
  return {
    grab(point) {
      const [x, y, z] = toLocal().transformPoint([point[0], point[1], point[2]]);
      Object.assign(grabAt, { x, y, z });
      grabSlide.x = nodes.slide.x;
      grabSlide.y = nodes.slide.y;
      grabbing = true;
    },
    drag(origin, direction) {
      if (!grabbing) return false;
      const local = toLocal();
      const o = local.transformPoint([origin[0], origin[1], origin[2]]);
      const d = local.transformDirection([direction[0], direction[1], direction[2]]);
      if (Math.abs(d[2]) < 1e-9) return false;
      const t = (grabAt.z - o[2]) / d[2];
      if (t < 0) return false;
      return nodes.moveTo(grabSlide.x + o[0] + d[0] * t - grabAt.x, grabSlide.y + o[1] + d[1] * t - grabAt.y);
    },
    drop() {
      grabbing = false;
    },
  };
}
