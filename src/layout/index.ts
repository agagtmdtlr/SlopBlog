/**
 * 편집기의 추상화 보기 (docs/tools/abstractView.md). 개발 서버에서만 `main.ts`가 편집기에 넣어 준다.
 *
 * 콘텐츠 화면 위에 등록부(`objects.ts`)가 만든 가벼운 단색 장면을 덮고, 편집 장면도 그것으로 바꾼다 (`defineEditScene`의 `cover`).
 * 실제 화면과 같은 튜닝 값을 쓰므로 어느 쪽에서 고쳐도 다른 쪽이 따라오고, 고른 것·실행 취소·저장 안 한 값도 그대로다.
 * 2026-12-15에 따로 있던 배치 앱(`layout.html`)을 편집기에 합쳤다 (결정 L9).
 */
import { LAYOUT_CONTENTS, type LayoutModule } from './contents';
import type { LayoutViewControls } from './graphics/layoutView';
import type { RenderContext } from '../lib/render';
import './layout.css';

type ToolButton =
  | { label: string; title: string; toggle(): boolean; pressed: boolean }
  | { label: string; title: string; press(button: HTMLButtonElement): void };

/** 작업 화면 위쪽 가운데의 단추 줄 */
function toolbar(buttons: readonly ToolButton[]): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'layout-toolbar';
  for (const spec of buttons) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = spec.label;
    button.title = spec.title;
    if ('toggle' in spec) button.setAttribute('aria-pressed', String(spec.pressed));
    button.addEventListener('click', () => {
      if ('toggle' in spec) button.setAttribute('aria-pressed', String(spec.toggle()));
      else spec.press(button);
    });
    bar.append(button);
  }
  // 누르는 것이 콘텐츠(포인터를 따라 도는 카메라, 소품 누르기)로 가지 않게 한다
  for (const type of ['pointerdown', 'pointermove', 'mousedown', 'click']) bar.addEventListener(type, (event) => event.stopPropagation());
  return bar;
}

/** 편집기가 쓰는 추상화 화면 (`editor/index.ts`의 `AbstractScreen`). `render`는 작업 화면의 창구다 */
interface Screen {
  show(): void;
  hide(): void;
  readonly render: RenderContext;
}

const CAMERA_LABEL = '지금 시점을 카메라로';

function tools(controls: LayoutViewControls): HTMLElement {
  // 자유 카메라가 아니면 넣지 않고 단추 글로 잠깐 알린다
  let notice = 0;
  const cameraFromView = (button: HTMLButtonElement) => {
    if (controls.cameraFromView()) return;
    button.textContent = '자유 카메라에서만 (오른쪽 끌기)';
    clearTimeout(notice);
    notice = window.setTimeout(() => (button.textContent = CAMERA_LABEL), 1800);
  };
  return toolbar([
    { label: '평면도', title: '위에서 내려다본다 (다시 누르면 콘텐츠 구도)', toggle: () => controls.togglePlan(), pressed: false },
    { label: '안내선', title: '삼분할 선·안전 여백·가운데 표시', toggle: () => controls.toggleGuides(), pressed: true },
    { label: CAMERA_LABEL, title: '자유 카메라로 보는 시점을 콘텐츠 카메라 값으로 넣는다 (저장 단추로 파일에 쓴다)', press: cameraFromView },
  ]);
}

async function createScreen(load: () => Promise<LayoutModule>): Promise<Screen> {
  const [module, { createLayoutView }] = await Promise.all([load(), import('./graphics/layoutView')]);
  await module.ready();
  const container = document.createElement('div');
  container.id = 'layout-view';
  document.body.append(container);
  try {
    const controls = await createLayoutView(container, module.LAYOUT_CONTENT, module.createLayoutScene());
    const bar = tools(controls);
    const set = (on: boolean) => {
      document.documentElement.classList.toggle('is-abstract', on);
      if (on) document.body.append(bar);
      else bar.remove();
      controls.setActive(on);
    };
    return { show: () => set(true), hide: () => set(false), render: controls.render };
  } catch (error) {
    container.remove();
    throw error;
  }
}

/** 이 콘텐츠의 추상화 화면을 만드는 함수. 등록부가 없는 콘텐츠면 `undefined` */
export function abstractScreenOf(contentId: string): (() => Promise<Screen>) | undefined {
  const load = LAYOUT_CONTENTS[contentId];
  return load && (() => createScreen(load));
}
