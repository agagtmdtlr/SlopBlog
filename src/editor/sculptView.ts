import {
  SCULPT_TOOLS,
  SCULPT_TOOL_LABELS,
  clientToNdc,
  projectPoint,
  type EditScene,
  type EditSculpt,
  type SculptBrush,
  type SculptEdit,
  type SculptHit,
  type SculptTool,
} from '../lib/editable';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const SAVE_URL = '/__tuning/save';
/** 실행 취소로 기억하는 획 수 */
const UNDO_LIMIT = 60;
/** 한 프레임에 붓을 대는 가장 긴 시간 (초). 탭을 오래 비웠다 돌아와도 한 번에 크게 밀지 않는다 */
const MAX_PAINT_SECONDS = 0.05;
/** `[` `]`가 반지름에 곱하는 몫 */
const RADIUS_STEP = 1.15;

/** 붓마다 원 색 */
const TOOL_COLORS: Readonly<Record<SculptTool, string>> = { raise: '#ffd166', lower: '#7cc6ff', flatten: '#b8f28c', smooth: '#f3a6ff', roughen: '#ff9f6e' };

/** 붓 종류 단축키 (Digit1~5) */
const TOOL_KEYS: Readonly<Record<string, SculptTool>> = Object.fromEntries(SCULPT_TOOLS.map((tool, i) => [`Digit${i + 1}`, tool]));

/** Shift를 누른 동안 반대로 미는 붓 (울퉁불퉁은 반대로 고르게) */
const OPPOSITE: Partial<Record<SculptTool, SculptTool>> = { raise: 'lower', lower: 'raise', roughen: 'smooth' };

/** 무작위 지형 씨앗의 범위 (정수) */
const SEED_MAX = 999_999;

/**
 * 편집기의 지형 도구 (docs/tools/editor/sculpt.md): 콘텐츠가 밝힌 땅(`EditScene.sculpt`)을 붓으로 올리고 내리고 고르게 한다.
 * 탭이 켜진 동안 콘텐츠 캔버스 위에 투명한 겹 캔버스를 덮어 누르기를 받는다 (콘텐츠로 가지 않는다).
 * 왼쪽 끌기는 칠하기, 오른쪽 끌기는 콘텐츠 카메라 돌리기, 바퀴는 다가가기다. 획마다 실행 취소 한 단계이고,
 * 지형 파일은 패널의 저장 단추(Ctrl+S)를 누를 때 쓴다. 자동 저장은 없다 (2026-12-21 사용자 요청, docs/tools/editor/decisions.md D16).
 */
export class SculptView {
  readonly root = el('section', 'te-sculpt');
  private readonly overlay = el('canvas', 'te-overlay');
  private readonly title = el('p', 'te-object-title');
  private readonly toolButtons = new Map<SculptTool, HTMLButtonElement>();
  private readonly sliders: { radius: HTMLInputElement; strength: HTMLInputElement; hardness: HTMLInputElement };
  private readonly values: { radius: HTMLElement; strength: HTMLElement; hardness: HTMLElement };
  private readonly saveNote = el('p', 'te-save-note');
  private readonly retry: HTMLButtonElement;
  private readonly seedRow = el('div', 'te-sculpt-row te-sculpt-seed');
  private readonly seed = el('input');
  private scene: EditScene | null = null;
  private sculpt: EditSculpt | null = null;
  private tool: SculptTool = 'raise';
  private radius = 0.2;
  private strength = 0.5;
  private hardness = 0.25;
  private active = false;
  private frame = 0;
  private lastFrame = 0;
  /** 겹 캔버스 위 마우스 자리 (client px). 밖이면 `null` */
  private pointer: { x: number; y: number } | null = null;
  private shift = false;
  private painting: { pointerId: number; started: boolean } | null = null;
  private orbiting: { pointerId: number; x: number; y: number } | null = null;
  private hover: SculptHit | null = null;
  private readonly done: SculptEdit[] = [];
  private readonly undone: SculptEdit[] = [];
  /** 고쳤지만 파일에 쓰지 않은 땅 (추상화 보기처럼 편집 장면이 잠깐 바뀌어도 잊지 않는다) */
  private unsaved: EditSculpt | null = null;
  private saving: Promise<boolean> | null = null;

  constructor(
    private readonly setStatus: (text: string, error?: boolean) => void,
    /** 지형 파일을 저장했다 (반영 줄을 새로 읽는다) */
    private readonly onSaved: () => void = () => {},
  ) {
    const tools = el('nav', 'te-modes te-sculpt-tools');
    SCULPT_TOOLS.forEach((tool, i) => {
      const item = el('button', 'te-mode', SCULPT_TOOL_LABELS[tool]);
      item.type = 'button';
      item.title = `${SCULPT_TOOL_LABELS[tool]} (${i + 1})`;
      item.addEventListener('click', () => this.setTool(tool));
      this.toolButtons.set(tool, item);
      tools.append(item);
    });
    const slider = (label: string, help: string, min: number, max: number, step: number, onInput: (value: number) => void) => {
      const row = el('label', 'te-sculpt-row');
      row.title = help;
      const input = el('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      const value = el('span', 'te-sculpt-value');
      input.addEventListener('input', () => onInput(Number(input.value)));
      row.append(el('span', 'te-sculpt-label', label), input, value);
      return { row, input, value };
    };
    const radius = slider('반경', '붓 반지름 (월드 단위). [ ]로 줄이고 늘린다', 0.01, 1, 0.005, (v) => this.setRadius(v));
    const strength = slider('세기', '1초에 미는 양', 0.02, 1, 0.01, (v) => this.setStrength(v));
    const hardness = slider('단단함', '0이면 가장자리로 부드럽게 줄고, 1에 가까울수록 가장자리까지 세다', 0, 0.95, 0.01, (v) => this.setHardness(v));
    this.sliders = { radius: radius.input, strength: strength.input, hardness: hardness.input };
    this.values = { radius: radius.value, strength: strength.value, hardness: hardness.value };
    this.retry = el('button', 'te-action', '다시 저장');
    this.retry.type = 'button';
    this.retry.hidden = true;
    this.retry.addEventListener('click', () => void this.save());
    this.seed.type = 'number';
    this.seed.min = '0';
    this.seed.max = String(SEED_MAX);
    this.seed.step = '1';
    this.seed.value = String(randomSeed());
    this.seed.title = '같은 씨앗은 같은 지형을 만든다';
    const dice = el('button', 'te-action', '🎲');
    dice.type = 'button';
    dice.title = '씨앗을 새로 뽑아 만든다';
    dice.addEventListener('click', () => {
      this.seed.value = String(randomSeed());
      this.generate();
    });
    const make = el('button', 'te-action', '무작위 지형');
    make.type = 'button';
    make.title = '이 씨앗으로 땅 전체를 새로 만든다 (Ctrl+Z로 한 번에 되돌린다)';
    make.addEventListener('click', () => this.generate());
    this.seedRow.append(el('span', 'te-sculpt-label', '씨앗'), this.seed, dice, make);
    const saveRow = el('div', 'te-actions');
    saveRow.append(this.saveNote, this.retry);
    this.root.append(
      this.title,
      tools,
      radius.row,
      strength.row,
      hardness.row,
      this.seedRow,
      el('p', 'te-chain-help', '왼쪽 끌기로 칠한다. Shift를 누르면 올리기·내리기가 반대로, 울퉁불퉁은 고르게. 오른쪽 끌기는 돌려 보기, 바퀴는 다가가기. 1~5 붓, [ ] 반경, Ctrl+Z 한 획 되돌리기.'),
      saveRow,
    );
    this.renderBrush();

    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.addEventListener('pointerdown', (event) => {
      this.shift = event.shiftKey;
      this.pointer = { x: event.clientX, y: event.clientY };
      if (event.button === 2 || event.button === 1) {
        this.orbiting = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        this.capture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (event.button !== 0 || !event.isPrimary || !this.sculpt) return;
      this.painting = { pointerId: event.pointerId, started: false };
      this.capture(event.pointerId);
      event.preventDefault();
    });
    this.overlay.addEventListener('pointermove', (event) => {
      this.shift = event.shiftKey;
      this.pointer = { x: event.clientX, y: event.clientY };
      const orbit = this.orbiting;
      if (orbit?.pointerId === event.pointerId) {
        this.sculpt?.orbit?.(event.clientX - orbit.x, event.clientY - orbit.y);
        orbit.x = event.clientX;
        orbit.y = event.clientY;
      }
    });
    const release = (event: PointerEvent) => {
      if (this.orbiting?.pointerId === event.pointerId) this.orbiting = null;
      if (this.painting?.pointerId === event.pointerId) this.finishStroke();
      if (this.overlay.hasPointerCapture(event.pointerId)) this.overlay.releasePointerCapture(event.pointerId);
    };
    this.overlay.addEventListener('pointerup', release);
    this.overlay.addEventListener('pointercancel', release);
    this.overlay.addEventListener('pointerleave', () => {
      if (!this.painting) this.pointer = null;
    });
    this.overlay.addEventListener(
      'wheel',
      (event) => {
        if (!this.sculpt?.zoom) return;
        event.preventDefault();
        this.sculpt.zoom(event.deltaY * (event.deltaMode === 1 ? 33 : 1));
      },
      { passive: false },
    );
    // 오른쪽 버튼은 돌려 보기다 (메뉴·자동 스크롤을 띄우지 않는다)
    this.overlay.addEventListener('contextmenu', (event) => event.preventDefault());
    this.overlay.addEventListener('mousedown', (event) => event.button === 1 && event.preventDefault());
    // 겹 캔버스의 입력은 콘텐츠·창으로 가지 않는다
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mousemove', 'click', 'wheel', 'contextmenu']) {
      this.overlay.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  /** 지금 붓 */
  get brush(): SculptBrush {
    const tool = this.shift ? (OPPOSITE[this.tool] ?? this.tool) : this.tool;
    return { tool, radius: this.radius, strength: this.strength, hardness: this.hardness };
  }

  /** 콘텐츠의 편집 장면을 붙인다. 땅이 바뀌면 실행 취소 기록을 비운다 */
  attach(scene: EditScene | null): void {
    const sculpt = scene?.sculpt ?? null;
    this.scene = scene;
    if (sculpt === this.sculpt) return;
    if (this.painting) this.finishStroke();
    this.sculpt = sculpt;
    this.done.length = 0;
    this.undone.length = 0;
    this.title.textContent = sculpt?.label ?? '';
    this.seedRow.hidden = !sculpt?.generate;
    if (sculpt) {
      const { min, max, initial } = sculpt.radius;
      this.sliders.radius.min = String(min);
      this.sliders.radius.max = String(max);
      this.sliders.radius.step = String((max - min) / 200);
      this.radius = initial;
    }
    this.renderBrush();
  }

  /** 탭을 켜고 끈다. 켜면 겹 캔버스를 덮고 그리기 고리를 돈다 */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      document.body.append(this.overlay);
      this.lastFrame = performance.now();
      const loop = (now = performance.now()) => {
        this.step(Math.min(MAX_PAINT_SECONDS, (now - this.lastFrame) / 1000));
        this.lastFrame = now;
        this.frame = requestAnimationFrame(loop);
      };
      loop();
    } else {
      if (this.painting) this.finishStroke();
      cancelAnimationFrame(this.frame);
      this.overlay.remove();
      this.pointer = null;
      this.orbiting = null;
    }
  }

  setTool(tool: SculptTool): void {
    this.tool = tool;
    this.renderBrush();
  }

  /** 씨앗 칸의 수로 땅 전체를 새로 만든다. 한 번의 실행 취소로 되돌린다 */
  generate(): void {
    const sculpt = this.sculpt;
    if (!sculpt?.generate) return;
    if (this.painting) this.finishStroke();
    const seed = Math.min(SEED_MAX, Math.max(0, Math.round(Number(this.seed.value) || 0)));
    this.seed.value = String(seed);
    this.record(sculpt.generate(seed));
    this.changed(`무작위 지형: 씨앗 ${seed}`);
  }

  /** 지형 도구의 키 (1~5 붓, [ ] 반경, Shift 반대). 받았으면 `true` */
  key(event: KeyboardEvent, down: boolean): boolean {
    if (!this.active || !this.sculpt) return false;
    if (event.key === 'Shift') {
      this.shift = down;
      return false;
    }
    if (!down || event.ctrlKey || event.metaKey || event.altKey) return false;
    const tool = TOOL_KEYS[event.code];
    if (tool) {
      this.setTool(tool);
      return true;
    }
    if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
      this.setRadius(this.radius * (event.code === 'BracketRight' ? RADIUS_STEP : 1 / RADIUS_STEP));
      return true;
    }
    return false;
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** 한 획 되돌리기. 되돌릴 것이 없으면 `false` */
  undo(): boolean {
    const edit = this.done.pop();
    if (!edit) return false;
    edit.undo();
    this.undone.push(edit);
    this.changed('실행 취소: 지형 한 획');
    return true;
  }

  redo(): boolean {
    const edit = this.undone.pop();
    if (!edit) return false;
    edit.redo();
    this.done.push(edit);
    this.changed('다시 하기: 지형 한 획');
    return true;
  }

  /** 고쳤지만 파일에 쓰지 않은 땅이 있는지 */
  get hasUnsaved(): boolean {
    return this.unsaved !== null;
  }

  dispose(): void {
    this.setActive(false);
    this.root.remove();
  }

  private capture(pointerId: number): void {
    try {
      this.overlay.setPointerCapture(pointerId);
    } catch {
      // 잡지 못해도 겹 캔버스 안에서는 끌린다
    }
  }

  private setRadius(value: number): void {
    const range = this.sculpt?.radius;
    this.radius = range ? Math.min(range.max, Math.max(range.min, value)) : value;
    this.renderBrush();
  }

  private setStrength(value: number): void {
    this.strength = value;
    this.renderBrush();
  }

  private setHardness(value: number): void {
    this.hardness = value;
    this.renderBrush();
  }

  private renderBrush(): void {
    for (const [tool, item] of this.toolButtons) {
      item.classList.toggle('te-on', tool === this.tool);
      item.setAttribute('aria-pressed', String(tool === this.tool));
      item.disabled = !this.sculpt;
    }
    this.sliders.radius.value = String(this.radius);
    this.sliders.strength.value = String(this.strength);
    this.sliders.hardness.value = String(this.hardness);
    this.values.radius.textContent = this.radius.toFixed(3);
    this.values.strength.textContent = this.strength.toFixed(2);
    this.values.hardness.textContent = this.hardness.toFixed(2);
  }

  /** 마우스 자리에서 닿는 땅 */
  private hitAtPointer(): SculptHit | null {
    const canvas = this.scene?.canvas();
    if (!canvas || !this.pointer || !this.sculpt) return null;
    const ndc = clientToNdc(canvas.getBoundingClientRect(), this.pointer.x, this.pointer.y);
    return ndc ? this.sculpt.hit(ndc[0], ndc[1]) : null;
  }

  /** 프레임마다: 누른 동안 붓을 대고, 붓 원을 그린다 */
  private step(seconds: number): void {
    const sculpt = this.sculpt;
    this.hover = sculpt ? this.hitAtPointer() : null;
    const painting = this.painting;
    if (sculpt && painting && this.hover) {
      if (!painting.started) {
        sculpt.begin(this.hover, this.brush);
        painting.started = true;
      } else sculpt.paint(this.hover, this.brush, seconds);
    }
    this.draw();
  }

  private finishStroke(): void {
    const painting = this.painting;
    this.painting = null;
    if (!painting?.started || !this.sculpt) return;
    const edit = this.sculpt.end();
    if (!edit) return;
    this.record(edit);
    this.changed(null);
  }

  private record(edit: SculptEdit): void {
    this.done.push(edit);
    if (this.done.length > UNDO_LIMIT) this.done.shift();
    this.undone.length = 0;
  }

  /** 땅이 바뀌었다: 저장 단추로 쓸 때까지 저장 안 함으로 둔다 */
  private changed(status: string | null): void {
    this.unsaved = this.sculpt;
    if (status) this.setStatus(status);
    this.saveNote.textContent = '저장 안 함 · 저장 단추(Ctrl+S)로 쓴다';
    this.saveNote.classList.remove('te-error');
  }

  /** 고친 땅을 지형 파일에 쓴다 (패널의 저장 단추). 성공하면(쓸 것이 없었어도) `true` */
  save(): Promise<boolean> {
    const sculpt = this.unsaved;
    if (!sculpt) return Promise.resolve(true);
    this.unsaved = null;
    const pending = sculpt.file();
    const run = async (): Promise<boolean> => {
      await this.saving?.catch(() => {});
      try {
        const { file, values } = await pending;
        const response = await fetch(SAVE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file, values }) });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
        this.saveNote.textContent = `지형 ${new Date().toLocaleTimeString()} 저장됨`;
        this.saveNote.classList.remove('te-error');
        this.retry.hidden = true;
        this.onSaved();
        return true;
      } catch (error) {
        // 그사이 또 고쳤으면 그 땅을, 아니면 쓰지 못한 땅을 다시 저장 안 함으로 둔다
        this.unsaved ??= sculpt;
        this.saveNote.textContent = '지형을 저장하지 못함';
        this.saveNote.classList.add('te-error');
        this.retry.hidden = false;
        this.setStatus(`지형 저장 실패: ${(error as Error).message}. 다시 저장을 누른다.`, true);
        return false;
      }
    };
    const saving = run();
    this.saving = saving;
    return saving;
  }

  private draw(): void {
    const canvas = this.scene?.canvas() ?? null;
    const overlay = this.overlay;
    if (!canvas) {
      overlay.style.display = 'none';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    Object.assign(overlay.style, { display: '', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    overlay.style.cursor = this.orbiting ? 'grabbing' : this.hover ? 'crosshair' : '';
    const context = overlay.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    const viewProjection = this.scene?.viewProjection() ?? null;
    if (!viewProjection || !this.hover || !this.sculpt) return;
    const brush = this.brush;
    const points = this.sculpt.outline(this.hover, brush.radius).map((p) => projectPoint(viewProjection, p, width, height));
    context.save();
    context.strokeStyle = TOOL_COLORS[brush.tool];
    context.lineWidth = (this.painting ? 2.5 : 1.5) * ratio;
    context.beginPath();
    let open = false;
    for (const point of [...points, points[0]]) {
      if (!point) {
        open = false;
        continue;
      }
      if (open) context.lineTo(point[0], point[1]);
      else context.moveTo(point[0], point[1]);
      open = true;
    }
    context.stroke();
    // 가운데 점
    const center = projectPoint(viewProjection, this.hover.point, width, height);
    if (center) {
      context.fillStyle = TOOL_COLORS[brush.tool];
      context.beginPath();
      context.arc(center[0], center[1], 2.5 * ratio, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
}

function randomSeed(): number {
  return Math.floor(Math.random() * (SEED_MAX + 1));
}
