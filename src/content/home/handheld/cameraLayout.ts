import type { LayoutData } from '../../../lib/sceneObjects';
import type { ShaderPage } from '../../../lib/tuning';
import LAYOUT_DATA from './layout.json';
import { DESK_LAYOUT_FILE } from './deskLayout';

/**
 * 메인 페이지 카메라 (결정 L5 docs/tools/abstractView.md, docs/content/home/room.md "카메라").
 * 카메라는 소품과 따로 서 있는 자리다 (2026-12-11 사용자 결정: 모니터를 따라가던 구도 규칙을 버림). 소품을 옮겨도 움직이지 않는다.
 * 값은 배치 파일 `layout.json`의 `camera`에 두고 튜닝 `camera` 페이지로 바꾼다. 추상화 보기의 자유 카메라 시점을 그대로 넣을 수도 있다 (`viewTarget`).
 * 화면 위쪽은 책상 면 법선에 맞춘다 (편집기 자유 카메라와 같은 기준이라 넣은 시점이 그대로 보인다).
 * 손떨림·포인터 고개(튜닝 `handheldCamera`)는 이 자리 위에 얹힌다. GPU·DOM 없음.
 */
export interface MainCamera {
  /** 세로 시야각 (도). 메인 페이지는 늘 4:3 틀이라 가로 시야도 이것으로 정해진다 */
  readonly fovY: number;
  /** 카메라 자리 (월드) */
  readonly position: readonly [number, number, number];
  /** 겨누는 곳 (월드). 카메라는 `position`에서 이곳을 본다 */
  readonly target: readonly [number, number, number];
}

type Vec3 = readonly [number, number, number];

/** 튜닝 페이지 (값 범위). 기본값은 2026-12-11 구도 규칙이 4:3에서 만든 자리 그대로다 */
const PARAMS = {
  fovY: { type: 'number', default: 26, min: 10, max: 60, step: 0.5, label: '세로 시야각 (°)', help: '작을수록 망원처럼 납작하게 보인다. 자리는 그대로다' },
  position: { type: 'vec3', default: [0.54, -8.106, 16.202], min: -50, max: 50, step: 0.001, label: '카메라 자리', help: '월드 x·y·z. 추상화 보기의 자유 카메라로 보기 좋은 자리를 잡고 "지금 시점을 카메라로"를 누르면 들어간다' },
  target: { type: 'vec3', default: [0.54, 1.575, 1.295], min: -50, max: 50, step: 0.001, label: '겨누는 곳', help: '월드 x·y·z. 카메라가 이곳을 본다' },
} as const;

const KEYS = Object.keys(PARAMS) as (keyof MainCamera)[];
const SIZE = { number: 1, vec3: 3 } as const;

/** 배치 파일의 `camera`를 읽어 검사한다. 잘못되면 어느 값인지 적어 예외 */
export function readMainCamera(data: unknown): MainCamera {
  const camera = (data as { camera?: unknown })?.camera;
  if (typeof camera !== 'object' || camera === null || Array.isArray(camera)) throw new Error('배치 파일 camera: 객체여야 한다');
  const raw = camera as Record<string, unknown>;
  const extra = Object.keys(raw).filter((k) => !(KEYS as string[]).includes(k));
  if (extra.length > 0) throw new Error(`배치 파일 camera: 모르는 값 (${extra.join(', ')})`);
  const out: Record<string, unknown> = {};
  for (const key of KEYS) {
    const param = PARAMS[key];
    const value = raw[key];
    const size = SIZE[param.type];
    const numbers = size === 1 ? [value] : value;
    const ok =
      Array.isArray(numbers) &&
      numbers.length === size &&
      numbers.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= param.min && n <= param.max);
    if (!ok) throw new Error(`배치 파일 camera.${key}: ${param.min}~${param.max}의 ${size === 1 ? '수' : `수 ${size}개`}여야 한다`);
    out[key] = value;
  }
  const [px, py, pz] = out.position as Vec3;
  const [tx, ty, tz] = out.target as Vec3;
  if (px === tx && py === ty && pz === tz) throw new Error('배치 파일 camera: position과 target이 같은 점이다');
  return out as unknown as MainCamera;
}

/** 배치 파일에 적힌 메인 카메라 */
export const MAIN_CAMERA = readMainCamera(LAYOUT_DATA);

/** 튜닝 `camera` 페이지: 값은 배치 파일 `camera`에 저장한다 (같은 파일을 쓰는 `objects` 페이지와 한 내용으로) */
export function cameraPage(): ShaderPage {
  return {
    label: '메인 카메라',
    store: {
      file: DESK_LAYOUT_FILE,
      saved: { ...MAIN_CAMERA },
      write: (values, base) => {
        const data = (base as LayoutData | undefined) ?? (LAYOUT_DATA as unknown as LayoutData);
        const out = { ...data, camera: Object.fromEntries(KEYS.map((key) => [key, values[key]])) };
        readMainCamera(out);
        return out;
      },
    },
    params: PARAMS,
  };
}

/** 겨누는 곳을 카메라에서 이보다 가깝게 두지 않는다 (초점 점이 카메라 뒤에 있을 때) */
const MIN_TARGET_DISTANCE = 1;

/**
 * 시점(자리와 보는 방향, 단위 벡터가 아니어도 된다)을 카메라 값으로 바꿀 겨누는 곳.
 * 시선 위에서 `focus`(모니터 화면 가운데)에 가장 가까운 점으로 둬서, 값만 봐도 무엇을 보는지 읽히게 한다. 0.001 칸으로 줄인다.
 */
export function viewTarget(position: Vec3, forward: Vec3, focus: Vec3): [number, number, number] {
  const length = Math.hypot(...forward);
  const unit = forward.map((v) => v / length);
  const along = Math.max(MIN_TARGET_DISTANCE, unit.reduce((sum, v, i) => sum + (focus[i] - position[i]) * v, 0));
  return unit.map((v, i) => roundTo(position[i] + v * along)) as [number, number, number];
}

/** 배치 파일에 넣을 자리 값 (0.001 칸) */
export function roundTo(value: number): number {
  return Math.round(value * 1000) / 1000;
}
