import { ACCENT_ROUGHNESS, PROP_INFO, ROCK_SEED_MAX, hexRgb, type PropKind } from '../props';
import type { IntParam, NumberParam, PageStore, Param, PoseParam, ShaderPage, Value } from '../tuning';
import { DEFAULT_MATERIAL, MODEL_MATERIAL, isMaterialId, materialsPage, nextMaterialId, readSceneMaterials, type SceneMaterial } from './materials';

export * from './materials';

/**
 * 편집기에서 만드는 씬의 파일 (docs/content/scenes.md, 2026-12-21 사용자 결정: 씬은 데이터 파일 하나).
 * 씬 하나가 `src/content/scenes/<id>/scene.json` 하나이고, 씬 실행기(`content/scenes/`)가 그 파일을 읽어 그린다.
 * 코드 없이 파일만 생기므로 편집기가 만들고 "main에 반영"으로 올린다. 편집기·실행기·저장 경로가 함께 쓴다.
 * three.js·DOM·엔진을 가져오지 않는다 (`lib/tuning`의 타입만).
 */

/** 파일 꼴 버전. 꼴을 바꾸면 올리고 읽을 때 옮긴다 (1 → 2: 오브젝트의 색·거칠기·금속성을 재질 목록으로, `migrateV1`) */
export const SCENE_FILE_VERSION = 2;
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

/** 씬 파일 안의 묶음 하나 = 편집기 셰이더 창의 한 페이지 (값은 그 묶음에 저장) */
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
  materials: Omit<ShaderPage, 'params'> & { params: Record<string, Param> };
  objects: Omit<ShaderPage, 'params'> & { params: Record<string, PoseParam> };
  properties: Omit<ShaderPage, 'params'> & { params: Record<string, Param> };
};

/** 도형마다의 모양 값 칸: 둘레 면 수 (적으면 각진 모양) */
const sides = (fallback: number): IntParam => ({ type: 'int', default: fallback, min: 3, max: 64, label: '둘레 면 수', help: '적으면 각진 모양이 된다', apply: 'rebuild' });

/** 공용 소품 하나의 종류 칸 (`lib/props`): 밑동이 자리이고(들어 올리지 않는다), 재질은 바꿀 수 있는 한 부분(`accent`)에 입힌다 */
const prop = <P extends Record<string, NumberParam | IntParam>>(kind: PropKind, params: P) =>
  ({ label: PROP_INFO[kind].label, color: hexRgb(PROP_INFO[kind].accent), lift: 0, params, group: '공용 소품', prop: true }) as const;

/**
 * 오브젝트 종류. 기본 도형 여섯(2단계, 2026-12-21 사용자 결정: 처음 넣을 오브젝트는 기본 도형)은 한 칸 크기이고 가운데가 자리다.
 * 공용 소품 다섯(4단계, `lib/props`)은 밑동이 자리이고 작은 집이 약 1.5 높이다 (`PROP_SCALE`).
 * `params`는 종류마다의 모양 값(3단계 속성 칸, 예: 원기둥 면 수, 바위 씨앗)이고 씬 파일 오브젝트의 `shape`에 둔다.
 */
export const SCENE_SHAPES = {
  box: { label: '상자', color: [0.86, 0.62, 0.5], lift: 0.5, params: {} },
  sphere: {
    label: '구',
    color: [0.56, 0.7, 0.88],
    lift: 0.5,
    params: { detail: { type: 'int', default: 32, min: 4, max: 64, label: '둘레 면 수', help: '적으면 각진 공이 된다 (세로는 그 반)', apply: 'rebuild' } },
  },
  cylinder: {
    label: '원기둥',
    color: [0.62, 0.8, 0.6],
    lift: 0.5,
    params: {
      sides: sides(32),
      top: { type: 'number', default: 1, min: 0, max: 2, step: 0.01, label: '위 굵기', help: '아래 반지름에 대한 위 반지름의 비. 0이면 원뿔', apply: 'rebuild' },
    },
  },
  cone: { label: '원뿔', color: [0.92, 0.8, 0.5], lift: 0.5, params: { sides: sides(32) } },
  plane: { label: '판', color: [0.82, 0.8, 0.76], lift: 0.01, params: {} },
  torus: {
    label: '도넛',
    color: [0.86, 0.6, 0.72],
    lift: 0.15,
    params: {
      thickness: { type: 'number', default: 0.15, min: 0.02, max: 0.25, step: 0.01, label: '굵기', help: '관의 반지름. 바깥 지름은 그대로 1이다', apply: 'rebuild' },
      sides: sides(48),
    },
  },
  house: prop('house', {}),
  lighthouse: prop('lighthouse', {}),
  pine: prop('pine', {}),
  roundTree: prop('roundTree', {}),
  rock: prop('rock', {
    seed: { type: 'int', default: 1, min: 0, max: ROCK_SEED_MAX, label: '모양 씨앗', help: '바꾸면 다른 모양의 바위가 된다', apply: 'rebuild' },
  }),
  // 모델 파일 (6단계): 어느 리소스인지는 오브젝트의 `asset`(리소스 이름, `assets/manifest.json`의 모델)에 있다. 가장 긴 변이 한 칸이 되게 맞추고 밑동이 자리다
  model: { label: '모델 파일', color: [1, 1, 1], lift: 0, params: {}, group: '모델 파일', model: true },
} as const satisfies Record<
  string,
  { label: string; color: readonly [number, number, number]; lift: number; params: Record<string, NumberParam | IntParam>; group?: string; prop?: true; model?: true }
>;

/** 리소스 이름 꼴 (`lib/assets`의 `ASSET_ID_PATTERN`과 같다) */
const ASSET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
export const isAssetName = (asset: unknown): asset is string => typeof asset === 'string' && asset.length <= 80 && ASSET_ID.test(asset);

/** 공용 소품 한 칸의 월드 크기 (작은 집이 약 1.5, 기본 도형 한 칸이 1) */
export const PROP_SCALE = 0.5;

/** 종류의 무리 이름 ("＋ 추가" 목록) */
export const kindGroup = (kind: SceneShape): string => ('group' in SCENE_SHAPES[kind] ? (SCENE_SHAPES[kind] as { group: string }).group : '기본 도형');

/** 공용 소품 종류인지 */
export const isPropShape = (kind: SceneShape): kind is SceneShape & PropKind => 'prop' in SCENE_SHAPES[kind];

/**
 * 공용 소품 종류의 제 색 재질 (2026-12-21 사용자 결정: 소품은 종류마다 제 색 재질 한 벌을 함께 쓴다). 그 종류를 처음 더할 때 만든다.
 * 이름은 "작은 집 지붕" 같은 꼴이다
 */
export function propMaterial(kind: PropKind): SceneMaterial {
  const info = PROP_INFO[kind];
  return { id: `prop-${kindSlug(kind)}`, label: `${info.label} ${info.accentLabel.replace(/ ?색$/, '') || '색'}`, color: hexRgb(info.accent), roughness: ACCENT_ROUGHNESS[kind], metalness: 0 };
}

export type SceneShape = keyof typeof SCENE_SHAPES;
export const isSceneShape = (kind: unknown): kind is SceneShape => typeof kind === 'string' && Object.hasOwn(SCENE_SHAPES, kind);

/** 도형의 모양 값 칸 (이름 → 칸) */
export const shapeParams = (kind: SceneShape): Readonly<Record<string, NumberParam | IntParam>> => SCENE_SHAPES[kind].params;

/** 도형의 모양 값 기본값 */
export const shapeDefaults = (kind: SceneShape): Record<string, number> =>
  Object.fromEntries(Object.entries(shapeParams(kind)).map(([name, param]) => [name, param.default]));

/** 모양 값을 읽는다 (빠진 것은 기본값). 틀리면 `where`를 적어 예외 */
function readShape(kind: SceneShape, raw: unknown, where: string): Record<string, number> {
  const params = shapeParams(kind);
  if (raw === undefined) return shapeDefaults(kind);
  if (!isObject(raw)) throw new Error(`${where}: 객체여야 한다`);
  const extra = Object.keys(raw).filter((name) => !Object.hasOwn(params, name));
  if (extra.length > 0) throw new Error(`${where}: ${SCENE_SHAPES[kind].label}에 없는 값 (${extra.join(', ')})`);
  const out: Record<string, number> = {};
  for (const [name, param] of Object.entries(params)) {
    const value = raw[name] ?? param.default;
    const ok = typeof value === 'number' && value >= param.min && value <= param.max && (param.type !== 'int' || Number.isInteger(value));
    if (!ok) throw new Error(`${where}.${name}: ${param.min}~${param.max}의 ${param.type === 'int' ? '정수' : '수'}여야 한다`);
    out[name] = value;
  }
  return out;
}

/** 오브젝트 id 꼴 (영문 소문자로 시작, 소문자·숫자·하이픈, 40자 안) */
const OBJECT_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** 오브젝트 수 상한 */
export const SCENE_OBJECT_MAX = 500;

/** 자세 값 칸: 자리 ±500, 축마다 크기 0.01~100 */
export const POSE_PARAM: Omit<PoseParam, 'label' | 'default'> = { type: 'pose', extent: 500, scale: [0.01, 100] };

/** 놓인 오브젝트 하나 */
export interface SceneObject {
  /** 모델 파일의 리소스 이름 (종류가 `model`일 때만, 예: `handheld/crt-monitor`) */
  asset?: string;
  /** 씬 안에서 유일. 튜닝·편집기 키라 바꾸지 않는다 */
  id: string;
  /** 편집기 목록 이름. 없으면 종류 이름과 번호 */
  label?: string;
  kind: SceneShape;
  /** `[x, y, z, rx, ry, rz, sx, sy, sz]`: 월드 자리(가운데, 공용 소품은 밑동), 돌린 각(°, XYZ 차례), 축마다 크기 */
  pose: number[];
  /** 쓰는 재질 id (`materials`). 목록에 없으면 기본 재질로 그린다 */
  material: string;
  /** 도형마다의 모양 값 (`SCENE_SHAPES[kind].params`, 빠진 것은 기본값). 모양 값이 없는 도형이면 빈 객체 */
  shape: Record<string, number>;
}

/** 오브젝트 하나를 읽는다 (빠진 재질은 기본 재질). 틀리면 `where`를 적어 예외 */
export function readSceneObject(raw: unknown, where: string): SceneObject {
  if (!isObject(raw)) throw new Error(`${where}: 객체여야 한다`);
  const extra = Object.keys(raw).filter((key) => !['id', 'label', 'kind', 'asset', 'pose', 'material', 'shape'].includes(key));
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
  const asset = raw.asset;
  if (kind === 'model' && !isAssetName(asset)) throw new Error(`${where}.asset: 모델 파일의 리소스 이름이어야 한다`);
  if (kind !== 'model' && asset !== undefined) throw new Error(`${where}.asset: 모델 파일(kind model)에만 둔다`);
  const material = raw.material ?? (kind === 'model' ? MODEL_MATERIAL : DEFAULT_MATERIAL);
  if (!isMaterialId(material)) throw new Error(`${where}.material: 재질 id여야 한다`);
  return {
    ...(kind === 'model' ? { asset: asset as string } : {}),
    id,
    ...(label !== undefined ? { label } : {}),
    kind,
    pose: [...(pose as number[])],
    material,
    shape: readShape(kind, raw.shape, `${where}.shape`),
  };
}

/**
 * 1판 파일(오브젝트마다 색·거칠기·금속성)을 2판 꼴로 옮긴다: 기본 재질 하나에, 값이 다른 오브젝트마다 재질을 하나씩 만들고
 * (같은 값끼리는 한 재질) 오브젝트가 그 재질을 가리킨다. 보이는 모습은 그대로다
 */
export function migrateV1(data: Record<string, unknown>): Record<string, unknown> {
  const materials: SceneMaterial[] = [];
  const byLook = new Map<string, string>();
  const objects = (Array.isArray(data.objects) ? data.objects : []).map((raw: unknown, i) => {
    if (!isObject(raw)) return raw;
    const { color, roughness, metalness, ...rest } = raw;
    const kind = isSceneShape(raw.kind) ? raw.kind : 'box';
    const look = {
      color: Array.isArray(color) ? ([...color] as [number, number, number]) : ([...SCENE_SHAPES[kind].color] as [number, number, number]),
      roughness: typeof roughness === 'number' ? roughness : 0.6,
      metalness: typeof metalness === 'number' ? metalness : 0,
    };
    const key = JSON.stringify(look);
    let id = byLook.get(key);
    if (!id) {
      id = nextMaterialId([DEFAULT_MATERIAL, ...materials.map((m) => m.id)]);
      const name = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : `${SCENE_SHAPES[kind].label} ${i + 1}`;
      materials.push({ id, label: `${name} 재질`.slice(0, 40), ...look });
      byLook.set(key, id);
    }
    return { ...rest, material: id };
  });
  return { ...data, version: SCENE_FILE_VERSION, materials: [{ id: DEFAULT_MATERIAL, label: '기본 재질', color: [0.8, 0.8, 0.8], roughness: 0.6, metalness: 0 }, ...materials], objects };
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
export const objectLabel = (object: Pick<SceneObject, 'id' | 'label' | 'kind' | 'asset'>): string =>
  object.label ?? `${object.kind === 'model' && object.asset ? object.asset : SCENE_SHAPES[object.kind].label} ${/-(\d+)$/.exec(object.id)?.[1] ?? object.id}`;

/** 종류 이름의 id 꼴 (`roundTree` → `round-tree`, id는 소문자·하이픈만 받는다) */
const kindSlug = (kind: SceneShape): string => kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** 새 오브젝트: 바닥 위 `at`(없으면 가운데)에 한 칸 크기로, 기본 재질(또는 `material`)을 쓴다 */
export function newSceneObject(kind: SceneShape, id: string, at: readonly [number, number, number] = [0, 0, 0], material: string = DEFAULT_MATERIAL, asset?: string): SceneObject {
  const shape = SCENE_SHAPES[kind];
  return { ...(asset !== undefined ? { asset } : {}), id, kind, pose: [at[0], at[1] + shape.lift, at[2], 0, 0, 0, 1, 1, 1], material, shape: shapeDefaults(kind) };
}

/** 새 모델 파일 오브젝트: 모델에 든 재질을 쓴다 (2026-12-21: 모델은 그림이 든 제 재질로 시작하고 씬 재질로 바꿀 수 있다) */
export const newModelObject = (asset: string, id: string, at?: readonly [number, number, number]): SceneObject => newSceneObject('model', id, at, MODEL_MATERIAL, asset);

/** 종류에서 겹치지 않는 새 id (예: `box-3`) */
export function nextObjectId(kind: SceneShape, taken: Iterable<string>): string {
  const used = new Set(taken);
  const slug = kindSlug(kind);
  for (let n = 1; ; n++) if (!used.has(`${slug}-${n}`)) return `${slug}-${n}`;
}

/**
 * 오브젝트 id마다 종류. 자세는 `objects` 페이지, 이름·색·모양 값은 `properties` 페이지(튜닝 칸)에 두고, 종류만 여기 둔다 (칸이 없는 값).
 * 뺀 오브젝트도 지우지 않고 둔다: 저장 전에 저장된 값(뺀 오브젝트가 있는 파일)을 다시 만들 때 쓴다.
 */
export class SceneObjectBook {
  private readonly kinds = new Map<string, SceneShape>();
  private readonly assets = new Map<string, string>();

  constructor(objects: readonly Pick<SceneObject, 'id' | 'kind' | 'asset'>[] = []) {
    for (const object of objects) this.put(object);
  }

  put({ id, kind, asset }: Pick<SceneObject, 'id' | 'kind' | 'asset'>): void {
    this.kinds.set(id, kind);
    if (asset !== undefined) this.assets.set(id, asset);
  }

  kind(id: string): SceneShape | undefined {
    return this.kinds.get(id);
  }

  /** 모델 파일의 리소스 이름 (모델이 아니면 없다) */
  asset(id: string): string | undefined {
    return this.assets.get(id);
  }

  /** 그 id의 새 오브젝트 (종류·리소스 이름, 처음 자세·속성) */
  fresh(id: string): SceneObject | undefined {
    const kind = this.kinds.get(id);
    if (!kind) return undefined;
    const asset = this.assets.get(id);
    return kind === 'model' && asset ? newModelObject(asset, id) : newSceneObject(kind, id);
  }

  /** 아는 id 전부 (뺀 것도) */
  ids(): string[] {
    return [...this.kinds.keys()];
  }
}

/** 속성 칸의 키 (`<오브젝트 id>:<속성>`). 속성은 이름·재질과 도형의 모양 값이다 */
export const propertyKey = (id: string, name: string): string => `${id}:${name}`;

/** 속성 칸 키를 나눈다. 꼴이 아니면 `null` */
export function splitPropertyKey(key: string): { id: string; name: string } | null {
  const at = key.lastIndexOf(':');
  return at > 0 ? { id: key.slice(0, at), name: key.slice(at + 1) } : null;
}

/** 모든 도형에 있는 속성 (모양 값 앞) */
const BASE_PROPERTIES = ['label', 'material'] as const;

/**
 * 오브젝트 하나의 속성 칸 (docs/content/scenes.md "속성"): 이름, 쓰는 재질(재질 id, 편집기는 고르기로 보인다), 도형의 모양 값.
 * 색·거칠기·금속성은 재질에 있다 ("재질"). 기본값은 그 오브젝트의 지금 값이다 (편집기의 ⌂ 처음 값이 더한 때나 연 때로 돌아간다)
 */
export function propertyParams(object: SceneObject): Record<string, Param> {
  const params: Record<string, Param> = {
    [propertyKey(object.id, 'label')]: { type: 'text', default: object.label ?? '', maxLength: SCENE_TITLE_MAX, label: '이름', help: '편집기 목록에 보일 이름. 비우면 종류 이름과 번호' },
    [propertyKey(object.id, 'material')]: {
      type: 'text',
      default: object.material,
      maxLength: 40,
      label: '재질',
      help: isPropShape(object.kind) ? `${PROP_INFO[object.kind as PropKind].accentLabel}에 입힌다` : object.kind === 'model' ? '모델의 모든 면에 입힌다 (모델에 든 재질이면 그림을 그대로 쓴다)' : '이 메쉬가 쓰는 재질',
    },
  };
  for (const [name, param] of Object.entries(shapeParams(object.kind))) params[propertyKey(object.id, name)] = { ...param, default: object.shape[name] };
  return params;
}

/** 속성 칸의 값 (키 → 값) */
export function propertyValues(object: SceneObject): Record<string, Value> {
  return Object.fromEntries(
    Object.keys(propertyParams(object)).map((key) => {
      const { name } = splitPropertyKey(key)!;
      return [key, propertyOf(object, name)];
    }),
  );
}

function propertyOf(object: SceneObject, name: string): Value {
  if (name === 'label') return object.label ?? '';
  if (name === 'material') return object.material;
  return object.shape[name];
}

/** 오브젝트에 속성 하나를 넣은 것 (모르는 속성이나 꼴이 틀린 값은 그대로 둔다). 이름은 앞뒤 빈칸을 빼고, 비면 지운다 */
export function withProperty(object: SceneObject, name: string, value: unknown): SceneObject {
  if (name === 'label') {
    if (typeof value !== 'string') return object;
    const { label: _label, ...rest } = object;
    const text = value.trim();
    return text ? { ...rest, label: text } : rest;
  }
  if (name === 'material') return isMaterialId(value) ? { ...object, material: value } : object;
  if (typeof value !== 'number') return object;
  if (!Object.hasOwn(shapeParams(object.kind), name)) return object;
  return { ...object, shape: { ...object.shape, [name]: value } };
}

/** 속성 칸 값으로 오브젝트를 고친다 (그 오브젝트의 키만 본다) */
export function withProperties(object: SceneObject, values: Readonly<Record<string, unknown>>): SceneObject {
  let out = object;
  for (const name of [...BASE_PROPERTIES, ...Object.keys(shapeParams(object.kind))]) {
    const key = propertyKey(object.id, name);
    if (Object.hasOwn(values, key)) out = withProperty(out, name, values[key]);
  }
  return out;
}

/** 파일에 쓸 꼴: 모양 값이 없는 도형은 `shape`를 뺀다 */
const fileObject = ({ shape, ...rest }: SceneObject): SceneObject | Omit<SceneObject, 'shape'> => (Object.keys(shape).length > 0 ? { ...rest, shape: { ...shape } } : rest);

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
  /** 재질 (기본 재질이 늘 있다) */
  materials: SceneMaterial[];
  /** 놓인 오브젝트 (목록 차례) */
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
export function readSceneFile(raw: unknown): SceneFile {
  if (!isObject(raw)) throw new Error('씬 파일: 객체여야 한다');
  if (raw.version !== 1 && raw.version !== SCENE_FILE_VERSION) throw new Error(`씬 파일 version: 1이나 ${SCENE_FILE_VERSION}이어야 한다`);
  const data = raw.version === 1 ? migrateV1(raw) : raw;
  const title = data.title;
  if (typeof title !== 'string' || title.trim() === '' || title.length > SCENE_TITLE_MAX) throw new Error(`씬 파일 title: 1~${SCENE_TITLE_MAX}자 글이어야 한다`);
  const materials = readSceneMaterials(data.materials);
  // 목록에 없는 재질을 가리키면 (손으로 고치거나 합치다 빠진 것) 기본 재질로 읽는다
  const known = new Set(materials.map((m) => m.id));
  const objects = readSceneObjects(data.objects ?? []).map((o) =>
    known.has(o.material) || (o.kind === 'model' && o.material === MODEL_MATERIAL) ? o : { ...o, material: DEFAULT_MATERIAL },
  );
  const [px, py, pz] = readSection('camera', data.camera).position;
  const [tx, ty, tz] = readSection('camera', data.camera).target;
  if (px === tx && py === ty && pz === tz) throw new Error('씬 파일 camera: position과 target이 같은 점이다');
  return {
    version: SCENE_FILE_VERSION,
    title,
    camera: readSection('camera', data.camera),
    light: readSection('light', data.light),
    ground: readSection('ground', data.ground),
    materials,
    objects,
  };
}

/** 새 씬의 처음 파일: 바닥·해·하늘색·카메라를 갖춘 빈 씬 */
export function newSceneFile(title: string): SceneFile {
  return readSceneFile({ version: SCENE_FILE_VERSION, title: title.trim(), objects: [] });
}

/**
 * 편집기 셰이더 창에 올릴 페이지 (카메라·하늘과 빛·바닥). 값은 `tuning.json`이 아니라 씬 파일의 그 묶음에 저장되고,
 * 저장한 페이지는 제 파일에 둔다 (`store`, 배치 파일과 같다. 편집기의 저장 단추로 쓴다). 다른 묶음과 키는 그대로 둔다.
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
  // 오브젝트: id마다 자세 값 하나. 차례는 목록 차례(더한 것은 뒤에)이고, 앞 내용에 같은 id가 있으면 그 속성을 둔 채 자세만 바꾼다.
  // 새 id는 `book`의 종류로 기본 속성을 넣는다 (뒤따르는 속성 페이지가 제 값을 얹는다)
  const listOf = (data: Record<string, unknown>): SceneObject[] => (Array.isArray(data.objects) ? (data.objects as SceneObject[]) : []);
  const objects = {
    label: '오브젝트',
    kind: 'objects',
    store: {
      file,
      saved: Object.fromEntries(scene.objects.map((o) => [o.id, [...o.pose]])),
      write: (values, base) => {
        const data = (isObject(base) ? base : scene) as Record<string, unknown>;
        const before = new Map(listOf(data).map((o) => [o.id, o]));
        const list = Object.keys(values).map((id): SceneObject => {
          const pose = [...(values[id] as number[])];
          const old = before.get(id);
          const fresh = book.fresh(id);
          if (!fresh) throw new Error(`모르는 오브젝트 ${id}`);
          return old && old.kind === fresh.kind ? { ...readSceneObject(old, `오브젝트 ${id}`), pose } : { ...fresh, pose };
        });
        const out = { ...data, objects: list.map(fileObject) };
        readSceneFile(out);
        return out;
      },
    } satisfies PageStore,
    params: Object.fromEntries(scene.objects.map((o) => [o.id, poseParam(o)])),
  } as ScenePages['objects'];
  // 속성: 오브젝트마다 이름·재질·모양 값 칸 (`<id>:<속성>`). 오브젝트 페이지 뒤에 써서 놓인 오브젝트에 값을 얹는다
  const properties = {
    label: '오브젝트 속성',
    kind: 'objects',
    store: {
      file,
      saved: Object.fromEntries(scene.objects.flatMap((o) => Object.entries(propertyValues(o)))),
      write: (values, base) => {
        const data = (isObject(base) ? base : scene) as Record<string, unknown>;
        const out = { ...data, objects: listOf(data).map((o) => fileObject(withProperties(readSceneObject(o, `오브젝트 ${o.id}`), values))) };
        readSceneFile(out);
        return out;
      },
    } satisfies PageStore,
    params: Object.fromEntries(scene.objects.flatMap((o) => Object.entries(propertyParams(o)))),
  } as ScenePages['properties'];
  // 재질: 재질마다 이름·색·거칠기·금속성 칸. 오브젝트 페이지 앞에 쓴다
  const materials = materialsPage(scene.materials, file, scene, readSceneFile) as ScenePages['materials'];
  return { camera: page('camera'), light: page('light'), ground: page('ground'), materials, objects, properties };
}

/** 씬의 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md) */
export const SCENE_LOOK = [
  { ref: 'light.sunDirection', group: '빛', label: '해 쪽 방향' },
  { ref: 'light.sunIntensity', group: '빛', label: '햇빛 세기' },
  { ref: 'light.background', group: '색', label: '배경 색' },
  { ref: 'ground.color', group: '색', label: '바닥 색' },
] as const;
