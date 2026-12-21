import type { PageStore, Param, ShaderPage } from '../tuning';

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

/** 씬 튜닝 페이지 (묶음마다 하나, 칸의 꼴이 값의 타입이 된다) */
export type ScenePages = { [S in SceneSectionId]: Omit<ShaderPage, 'params'> & { params: (typeof SECTIONS)[S]['params'] } };

/** 씬 파일 내용 */
export interface SceneFile {
  version: typeof SCENE_FILE_VERSION;
  /** 편집기 씬 메뉴와 시작 화면에 보일 이름 */
  title: string;
  camera: SceneCamera;
  light: SceneLight;
  ground: SceneGround;
  /** 놓인 오브젝트 (2단계에서 채운다). 지금은 배열인지만 보고 그대로 둔다 */
  objects: unknown[];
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
  const objects = data.objects ?? [];
  if (!Array.isArray(objects)) throw new Error('씬 파일 objects: 배열이어야 한다');
  const [px, py, pz] = readSection('camera', data.camera).position;
  const [tx, ty, tz] = readSection('camera', data.camera).target;
  if (px === tx && py === ty && pz === tz) throw new Error('씬 파일 camera: position과 target이 같은 점이다');
  return {
    version: SCENE_FILE_VERSION,
    title,
    camera: readSection('camera', data.camera),
    light: readSection('light', data.light),
    ground: readSection('ground', data.ground),
    objects: [...objects],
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
export function scenePages(scene: SceneFile, file: string): ScenePages {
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
  return { camera: page('camera'), light: page('light'), ground: page('ground') };
}

/** 씬의 핵심 룩 (배포 사이트 룩 패널, docs/tools/lookPanel.md) */
export const SCENE_LOOK = [
  { ref: 'light.sunDirection', group: '빛', label: '해 쪽 방향' },
  { ref: 'light.sunIntensity', group: '빛', label: '햇빛 세기' },
  { ref: 'light.background', group: '색', label: '배경 색' },
  { ref: 'ground.color', group: '색', label: '바닥 색' },
] as const;
