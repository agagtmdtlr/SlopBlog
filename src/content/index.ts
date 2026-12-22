import type { ContentDefinition } from '../runtime/content';

type ContentLoader = () => Promise<ContentDefinition>;

/**
 * 편집기에서 만든 씬 (docs/content/scenes.md): `scenes/<id>/scene.json` 파일마다 씬 실행기가 콘텐츠 하나를 만든다.
 * 코드 없이 파일만 더하면 등록된다. 위 콘텐츠와 id가 겹치면 안 된다 (편집기가 만들 때 막고, 테스트가 본다).
 */
const SCENE_FILES = import.meta.glob<unknown>('./scenes/*/scene.json', { import: 'default' });

/** 씬 파일 경로 → 씬 id */
export const sceneIdOf = (path: string): string => path.split('/')[2];

/** 편집기에서 만든 씬의 id */
export const SCENE_IDS: readonly string[] = Object.keys(SCENE_FILES).map(sceneIdOf);

const SCENE_LOADERS: Readonly<Record<string, ContentLoader>> = Object.fromEntries(
  Object.entries(SCENE_FILES).map(([path, load]): [string, ContentLoader] => [
    sceneIdOf(path),
    () => Promise.all([import('./scenes'), load()]).then(([{ sceneContent }, data]) => sceneContent(sceneIdOf(path), data)),
  ]),
);

/**
 * 콘텐츠 등록부: id마다 그 콘텐츠를 내려받는 함수. 연 콘텐츠의 코드만 내려받는다 (메인 페이지는 씬 코드를 받지 않는다).
 * 새 콘텐츠는 `content/<id>/index.ts`에 `ContentDefinition`을 만들고 여기에 더한다. 키는 정의의 `id`와 같다 (테스트).
 * 주소에 `?content=<id>`가 없으면 메인 페이지(`home`, 진입 콘텐츠, `content/home/`)를 연다.
 * 모르는 id는 `FALLBACK_CONTENT`로 연다.
 */
const BUILT_IN_LOADERS: Readonly<Record<string, ContentLoader>> = {
  home: () => import('./home').then((m) => m.homeContent),
  meadow: () => import('./meadow').then((m) => m.meadowContent),
  spheres: () => import('./spheres').then((m) => m.spheresContent),
  sponza: () => import('./sponza').then((m) => m.sponzaContent),
  holo: () => import('./spheres/holo').then((m) => m.holoContent),
  'box-stack': () => import('./box-stack').then((m) => m.boxStackContent),
  sausage: () => import('./sausage').then((m) => m.sausageContent),
  materials: () => import('./materials').then((m) => m.materialsContent),
  overgrown: () => import('./overgrown').then((m) => m.overgrownContent),
  planet: () => import('./planet').then((m) => m.planetContent),
  'flow-field': () => import('./flow-field').then((m) => m.flowFieldContent),
  keyboard: () => import('./keyboard').then((m) => m.keyboardContent),
};

/** 코드로 만든 콘텐츠의 id (편집기는 새 씬에 이 id를 쓰지 않는다) */
export const BUILT_IN_IDS: readonly string[] = Object.keys(BUILT_IN_LOADERS);

/** 콘텐츠 등록부 전체: 코드로 만든 콘텐츠 다음에 편집기에서 만든 씬 */
export const CONTENT_LOADERS: Readonly<Record<string, ContentLoader>> = { ...BUILT_IN_LOADERS, ...SCENE_LOADERS };

/** 등록된 콘텐츠 id */
export const CONTENT_IDS: readonly string[] = Object.keys(CONTENT_LOADERS);

/** 모르는 id를 받았을 때 여는 콘텐츠 */
export const FALLBACK_CONTENT = 'meadow';

/** `id`의 콘텐츠를 내려받는다. 없으면 `FALLBACK_CONTENT` */
export function loadContent(id: string): Promise<ContentDefinition> {
  return (Object.hasOwn(CONTENT_LOADERS, id) ? CONTENT_LOADERS[id] : CONTENT_LOADERS[FALLBACK_CONTENT])();
}
