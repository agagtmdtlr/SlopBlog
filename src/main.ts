import { showBootCover } from './content/home/bootCover';
import { startHomeResources } from './content/home/homeResources';
import { HOME_CONTENT_ID, contentIdOf, isInContentFrame, modernizeContentUrl, routeHomeLinksToParent } from './lib/contentFrame';
import { loadTrace, showFrameCounter } from './lib/profiler';
import './style.css';

/** 메인 페이지 첫 화면에 필요한 모듈을 미리 받는다 (실패해도 나중에 다시 받는다) */
const prefetchHome = (): Promise<unknown> =>
  Promise.all([
    import('./runtime/render/renderer').then((renderer) => renderer.preloadWebGPU()),
    loadTrace.time('prefetch:chain', () => import('./lib/shading/post/node/chain')),
    loadTrace.time('prefetch:handheldView', () => import('./content/home/handheld/graphics/handheldView')),
    loadTrace.time('prefetch:pbr', () => import('./content/home/handheld/graphics/pbr').then((pbr) => pbr.usePbrBackend())),
  ]).catch(() => undefined);

/** 편집기를 붙인다. 배포 빌드에서는 이 갈래가 빠져 편집기 코드가 번들에 들지 않는다. */
const installEditor = (contentId: string): void => {
  if (import.meta.env.DEV)
    void Promise.all([import('./editor'), import('./layout'), import('./editor/state'), import('./content'), import('./content/home/contents.json'), import('./content/sceneTitles')]).then(
      ([editor, layout, { sceneChoices }, { CONTENT_IDS }, { default: list }, { SCENE_TITLES }]) =>
        editor.installEditor(contentId, { abstract: layout.abstractScreenOf(contentId), scenes: sceneChoices(CONTENT_IDS, list.contents, SCENE_TITLES) }),
    );
};

/**
 * 주소의 `?content=<id>` 콘텐츠를 실행 틀(`runtime/`)에 올린다. 없으면 진입 콘텐츠인 메인 페이지(`home`, `src/content/home/`)를 연다.
 * 등록부(`content/index.ts`)는 연 콘텐츠의 코드만 내려받는다 (메인 페이지는 씬 코드를 받지 않는다).
 * 메인 페이지는 실행 틀과 three.js를 받는 동안에도 첫 화면이 바로 보이게 노을 표지 로딩 화면을 먼저 띄운다 (`content/home/bootCover.ts`).
 * 옛 주소는 받아서 주소창을 새 주소로 바꾼다 (docs/engine/architecture.md 결정 R2): `?scene=<id>`는 `?content=<id>`로,
 * 걷은 미니 게임의 `?game=`은 지운다 (메인 페이지가 열린다).
 * 개발 서버에서는 콘텐츠(메인 페이지 포함, 게임기 보기의 후처리 값, 2026-12-02 사용자 결정)에
 * 셰이더 편집기(`editor/`, 위쪽 설정 버튼 ⚙, `&edit`, ` 키)를 붙이고 값은 `tuning.json`에 저장한다.
 * 메인 페이지에서 연 콘텐츠는 메인 페이지 위의 콘텐츠 틀(iframe, `lib/contentFrame/overlay.ts`)에서 이 함수가 다시 돈다.
 * 틀 안에서는 "메인으로" 링크가 페이지를 옮기지 않고 부모에게 알려, 메모리에 남은 메인 페이지로 바로 돌아간다.
 * 배포 사이트에는 편집기를 붙이지 않는다 (2026-12-04 사용자 결정: 편집 환경은 개발 서버 전용). 편집기 패널은 처음 열 때 내려받는다.
 * 대신 배포 사이트에는 룩 값만 바꿔 보는 룩 패널(`lib/lookPanel`, 디버그 패널의 `look` 단추)을 붙인다 (2026-12-21 사용자 요청).
 */
async function main(): Promise<void> {
  // 메인 페이지·씬 모두 왼쪽 위에 지금 프레임 수를 띄운다 (2026-12-06 사용자 요청, 배포 사이트에도).
  showFrameCounter();
  if (isInContentFrame()) routeHomeLinksToParent();
  const modern = modernizeContentUrl(window.location.href);
  if (modern) history.replaceState(history.state, '', modern);
  const contentId = contentIdOf(window.location.search) ?? HOME_CONTENT_ID;
  const isHome = contentId === HOME_CONTENT_ID;
  if (isHome) {
    document.documentElement.classList.add('is-home');
    showBootCover(document.getElementById('home') as HTMLElement);
  }
  // 메인 페이지는 이어서 필요한 것(렌더러, 게임기 보기, 재질·셰이더)을 처음부터 함께 내려받는다. 차례로 기다리면 왕복이 쌓여 첫 화면이 늦다.
  if (isHome) {
    startHomeResources();
    void prefetchHome();
  }
  // three 길의 렌더러 모듈(three.js)을 실행 틀과 함께 받기 시작한다. 실행 틀은 길을 고른 뒤에 받으므로 차례로 기다리지 않게 한다.
  // 메인 페이지 밖의 콘텐츠는 단계 8a부터 기본이 순수 WebGPU 길(docs/plans/webgpuPort.md)이라 `?engine=three`일 때만 받는다.
  // WebGPU가 없어 three 길로 가는 브라우저는 실행 틀이 길을 고른 뒤에 받는다
  if (!isHome && new URLSearchParams(window.location.search).get('engine') === 'three') void import('./runtime/render/renderer').catch(() => undefined);
  const [{ loadContent }, { App }] = await loadTrace.time('boot:modules', () => Promise.all([import('./content'), import('./runtime/app')]));
  // 배포 사이트: 룩 패널(lib/lookPanel)을 콘텐츠와 함께 받고, 이 브라우저에 기억한 룩 값을 콘텐츠가 값을 읽기 전에 넣는다.
  // 개발 서버는 편집기가 값을 다룬다
  const lookModule = import.meta.env.DEV ? null : import('./lib/lookPanel').catch(() => null);
  const definition = await loadTrace.time('boot:loadContent', () => loadContent(contentId));
  const look = await lookModule;
  look?.restoreLook(definition.id);
  // 메인 페이지는 게임기 무대 안에 제 캔버스를 둔다 (`handheld-canvas`). 씬은 페이지 전체를 덮는 `#game`에 그린다.
  const canvas = isHome ? document.createElement('canvas') : (document.getElementById('game') as HTMLCanvasElement);
  const app = await loadTrace.time('boot:App.create', () => App.create(canvas, definition));
  if (!app) return;
  app.start();
  loadTrace.mark('app:start');
  installEditor(definition.id);
  look?.installLookPanel(definition.id);
}

void main();

// 개발 서버에서만: 로컬 시험 자리의 리소스를 쓰는 중이면 화면 구석에 알린다 (lib/assets/devBadge.ts).
if (import.meta.env.DEV) void import('./lib/assets/devBadge').then((badge) => badge.showLocalAssetBadge());
