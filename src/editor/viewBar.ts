import { RENDER_MODE_LABELS, RENDER_MODES, type RenderMode } from '../lib/editable';
import type { EditorView } from './panel';
import type { SceneTool } from './state';

const TOOLS: readonly [SceneTool, string, string][] = [
  ['objects', '고르기', '씬 화면에서 오브젝트를 고르고 옮긴다'],
  ['sculpt', '지형', '붓으로 땅 높낮이를 고친다'],
  ['play', '조작', '마우스와 키를 콘텐츠로 보내 직접 조작한다'],
];

const VIEWS: readonly [EditorView, string, string][] = [
  ['graphics', '그래픽스', '빛·재질·후처리가 들어간 실제 화면을 보며 고친다'],
  ['abstract', '추상화', '단색과 외곽선으로 그린 화면을 보며 고친다 (평면도·안내선·비율 띠·카메라 개체)'],
];

const RENDER_HELP: Readonly<Record<RenderMode, string>> = {
  lit: '빛·재질·후처리가 모두 들어간 실제 화면',
  lighting: '광원 보기: 재질 색을 버린 회색으로 받은 빛·그림자만 보인다. 광원 자리를 표시하고, 셰이더 넘기기는 광원 페이지만 돈다',
  wireframe: '삼각형 선만 그린다 (후처리 없이)',
  normals: '면 법선(월드)을 색으로: x 빨강, y 초록, z 파랑 (후처리 없이)',
};

const GRID_HELP = '원점을 지나는 평면의 안내선. 빨강은 X축, 파랑은 Z축이고 칸은 확대에 따라 0.1·1·10처럼 열 배씩 바뀐다';

/**
 * 씬 화면 위쪽 가운데의 보기 막대 (docs/tools/editor/panel.md "보기 막대"): 씬 화면의 마우스가 할 일, 그래픽스·추상화 전환, 렌더 모드, 원점 그리드.
 * 패널을 접어도 남는다. 편집 중에는 설정 단추(⚙)도 여기 끝에 붙는다 (`index.ts`).
 */
export class ViewBar {
  readonly root = document.createElement('nav');
  private readonly tools = document.createElement('div');
  private readonly views = document.createElement('div');
  private readonly renders = document.createElement('div');
  private readonly guides = document.createElement('div');
  private readonly gridButton: HTMLButtonElement;
  private readonly toolButtons = new Map<SceneTool, HTMLButtonElement>();
  private readonly viewButtons = new Map<EditorView, HTMLButtonElement>();
  private readonly renderButtons = new Map<RenderMode, HTMLButtonElement>();

  /** `onView`가 없으면(추상화 보기가 없는 콘텐츠) 그래픽스·추상화 전환을 숨긴다 */
  constructor(onTool: (tool: SceneTool) => void, onView: ((view: EditorView) => void) | null, onRender: (mode: RenderMode) => void, onGrid: () => void) {
    this.root.className = 'te-viewbar';
    this.root.setAttribute('aria-label', '보기');
    this.tools.className = 'te-seg';
    this.tools.hidden = true;
    this.views.className = 'te-seg';
    this.renders.className = 'te-seg';
    for (const [tool, text, help] of TOOLS) this.toolButtons.set(tool, segment(this.tools, text, help, () => onTool(tool)));
    for (const [view, text, help] of VIEWS) this.viewButtons.set(view, segment(this.views, text, help, () => onView?.(view)));
    for (const mode of RENDER_MODES) this.renderButtons.set(mode, segment(this.renders, RENDER_MODE_LABELS[mode], RENDER_HELP[mode], () => onRender(mode)));
    this.views.hidden = !onView;
    this.renders.hidden = true;
    this.guides.className = 'te-seg';
    this.guides.hidden = true;
    this.gridButton = segment(this.guides, '그리드', GRID_HELP, onGrid);
    this.root.append(this.tools, this.views, this.renders, this.guides);
  }

  /** 지금 도구와 고를 수 있는 도구. 조작뿐이면(편집 장면이 없는 콘텐츠) 숨긴다 */
  setTool(tool: SceneTool, supported: readonly SceneTool[]): void {
    this.tools.hidden = supported.length < 2;
    for (const [name, item] of this.toolButtons) {
      press(item, name === tool);
      item.hidden = !supported.includes(name);
    }
  }

  /** 지금 그리는 방식. 여는 중(`busy`)이면 단추를 막는다 */
  setView(view: EditorView, busy: boolean): void {
    for (const [name, item] of this.viewButtons) {
      press(item, name === view);
      item.disabled = busy;
    }
  }

  /** 원점 그리드가 켜졌는지. 그릴 수 없는 화면이면 `null` (단추를 숨긴다) */
  setGrid(on: boolean | null): void {
    this.guides.hidden = on === null;
    press(this.gridButton, on === true);
  }

  /** 지금 렌더 모드와 고를 수 있는 모드. 고를 것이 없으면 숨긴다 */
  setRender(mode: RenderMode, supported: readonly RenderMode[]): void {
    this.renders.hidden = supported.length === 0;
    for (const [name, item] of this.renderButtons) {
      press(item, name === mode);
      item.hidden = !supported.includes(name);
    }
  }
}

function segment(parent: HTMLElement, text: string, help: string, onClick: () => void): HTMLButtonElement {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'te-seg-item';
  item.textContent = text;
  item.title = help;
  item.addEventListener('click', onClick);
  parent.append(item);
  return item;
}

function press(item: HTMLButtonElement, on: boolean): void {
  item.classList.toggle('te-on', on);
  item.setAttribute('aria-pressed', String(on));
}
