import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  NoColorSpace,
  RepeatWrapping,
  type Side,
  type Texture,
  Vector3,
} from 'three';
import { resourceCache, resourceKey } from '../../../../lib/resourceCache';
import { cachedGeometry } from '../../../../lib/resourceCache/graphics/geometry';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { type Speckle } from '../deskPaint';
import type { KnitKind } from '../knitPaint';
import { LAMINATE_SIZES, knitJob, laminateJob, runPaintJob, speckleJob, type PaintJob } from '../paintJobs';
import { pbr } from './pbr';
import { DUSK } from './duskRoom';
import { HOME_LIGHTS } from './materials';
import { wearFor, type WearKind } from './wear';
import { canvasTexture } from './canvasTexture';
import { linearHex } from '../../../../lib/math/color';
import { newCanvas } from '../../canvasArt';

/**
 * 90년대 학생 책상 (2026-12-13 사용자 요청: 레트로 샘플 시트에서 5번을 골랐다. 전에는 화면을 덮는 호두나무 판 한 장).
 * 밝은 참나무 무늬 라미네이트 상판을 둥근 갈색 PVC 테두리가 감싸고, 오른쪽에 아이보리 서랍장, 왼쪽에 아이보리 옆판, 뒤에 가림판이 있다.
 * 책상 뒤는 벽에 붙는다 (방은 `deskRoom.ts`). 판 좌표(x 오른쪽, y 안쪽, z 위)이고 상판 윗면이 z = 0이다. 월드 1 = 9cm.
 */
export const DESK = {
  /** 상판 가로·세로 (150 × 80cm) */
  width: 16.7,
  depth: 8.9,
  /** 상판 가운데 x (소품이 오른쪽으로 치우쳐 있어 맞춘다) */
  centerX: 1.2,
  /** 상판 뒤 끝 y (벽은 그 바로 뒤) */
  back: 4.2,
  /** 상판 두께, PVC 테두리 둥근 반지름과 윗면에 보이는 띠 폭 */
  thickness: 0.32,
  edgeRadius: 0.15,
  rim: 0.12,
  /** 상판 윗면에서 바닥까지 (약 75cm) */
  height: 8.3,
  /** 오른쪽 서랍장 너비, 서랍 높이 (위에서부터) */
  pedestal: { width: 4.0, drawers: [1.6, 2.6, 3.7] },
  /** 라미네이트 결 그림 한 장이 덮는 길이 */
  tile: 5,
  /**
   * 창 틈새 빛을 책상에서 더 밝게 받는 배율 (2026-11-30 사용자 요청, 짙은 호두나무 판 때 정한 꾀).
   * 밝은 라미네이트라 호두나무(5)보다 낮춘다. 벽·바닥·몸통은 `bodyBoost`.
   */
  sunBoost: 3,
  bodyBoost: 2,
  /**
   * 앞을 보는 면(PVC 앞 모서리, 서랍 앞판, 옆판)이 받는 방 빛 배율. 창빛은 왼쪽 뒤에서 들어 앞면에 닿지 않아
   * 방 빛 그대로면 검게 묻힌다 (2026-12-13). 상판과 벽·바닥은 1
   */
  fillBoost: 3,
  /** 월드 단위 1이 몇 미터인지 (게임기 너비 9cm와 같은 비율) */
  metersPerUnit: 0.09,
} as const;

/** 상판 앞·뒤·왼·오른쪽 끝 (판 좌표) */
export const DESK_EDGES = {
  left: DESK.centerX - DESK.width / 2,
  right: DESK.centerX + DESK.width / 2,
  back: DESK.back,
  front: DESK.back - DESK.depth,
} as const;

// ---- 표면 그림 ----

/** 불투명 RGBA 픽셀을 캔버스에 올린다 */
function pixelCanvas(size: number, pixels: Uint8ClampedArray<ArrayBuffer>): HTMLCanvasElement {
  const canvas = newCanvas(size);
  canvas.getContext('2d')?.putImageData(new ImageData(pixels, size, size), 0, 0);
  return canvas;
}

/**
 * 표면 그림 한 장. 픽셀 루프라 느려 재방문 때는 저장본을, 첫 방문 때는 워커가 미리 그린 픽셀을 쓰고
 * 둘 다 없으면 여기서 그린다 (docs/lib/resourceCache.md). 받은 캔버스에 덧그리지 않는다 (저장본에 들어간다).
 */
function paint(job: PaintJob): HTMLCanvasElement {
  const cache = resourceCache();
  return cache.canvas(job, job.size, () => pixelCanvas(job.size, cache.takeMade(job, Uint8ClampedArray) ?? (runPaintJob(job) as Uint8ClampedArray<ArrayBuffer>)));
}

/** 참나무 무늬 라미네이트 (`deskPaint.ts`의 `laminatePixels`) */
export const drawLaminate = (size: number): HTMLCanvasElement => paint(laminateJob(size));

/** 단색 면 (`deskPaint.ts`의 `SPECKLES`) */
export const drawSpeckle = (speckle: Speckle): HTMLCanvasElement => paint(speckleJob(speckle));

/**
 * 니트 색 그림 (`knitPaint.ts`). 공용 PBR이 바탕 그림을 셰이더에서 한 번 선형으로 바꾸므로, 색 그림으로 표시하면(`textureOf`) 두 번 바뀌어
 * 겨자색이 붉은 갈색이 된다. 값 그대로 읽게 해(`NoColorSpace`) 적은 색이 나오게 한다.
 */
export const knitColorMap = (knit: KnitKind): Texture => canvasTexture(paint(knitJob(knit, 'color')), { repeat: true, anisotropy: 8, colorSpace: NoColorSpace });

/** 니트 노멀 맵 (색 그림과 같은 코, 선형, 반복) */
export function knitNormalMap(knit: KnitKind): DataTexture {
  const job = knitJob(knit, 'normal');
  const cache = resourceCache();
  const texture = new DataTexture(cache.bytes(job, () => cache.takeMade(job, Uint8Array) ?? (runPaintJob(job) as Uint8Array)), job.size, job.size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.name = `knit-${knit}`;
  texture.needsUpdate = true;
  return texture;
}

export function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = canvasTexture(canvas, { repeat: true, anisotropy: 8 });
  return texture;
}

/** 면 방향으로 평면 uv를 준다 (그림 한 장 = `tile` 월드 길이). 공용 PBR은 텍스처의 repeat 행렬을 쓰지 않아 uv를 직접 늘린다 */
function planarUv(geometry: BufferGeometry, tile: number): BufferGeometry {
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const [u, v] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ay >= ax ? [p.getX(i), p.getZ(i)] : [p.getY(i), p.getZ(i)];
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}

// ---- 재질 ----

export interface FinishOptions {
  readonly color?: number;
  readonly map?: Texture;
  /** 접선 공간 노멀 맵 (선형, 커튼 면 결) */
  readonly normalMap?: Texture;
  /** 노멀 맵 세기 (기본 1) */
  readonly normalScale?: number;
  readonly roughness: number;
  readonly surface?: number;
  readonly bump?: number;
  readonly boost: number;
  /** 방 빛(환경 맵) 배율 */
  readonly fill?: number;
  /** 불투명도 (1보다 작으면 반투명, 선풍기 날개) */
  readonly opacity?: number;
  /** 그리는 면 (얇은 판은 `DoubleSide`) */
  readonly side?: Side;
  /** 금속성 (0~1, 기본 0. 선풍기 철망·날개) */
  readonly metallic?: number;
  /** 그림 알파가 이보다 작은 곳은 그리지 않는다 (0이면 끔. 세계 지도 포스터의 찢어진 가장자리) */
  readonly alphaTest?: number;
  /** 해진 느낌 묶음 (`wear.ts`). 없으면 표면 무늬로 고르고, 무늬도 없으면 넣지 않는다 */
  readonly wear?: WearKind;
  /** 보풀 광택 세기와 퍼짐 (털·천의 윤곽이 부옇게 밝다). 기본 없음 */
  readonly sheen?: number;
  readonly sheenRoughness?: number;
  /** 스스로 내는 빛 (선형 RGB, 기본 없음. 세계 지도 위 꼬마전구) */
  /** 스스로 내는 빛 (선형 RGB). `Vector3`면 그 객체를 함께 참조해 고치면 바로 따른다 */
  readonly emissive?: readonly [number, number, number] | Vector3;
}

/** 노을 창빛에 배율을 곱한 값. 튜닝(`windowSun`)이 `DUSK.sunColor`를 고치면 그리기마다 따라간다 */
function boostedSun(boost: number): { readonly value: readonly number[] } {
  const out = [0, 0, 0];
  return {
    get value() {
      for (let i = 0; i < 3; i++) out[i] = DUSK.sunColor[i] * boost;
      return out;
    },
  };
}

export function finish(o: FinishOptions): Material {
  return pbr({
    baseColor: o.color === undefined ? [1, 1, 1] : linearHex(o.color),
    roughness: o.roughness,
    metallic: o.metallic,
    emissive: o.emissive instanceof Vector3 ? o.emissive : o.emissive ? [...o.emissive] : undefined,
    surface: o.surface ?? -1,
    wear: wearFor(o.surface, o.wear),
    lights: HOME_LIGHTS,
    lightColor: boostedSun(o.boost),
    metersPerUnit: DESK.metersPerUnit,
    map: o.map ?? null,
    mapBump: o.bump ?? 0,
    normalMap: o.normalMap ?? null,
    normalScale: o.normalScale,
    sheen: o.sheen ? [o.sheen, o.sheen, o.sheen] : undefined,
    sheenRoughness: o.sheenRoughness,
    roomBoost: o.fill || undefined,
    opacity: o.opacity,
    side: o.side,
    alphaTest: o.alphaTest,
  });
}

/** sRGB 색 */
export const DESK_COLORS = {
  /** 둥근 PVC 테두리, 서랍 손잡이 */
  pvc: 0x6a4126,
  handle: 0x5a3520,
  /** 서랍장·옆판·가림판 */
  ivory: 0xe6dfcc,
} as const;

// ---- 모양 ----

export class Parts {
  readonly group = new Group();

  /** 상자: x·y·z 범위 (판 좌표) */
  box(x: readonly [number, number], y: readonly [number, number], z: readonly [number, number], material: Material, radius = 0, tile: number = DESK.tile): Mesh {
    const w = x[1] - x[0];
    const d = y[1] - y[0];
    const h = z[1] - z[0];
    const corner = Math.min(radius, w / 2, d / 2, h / 2);
    // 둥근 상자의 정점은 크기·반지름만으로 정해지므로 저장본을 쓴다 (docs/lib/resourceCache.md "메시").
    // 합 계산의 부동소수 꼬리로 이름이 흔들리지 않게 1e-5로 맞춘 값으로 만든다
    const q = (value: number) => Math.round(value * 1e5) / 1e5;
    const geometry =
      radius > 0
        ? cachedGeometry(
            resourceCache(),
            { id: `home/rbox-${q(w)}x${q(d)}x${q(h)}-${q(corner)}`, key: resourceKey(q(w), q(d), q(h), q(corner)) },
            () => new RoundedBoxGeometry(q(w), q(d), q(h), 4, q(corner)),
          )
        : new BoxGeometry(w, d, h);
    geometry.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
    const mesh = new Mesh(planarUv(geometry, tile), material);
    mesh.castShadow = true;
    this.group.add(mesh);
    return mesh;
  }
}

export interface StudentDesk {
  /** 책상 (상판·서랍장·옆판·가림판). 편집기에서 고르는 대상 */
  readonly desk: Group;
}

export function createStudentDesk(): StudentDesk {
  const { left, right, back, front } = DESK_EDGES;
  const { thickness: t, height, pedestal } = DESK;
  const laminate = finish({ map: textureOf(drawLaminate(LAMINATE_SIZES.top)), roughness: 0.3, bump: 0.0002, boost: DESK.sunBoost, wear: 'laminate' });
  const sideLaminate = finish({ map: textureOf(drawLaminate(LAMINATE_SIZES.side)), roughness: 0.3, boost: DESK.bodyBoost, fill: DESK.fillBoost, wear: 'laminate' });
  const pvc = finish({ color: DESK_COLORS.pvc, roughness: 0.32, surface: SURFACE_KINDS.glossyPlastic, boost: DESK.sunBoost, fill: DESK.fillBoost });
  const ivory = finish({ color: DESK_COLORS.ivory, roughness: 0.4, surface: SURFACE_KINDS.plastic, boost: DESK.bodyBoost, fill: DESK.fillBoost, wear: 'painted' });
  const knob = finish({ color: DESK_COLORS.handle, roughness: 0.25, surface: SURFACE_KINDS.glossyPlastic, boost: DESK.bodyBoost, fill: DESK.fillBoost });

  const parts = new Parts();
  parts.group.name = 'desk';
  // 상판: 둥근 PVC 테두리 상자 위에 라미네이트 판을 얹는다. 윗면 둘레에 PVC 띠(`rim`)가 보인다.
  parts.box([left, right], [front, back], [-t, -0.01], pvc, DESK.edgeRadius);
  parts.box([left + DESK.rim, right - DESK.rim], [front + DESK.rim, back - DESK.rim], [-0.05, 0], laminate);
  // 오른쪽 서랍장 (라미네이트 서랍 앞판, 갈색 손잡이)
  const px: [number, number] = [right - 0.25 - pedestal.width, right - 0.25];
  const bodyFront = front + 0.2;
  parts.box(px, [bodyFront, back - 0.2], [-height, -t], ivory, 0.04);
  let z = -t - 0.04;
  for (const h of pedestal.drawers) {
    const gap = 0.06;
    parts.box([px[0] + gap, px[1] - gap], [bodyFront - 0.14, bodyFront], [z - h + gap / 2, z - gap / 2], sideLaminate, 0.05);
    const cx = (px[0] + px[1]) / 2;
    const hz = z - 0.42;
    parts.box([cx - 0.75, cx + 0.75], [bodyFront - 0.31, bodyFront - 0.13], [hz - 0.12, hz + 0.04], knob, 0.07);
    z -= h;
  }
  // 왼쪽 옆판과 뒤 가림판
  parts.box([left + 0.25, left + 0.7], [bodyFront, back - 0.2], [-height, -t], ivory, 0.04);
  parts.box([left + 0.7, px[0]], [back - 0.6, back - 0.45], [-height * 0.55, -t], ivory);

  return { desk: parts.group };
}
