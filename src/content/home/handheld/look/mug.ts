import { circleGeometry, latheGeometry, mergeGeometries, planeGeometry, torusGeometry, type Geometry } from '../../../../lib/geometry';
import { Material, Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { ImageTexture } from '../../../../lib/texture';
import { newCanvas, prefersReducedMotion } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { ROOM_BOOST } from './roomBoost';

/**
 * 키보드 앞에 놓인 커피 머그잔과 그 위로 오르는 김 (2026-12-13 사용자 요청: 커피를 채운 머그잔을 키보드 앞에, 김이 올라오는 효과).
 * 아이보리 밀크글라스 같은 두꺼운 머그(바깥 아이보리, 입술·안쪽은 조금 더 밝은 크림색)에 블랙커피가 거의 차 있다. 손잡이는 둥근 D자.
 * 앞쪽 옆면에 굵은 70년대풍 기하 소문자로 "ai" / "slop" 두 줄을 크게 쌓아 검게 찍었다
 * (2026-12-13 사용자 요청: "ai slop" 문구, 이어서 참고 사진처럼 디자인해 잘 보이게, 필요하면 아이보리로).
 * 글자는 글꼴이 아니라 캔버스에 원호·막대로 직접 그린다 (어느 기기에서나 같은 모양).
 * 리소스 없음, 상표 없음.
 *
 * 김은 판 한 장(그리기 호출 하나)이다: 책상 면 법선을 축으로 늘 카메라 쪽을 보게 돌고(원통 빌보드), 셰이더가 시간으로 흐르는 노이즈를
 * 가늘게 늘여 위로 흘려 보낸다. 높이에 따라 퍼지고 흔들리다 사라진다. 깊이를 쓰지 않아 SSAO·빛줄기 깊이에 들지 않는다.
 * 움직임 줄이기를 켜면 멈춘 한 장면으로 둔다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 머그 바닥 가운데, x 오른쪽(손잡이 쪽), y 뒤, z 위.
 */
export const MUG = {
  /** 바깥 반지름 (지름 약 8cm), 높이 (약 9.5cm), 벽·바닥 두께 */
  radius: 0.44,
  height: 1.05,
  wall: 0.045,
  base: 0.1,
  /** 커피 높이 (머그 높이에 대한 몫) */
  fill: 0.86,
  /** 손잡이: 고리 반지름, 굵기, 납작한 몫(옆에서 본 두께 / 굵기), 고리 가운데 높이 */
  handle: { radius: 0.27, tube: 0.07, flatten: 0.6, z: 0.55 },
  /**
   * 옆면 문구 (2026-12-13 사용자 요청: 머그 벽에 "ai slop" 유머 문구, 참고 사진처럼 굵은 글자를 두 줄로 쌓아 잘 보이게).
   * `lines`는 위에서부터 줄, 줄은 왼쪽 맞춤이다. `u`는 글자 덩어리 가운데의 둘레 자리(0이 돌림 0일 때 앞(−y), 0.25가 손잡이 쪽),
   * `z`는 덩어리 가운데 높이(머그 높이에 대한 몫), `xHeight`는 소문자 몸 높이(px, 유약 그림 기준).
   * 획 굵기·올림·내림·자간·줄 사이는 `xHeight`에 대한 몫이다.
   */
  print: {
    lines: ['ai', 'slop'],
    u: 0.03,
    z: 0.5,
    xHeight: 86,
    stroke: 0.3,
    ascender: 0.42,
    descender: 0.38,
    tracking: 0.08,
    lineGap: 0.12,
  },
  /** sRGB 색: 바깥 유약(아이보리), 입술·안쪽, 문구 잉크, 커피 가운데·가장자리 */
  colors: { glaze: 0xefe6d2, inside: 0xf6f0e3, ink: 0x1e1915, coffee: 0x2b170c, coffeeEdge: 0x6a4223 },
  /** 유약 거칠기 (반들반들), 커피 거칠기 */
  roughness: 0.22,
  coffeeRoughness: 0.08,
  /** 방 빛(환경 맵)을 더 받는 배율. 키보드 앞은 창 빛줄기 밖이라 키보드(`roomBoost` 1.9)와 같은 꾀를 쓴다 */
  roomBoost: ROOM_BOOST.mug,
  /**
   * 김: 판 너비·높이(커피 면에서 위로, 약 8 × 19cm), 색(sRGB, 노을빛이 도는 흰색), 가장 짙은 불투명도,
   * 오르는 빠르기(그림 높이/초), 옆으로 흔들리는 폭(월드).
   */
  steam: { width: 0.9, height: 2.1, color: [0.95, 0.89, 0.82] as const, opacity: 0.32, rise: 0.22, sway: 0.16 },
} as const;

function material(options: { color?: number; map?: ImageTexture; roughness: number }): Material {
  return homeSceneMaterial(
    homeMaterialSpec({
      srgb: options.color ?? 0xffffff,
      roughness: options.roughness,
      surface: SURFACE_KINDS.glossyPlastic,
      wear: 'ceramic',
      map: options.map ?? null,
      roomBoost: MUG.roomBoost,
    }),
  );
}

/**
 * 유약 그림의 크기와 줄. 바깥 벽은 높이를 아래(v 0)부터 `GLAZE.outerTop`까지 펴 깔고, 입술 위쪽과 안쪽은 맨 위 크림색 띠(`GLAZE.inside`)를 쓴다.
 * 가로는 머그 둘레 한 바퀴다 (LatheGeometry의 u). 1px이 가로·세로로 거의 같은 길이가 되게 정했다 (둘레 약 25cm, 높이 약 12cm).
 */
export const GLAZE = { width: 1024, height: 512, outerTop: 0.8, inside: 0.93, creamFrom: 0.86 } as const;

/** 몸통 윤곽 점의 유약 그림 v: 바깥은 높이에 따라, 입술 위쪽·안쪽은 크림색 띠 */
export function glazeV(z: number, inside: boolean): number {
  return inside ? GLAZE.inside : (GLAZE.outerTop * Math.min(Math.max(z, 0), MUG.height)) / MUG.height;
}

/** 문구 글자 하나의 자리 (덩어리 왼쪽 위가 0, y는 아래로, px) */
export interface PrintGlyph {
  readonly char: string;
  /** 글자 왼쪽 끝 */
  readonly x: number;
  /** 줄 바탕선 */
  readonly baseline: number;
  readonly width: number;
}

/** 소문자 너비 (`xHeight`에 대한 몫). 그릴 수 있는 글자만 있다 */
const GLYPH_WIDTH: Record<string, (x: number, stroke: number) => number> = {
  a: (x) => x,
  o: (x) => x,
  p: (x) => x,
  s: (x) => x * 0.86,
  l: (_, w) => w,
  i: (_, w) => w,
};

/**
 * 문구 덩어리의 글자 자리와 크기. 줄은 왼쪽 맞춤, 아랫줄의 올림(l)이 윗줄 바탕선 아래 `lineGap`만큼 떨어지게 쌓는다.
 * DOM 없이 계산만 한다 (테스트).
 */
export function printLayout(): { glyphs: PrintGlyph[]; width: number; height: number } {
  const { lines, xHeight: X, stroke, ascender, descender, tracking, lineGap } = MUG.print;
  const w = X * stroke;
  const asc = X * ascender;
  const glyphs: PrintGlyph[] = [];
  let width = 0;
  let baseline = asc + X;
  lines.forEach((line, row) => {
    if (row > 0) baseline += X * lineGap + asc + X;
    let x = 0;
    for (const char of line) {
      const glyphWidth = GLYPH_WIDTH[char](X, w);
      glyphs.push({ char, x, baseline, width: glyphWidth });
      x += glyphWidth + X * tracking;
    }
    width = Math.max(width, x - X * tracking);
  });
  return { glyphs, width, height: baseline + X * descender };
}

/** 굵은 기하 소문자 하나를 원호·막대 획으로 그린다 (끝은 잘린 듯 평평) */
function drawGlyph(ctx: CanvasRenderingContext2D, glyph: PrintGlyph, ox: number, oy: number): void {
  const { xHeight: X, stroke, ascender, descender } = MUG.print;
  const w = X * stroke;
  const left = ox + glyph.x;
  const base = oy + glyph.baseline;
  const top = base - X;
  const bowl = (cx: number) => {
    ctx.beginPath();
    ctx.arc(cx, base - X / 2, (X - w) / 2, 0, Math.PI * 2);
    ctx.stroke();
  };
  const stem = (x: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.moveTo(x, from);
    ctx.lineTo(x, to);
    ctx.stroke();
  };
  switch (glyph.char) {
    case 'o':
      bowl(left + X / 2);
      break;
    case 'a':
      bowl(left + X / 2);
      stem(left + X - w / 2, top, base);
      break;
    case 'p':
      bowl(left + X / 2);
      stem(left + w / 2, top, base + X * descender);
      break;
    case 'l':
      stem(left + w / 2, top - X * ascender, base);
      break;
    case 'i': {
      stem(left + w / 2, top, base);
      // 점은 올림 맨 위에 둥글게
      ctx.beginPath();
      ctx.arc(left + w / 2, top - X * ascender + w / 2, w / 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 's': {
      // 위아래로 쌓인 두 반타원: 위는 오른쪽 위 끝에서 왼쪽으로 돌아 가운데까지, 아래는 가운데에서 오른쪽으로 돌아 왼쪽 아래 끝까지
      const rx = (glyph.width - w) / 2;
      const ry = (X - w) / 4;
      const cx = left + glyph.width / 2;
      ctx.beginPath();
      ctx.ellipse(cx, top + w / 2 + ry, rx, ry, 0, -Math.PI / 5, Math.PI / 2, true);
      ctx.ellipse(cx, top + w / 2 + ry * 3, rx, ry, 0, -Math.PI / 2, (Math.PI * 4) / 5, false);
      ctx.stroke();
      break;
    }
  }
}

/** 유약 그림: 아이보리 바탕에 옆면 문구를 검게 찍고, 맨 위 띠는 입술·안쪽 크림색이다 */
function glazeTexture(): ImageTexture {
  const canvas = newCanvas(GLAZE.width, GLAZE.height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = hex(MUG.colors.glaze);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = hex(MUG.colors.inside);
    ctx.fillRect(0, 0, W, H * (1 - GLAZE.creamFrom));
    // 옆면 문구: 덩어리 가운데를 (u, z)에. 둘레 이음매(u 0 = 1)에 걸칠 수 있어 한 바퀴 양옆에도 한 번 더 찍는다
    const { u, z, xHeight, stroke } = MUG.print;
    const layout = printLayout();
    const cy = H * (1 - glazeV(MUG.height * z, false));
    ctx.fillStyle = ctx.strokeStyle = hex(MUG.colors.ink);
    ctx.lineWidth = xHeight * stroke;
    ctx.lineCap = 'butt';
    for (const shift of [-W, 0, W]) {
      const ox = u * W + shift - layout.width / 2;
      const oy = cy - layout.height / 2;
      for (const glyph of layout.glyphs) drawGlyph(ctx, glyph, ox, oy);
    }
  }
  return canvasImage(canvas, { anisotropy: 8 });
}

/** 커피 면 그림: 가운데 짙은 블랙커피, 벽에 닿는 가장자리가 조금 밝은 갈색 고리 */
function coffeeTexture(): ImageTexture {
  const canvas = newCanvas(128);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, hex(MUG.colors.coffee));
    g.addColorStop(0.78, hex(MUG.colors.coffee));
    g.addColorStop(0.95, hex(MUG.colors.coffeeEdge));
    g.addColorStop(1, hex(MUG.colors.coffeeEdge));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return canvasImage(canvas);
}

/**
 * 두꺼운 머그의 옆 윤곽 (반지름, 높이)과 점마다의 바깥(0)·안쪽(1) 표시. 바깥 바닥 가운데에서 바닥 굽, 바깥 벽, 둥근 입술을 넘어
 * 안 벽을 내려와 안 바닥 가운데까지. 이 차례로 돌리면 면이 바깥을 본다.
 */
export function mugProfile(): { points: [number, number][]; inside: number[] } {
  const { radius: r, height: h, wall, base } = MUG;
  const points: [number, number][] = [];
  const inside: number[] = [];
  const add = (x: number, z: number, isInside: boolean) => {
    points.push([x, z]);
    inside.push(isInside ? 1 : 0);
  };
  // 바닥 굽: 가운데가 살짝 들린 고리 굽
  add(0, 0.012, false);
  add(r - 0.1, 0.012, false);
  add(r - 0.07, 0, false);
  add(r - 0.03, 0, false);
  add(r - 0.008, 0.012, false);
  add(r, 0.04, false);
  // 바깥 벽: 아래가 아주 조금 좁은 곧은 벽
  for (let i = 1; i <= 8; i++) {
    const z = 0.04 + ((h - wall / 2 - 0.04) * i) / 8;
    add(outer(z), z, false);
  }
  // 둥근 입술 (바깥 → 안, 위 반은 크림색)
  const top = h - wall / 2;
  const rim = outer(top) - wall / 2;
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    add(rim + (Math.cos(a) * wall) / 2, top + (Math.sin(a) * wall) / 2, i >= 3);
  }
  // 안 벽을 내려와 두꺼운 바닥 위까지, 안 바닥 가장자리는 둥글다
  for (let i = 0; i <= 8; i++) {
    const z = top - ((top - base - 0.04) * i) / 8;
    add(outer(z) - wall, z, true);
  }
  add(outer(base) - wall - 0.02, base + 0.006, true);
  add(outer(base) - wall - 0.05, base, true);
  add(0, base, true);
  return { points, inside };
}

/** 바깥 반지름 (바닥에서 `z` 높이): 바닥이 3% 좁다 */
function outer(z: number): number {
  return MUG.radius * (0.97 + (0.03 * Math.min(z, MUG.height)) / MUG.height);
}

/** 몸통(돌린 윤곽)과 손잡이를 한 지오메트리로. uv u는 둘레, v는 유약 그림의 높이(`glazeV`)다. 손잡이는 문구 없는 뒤쪽 유약을 쓴다 */
export function mugBodyGeometry(): Geometry {
  const { points, inside } = mugProfile();
  const body = latheGeometry({ points, segments: 56 });
  const uv = body.attribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const j = i % points.length;
    uv.set(i, 1, glazeV(points[j][1], inside[j] === 1));
  }
  uv.markChanged();
  // 돌림 축(y)을 z로 세운다
  body.rotateX(Math.PI / 2);

  // 손잡이: 바깥 벽에 붙는 반쯤 넘는 고리를 x·z 면에 세우고 옆(y)으로 납작하게
  const { radius, tube, flatten, z } = MUG.handle;
  const handle = torusGeometry({ radius, tube, radialSegments: 10, tubularSegments: 28, arc: Math.PI * 1.15 });
  handle.rotateZ(-Math.PI * 0.575);
  handle.scale(1, 1, flatten);
  handle.rotateX(Math.PI / 2);
  handle.translate(MUG.radius - 0.02, 0, z);
  const handleUv = handle.attribute('uv');
  for (let i = 0; i < handleUv.count; i++) {
    handleUv.set(i, 0, 0.5);
    handleUv.set(i, 1, 0.1);
  }
  handleUv.markChanged();

  return mergeGeometries([body, handle]);
}

/** 움직임 줄이기면 김은 멈춘 한 장면이다 */
const reduceMotion = prefersReducedMotion;

/** 커피 김 셰이더 값 (three 길은 이 객체를 노드 셰이더 uniform으로 그대로 함께 쓴다, `graphics/homeThree.ts`) */
export interface SteamUniforms {
  readonly uTime: { value: number };
  readonly uRise: { value: number };
  readonly uSway: { value: number };
  readonly uColor: { value: [number, number, number] };
  readonly uOpacity: { value: number };
}

/** 김 재질 타입 이름. gpu 길 WGSL판은 김을 옮길 때(H4) 등록한다 */
export const STEAM_MATERIAL = 'home.steam';

/** 커피 김 판 (scene 노드): 원점은 판 아래 가운데(커피 면), 높이 방향이 z다. 그릴 때마다 `steamPose`로 시간을 넣고 카메라 쪽으로 돈다 */
function steamNode(): { mesh: Mesh; uniforms: SteamUniforms } {
  const { width, height, color, opacity, rise, sway } = MUG.steam;
  const geometry = planeGeometry({ width, height, widthSegments: 6, heightSegments: 40 });
  // 판을 x·z 면에 세우고(앞이 −y) 아래 끝을 원점에 둔다
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, height / 2);
  const uniforms: SteamUniforms = {
    uTime: { value: 0 },
    uRise: { value: rise },
    uSway: { value: sway },
    uColor: { value: [...color] as [number, number, number] },
    uOpacity: { value: opacity },
  };
  const material = new Material(STEAM_MATERIAL, {}, 'mug-steam');
  material.userData.homeSteam = uniforms;
  const mesh = new Mesh(geometry, material);
  mesh.name = 'mug-steam';
  mesh.frustumCulled = false;
  // 머그·커피를 그린 뒤 반투명으로 얹는다
  mesh.renderOrder = 2;
  // 김은 누르기·레이캐스트·편집기 고르기에 걸리지 않는다 (three 길은 레이캐스트도 끈다): 머그 뒤 키보드를 그대로 고른다
  mesh.userData.pickable = false;
  // 추상화 보기는 단색으로 칠하지 않고 숨긴다 (`objects.ts`)
  mesh.userData.layoutHidden = true;
  return { mesh, uniforms };
}

/** 머그 scene 노드: 몸통·커피와 김 판(`steam`), 그릴 때마다 김을 움직이는 `steamPose` */
export interface MugNodes {
  readonly group: Node;
  readonly steam: Mesh;
  /**
   * 김의 시간(초)을 넣고, 머그 좌표의 카메라 자리(x·y) 쪽으로 판 앞(−y)을 돌린다 (원통 빌보드). 움직임을 줄이면 시간이 멈춘다
   */
  steamPose(seconds: number, cameraX: number, cameraY: number): void;
}

/** 커피 머그잔과 김 (scene 노드). 원점은 머그 바닥 가운데, z 위다. 부르는 쪽이 책상 위 자리에 놓는다. */
export function mugNodes(): MugNodes {
  const group = new Node('mug');

  const body = new Mesh(mugBodyGeometry(), material({ map: glazeTexture(), roughness: MUG.roughness }));
  body.castShadow = true;
  group.add(body);

  const level = MUG.height * MUG.fill;
  const coffeeRadius = outer(level) - MUG.wall - 0.004;
  const coffee = new Mesh(circleGeometry({ radius: coffeeRadius, segments: 48 }), material({ map: coffeeTexture(), roughness: MUG.coffeeRoughness }));
  coffee.setPosition(0, 0, level);
  group.add(coffee);

  const { mesh: steam, uniforms } = steamNode();
  steam.setPosition(0, 0, level);
  group.add(steam);
  const still = reduceMotion();
  const steamPose = (seconds: number, cameraX: number, cameraY: number) => {
    uniforms.uTime.value = still ? 7 : seconds;
    steam.setRotation(0, 0, Math.atan2(cameraY - steam.position[1], cameraX - steam.position[0]) + Math.PI / 2);
  };
  return { group, steam, steamPose };
}
