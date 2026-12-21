import type { RenderContext, ScreenPass } from '../../../../../lib/render';
import type { HandheldView, HandheldViewOptions } from '../handheldView';
import { HomeGpuScene } from './homeGpuScene';

export { homeIdleView } from './homeGpuScene';
import { connectHomePost } from './homePost';

/** gpu 길 메인 페이지 보기와 그 장면 (실행 틀이 프레임마다 `scene.view()`로 그린다) */
export interface GpuHomeView {
  readonly view: HandheldView;
  readonly scene: HomeGpuScene;
}

/** 키보드 등으로 누른 버튼을 눌린 모양으로 두는 시간 (ms, three 길 `handheldView.ts`의 `flash`와 같다) */
const FLASH_MS = 140;

/**
 * 메인 페이지(`handheldPage.ts`)가 쓰는 보기의 gpu 짝 (three 길 `handheldView.ts`의 `HandheldView`): 같은 페이지 흐름(콘텐츠 고르기·액정·미리 보기·음악·로딩 막)이
 * 이 보기로 gpu 장면을 움직인다. 그리기는 실행 틀이 하므로 `draw`는 장면을 한 프레임 나아가게만 하고, `setPaused`면 멈춰 둔다.
 * 장면 속 물건을 누르고 끄는 입력(고르기)은 아직 없다 (키보드·액정 넘기기는 페이지가 받는다).
 */
export function createGpuHandheldView(render: RenderContext, box: HTMLElement, options: HandheldViewOptions, setPasses: (passes: ScreenPass[]) => void): GpuHomeView {
  const scene = new HomeGpuScene(render, options.title, undefined, { lcdCanvas: options.lcdCanvas, titleCanvas: options.titleCanvas });
  const post = connectHomePost(render, scene.postSource(), options.title, setPasses);
  const stopFollow = scene.followPointer(box);
  const timers = new Set<number>();
  const hero = () => scene.screens.get('monitor');
  let paused = false;
  const view: HandheldView = {
    lcdChanged: () => scene.lcd.needsUpdate(),
    showOnMonitor: (source) => hero()?.show(source),
    monitorFrameChanged: () => hero()?.frameChanged(),
    setMusic(on) {
      for (const { instance } of scene.nodes.objects) instance.music?.setOn(on);
    },
    flash(control) {
      // 모니터 플레이 버튼은 게임기 단추가 아니다
      if (control === 'play') return;
      scene.handheld.hold(control, true);
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        scene.handheld.hold(control, false);
      }, FLASH_MS);
      timers.add(timer);
    },
    setPaused(value) {
      paused = value;
    },
    // 파이프라인은 그리면서 준비된다 (준비 전에는 그 그리기를 건너뛴다)
    warmUp: () => Promise.resolve(),
    revealRest: () => Promise.resolve(),
    draw(now) {
      if (paused) return;
      scene.update(now / 1000);
      post.tick();
    },
    dispose() {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
      stopFollow();
      post.dispose();
      scene.dispose();
    },
  };
  return { view, scene };
}
