import type { PageStore, Param, PoseParam, ShaderPage } from '../tuning';

/**
 * 편집기에서 만드는 씬의 파일 (docs/content/scenes.md, 2026-12-21 사용자 결정: 씬은 데이터 파일 하나).
 * 씬 하나가 `src/content/scenes/<id>/scene.json` 하나이고, 씬 실행기(`content/scenes/`)가 그 파일을 읽어 그린다.
 * 코드 없이 파일만 생기므로 편집기가 만들고 "main에 반영"으로 올린다. 편집기·실행기·저장 경로가 함께 쓴다.
 * three.js·DOM·엔진을 가져오지 않는다 (`lib/tuning`의 타입만).
 */

/** 파일 꼴 버전. 꼴을 바꾸면 올리고 읽을 때 옮긴다 */
export const SCENE_FILE_VERSION = 1;
/** 씬 파일이 놓이는 폴더 (저장소 기준) */
export const SCENES_FOLDER = 'src/content/scenes';
/** 씬 id: 주소 `?content=<id>`에 그대로 쓰는 꼴 (콘텐츠 등록부와 같다). 길이 2~32 */
export const SCENE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const SCENE_ID_MAX = 32;
/** 제목 길이 */
export const SCENE_TITLE_MAX = 40;

/** 씬 id 꼴인지 */
export const isSceneId = (id: unknown): id is string => typeof id === 'string' && id.length >= 2 && id.length <= SCENE_ID_MAX && SCENE_ID.test(id);
/** 씬 파일의 저장소 기준 경로 */
export const sceneFilePath = (id: string): string => `${SCENES_FOLDER}/${id}/scene.json`;

/** 씬 파일 안의 묶음 하나 = 편집기 셰이더 탭의 한 페이지 (값은 그 묶음에 저장) */
const SECTIONS = {
  camera: {
    label: '카메라',
    params: {
      fovY: { type: 'number', default: 45, min: 10, max: 90, step: 0.5, label: '세로 시야각 (°)' },
      position: { type: 'vec3', default: [6, 4.5, 8], min: -200, max: 200, step: 0.01, label: '카메라 자리', help: '처음 보이는 자리 (월드 x·y·z). 끌어 돌려 보고 바퀴로 다가간다' },
      target: { type: 'vec3', default: [0, 0.5, 0], min: -200, max: 200, step: 0.01, label: '겨누는 곳', help: '카메라가 보고 그 둘레로 도는 점' },
    },
  },
  light: {
    label: '하늘과 빛',
    params: {
      background: { type: 'color', default: [0.74, 0.84, 0.92], space: 'srgb', label: '배경 색' },
      sunDirection: { type: 'vec3', default: [0.5, 0.8, 0.35], min: -1, max: 1, step: 0.01, label: '해 쪽 방향', help: '땅에서 해를 보는 방향. 길이는 상관없다' },
      sunColor: { type: 'color', default: [1, 0.96, 0.9], space: 'srgb', label: '햇빛 색' },
      sunIntensity: { type: 'number', default: 2.4, min: 0, max: 10, step: 0.05, label: '햇빛 세기' },
      sky: { type: 'color', default: [0.6, 0.72, 0.86], space: 'srgb', label: '둘레 빛 (위)', help: '하늘에서 오는 고른 빛' },
      ground: { type: 'color', default: [0.42, 0.38, 0.33], space: 'srgb', label: '둘레 빛 (아래)', help: '땅에서 되비치는 고른 빛' },
      ambient: { type: 'number', default: 0.8, min: 0, max: 4, step: 0.05, label: '둘레 빛 세기' },
    },
  },
  ground: {
    label: '바닥',
    params: {
      visible: { type: 'bool', default: true, label: '바닥 보이기' },
      size: { type: 'number', default: 20, min: 1, max: 500, step: 0.5, label: '한 변 길이' },
      color: { type: 'color', default: [0.8, 0.76, 0.68], space: 'srgb', label: '색' },
      roughness: { type: 'number', default: 0.9, min: 0, max: 1, step: 0.01, label: '거칠기' },
    },
  },
} as const satisfies Record<string, { label: string; params: Record<string, Param> }>;

export type SceneSectionId = keyof typeof SECTIONS;
export const SCENE_SECTIONS = Object.keys(SECTIONS) as SceneSectionId[];

type Vec3 = [number, number, number];
type ValueOf<P> = P extends { type: 'bool' } ? boolean : P extends { type: 'number' } ? number : Vec3;
type SectionValues<S extends SceneSectionId> = { -readonly [K in keyof (typeof SECTIONS)[S]['params']]: ValueOf<(typeof SECTIONS)[S]['params'][K]> };

export type SceneCamera = SectionValues<'camera'>;
export type SceneLight = SectionValues<'light'>;
export type SceneGround = SectionValues<'ground'>;

/** 씬 튜닝 페이지 (묶음마다 하나, 칸의 꼴이 값의 타입이 된다)와 오브젝트 페이지(오브젝트 id마다 자세 값 하나) */
export type ScenePages = { [S in SceneSectionId]: Omit<ShaderPage, 'params'> & { params: (typeof SECTIONS)[S]['params'] } } & {
  objects: Omit<ShaderPage, 'params'> & { params: Record<string, PoseParam> };
};

/** 기본 도형 (2단계, 2026-12-21 사용자 결정: 처음 넣을 오브젝트는 기본 도형). 한 칸 크기이고 가운데가 자리다 */
export const SCENE_SHAPES = {
  box: { label: '상자', color: [0.86, 0.62, 0.5], lift: 0.5 },
  sphere: { label: '구', color: [0.56, 0.7, 0.88], lift: 0.5 },
  cylinder: { label: '원기둥', color: [0.62, 0.8, 0.6], lift: 0.5 },
  cone: { label: '원뿔', color: [0.92, 0.8, 0.5], lift: 0.5 },
  plane: { label: '판', color: [0.82, 0.8, 0.76], lift: 0.01 },
  torus: { label: '도넛', color: [0.86, 0.6, 0.72], lift: 0.15 },
} as const satisfies Record<string, { label: string; color: readonly [number, number, number]; lift: number }>;

export type SceneShape = keyof typeof SCENE_SHAPES;
export const isSceneShape = (kind: unknown): kind is SceneShape => typeof kind === 'string' && Object.hasOwn(SCENE_SHAPES, kind);

/** 오브젝트 id 꼴 (영문 소문자로 시작, 소문자·숫자·하이픈, 40자 안) */
const OBJECT_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** 오브젝트 수 상한 */
export const SCENE_OBJECT_MAX = 500;

/** 자세 값 칸: 자리 ±500, 축마다 크기 0.01~100 */
export const POSE_PARAM: Omit<PoseParam, 'label' | 'default'> = { type: 'pose', extent: 500, scale: [0.01, 100] };

/** 놓인 오브젝트 하나 */
export interface SceneObject {
  /** 씬 안에서 유일. 튜닝·편집기 키라 바꾸지 않는다 */
  id: string;
  /** 편집기 목록 이름. 없으면 종류 이름과 번호 */
  label?: string;
  kind: SceneShape;
  /** `[x, y, z, rx, ry, rz, sx, sy, sz]`: 월드 자리(가운데), 돌린 각(°, XYZ 차례), 축마다 크기 */
  pose: number[];
  /** 바탕색 (sRGB 0~1) */
  color: [number, number, number];
  roughness: number;
  metalness: number;
}

/** 오브젝트 하나를 읽는다 (빠진 색·거칠기·금속성은 종류의 기본값). 틀리면 `where`를 적어 예외 */
export function readSceneObject(raw: unknown, where: string): SceneObject {
  if (!isObject(raw)) throw new Error(`${where}: 객체여야 한다`);
  const extra = Object.keys(raw).filter((key) => !['id', 'label', 'kind', 'pose', 'color', 'roughness', 'metalness'].includes(key));
  if (extra.length > 0) throw new Error(`${where}: 모르는 값 (${extra.join(', ')})`);
  const { id, label, kind } = raw;
  if (typeof id !== 'string' || id.length > 40 || !OBJECT_ID.test(id)) throw new Error(`${where}.id: 영문 소문자로 시작하는 40자 안의 이름이어야 한다`);
  if (label !== undefined && (typeof label !== 'string' || label.trim() === '' || label.length > SCENE_TITLE_MAX)) throw new Error(`${where}.label: 1~${SCENE_TITLE_MAX}자 글이어야 한다`);
  if (!isSceneShape(kind)) throw new Error(`${where}.kind: ${Object.keys(SCENE_SHAPES).join(', ')} 중 하나여야 한다`);
  const pose = raw.pose;
  const [lo, hi] = POSE_PARAM.scale;
  const poseOk =
    Array.isArray(pose) &&
    pose.length === 9 &&
    pose.every((n, i) => typeof n === 'number' && Number.isFinite(n) && (i < 3 ? Math.abs(n) <= POSE_PARAM.extent : i < 6 ? n > -180 - 1e-9 && n <= 180 : n >= lo && n <= hi));
  if (!poseOk) throw new Error(`${where}.pose: 수 9개 [x, y, z, rx, ry, rz, sx, sy, sz] (자리 ±${POSE_PARAM.extent}, 각 -180~180°, 크기 ${lo}~${hi})여야 한다`);
  const shape = SCENE_SHAPES[kind];
  const color = raw.color ?? [...shape.color];
  if (!Array.isArray(color) || color.length !== 3 || !color.every((c) => typeof c === 'number' && c >= 0 && c <= 1)) throw new Error(`${where}.color: 0~1의 수 3개여야 한다`);
  const unit = (key: 'roughness' | 'metalness', fallback: number): number => {
    const value = raw[key] ?? fallback;
    if (typeof value !== 'number' || !(value >= 0 && value <= 1)) throw new Error(`${where}.${key}: 0~1의 수여야 한다`);
    return value;
  };
  return {
    id,
    ...(label !== undefined ? { label } : {}),
    kind,
    pose: [...(pose as number[])],
    color: [...color] as [number, number, number],
    roughness: unit('roughness', 0.6),
    metalness: unit('metalness', 0),
  };
}

/** 오브젝트 목록을 읽는다 (id가 겹치면 예외) */
function readSceneObjects(raw: unknown): SceneObject[] {
  if (!Array.isArray(raw)) throw new Error('씬 파일 objects: 배열이어야 한다');
  if (raw.length > SCENE_OBJECT_MAX) throw new Error(`씬 파일 objects: ${SCENE_OBJECT_MAX}개까지다`);
  const objects = raw.map((item, i) => readSceneObject(item, `씬 파일 objects[${i}]`));
  const seen = new Set<string>();
  for (const { id } of objects) {
    if (seen.has(id)) throw new Error(`씬 파일 objects: id ${id}가 겹친다`);
    seen.add(id);
  }
  return objects;
}

/** 오브젝트의 편집기 이름 */
export const objectLabel = (object: Pick<SceneObject, 'id' | 'label' | 'kind'>): string => object.label ?? `${SCENE_SHAPES[object.kind].label} ${object.id.replace(/^[a-z]+-?/, '') || object.id}`;

/** 새 오브젝트: 종류의 기본 색, 바닥 위 `at`(없으면 가운데)에 한 칸 크기로 */
export function newSceneObject(kind: SceneShape, id: string, at: readonly [number, number, number] = [0, 0, 0]): SceneObject {
  const shape = SCENE_SHAPES[kind];
  return { id, kind, pose: [at[0], at[1] + shape.lift, at[2], 0, 0, 0, 1, 1, 1], color: [...shape.color], roughness: 0.6, metalness: 0 };
}

/** 종류에서 겹치지 않는 새 id (예: `box-3`) */
export function nextObjectId(kind: SceneShape, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = 1; ; n++) if (!used.has(`${kind}-${n}`)) return `${kind}-${n}`;
}

/**
 * 오브젝트의 자세 말고 나머지(종류·이름·색 등). 오브젝트 페이지가 씬 파일을 쓸 때 자세와 합친다.
 * 뺀 오브젝트도 지우지 않고 둔다: 저장 전에 저장된 값(뺀 오브젝트가 있는 파일)을 다시 만들 때 쓴다.
 */
export class SceneObjectBook {
  private readonly items = new Map<string, Omit<SceneObject, 'pose'>>();

  constructor(objects: readonly SceneObject[] = []) {
    for (const object of objects) this.put(object);
  }

  put({ pose: _pose, ...rest }: SceneObject): void {
    this.items.set(rest.id, { ...rest, color: [...rest.color] as [number, number, number] });
  }

  get(id: string): Omit<SceneObject, 'pose'> | undefined {
    return this.items.get(id);
  }

  /** 아는 id 전부 (뺀 것도) */
  ids(): string[] {
    return [...this.items.keys()];
  }

  /** 자세와 합친 오브젝트 */
  object(id: string, pose: readonly number[]): SceneObject {
    const meta = this.items.get(id);
    if (!meta) throw new Error(`모르는 오브젝트 ${id}`);
    const { label, ...rest } = meta;
    return { id, ...(label !== undefined ? { label } : {}), kind: rest.kind, pose: [...pose], color: [...rest.color] as [number, number, number], roughness: rest.roughness, metalness: rest.metalness };
  }
}

/** 오브젝트 하나의 자세 칸 */
export const poseParam = (object: Pick<SceneObject, 'id' | 'label' | 'kind' | 'pose'>): PoseParam => ({ ...POSE_PARAM, default: [...object.pose], label: objectLabel(object) });

/** 씬 파일 내용 */
export interface SceneFile {
  version: typeof SCENE_FILE_VERSION;
  /** 편집기 씬 메뉴와 시작 화면에 보일 이름 */
  title: string;
  camera: SceneCamera;
  light: SceneLight;
  ground: SceneGround;
  /** 놓인 오브젝트 (2단계에서 채운다). 지금은 배열인지만 보고 그대로 둔다 */
  objects: SceneObject[];
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 값 하나가 그 칸의 꼴과 범위에 맞는지. 틀리면 까닭 */
function checkValue(param: Param, value: unknown): string | null {
  if (param.type === 'bool') return typeof value === 'boolean' ? null : '참·거짓이어야 한다';
  if (param.type === 'number') {
    const { min = -Infinity, max = Infinity } = param;
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? null : `${min}~${max}의 수여야 한다`;
  }
  if (param.type === 'vec3' || param.type === 'color') {
    const [min, max] = param.type === 'color' ? [0, 1] : [param.min ?? -Infinity, param.max ?? Infinity];
    const ok = Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max);
    return ok ? null : `${min}~${max}의 수 3개여야 한다`;
  }
  return '받지 않는 칸';
}

/** 묶음 하나를 읽는다. 빠진 값은 기본값, 모르는 값이나 틀린 값은 어느 값인지 적어 예외 */
function readSection<S extends SceneSectionId>(id: S, raw: unknown): SectionValues<S> {
  if (raw !== undefined && !isObject(raw)) throw new Error(`씬 파일 ${id}: 객체여야 한다`);
  const params = SECTIONS[id].params as Record<string, Param>;
  const given = raw ?? {};
  const extra = Object.keys(given).filter((key) => !(key in params));
  if (extra.length > 0) throw new Error(`씬 파일 ${id}: 모르는 값 (${extra.join(', ')})`);
  const out: Record<string, unknown> = {};
  for (const [key, param] of Object.entries(params)) {
    const value = given[key] ?? copyDefault(param);
    const problem = checkValue(param, value);
    if (problem) throw new Error(`씬 파일 ${id}.${key}: ${problem}`);
    out[key] = Array.isArray(value) ? [...value] : value;
  }
  return out as SectionValues<S>;
}

const copyDefault = (param: Param): unknown => (Array.isArray(param.default) ? [...param.default] : param.default);

/** 씬 파일을 검사해 읽는다. 잘못되면 어느 값인지 적어 예외 */
export function readSceneFile(data: unknown): SceneFile {
  if (!isObject(data)) throw new Error('씬 파일: 객체여야 한다');
  if (data.version !== SCENE_FILE_VERSION) throw new Error(`씬 파일 version: ${SCENE_FILE_VERSION}이어야 한다`);
  const title = data.title;
  if (typeof title !== 'string' || title.trim() === '' || title.length > SCENE_TITLE_MAX) throw new Error(`씬 파일 title: 1~${SCENE_TITLE_MAX}자 글이어야 한다`);
  const objects = readSceneObjects(data.objects ?? []);
  const [px, py, pz] = readSection('camera', data.camera).position;
  const [tx, ty, tz] = readSection('camera', data.camera).target;
  if (px === tx && py === ty && pz === tz) throw new Error('씬 파일 camera: position과 target이 같은 점이다');
  return {
    version: SCENE_FILE_VERSION,
    title,
    camera: readSection('camera', data.camera),
    light: readSection('light', data.light),
    ground: readSection('ground', data.ground),
    objects,
  };
}

/** 새 씬의 처음 파일: 바닥·해·하늘색·카메라를 갖춘 빈 씬 */
export function newSceneFile(title: string): SceneFile {
  return readSceneFile({ version: SCENE_FILE_VERSION, title: title.trim(), objects: [] });
}

/**
 * 편집기 셰이더 탭에 올릴 페이지 (카메라·하늘과 빛·바닥). 값은 `tuning.json`이 아니라 씬 파일의 그 묶음에 저장되고,
 * 저장한 페이지는 바뀌면 저절로 저장된다 (`store`, 배치 파일과 같다). 다른 묶음과 키는 그대로 둔다.
 */
export function scenePages(scene: SceneFile, file: string, book: SceneObjectBook = new SceneObjectBook(scene.objects)): ScenePages {
  const page = <S extends SceneSectionId>(id: S): ScenePages[S] => {
    const store: PageStore = {
      file,
      saved: { ...scene[id] },
      write: (values, base) => {
        const data = (isObject(base) ? base : scene) as Record<string, unknown>;
        const out = { ...data, [id]: Object.fromEntries(Object.keys(SECTIONS[id].params).map((key) => [key, values[key]])) };
        readSceneFile(out);
        return out;
      },
    };
    return { label: SECTIONS[id].label, store, params: SECTIONS[id].params } as unknown as ScenePages[S];
  };
  // 오브젝트: id마다 자세 값 하나. 차례는 목록 차례(더한 것은 뒤에)이고, 나머지(종류·색)는 `book`에서 합친다
  const objects = {
    label: '오브젝트',
    kind: 'objects',
    store: {
      file,
      saved: Object.fromEntries(scene.objects.map((o) => [o.id, [...o.pose]])),
      write: (values, base) => {
        const data = (isObject(base) ? base : scene) as Record<string, unknown>;
        const out = { ...data, objects: Object.keys(values).map((id) => book.object(id, values[id] as number[])) };
        readSceneFile(out);
        return out;
      },
    } satisfies PageStore,
    params: Object.fromEntries(scene.objects.map((o) => [o.id, poseParam(o)])),
  } as ScenePages['objects'];
  return { camera: page('camera'), light: page('light'), ground: page('ground'), objects };
}

/** 씬의 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md) */
export const SCENE_LOOK = [
  { ref: 'light.sunDirection', group: '빛', label: '해 쪽 방향' },
  { ref: 'light.sunIntensity', group: '빛', label: '햇빛 세기' },
  { ref: 'light.background', group: '색', label: '배경 색' },
  { ref: 'ground.color', group: '색', label: '바닥 색' },
] as const;
