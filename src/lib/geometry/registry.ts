/**
 * 지오메트리 종류 등록부 (docs/lib/geometry.md "종류 등록"). 이름과 값 표(스키마)로 지오메트리를 만들 수 있게 해,
 * 씬 파일·편집기·배치 데이터가 코드 없이 모양을 고르고, 같은 값의 모양은 한 벌을 나눠 쓴다 (`GeometryCache`).
 * 새 종류는 `registerGeometryKind`로 더한다 (코어를 고치지 않는다, 계획의 "확장은 등록으로"). GPU와 DOM에 의존하지 않는다.
 */
import type { Geometry } from './geometry';
import { dodecahedronGeometry, icosahedronGeometry, octahedronGeometry, tetrahedronGeometry } from './builders/polyhedron';
import {
  boxGeometry,
  capsuleGeometry,
  circleGeometry,
  coneGeometry,
  cylinderGeometry,
  latheGeometry,
  planeGeometry,
  ringGeometry,
  sphereGeometry,
  torusGeometry,
  torusKnotGeometry,
} from './builders/primitives';
import { roundedBoxGeometry } from './builders/roundedBox';

/** 값 하나의 꼴. 편집기가 이것으로 입력 칸을 만든다 */
export type GeometryParam =
  | { readonly key: string; readonly type: 'number'; readonly default: number; readonly min?: number; readonly max?: number }
  | { readonly key: string; readonly type: 'integer'; readonly default: number; readonly min?: number; readonly max?: number }
  | { readonly key: string; readonly type: 'angle'; readonly default: number }
  | { readonly key: string; readonly type: 'boolean'; readonly default: boolean }
  | { readonly key: string; readonly type: 'points2'; readonly default: readonly (readonly [number, number])[] };

export type GeometryValue = number | boolean | readonly (readonly [number, number])[];
export type GeometryOptions = Readonly<Record<string, GeometryValue>>;

/** 지오메트리 하나를 적은 데이터 (씬 파일에 그대로 담긴다) */
export interface GeometryDesc {
  readonly kind: string;
  readonly options?: GeometryOptions;
}

export interface GeometryKind {
  readonly name: string;
  /** 사람이 읽는 이름 */
  readonly title: string;
  readonly params: readonly GeometryParam[];
  build(options: GeometryOptions): Geometry;
}

/** 등록된 종류. 기본 종류는 처음 물을 때 넣는다 (가져오기만 해서는 빌더가 번들에 남지 않게) */
let registered: Map<string, GeometryKind> | null = null;

function kindMap(): Map<string, GeometryKind> {
  if (!registered) {
    registered = new Map();
    for (const kind of BUILTIN) registered.set(kind.name, kind as GeometryKind);
  }
  return registered;
}

export function registerGeometryKind(kind: GeometryKind): void {
  const kinds = kindMap();
  if (kinds.has(kind.name)) throw new Error(`지오메트리 종류가 이미 있습니다: ${kind.name}`);
  kinds.set(kind.name, kind);
}

export const geometryKind = (name: string): GeometryKind | undefined => kindMap().get(name);

export const geometryKinds = (): readonly GeometryKind[] => [...kindMap().values()];

/** 빠진 값은 기본값으로 채우고, 모르는 값은 버린다 */
export function resolveOptions(kind: GeometryKind, options: GeometryOptions = {}): Record<string, GeometryValue> {
  const out: Record<string, GeometryValue> = {};
  for (const param of kind.params) {
    const value = options[param.key];
    if (value === undefined) out[param.key] = param.default;
    else if (param.type === 'integer') out[param.key] = Math.round(value as number);
    else out[param.key] = value;
  }
  return out;
}

export function buildGeometry(desc: GeometryDesc): Geometry {
  const kind = kindMap().get(desc.kind);
  if (!kind) throw new Error(`모르는 지오메트리 종류: ${desc.kind}`);
  const geometry = kind.build(resolveOptions(kind, desc.options));
  geometry.label = desc.kind;
  return geometry;
}

/** 같은 모양이면 같은 글 (기본값을 채운 뒤 키 차례대로) */
export function geometryKey(desc: GeometryDesc): string {
  const kind = kindMap().get(desc.kind);
  if (!kind) throw new Error(`모르는 지오메트리 종류: ${desc.kind}`);
  return `${desc.kind}${JSON.stringify(resolveOptions(kind, desc.options))}`;
}

/** 같은 값의 지오메트리를 한 벌만 만들어 나눠 쓴다 (나눠 쓴 것은 고치지 않는다) */
export class GeometryCache {
  private readonly entries = new Map<string, Geometry>();

  get(desc: GeometryDesc): Geometry {
    const key = geometryKey(desc);
    let geometry = this.entries.get(key);
    if (!geometry) {
      geometry = buildGeometry(desc);
      this.entries.set(key, geometry);
    }
    return geometry;
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
  }
}

const TAU = Math.PI * 2;
const n = (key: string, value: number, min?: number): GeometryParam => ({ key, type: 'number', default: value, min });
const int = (key: string, value: number, min = 1): GeometryParam => ({ key, type: 'integer', default: value, min });
const angle = (key: string, value: number): GeometryParam => ({ key, type: 'angle', default: value });
const flag = (key: string, value: boolean): GeometryParam => ({ key, type: 'boolean', default: value });

/** 기본 종류: 값이 수·참거짓·점 목록뿐인 빌더 (곡선·모양을 받는 관·판·돌출은 코드로 만든다) */
const BUILTIN: readonly (Omit<GeometryKind, 'build'> & { build: (o: never) => Geometry })[] = [
  { name: 'box', title: '상자', params: [n('width', 1, 0), n('height', 1, 0), n('depth', 1, 0), int('widthSegments', 1), int('heightSegments', 1), int('depthSegments', 1)], build: boxGeometry },
  { name: 'roundedBox', title: '둥근 상자', params: [n('width', 1, 0), n('height', 1, 0), n('depth', 1, 0), int('segments', 2), n('radius', 0.1, 0)], build: roundedBoxGeometry },
  { name: 'plane', title: '판', params: [n('width', 1, 0), n('height', 1, 0), int('widthSegments', 1), int('heightSegments', 1)], build: planeGeometry },
  { name: 'circle', title: '원판', params: [n('radius', 1, 0), int('segments', 32, 3), angle('thetaStart', 0), angle('thetaLength', TAU)], build: circleGeometry },
  {
    name: 'ring',
    title: '고리',
    params: [n('innerRadius', 0.5, 0), n('outerRadius', 1, 0), int('thetaSegments', 32, 3), int('phiSegments', 1), angle('thetaStart', 0), angle('thetaLength', TAU)],
    build: ringGeometry,
  },
  {
    name: 'sphere',
    title: '구',
    params: [n('radius', 1, 0), int('widthSegments', 32, 3), int('heightSegments', 16, 2), angle('phiStart', 0), angle('phiLength', TAU), angle('thetaStart', 0), angle('thetaLength', Math.PI)],
    build: sphereGeometry,
  },
  {
    name: 'cylinder',
    title: '원기둥',
    params: [n('radiusTop', 1, 0), n('radiusBottom', 1, 0), n('height', 1, 0), int('radialSegments', 32, 3), int('heightSegments', 1), flag('openEnded', false), angle('thetaStart', 0), angle('thetaLength', TAU)],
    build: cylinderGeometry,
  },
  {
    name: 'cone',
    title: '원뿔',
    params: [n('radius', 1, 0), n('height', 1, 0), int('radialSegments', 32, 3), int('heightSegments', 1), flag('openEnded', false), angle('thetaStart', 0), angle('thetaLength', TAU)],
    build: coneGeometry,
  },
  { name: 'capsule', title: '캡슐', params: [n('radius', 1, 0), n('height', 1, 0), int('capSegments', 4), int('radialSegments', 8, 3), int('heightSegments', 1)], build: capsuleGeometry },
  {
    name: 'torus',
    title: '도넛',
    params: [n('radius', 1, 0), n('tube', 0.4, 0), int('radialSegments', 12, 2), int('tubularSegments', 48, 3), angle('arc', TAU), angle('thetaStart', 0), angle('thetaLength', TAU)],
    build: torusGeometry,
  },
  { name: 'torusKnot', title: '매듭', params: [n('radius', 1, 0), n('tube', 0.4, 0), int('tubularSegments', 64, 3), int('radialSegments', 8, 3), int('p', 2), int('q', 3)], build: torusKnotGeometry },
  {
    name: 'lathe',
    title: '돌림 모양',
    params: [{ key: 'points', type: 'points2', default: [[0, -0.5], [0.5, 0], [0, 0.5]] }, int('segments', 12, 3), angle('phiStart', 0), angle('phiLength', TAU)],
    build: latheGeometry,
  },
  { name: 'tetrahedron', title: '정사면체', params: [n('radius', 1, 0), int('detail', 0, 0)], build: tetrahedronGeometry },
  { name: 'octahedron', title: '정팔면체', params: [n('radius', 1, 0), int('detail', 0, 0)], build: octahedronGeometry },
  { name: 'icosahedron', title: '정이십면체', params: [n('radius', 1, 0), int('detail', 0, 0)], build: icosahedronGeometry },
  { name: 'dodecahedron', title: '정십이면체', params: [n('radius', 1, 0), int('detail', 0, 0)], build: dodecahedronGeometry },
];

