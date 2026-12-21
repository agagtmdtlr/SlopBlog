import type { ContentDefinition } from '../runtime/content';

type ContentLoader = () => Promise<ContentDefinition>;

/**
 * 콘텐츠 등록부: id마다 그 콘텐츠를 내려받는 함수. 연 콘텐츠의 코드만 내려받는다 (메인 페이지는 씬 코드를 받지 않는다).
 * 새 콘텐츠는 `content/<id>/index.ts`에 `ContentDefinition`을 만들고 여기에 더한다. 키는 정의의 `id`와 같다 (테스트).
 * 주소에 `?content=<id>`가 없으면 메인 페이지(`home`, 진입 콘텐츠, `content/home/`)를 연다.
 * 모르는 id는 `FALLBACK_CONTENT`로 연다.
 */
export const CONTENT_LOADERS: Readonly<Record<string, ContentLoader>> = {
  home: () => import('./home').then((m) => m.homeContent),
  meadow: () => import('./meadow').then((m) => m.meadowContent),
  spheres: () => import('./spheres').then((m) => m.spheresContent),
  sponza: () => import('./sponza').then((m) => m.sponzaContent),
  holo: () => import('./spheres/holo').then((m) => m.holoContent),
  train: () => import('./train').then((m) => m.trainContent),
  'giant-hand': () => import('./giant-hand').then((m) => m.giantHandContent),
  'box-stack': () => import('./box-stack').then((m) => m.boxStackContent),
  sausage: () => import('./sausage').then((m) => m.sausageContent),
  materials: () => import('./materials').then((m) => m.materialsContent),
  overgrown: () => import('./overgrown').then((m) => m.overgrownContent),
  planet: () => import('./planet').then((m) => m.planetContent),
};

/** 등록된 콘텐츠 id */
export const CONTENT_IDS: readonly string[] = Object.keys(CONTENT_LOADERS);

/** 모르는 id를 받았을 때 여는 콘텐츠 */
export const FALLBACK_CONTENT = 'meadow';

/** `id`의 콘텐츠를 내려받는다. 없으면 `FALLBACK_CONTENT` */
export function loadContent(id: string): Promise<ContentDefinition> {
  return (Object.hasOwn(CONTENT_LOADERS, id) ? CONTENT_LOADERS[id] : CONTENT_LOADERS[FALLBACK_CONTENT])();
}
