/**
 * 튜닝 스키마: 셰이더 페이지마다 편집할 값의 종류·범위·기본값 (docs/tools/editor.md "튜닝").
 * GPU·DOM에 의존하지 않아 상태 코드(`objects/`, `World`)도 같은 값을 읽을 수 있다.
 */

/**
 * 값을 바꿨을 때 화면에 닿는 길.
 * - `live`: 값(또는 uniform)만 바꾸면 다음 프레임에 보인다.
 * - `rebuild`: 콘텐츠가 `onChange`에서 그 층·재질을 다시 만든다. 편집기는 손을 뗄 때만 값을 넘긴다.
 * - `reload`: 다시 만들기 어려운 값. 저장한 뒤 페이지를 다시 불러와야 보인다.
 */
export type Apply = 'live' | 'rebuild' | 'reload';

interface ParamBase {
  /** 패널에 보일 이름. 없으면 키 */
  label?: string;
  /** 값의 뜻 (지금 상수 위 주석을 옮긴다) */
  help?: string;
  /** 페이지 안의 무리 이름 (쓰임별 무리, D9) */
  group?: string;
  /** 기본 `live` */
  apply?: Apply;
}

export interface NumberParam extends ParamBase {
  type: 'number';
  default: number;
  min: number;
  max: number;
  step?: number;
}

export interface IntParam extends ParamBase {
  type: 'int';
  default: number;
  min: number;
  max: number;
}

export interface BoolParam extends ParamBase {
  type: 'bool';
  default: boolean;
}

export interface VectorParam extends ParamBase {
  type: 'vec2' | 'vec3' | 'vec4';
  default: readonly number[];
  /** 성분마다 같은 범위. 없으면 자르지 않는다. */
  min?: number;
  max?: number;
  step?: number;
}

export interface ColorParam extends ParamBase {
  type: 'color';
  /** RGB 0~1 (밝은 빛 색은 1을 넘을 수 있다) */
  default: readonly [number, number, number];
  /** 콘텐츠가 이 값을 다루는 색공간. 패널은 sRGB로 보여 주고 이 공간으로 바꿔 넣는다. */
  space: 'linear' | 'srgb';
}

/** 짧은 글 한 줄 (예: 편집기에서 만든 씬의 오브젝트 이름). 앞뒤 빈칸은 둔 채로, `maxLength`자를 넘으면 자른다 */
export interface TextParam extends ParamBase {
  type: 'text';
  default: string;
  maxLength: number;
}

export interface SelectParam extends ParamBase {
  type: 'select';
  default: string;
  options: readonly string[];
}

/**
 * 고를 것(`options`) 중 몇 개를 순서대로 늘어놓은 목록 (예: 스크린 패스 체인의 순서). 같은 것을 두 번 넣을 수 없다.
 * `check`가 문제를 돌려주면 그 목록은 받지 않는다 (저장 파일에 있으면 기본값을 쓰고 `problems`에 적는다).
 */
export interface ListParam extends ParamBase {
  type: 'list';
  default: readonly string[];
  options: readonly string[];
  /** 목록 전체의 규칙 검사. 괜찮으면 `null`, 아니면 까닭 */
  check?: (list: readonly string[]) => string | null;
}

/** 판 위에 놓인 오브젝트의 기준 자리 축 (`TransformParam`의 값 차례). `z`는 판에서 들어 올린 높이 (2026-12-13 사용자 요청 "xyz 다") */
export const TRANSFORM_AXES = ['x', 'y', 'turn', 'scale', 'z'] as const;
export type TransformAxis = (typeof TRANSFORM_AXES)[number];

/** 크기 범위의 기본값 */
const SCALE_RANGE: readonly [number, number] = [0.25, 4];
const TURN_LIMIT = 2 * Math.PI;

/**
 * 오브젝트가 처음 놓이는 기준 자리 (docs/tools/editor.md 결정 C2). 값은 **놓이는 공간**의 수 넷
 * `[x, y, turn, scale]`이다.
 * - 판 위(`plane`): 판 좌표의 x·y, 판 법선 둘레로 돌린 각(rad, 시계 반대), 고른 크기. 판은 콘텐츠가 편집 대상(`lib/editable`의 `placement.frame()`)으로 밝힌다.
 * - 구 표면(`sphere`, 단계 5): 위도(°, ±90)·경도(°, ±180), 표면 법선 둘레로 돌린 방향(rad, 0이면 위도 90 쪽), 고른 크기. 구는 `placement.sphere()`로 밝힌다.
 * 편집기는 셰이더 페이지 대신 오브젝트 모드에서 이 값을 바꾼다 (`kind: 'objects'` 페이지에 둔다).
 */
export interface TransformParam extends ParamBase {
  type: 'transform';
  space: 'plane' | 'sphere';
  default: readonly [number, number, number, number, number];
  /** 바꿀 수 있는 축. 없으면 다섯 다. 빠진 축은 늘 기본값이다 */
  axes?: readonly TransformAxis[];
  /** 판 위에서 x·y가 갈 수 있는 거리 (판 가운데에서 ±). 판 위(`plane`)에만 쓰고 꼭 있어야 한다 */
  extent?: number;
  /** 크기 범위. 없으면 0.25~4 */
  scale?: readonly [number, number];
}

/** 3D 자세 값의 차례: 자리 x·y·z, 돌린 각 x·y·z(°, X → Y → Z 차례로 돌린다), 크기 x·y·z (docs/content/scenes.md) */
export const POSE_SIZE = 9;

/**
 * 편집기에서 만든 씬의 오브젝트 자세 (docs/content/scenes.md, 2026-12-21 사용자 결정: 3축으로 돌리고 축마다 크기를 바꾼다).
 * 값은 수 아홉 `[x, y, z, rx, ry, rz, sx, sy, sz]`이고 월드 좌표다 (y가 위). 편집기의 오브젝트 모드에서 바꾼다 (`kind: 'objects'` 페이지).
 */
export interface PoseParam extends ParamBase {
  type: 'pose';
  default: readonly number[];
  /** 자리가 갈 수 있는 거리 (가운데에서 ±) */
  extent: number;
  /** 축마다 크기 범위 */
  scale: readonly [number, number];
}

/**
 * 오브젝트의 재질 슬롯 (docs/tools/editor.md 결정 C6). 값은 고를 것(`options`) 중 하나의 이름이다:
 * 처음 재질(`original`)이나 슬롯 스타일의 재질 프리셋(`lib/shading/materialPresets.ts`의 `materialOptions(style)`).
 * 편집기는 셰이더 페이지 대신 오브젝트 모드에서 이 값을 바꾼다 (`kind: 'objects'` 페이지에 둔다).
 */
export interface MaterialParam extends ParamBase {
  type: 'material';
  /** 슬롯이 받는 스타일 (스타일마다 정점 속성과 빛 환경이 달라 넘나들지 않는다) */
  style: 'pbr';
  default: string;
  options: readonly string[];
}

export type Param = NumberParam | IntParam | BoolParam | VectorParam | ColorParam | TextParam | SelectParam | ListParam | TransformParam | PoseParam | MaterialParam;

/** 셰이더 하나의 페이지 (패널의 한 장) */
export interface ShaderPage {
  /** 패널 머리줄에 보일 셰이더 이름 */
  label: string;
  /** 이 셰이더의 원문 파일 (콘텐츠 폴더 기준, 예: `shaders/grass.ts`) */
  files?: readonly string[];
  /** 이 셰이더가 읽는 다른 페이지의 값 (`<페이지>.<키>`, 예: `environment.fogNear`). 이름만 보여 주고 그 페이지로 보낸다 (D8). */
  shared?: readonly string[];
  /**
   * `objects`: 오브젝트 배치 페이지 (키 = 편집 대상 id, 값은 `transform`). 셰이더 페이지 넘기기에 들지 않고 편집기의 오브젝트 모드에서 바꾼다.
   * `sound`: 소리 페이지. 편집기의 소리 탭에서 넘겨 보며 듣는다 (`soundPreview.ts`).
   * 없으면 셰이더 페이지다.
   */
  kind?: 'objects' | 'sound';
  /**
   * 이 페이지의 값을 `tuning.json` 대신 콘텐츠의 다른 파일에 둔다 (결정 C8, 행성 배치 파일 `layout.json` 같은 것, `lib/sceneObjects`).
   * 저장된 값은 콘텐츠가 그 파일을 읽어 넘기고, 저장할 때는 `write`가 만든 내용을 그 파일에 쓴다.
   */
  store?: PageStore;
  /** 키 순서가 패널과 저장 파일의 순서다. */
  params: Record<string, Param>;
}

/** 페이지 값을 따로 두는 파일 (`ShaderPage.store`) */
export interface PageStore {
  /** 저장소 기준 경로 (예: `src/content/home/handheld/layout.json`). 저장 경로가 받는 꼴이어야 한다 (`tools/tuning/save.mjs`) */
  readonly file: string;
  /** 그 파일에 지금 적힌 이 페이지의 값 (키 → 값) */
  readonly saved: Readonly<Record<string, unknown>>;
  /**
   * 이 페이지의 값을 넣은 파일 전체 내용 (JSON으로 쓸 객체). 잘못된 값이면 예외를 던진다.
   * 같은 파일을 여러 페이지가 나눠 쓰면 `base`는 앞 페이지가 만든 내용이다 (없으면 읽어 둔 파일 내용에 넣는다).
   */
  write(values: Readonly<Record<string, Value>>, base?: unknown): unknown;
}

/** 페이지 id → 페이지. 넣은 순서가 패널에서 넘기는 순서다. */
export type ShaderPages = Record<string, ShaderPage>;

export type ParamValue<P extends Param> = P extends TransformParam
  ? [number, number, number, number, number]
  : P extends PoseParam
  ? number[]
  : P extends ListParam
  ? string[]
  : P extends BoolParam
  ? boolean
  : P extends NumberParam | IntParam
    ? number
    : P extends SelectParam | MaterialParam | TextParam
      ? string
      : P['type'] extends 'vec2'
        ? [number, number]
        : P['type'] extends 'vec4'
          ? [number, number, number, number]
          : P['type'] extends 'vec3' | 'color'
            ? [number, number, number]
            : number[];

export type PageValues<S extends ShaderPage> = { [K in keyof S['params']]: ParamValue<S['params'][K]> };
export type TuningValues<P extends ShaderPages> = { [K in keyof P]: PageValues<P[K]> };

/** 값 하나 (저장 파일의 JSON 값) */
export type Value = number | boolean | string | number[] | string[];

const VECTOR_SIZE = { vec2: 2, vec3: 3, vec4: 4, color: 3 } as const;
const APPLIES: readonly Apply[] = ['live', 'rebuild', 'reload'];

export const applyOf = (param: Param): Apply => param.apply ?? 'live';

/** 스키마가 맞지 않으면(프로그램 잘못) 예외를 던진다. */
export function assertParam(name: string, param: Param): void {
  const fail = (why: string): never => {
    throw new Error(`튜닝 스키마 ${name}: ${why}`);
  };
  if (param.apply !== undefined && !APPLIES.includes(param.apply)) fail(`모르는 apply ${String(param.apply)}`);
  switch (param.type) {
    case 'number':
    case 'int':
      if (!(param.min < param.max)) fail('min < max여야 한다');
      if (!(param.default >= param.min && param.default <= param.max)) fail('기본값이 범위 밖이다');
      if (param.type === 'int' && ![param.min, param.max, param.default].every(Number.isInteger)) fail('int는 정수여야 한다');
      if (param.type === 'number' && param.step !== undefined && !(param.step > 0)) fail('step은 0보다 커야 한다');
      return;
    case 'bool':
      if (typeof param.default !== 'boolean') fail('기본값이 참거짓이 아니다');
      return;
    case 'vec2':
    case 'vec3':
    case 'vec4':
    case 'color': {
      const size = VECTOR_SIZE[param.type];
      if (param.default.length !== size || !param.default.every(Number.isFinite)) fail(`기본값은 수 ${size}개여야 한다`);
      if (param.type === 'color') {
        if (param.space !== 'linear' && param.space !== 'srgb') fail('색공간은 linear나 srgb다');
        if (param.default.some((c) => c < 0)) fail('색은 0보다 작을 수 없다');
        return;
      }
      const { min = -Infinity, max = Infinity } = param;
      if (!(min < max)) fail('min < max여야 한다');
      if (param.default.some((c) => c < min || c > max)) fail('기본값이 범위 밖이다');
      return;
    }
    case 'select':
      if (param.options.length === 0 || !param.options.includes(param.default)) fail('기본값이 고를 것에 없다');
      return;
    case 'text':
      if (!(Number.isInteger(param.maxLength) && param.maxLength > 0)) fail('maxLength는 1 이상의 정수여야 한다');
      if (typeof param.default !== 'string' || param.default.length > param.maxLength) fail('기본값은 maxLength 안의 글이어야 한다');
      return;
    case 'material':
      if (param.style !== 'pbr') fail(`모르는 스타일 ${String((param as { style: unknown }).style)}`);
      if (param.options.length === 0 || !param.options.includes(param.default)) fail('기본값이 고를 것에 없다');
      return;
    case 'transform': {
      if (param.space !== 'plane' && param.space !== 'sphere') fail(`모르는 공간 ${String((param as { space: unknown }).space)}`);
      if (param.default.length !== 5 || !param.default.every(Number.isFinite)) fail('기본값은 수 5개 [x, y, turn, scale, z]여야 한다');
      if (param.space === 'plane' && !((param.extent ?? 0) > 0)) fail('판 위 자리의 extent는 0보다 커야 한다');
      const [lo, hi] = param.scale ?? SCALE_RANGE;
      if (!(lo > 0 && lo < hi)) fail('크기 범위는 0 < 최소 < 최대여야 한다');
      if (param.axes && (param.axes.length === 0 || param.axes.some((axis) => !TRANSFORM_AXES.includes(axis)))) fail('axes는 x, y, turn, scale, z 중 하나 이상이다');
      if (coerceTransform(param, param.default).problem) fail('기본값이 범위 밖이다');
      return;
    }
    case 'pose': {
      if (!(param.extent > 0)) fail('extent는 0보다 커야 한다');
      const [lo, hi] = param.scale;
      if (!(lo > 0 && lo < hi)) fail('크기 범위는 0 < 최소 < 최대여야 한다');
      if (param.default.length !== POSE_SIZE || coercePose(param, param.default).problem) fail('기본값은 범위 안의 수 9개여야 한다');
      return;
    }
    case 'list': {
      if (param.options.length === 0 || new Set(param.options).size !== param.options.length) fail('고를 것이 비었거나 겹친다');
      const problem = listProblem(param, param.default);
      if (problem) fail(`기본값: ${problem}`);
      return;
    }
    default:
      fail(`모르는 종류 ${String((param as { type: unknown }).type)}`);
  }
}

/** 목록 값이 고를 것에 있고 겹치지 않으며 `check`를 지키는지. 괜찮으면 `null` */
export function listProblem(param: ListParam, list: readonly string[]): string | null {
  const unknown = list.filter((item) => !param.options.includes(item));
  if (unknown.length > 0) return `고를 것(${param.options.join(', ')})에 없다: ${unknown.join(', ')}`;
  if (new Set(list).size !== list.length) return '같은 것을 두 번 넣었다';
  return param.check?.(list) ?? null;
}

/** 축 하나를 바꿀 수 있는지 */
export const transformAxisEditable = (param: TransformParam, axis: TransformAxis): boolean => !param.axes || param.axes.includes(axis);

/** 기준 자리 값을 범위에 맞춘다: x·y·높이는 ±extent(구 표면은 위도 ±90·경도 ±180), 돌린 각은 ±2π, 크기는 범위, 바꿀 수 없는 축은 기본값 */
function coerceTransform(param: TransformParam, raw: unknown): { value?: Value; problem?: string } {
  if (!Array.isArray(raw) || (raw.length !== 4 && raw.length !== 5) || !raw.every((c) => typeof c === 'number' && Number.isFinite(c))) {
    return { problem: '수 5개 [x, y, turn, scale, z]가 아니다' };
  }
  // 높이를 더하기 전의 값(수 4개)은 높이 0으로 읽는다
  const given = (raw.length === 4 ? [...raw, 0] : raw) as number[];
  const [lo, hi] = param.scale ?? SCALE_RANGE;
  const extent = param.extent ?? 0;
  const limits: readonly (readonly [number, number])[] = [
    param.space === 'sphere' ? [-90, 90] : [-extent, extent],
    param.space === 'sphere' ? [-180, 180] : [-extent, extent],
    [-TURN_LIMIT, TURN_LIMIT],
    [lo, hi],
    [-extent, extent],
  ];
  const value = TRANSFORM_AXES.map((axis, i) =>
    transformAxisEditable(param, axis) ? Math.min(limits[i][1], Math.max(limits[i][0], given[i])) : param.default[i],
  );
  if (value.some((c, i) => c !== given[i])) return { value, problem: '범위 밖이거나 바꿀 수 없는 축을 맞췄다' };
  return { value };
}

/** 각을 (-180, 180]°로 */
const wrapDegrees = (degrees: number): number => {
  const a = ((degrees % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
};

/** 자세 값을 범위에 맞춘다: 자리는 ±extent, 돌린 각은 (-180, 180]°로 감고, 크기는 축마다 범위 */
function coercePose(param: PoseParam, raw: unknown): { value?: Value; problem?: string } {
  if (!Array.isArray(raw) || raw.length !== POSE_SIZE || !raw.every((c) => typeof c === 'number' && Number.isFinite(c))) {
    return { problem: '수 9개 [x, y, z, rx, ry, rz, sx, sy, sz]가 아니다' };
  }
  const given = raw as number[];
  const [lo, hi] = param.scale;
  const value = given.map((c, i) =>
    i < 3 ? Math.min(param.extent, Math.max(-param.extent, c)) : i < 6 ? wrapDegrees(c) : Math.min(hi, Math.max(lo, c)),
  );
  if (value.some((c, i) => c !== given[i])) return { value, problem: '범위 밖의 성분을 맞췄다' };
  return { value };
}

/** 기본값의 복사본 (배열은 새 배열) */
export const defaultValue = (param: Param): Value =>
  Array.isArray(param.default) ? ([...param.default] as Value) : (param.default as Value);

/**
 * 들어온 값을 스키마에 맞춘다. 종류가 틀리면 `value`가 없고, 범위를 벗어나면 잘라서 `problem`과 함께 준다.
 */
export function coerce(param: Param, raw: unknown): { value?: Value; problem?: string } {
  switch (param.type) {
    case 'number':
    case 'int': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return { problem: '수가 아니다' };
      let value = param.type === 'int' ? Math.round(raw) : raw;
      value = Math.min(param.max, Math.max(param.min, value));
      if (value !== raw) return { value, problem: `${raw} → ${value} (범위 ${param.min}~${param.max})` };
      return { value };
    }
    case 'bool':
      return typeof raw === 'boolean' ? { value: raw } : { problem: '참거짓이 아니다' };
    case 'select':
    case 'material':
      return typeof raw === 'string' && param.options.includes(raw) ? { value: raw } : { problem: `고를 것(${param.options.join(', ')})에 없다` };
    case 'text': {
      if (typeof raw !== 'string') return { problem: '글이 아니다' };
      if (raw.length <= param.maxLength) return { value: raw };
      return { value: raw.slice(0, param.maxLength), problem: `${param.maxLength}자를 넘어 잘랐다` };
    }
    case 'transform':
      return coerceTransform(param, raw);
    case 'pose':
      return coercePose(param, raw);
    case 'list': {
      if (!Array.isArray(raw) || !raw.every((item) => typeof item === 'string')) return { problem: '글자 목록이 아니다' };
      const problem = listProblem(param, raw as string[]);
      return problem ? { problem } : { value: [...(raw as string[])] };
    }
    default: {
      const size = VECTOR_SIZE[param.type];
      if (!Array.isArray(raw) || raw.length !== size || !raw.every((c) => typeof c === 'number' && Number.isFinite(c))) {
        return { problem: `수 ${size}개가 아니다` };
      }
      const [min, max] = param.type === 'color' ? [0, Infinity] : [param.min ?? -Infinity, param.max ?? Infinity];
      const value = (raw as number[]).map((c) => Math.min(max, Math.max(min, c)));
      if (value.some((c, i) => c !== raw[i])) return { value, problem: `범위 밖의 성분을 잘랐다` };
      return { value };
    }
  }
}

/** 두 값이 같은지 (배열은 성분마다) */
export function sameValue(a: Value, b: Value): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && (a as unknown[]).every((c, i) => c === b[i]);
  return a === b;
}
