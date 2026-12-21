import { HOME_CONTENT_ID } from '../../lib/contentFrame';
import { installContentFrame } from '../../lib/contentFrame/overlay';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { createCredits } from './credits';
import { showHandheld, threeHandheldView, type HandheldHandle } from './handheldPage';
import type { FrameView } from '../../runtime/frame';

/** gpu 길의 그림 코드 (`preload`가 받는다. three 길은 받지 않는다) */
let gpuGraphics: typeof import('./handheld/graphics/gpu/homeGpuView') | null = null;

/**
 * 메인 페이지: 진입 콘텐츠 (docs/content/home.md "흐름", 결정 R5). 주소에 `?content=`가 없으면 연다.
 * 다른 콘텐츠와 같은 실행 틀에서 돌고, 다른 점은 길잡이 모듈 "링크 지도"(`lib/linkMap`)와 콘텐츠 틀(`lib/contentFrame/overlay.ts`)을 쓰는 것이다.
 *
 * - 그리기: 층 대신 게임기 장면을 실행 틀의 렌더러(`graphics.webgpu`, WebGPU를 못 쓰면 three.js가 WebGL2 백엔드로 그린다)로 직접 그린다 (`draw`). 움직인 것이 없으면 그리지 않는다.
 *   렌더러를 만들지 못해도 열고(`optional`), 그때는 액정 그림만 평면으로 보인다.
 * - `?engine=gpu`면 순수 WebGPU 길로 그린다 (`HomeGpuScene`, WebGPU 포팅 단계 6, docs/plans/webgpuPort/homePort.md): 같은 페이지 흐름(`handheldPage.ts`)이 gpu 보기(`homeGpuView.ts`)를 움직이고,
 *   실행 틀이 프레임마다 장면의 카메라·빛을 받아 그린다. 장면 속 물건을 누르는 입력은 아직 없다.
 * - 놀이 상태: 시작 화면 없이 바로 `playing`. 콘텐츠 틀이 덮으면 `paused`로 두고 그리기·영상·입력을 멈춘다. 틀이 닫히면 이어 간다.
 *   탭을 가렸다 돌아오면 실행 틀이 멈춘 것을 다시 이어 간다 (덮여 있지 않을 때).
 * - 저작권 표시(오른쪽 아래 ©, 2026-12-04 사용자 요청)를 붙인다.
 */
export const homeContent: ContentDefinition = {
  id: HOME_CONTENT_ID,
  graphics: { antialias: false, powerPreference: 'default', optional: true },
  engines: ['three', 'gpu'],
  async preload(engine: Engine) {
    if (engine === 'gpu' && !gpuGraphics) gpuGraphics = await import('./handheld/graphics/gpu/homeGpuView');
  },
  create(ctx) {
    const root = document.getElementById('home') as HTMLElement;
    document.documentElement.classList.add('is-home');
    // 떠날 때는 맡긴 반대 차례로 끊는다: 탭 감시 → 콘텐츠 틀 → 게임기 장면 → 페이지 비우기.
    ctx.own(() => {
      root.replaceChildren();
      root.hidden = true;
      document.documentElement.classList.remove('is-home');
    });
    if (ctx.engine === 'gpu') return createGpuHome(ctx, root);
    const handheld = ctx.own(showHandheld(root, threeHandheldView(ctx.graphics.webgpu)));
    root.append(...createCredits().nodes);

    watchHome(ctx, handheld);

    return {
      update: () => handheld.update(performance.now()),
      draw: () => handheld.draw(performance.now()),
    };
  },
};

/** gpu 길 메인 페이지: 페이지 흐름은 three 길과 같고, 보기는 gpu 장면이다. 실행 틀이 render 층 창구로 그리고, 콘텐츠는 프레임마다 카메라·빛을 돌려준다 */
function createGpuHome(ctx: RuntimeContext, root: HTMLElement): ContentInstance {
  const render = ctx.graphics.renderContext;
  const graphics = gpuGraphics;
  if (!graphics || !render) throw new Error('home: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
  let made: { scene: { view(): FrameView } } | null = null;
  const handheld = ctx.own(
    showHandheld(root, async (box, resources, options) => {
      await resources;
      const gpu = graphics.createGpuHandheldView(render, box, options, (passes) => ctx.graphics.setScreenPasses(passes as never));
      made = gpu;
      return gpu.view;
    }),
  );
  root.append(...createCredits().nodes);
  watchHome(ctx, handheld);
  return {
    update: () => {
      const now = performance.now();
      handheld.update(now);
      handheld.draw(now);
    },
    render: () => made?.scene.view() ?? graphics.homeIdleView(),
    debug: { view: () => made },
  };
}

/**
 * 두 길이 함께: 놀이를 시작하고, 콘텐츠 틀이 덮으면 멈췄다 닫히면 이어 간다 (콘텐츠는 페이지를 옮기지 않고 위에 띄워, 돌아오면 이 보기를 로딩 없이 다시 보여 준다).
 * 탭을 가렸다 돌아오면 덮여 있지 않을 때 이어 간다.
 */
function watchHome(ctx: RuntimeContext, handheld: HandheldHandle): void {
  let covered = false;
  ctx.session.start();
  ctx.own(
    installContentFrame({
      suspend: () => {
        covered = true;
        ctx.session.pause();
        handheld.suspend();
      },
      resume: () => {
        covered = false;
        ctx.session.resume();
        handheld.resume();
      },
    }),
  );
  const onVisibility = () => {
    if (!document.hidden && !covered) ctx.session.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);
  ctx.own(() => document.removeEventListener('visibilitychange', onVisibility));
}
