import type { RenderContext, ScreenPass } from '../../../../../lib/render';
import type { HandheldView, HandheldViewOptions } from '../handheldView';
import { HomeGpuScene } from './homeGpuScene';

export { homeIdleView } from './homeGpuScene';
import { connectHomePost } from './homePost';
import { connectHomeInput } from './homeInput';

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
 * 실행 틀의 캔버스(메인 페이지는 제 캔버스를 쓴다)를 4:3 틀(`box`)에 넣고, 장면 속 물건 누르기·끌기는 `homeInput.ts`가 그 캔버스에서 받는다.
 */
export function createGpuHandheldView(render: RenderContext, box: HTMLElement, options: HandheldViewOptions, setPasses: (passes: ScreenPass[]) => void): GpuHomeView {
  const scene = new HomeGpuScene(render, options.title, undefined, { lcdCanvas: options.lcdCanvas, titleCanvas: options.titleCanvas });
  // 메인 페이지 캔버스는 문서에 붙어 있지 않다 (three 길 `handheldView.ts`처럼 틀에 넣어야 크기를 재고 보인다)
  const canvas = render.gpu.canvas;
  canvas.classList.add('handheld-canvas');
  box.append(canvas);
  const input = connectHomeInput(scene, canvas, box, options, () => render.viewProjection());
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
      input.hint.setMusic(on);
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
      input.setPaused(value);
    },
    // 파이프라인은 그리면서 준비된다 (준비 전에는 그 그리기를 건너뛴다)
    warmUp: () => Promise.resolve(),
    revealRest: () => Promise.resolve(),
    draw(now) {
      if (paused) return;
      input.frame(scene.update(now / 1000));
      post.tick();
    },
    dispose() {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
      stopFollow();
      input.dispose();
      canvas.remove();
      post.dispose();
      scene.dispose();
    },
  };
  return { view, scene };
}
