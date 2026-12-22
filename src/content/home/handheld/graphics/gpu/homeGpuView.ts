import type { RenderContext, ScreenPass } from '../../../../../lib/render';
import type { HandheldView, HandheldViewOptions } from '../handheldView';
import { HomeGpuScene } from './homeGpuScene';

export { homeIdleView } from './homeGpuScene';
import { connectHomePost } from './homePost';
import { connectHomeInput } from './homeInput';
import { defineEditScene, RENDER_MODES, type RenderMode } from '../../../../../lib/editable';
import type { GpuRenderModes } from '../../../../../lib/editable/gpu/renderModes';
import { Matrix4, Ray } from '../../../../../lib/math';
import { deskEditing } from '../../look/deskEditing';
import type { MainCamera } from '../../cameraLayout';
import { HOME_LIGHT_PAGES, TUNED } from '../../tuning';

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
  const editing = connectHomeEditing(render, scene, canvas, (on) => post.setEnabled(on));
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
      editing.tick();
      post.tick();
    },
    dispose() {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
      stopFollow();
      input.dispose();
      editing.dispose();
      canvas.remove();
      post.dispose();
      scene.dispose();
    },
  };
  return { view, scene };
}

/**
 * 편집기 창구 (docs/plans/webgpuPort/homePort.md H7c): three 길 `handheldView.ts`의 `defineEditScene`과 같은 편집 대상·놓이는 곳·자유 카메라를
 * gpu 장면에 잇는다. 고르기는 픽셀 그림 대신 광선이 닿는 소품을 가까운 것부터 준다. 배치 값이 바뀌면 소품을 다시 놓는다.
 * 렌더 모드(개발 서버에서만, 단계 7)는 `lib/editable/gpu/renderModes.ts`를 처음 켤 때 내려받고, 실제 화면이 아니면 후처리를 끈다(`setPost`).
 * 돌려준 `tick`을 프레임마다 부른다 (광원 보기의 광원 표시를 따라 놓는다).
 */
function connectHomeEditing(render: RenderContext, scene: HomeGpuScene, canvas: HTMLCanvasElement, setPost: (on: boolean) => void): { tick(): void; dispose(): void } {
  const editing = deskEditing(scene.nodes);
  const stopFollow = editing.follow();
  const inverse = new Matrix4();
  const ray = new Ray();
  const main = () => TUNED.camera as unknown as MainCamera;
  let mode: RenderMode = 'lit';
  let modes: GpuRenderModes | null = null;
  let disposed = false;
  const setRenderMode = (next: RenderMode) => {
    mode = next;
    setPost(next === 'lit');
    if (modes) modes.set(next, scene.debugLights());
    else if (import.meta.env.DEV && next !== 'lit') {
      // 배포 빌드에서는 렌더 모드를 밝히지 않아 그리는 모듈이 번들에 들지 않는다
      void import('../../../../../lib/editable/gpu/renderModes').then(({ GpuRenderModes }) => {
        if (disposed) return;
        modes ??= new GpuRenderModes(render);
        modes.set(mode, scene.debugLights());
      });
    }
  };
  const stop = defineEditScene({
    content: 'home',
    canvas: () => (canvas.isConnected ? canvas : null),
    viewProjection: () => render.viewProjection(),
    pick: (x, y, limit) => {
      const vp = render.viewProjection();
      return vp ? editing.pick(ray.setFromCamera(x, y, inverse.fromArray(vp).invert()), limit) : [];
    },
    objects: () => editing.editables,
    camera: {
      current: () => {
        // 지금 구도의 자리와 보는 방향 (손떨림 없이)
        const { position, target } = main();
        return { position: [...position], forward: [target[0] - position[0], target[1] - position[1], target[2] - position[2]] };
      },
      override: (pose) => {
        scene.editorPose = pose;
      },
      fovY: () => (main().fovY * Math.PI) / 180,
      // 책상 장면은 판째 눕혀 있다: 책상 면 법선을 위로 삼아야 둘러볼 때 책상이 기울어 보이지 않는다
      up: () => scene.deskUp,
    },
    renderModes: import.meta.env.DEV ? { supported: RENDER_MODES, lightPages: HOME_LIGHT_PAGES, set: setRenderMode } : undefined,
  });
  return {
    tick: () => {
      if (mode === 'lighting') modes?.update(scene.debugLights());
    },
    dispose: () => {
      disposed = true;
      modes?.dispose();
      stop();
      stopFollow();
    },
  };
}
