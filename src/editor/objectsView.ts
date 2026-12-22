import {
  applyGizmoDelta,
  axisParam,
  boxSize,
  clientToNdc,
  dragInSpace,
  fovRig,
  gizmoDelta,
  gizmoFrame,
  gizmoGrab,
  gizmoShapes,
  lookRig,
  LOOK_PER_PIXEL,
  moveRig,
  planePoint,
  projectRigHandles,
  RIG_SNAP,
  rigHandleAt,
  rigHandleWorld,
  rigRight,
  ringAngle,
  roundRig,
  snapDelta,
  framePoints,
  invert4,
  nextPick,
  placementFrameIn,
  placementSpace,
  projectBoxEdges,
  projectPoint,
  rayFromScreen,
  readPlacement,
  roundPlacement,
  spaceHit,
  spacePointToWorld,
  SURFACE_SNAP,
  transform4,
  moveObjectPose,
  poseAxes,
  poseRingShapes,
  poseScaleShapes,
  ringAxis,
  rotateObjectPose,
  roundObjectPose,
  scaleAxisOf,
  scaleObjectPose,
  type Bounds,
  type EditAction,
  type EditableObject,
  type EditablePlacement,
  type EditableRig,
  type EditScene,
  type GizmoFrame,
  type GizmoGrab,
  type GizmoHandle,
  type PlaceTool,
  type Placement,
  type PlacementSpace,
  type Ray,
  type RigHandle,
  type RigHandleShape,
  type RigPose,
  type SpacePoint,
  type Vec3,
} from '../lib/editable';
import { TRANSFORM_AXES, transformAxisEditable, type Param, type PoseParam, type TransformParam, type Tuning } from '../lib/tuning';
import { materialLabel } from '../lib/shading/materialPresets';
import { FreeCamera, type CameraMode } from './freeCamera';
import { HierarchyView } from './hierarchyView';
import { displayColor, storedColor } from './state';

/** 이만큼(px) 넘게 움직이면 누르기가 아니라 끌기로 본다 */
const CLICK_SLOP = 4;
/** 누른 점에서 앞에서 뒤로 찾을 겹친 대상 수 (같은 자리를 다시 누르면 이 차례로 넘어간다) */
const PICK_DEPTH = 8;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fixed = (n: number) => (Math.abs(n) < 1e-9 ? '0' : n.toFixed(3));

const DEG = 180 / Math.PI;

/** 끌어서 바꾸는 것의 이름과 단축키 */
const TOOLS: readonly { tool: PlaceTool; label: string; key: string; help: string }[] = [
  { tool: 'move', label: '옮기기', key: 'W', help: '고른 것을 끌어 놓인 면 위에서 옮긴다' },
  { tool: 'turn', label: '돌리기', key: 'E', help: '고른 것을 끌어 놓인 면의 법선 둘레로 돌린다' },
  { tool: 'scale', label: '크기', key: 'R', help: '고른 것을 끌어 가운데에서 멀어지면 커지고 가까워지면 작아진다' },
];

/** 자리 칸 (값 차례 x, y, turn, scale). 돌린 각은 도(°)로 보인다. 구 표면은 위도·경도(°)·방향 */
const FIELDS: Readonly<Record<TransformParam['space'], readonly { label: string; step: number; scale: number }[]>> = {
  plane: [
    { label: 'x', step: 0.01, scale: 1 },
    { label: 'y', step: 0.01, scale: 1 },
    { label: '돌린 각 (°)', step: 1, scale: DEG },
    { label: '크기', step: 0.01, scale: 1 },
    { label: '높이 z', step: 0.01, scale: 1 },
  ],
  sphere: [
    { label: '위도 (°)', step: 0.1, scale: 1 },
    { label: '경도 (°)', step: 0.1, scale: 1 },
    { label: '방향 (°)', step: 1, scale: DEG },
    { label: '크기', step: 0.01, scale: 1 },
    { label: '높이', step: 0.01, scale: 1 },
  ],
};

/** 카메라 개체를 골랐을 때 도구 이름과 도움말 */
const RIG_TOOLS: Readonly<Record<PlaceTool, { label: string; help: string }>> = {
  move: { label: '옮기기', help: '화살표를 끌면 그 축으로, 몸체를 끌면 화면과 나란히 옮긴다. 몸체는 보는 방향 그대로 겨누는 곳과 함께 간다' },
  turn: { label: '돌리기', help: '파란 고리는 좌우, 빨간 고리는 숙이기, 몸체를 끌면 고개를 돌린다 (자리는 그대로)' },
  scale: { label: '시야각', help: '몸체를 위로 끌면 시야각이 좁아지고(크게 보임) 아래로 끌면 넓어진다' },
};

/** 카메라 개체 손잡이 색 */
const RIG_COLORS: Readonly<Record<RigHandle, string>> = {
  x: '#ff6b6b',
  y: '#7ee08a',
  z: '#5a9bff',
  // 면은 법선 축의 색
  xy: '#5a9bff',
  xz: '#7ee08a',
  yz: '#ff6b6b',
  yaw: '#5a9bff',
  pitch: '#ff6b6b',
  free: '#ffcf5a',
  look: '#ffcf5a',
  fov: '#ffcf5a',
  // 3D 자세: 돌리기 고리는 그 축의 색, 크기 손잡이도 축의 색
  rx: '#ff6b6b',
  ry: '#7ee08a',
  rz: '#5a9bff',
  sx: '#ff6b6b',
  sy: '#7ee08a',
  sz: '#5a9bff',
};

/** 카메라 개체의 면 손잡이가 수직인 축 번호 (xy는 z축, xz는 y축, yz는 x축) */
const RIG_PLANE_NORMAL: Partial<Record<RigHandle, number>> = { xy: 2, xz: 1, yz: 0 };

/** 시야각 끌기: 위로 이만큼(px) 끌면 시야각이 1/e배 */
const FOV_PIXELS = 200;

/** 이만큼(px) 안이면 카메라 개체 손잡이를 누른 것으로 본다 */
const HANDLE_SLOP = 8;

/** 끄는 중인 카메라 개체 */
interface RigDrag {
  readonly kind: 'rig';
  readonly rig: EditableRig;
  readonly handle: RigHandle;
  readonly start: RigPose;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  /** 손잡이 가운데 (월드, 누른 때) */
  readonly center: Vec3;
  /** 손잡이 가운데와 누른 점 (캔버스 CSS px) */
  readonly centerPx: readonly [number, number];
  readonly grabPx: readonly [number, number];
  /** 보는 사람에서 장면 쪽 (누른 광선) */
  readonly view: Vec3;
  /** 축 옮기기의 누른 자리 (축 위 t) 또는 화면 평면 옮기기의 누른 점 */
  readonly grabT: number | null;
  readonly grabPoint: Vec3 | null;
  moved: boolean;
}

type Drag = PlaceDrag | RigDrag | PoseDrag;

/** 3D 자세 칸 (값 차례 x, y, z, rx, ry, rz, sx, sy, sz) */
const POSE_FIELDS: readonly { label: string; step: number }[] = [
  { label: 'x', step: 0.01 },
  { label: 'y (위)', step: 0.01 },
  { label: 'z', step: 0.01 },
  { label: '돌림 x (°)', step: 1 },
  { label: '돌림 y (°)', step: 1 },
  { label: '돌림 z (°)', step: 1 },
  { label: '크기 x', step: 0.01 },
  { label: '크기 y', step: 0.01 },
  { label: '크기 z', step: 0.01 },
];

/** 3D 자세 도구의 이름과 도움말 */
const POSE_TOOLS: Readonly<Record<PlaceTool, { label: string; help: string }>> = {
  move: { label: '옮기기', help: '화살표를 끌면 그 축으로, 네모를 끌면 그 면에서, 몸을 끌면 바닥과 나란히 옮긴다' },
  turn: { label: '돌리기', help: '빨강·초록·파랑 고리를 끌면 월드 x·y·z축 둘레로, 몸을 좌우로 끌면 위(y)축 둘레로 돌린다' },
  scale: { label: '크기', help: '손잡이를 끌면 그 축만, 몸을 위로 끌면 모든 축을 함께 키운다' },
};

/** 판 좌표 = 월드 좌표 (3D 자세의 옮기기 기즈모) */
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** 몸을 끌어 돌리기: 1px에 이만큼(rad) */
const POSE_TURN_PER_PIXEL = 0.01;
/** 몸을 끌어 크기: 위로 이만큼(px) 끌면 e배 */
const POSE_SCALE_PIXELS = 200;

/** 끄는 중인 3D 자세 */
interface PoseDrag {
  readonly kind: 'pose';
  readonly link: { readonly page: string; readonly key: string };
  readonly handle: RigHandle | 'body';
  readonly start: readonly number[];
  readonly center: Vec3;
  readonly centerPx: readonly [number, number];
  readonly grabPx: readonly [number, number];
  readonly view: Vec3;
  /** 옮기기 기즈모 (축·면을 잡았을 때) */
  readonly gizmo: { readonly frame: GizmoFrame; readonly grab: GizmoGrab } | null;
  /** 몸 옮기기의 누른 점 (바닥과 나란한 면 위) */
  readonly grabPoint: Vec3 | null;
  /** 크기 손잡이의 누른 자리 (축 위 t) */
  readonly grabT: number | null;
  moved: boolean;
}

/** 끄는 중인 기준 자리 */
interface PlaceDrag {
  readonly kind: 'place';
  readonly placement: EditablePlacement;
  readonly param: TransformParam;
  /** 누른 때의 놓이는 공간 (끄는 동안 고정) */
  readonly space: PlacementSpace;
  readonly start: Placement;
  readonly grab: SpacePoint;
  point: SpacePoint;
  moved: boolean;
  /** 옮기기 기즈모(축·면)를 잡았으면: 손잡이와 누른 때의 기즈모, 누른 자리 */
  readonly gizmo?: { readonly handle: GizmoHandle; readonly frame: GizmoFrame; readonly grab: GizmoGrab };
}

const NO_SCENE = '이 콘텐츠는 아직 오브젝트를 올리지 않았다.';
/** 고르기 도구가 아닐 때 하이라키와 칸을 맞추는 간격 (ms) */
const IDLE_SYNC_MS = 250;

/**
 * 편집기의 오브젝트 모드 (docs/tools/editor.md): 콘텐츠가 올린 편집 장면(`lib/editable`)의 오브젝트를
 * 목록과 화면에서 고른다. 고르기 도구인 동안 콘텐츠 캔버스 위에 투명한 겹 캔버스를 덮어 누르기를 받고(콘텐츠로 가지 않는다),
 * 마우스가 가리키는 것과 고른 것의 경계 상자를 그린다. 고르기는 콘텐츠의 픽셀 고르기(`EditScene.pick`)로, 누른 픽셀에 그려진 것을 고르고
 * 같은 자리를 다시 누르면 그 뒤에 겹쳐 그려진 것을 고른다.
 */
export class ObjectsView {
  readonly root = el('section', 'te-objects');
  /** 왼쪽 하이라키 창: 오브젝트 목록과 더하기·복제·빼기 줄 */
  readonly hierarchy: HierarchyView;
  private readonly info = el('div', 'te-object-info');
  private readonly overlay = el('canvas', 'te-overlay');
  private scene: EditScene | null = null;
  private selected: string | null = null;
  private hovered: string | null = null;
  private active = false;
  private frame = 0;
  private down: { x: number; y: number } | null = null;
  /** 누른 점에 겹친 대상 (앞에서 뒤로). 누를 때 한 번 고르고 뗄 때 다시 쓴다 */
  private downHits: readonly string[] = [];
  /** 겹 캔버스 위 마우스 자리. 움직이면 다음 그리기에서 한 번만 가리킨 것을 고른다 (픽셀 고르기는 GPU를 기다린다) */
  private pointer: { x: number; y: number } | null = null;
  private hoverDirty = false;
  private tool: PlaceTool = 'move';
  private drag: Drag | null = null;
  /** 고른 것의 자리 칸 (값 차례), 도구 단추, ↺ ⌂. 고른 것에 자리가 없으면 비었다 */
  private fields: HTMLInputElement[] = [];
  private toolButtons = new Map<PlaceTool, HTMLButtonElement>();
  private placeButtons: { saved: HTMLButtonElement; reset: HTMLButtonElement } | null = null;
  /** 고른 카메라 개체의 값 줄 */
  private rigFacts: { position: HTMLElement; target: HTMLElement; fov: HTMLElement } | null = null;
  /** 마우스 밑의 카메라 개체 손잡이 (밝게 그린다) */
  private hoverHandle: RigHandle | null = null;
  /** 고른 것의 재질 슬롯 칸 (튜닝 페이지·키 → 고르기) */
  private slotFields: { page: string; key: string; select: HTMLSelectElement }[] = [];
  /** 고른 메쉬의 재질 고르기 (편집기에서 만든 씬) */
  private materialSelect: { page: string; key: string; select: HTMLSelectElement } | null = null;
  /** 고른 것의 속성 칸 (튜닝 페이지·키 → 칸과 지금 값으로 맞추는 함수) */
  private propertyFields: { page: string; key: string; inputs: HTMLElement[]; sync: () => void }[] = [];
  private shownValue = '';
  /** 콘텐츠 카메라와 편집기 자유 카메라 ("카메라 바꾸기") */
  private readonly camera: FreeCamera;
  private readonly cameraRow = el('section', 'te-camera');
  private readonly cameraButtons = new Map<CameraMode, HTMLButtonElement>();
  private readonly cameraExtras: HTMLButtonElement[] = [];
  /** "지금 시점을 카메라로": 콘텐츠가 시작 카메라를 받을 때만 보인다 (`EditCamera.saveStart`) */
  private readonly startButton = el('button', 'te-action', '지금 시점을 카메라로');
  private readonly cameraHelp = el('p', 'te-chain-help');
  private lastFrame = 0;
  private readonly onBlur = () => this.camera.stopInput();
  constructor(
    private readonly onSelect: (id: string | null) => void,
    private readonly setStatus: (text: string, error?: boolean) => void,
    /** 편집기가 붙인 콘텐츠의 튜닝 (기준 자리 값이 있는 곳) */
    private readonly tuning: () => Tuning | null,
    /** 끌기를 시작하고 끝낼 때 (그동안의 바뀜을 실행 취소 한 묶음으로) */
    private readonly onDragging: (dragging: boolean) => void = () => {},
    /** 셰이더 창에서 그 페이지를 연다 (카메라 개체의 "숫자로 고치기") */
    private readonly openPage: ((page: string) => void) | null = null,
    /** 오브젝트 더하기·복제·빼기를 실행 취소 기록에 넣는다 */
    private readonly onEdit: (action: EditAction) => void = () => {},
    /** 하이라키 창을 접거나 편다 */
    collapseHierarchy: () => void = () => {},
  ) {
    this.hierarchy = new HierarchyView({ select: (id) => this.select(id), collapse: collapseHierarchy });
    this.camera = new FreeCamera(
      () => this.scene,
      () => [...this.boxes().values()].filter((box): box is Bounds => box !== null),
      (mode) => this.renderCamera(mode),
    );
    this.buildCameraRow();
    // 바꿀 칸이 먼저 보이게 고른 것을 맨 위에 둔다
    this.root.append(
      this.info,
      this.cameraRow,
      el('p', 'te-chain-help', '씬 화면이나 왼쪽 하이라키에서 고른다. 같은 자리를 다시 누르면 뒤에 겹친 것, Esc는 고르기 풀기.'),
    );
    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.addEventListener('pointerdown', (event) => {
      if (this.camera.pointerDown(event)) {
        this.capture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (!event.isPrimary || event.button !== 0) return;
      this.down = { x: event.clientX, y: event.clientY };
      this.downHits = this.hitsAt(event.clientX, event.clientY, PICK_DEPTH);
      this.drag = this.startDrag(event.clientX, event.clientY);
      if (this.drag) {
        this.onDragging(true);
        this.capture(event.pointerId);
      }
      event.preventDefault();
    });
    this.overlay.addEventListener('pointerup', (event) => {
      if (this.camera.pointerUp(event)) {
        if (!this.down && this.overlay.hasPointerCapture(event.pointerId)) this.overlay.releasePointerCapture(event.pointerId);
        return;
      }
      const down = this.down;
      const drag = this.drag;
      this.down = null;
      this.drag = null;
      if (drag) this.onDragging(false);
      if (this.overlay.hasPointerCapture(event.pointerId)) this.overlay.releasePointerCapture(event.pointerId);
      this.hoverDirty = true;
      if (drag?.moved) {
        const text =
          drag.kind === 'rig'
            ? describeRig(drag.rig.get())
            : drag.kind === 'pose'
              ? describePose(this.poseValue(drag.link) ?? drag.start)
              : describe(drag.param, this.placementValue(drag.placement) ?? drag.start);
        this.setStatus(`${this.labelOf(this.selected)}: ${text}.`);
        return;
      }
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) return;
      const hits = this.downHits;
      this.select(nextPick(hits, this.selected));
      if (hits.length > 1) this.setStatus(`여기 겹친 것 ${hits.length}개. 다시 누르면 다음 것을 고른다.`);
    });
    this.overlay.addEventListener('pointercancel', () => {
      if (this.drag) this.onDragging(false);
      this.down = null;
      this.drag = null;
    });
    this.overlay.addEventListener('pointermove', (event) => {
      if (this.camera.pointerMove(event)) return;
      if (this.drag && this.down) {
        this.moveDrag(this.drag, event.clientX, event.clientY, event.shiftKey);
        return;
      }
      this.pointer = { x: event.clientX, y: event.clientY };
      this.hoverDirty = true;
    });
    this.overlay.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.hovered = null;
      this.overlay.style.cursor = '';
    });
    this.overlay.addEventListener(
      'wheel',
      (event) => {
        const result = this.camera.wheel(event);
        if (!result) return;
        event.preventDefault();
        if (typeof result === 'string') this.setStatus(result);
      },
      { passive: false },
    );
    // 오른쪽 버튼은 둘러보기, 가운데 버튼은 밀기다 (메뉴·자동 스크롤을 띄우지 않는다)
    this.overlay.addEventListener('contextmenu', (event) => event.preventDefault());
    this.overlay.addEventListener('mousedown', (event) => event.button === 1 && event.preventDefault());
    // 겹 캔버스의 입력은 콘텐츠·창으로 가지 않는다.
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mousemove', 'click', 'wheel', 'contextmenu']) {
      this.overlay.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  get selection(): string | null {
    return this.selected;
  }

  /** 끌어서 바꿀 것 (W 옮기기, E 돌리기, R 크기) */
  setTool(tool: PlaceTool): void {
    this.tool = tool;
    for (const [name, item] of this.toolButtons) item.classList.toggle('te-on', name === tool);
    const meta = TOOLS.find((t) => t.tool === tool);
    const rig = this.rigOf(this.selected) ? RIG_TOOLS[tool] : this.poseOf(this.selected) ? POSE_TOOLS[tool] : null;
    if (meta) this.setStatus(`${rig?.label ?? meta.label} (${meta.key}): ${rig?.help ?? meta.help}. Shift는 격자 맞춤.`);
  }

  /** 콘텐츠의 편집 장면을 붙인다 (없으면 빈 목록). 고른 것이 새 장면에 없으면 푼다. */
  attach(scene: EditScene | null, wanted: string | null = this.selected): void {
    this.scene = scene;
    this.renderListBar();
    this.renderList();
    const ids = new Set(scene?.objects().map((o) => o.id) ?? []);
    this.selected = wanted && ids.has(wanted) ? wanted : null;
    this.renderInfo();
    // 장면이 바뀌면 자유 카메라를 새 장면에 다시 넣는다 (받지 않는 장면이면 콘텐츠 카메라로)
    this.camera.sync(this.active);
    this.renderCamera(this.camera.mode);
  }

  /** 카메라 키: F는 고른 것 보기, 자유 카메라면 날기 키. 받았으면 `true` */
  cameraKey(event: KeyboardEvent, down: boolean): boolean {
    if (!this.active) return false;
    if (event.code === 'KeyF' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (down && !event.repeat) this.frameSelected();
      return true;
    }
    return this.camera.key(event, down);
  }

  /** 그리기 고리를 돈다. 고르기 도구가 아니어도 하이라키와 고른 것의 칸은 지금 값을 따라간다 */
  start(): void {
    this.lastFrame = performance.now();
    const loop = (now = performance.now()) => {
      if (this.active) {
        this.camera.step((now - this.lastFrame) / 1000);
        this.lastFrame = now;
        this.draw();
      } else if (now - this.lastFrame >= IDLE_SYNC_MS) {
        this.lastFrame = now;
        this.syncPanels(this.boxes());
      }
      this.frame = requestAnimationFrame(loop);
    };
    loop();
  }

  /** 씬 화면에서 고르기를 켜고 끈다. 켜면 콘텐츠 위에 겹 캔버스를 덮는다. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.root.classList.toggle('te-picking', active);
    if (active) {
      document.body.append(this.overlay);
      window.addEventListener('blur', this.onBlur);
      this.camera.sync(true);
      this.lastFrame = performance.now();
    } else {
      window.removeEventListener('blur', this.onBlur);
      // 고르기를 벗어나면 콘텐츠 카메라로 돌아간다 (다시 켜면 자유 카메라 자리 그대로)
      this.camera.sync(false);
      this.overlay.remove();
      this.hovered = null;
      this.pointer = null;
    }
  }

  select(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.renderInfo();
    this.onSelect(id);
  }

  dispose(): void {
    this.setActive(false);
    cancelAnimationFrame(this.frame);
    this.camera.dispose();
    this.hierarchy.root.remove();
    this.root.remove();
  }

  /** 겹 캔버스 밖으로 끌어도 받는다 (펜·터치 등에서 잡을 수 없는 포인터면 그냥 둔다) */
  private capture(pointerId: number): void {
    try {
      this.overlay.setPointerCapture(pointerId);
    } catch {
      // 잡지 못해도 겹 캔버스 안에서는 끌린다
    }
  }

  /** 고른 것이 화면에 들어오게 자유 카메라를 물러세운다 (F) */
  private frameSelected(): void {
    if (!this.camera.available) {
      this.setStatus('이 콘텐츠는 자유 카메라를 받지 않는다.');
      return;
    }
    const box = this.selected ? (this.boxes().get(this.selected) ?? null) : null;
    if (!box) {
      this.setStatus(this.selected ? `${this.labelOf(this.selected)}: 지금 보이지 않아 볼 수 없다.` : '먼저 오브젝트를 고른다.');
      return;
    }
    if (this.camera.frame(box)) this.setStatus(`${this.labelOf(this.selected)}이 화면에 들어오게 자유 카메라를 옮겼다.`);
  }

  /** 카메라 줄: 콘텐츠·자유 단추, F 고른 것 보기, 콘텐츠 카메라 자리로 */
  private buildCameraRow(): void {
    const modes = el('div', 'te-actions te-camera-modes');
    const label = el('span', 'te-camera-label', '카메라');
    modes.append(label);
    const add = (mode: CameraMode, text: string, help: string) => {
      const item = el('button', 'te-action', text);
      item.type = 'button';
      item.title = help;
      item.addEventListener('click', () => {
        if (!this.camera.setMode(mode)) this.setStatus('이 콘텐츠는 자유 카메라를 받지 않는다.');
        else this.setStatus(mode === 'free' ? '자유 카메라: 오른쪽 버튼을 끌어 둘러보고, 누른 채 WASD·Q·E로 난다.' : '콘텐츠 카메라로 돌아왔다.');
      });
      this.cameraButtons.set(mode, item);
      modes.append(item);
    };
    add('content', '콘텐츠', '콘텐츠가 정한 카메라로 본다');
    add('free', '자유', '편집기가 움직이는 카메라로 본다');
    const frame = el('button', 'te-action', 'F 고른 것 보기');
    frame.type = 'button';
    frame.title = '고른 오브젝트가 화면에 들어오게 자유 카메라를 옮긴다 (F)';
    frame.addEventListener('click', () => this.frameSelected());
    const reset = el('button', 'te-action', '콘텐츠 카메라 자리로');
    reset.type = 'button';
    reset.title = '자유 카메라를 콘텐츠 카메라가 있는 자리로 옮긴다';
    reset.addEventListener('click', () => this.camera.resetToContent());
    this.cameraExtras.push(frame, reset);
    this.startButton.type = 'button';
    this.startButton.title = '지금 보는 자리(자유 카메라면 그 자리)를 이 씬의 시작 카메라로 정한다. 실행 취소로 되돌린다';
    this.startButton.addEventListener('click', () => {
      const result = this.scene?.camera?.saveStart?.();
      if (result) this.setStatus(result.text, !result.ok);
    });
    const extras = el('div', 'te-actions');
    extras.append(frame, reset, this.startButton);
    this.cameraRow.append(modes, extras, this.cameraHelp);
    this.renderCamera(this.camera.mode);
  }

  private renderCamera(mode: CameraMode): void {
    const available = this.camera.available;
    for (const [name, item] of this.cameraButtons) {
      item.classList.toggle('te-on', name === mode);
      item.disabled = name === 'free' && !available;
    }
    for (const item of this.cameraExtras) item.disabled = !available;
    this.cameraExtras[1].disabled = !available || mode !== 'free';
    this.startButton.hidden = !this.scene?.camera?.saveStart;
    this.cameraHelp.textContent = !available
      ? '이 콘텐츠는 자유 카메라를 받지 않는다 (콘텐츠 카메라로만 본다).'
      : mode === 'free'
        ? '오른쪽 버튼 끌기: 둘러보기, 누른 채 WASD·Q·E: 날기(Shift 빠르게, 휠: 빠르기). 가운데 버튼 끌기: 밀기, 휠: 다가가기.'
        : '오른쪽 버튼으로 끌거나 F를 누르면 자유 카메라로 바뀐다.';
  }

  private objects(): readonly EditableObject[] {
    return this.scene?.objects() ?? [];
  }

  private boxes(): Map<string, Bounds | null> {
    return new Map(this.objects().map((o) => [o.id, o.bounds()]));
  }

  /** 화면 좌표(client px)에서 장면으로 나가는 광선 */
  private rayAt(clientX: number, clientY: number): Ray | null {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    if (!canvas || !viewProjection) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return rayFromScreen(viewProjection, ((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
  }

  /** 화면 좌표(client px)에 그려진 오브젝트 id, 앞의 것부터 `limit`개까지 (콘텐츠의 픽셀 고르기) */
  private hitsAt(clientX: number, clientY: number, limit: number): readonly string[] {
    const canvas = this.scene?.canvas();
    const ndc = canvas ? clientToNdc(canvas.getBoundingClientRect(), clientX, clientY) : null;
    if (!this.scene || !ndc) return [];
    const ids = new Set(this.objects().map((o) => o.id));
    return this.scene.pick(ndc[0], ndc[1], limit).filter((id) => ids.has(id));
  }

  /** 마우스가 움직였으면 가리킨 것을 다시 고르고 커서를 맞춘다 (그리기 고리에서 프레임마다 많아야 한 번) */
  private updateHover(): void {
    this.hoverDirty = false;
    const pointer = this.pointer;
    this.hovered = pointer && !this.drag ? (this.hitsAt(pointer.x, pointer.y, 1)[0] ?? null) : null;
    this.hoverHandle = pointer && !this.drag ? this.rigHandleUnder(pointer.x, pointer.y) : null;
    const grabbable =
      this.hoverHandle !== null ||
      (this.hovered !== null &&
        this.hovered === this.selected &&
        (this.placementOf(this.selected) !== null || this.rigOf(this.selected) !== null || this.poseOf(this.selected) !== null));
    this.overlay.style.cursor = grabbable ? (this.tool === 'move' ? 'move' : 'grab') : this.hovered ? 'pointer' : '';
  }

  private labelOf(id: string | null): string {
    return this.objects().find((o) => o.id === id)?.label ?? id ?? '';
  }

  /** 오브젝트의 기준 자리 연결과 그 값의 스키마. 튜닝에 맞는 값이 없으면 `null` */
  private placementOf(id: string | null): { link: EditablePlacement; param: TransformParam } | null {
    const link = this.objects().find((o) => o.id === id)?.placement;
    const tuning = this.tuning();
    if (!link || !tuning || !tuning.pageIds().includes(link.page)) return null;
    const param = tuning.page(link.page).params[link.key];
    return param?.type === 'transform' ? { link, param } : null;
  }

  private placementValue(link: EditablePlacement): Placement | null {
    const value = this.tuning()?.get(link.page as never, link.key as never) as unknown;
    return readPlacement(value);
  }

  private setPlacement(link: EditablePlacement, value: Placement): void {
    this.tuning()?.set(link.page, link.key, [...roundPlacement(value)]);
  }

  /** 카메라 개체 (자리를 여기서 바꿀 때만) */
  private rigOf(id: string | null): EditableRig | null {
    if (id === null) return null;
    return this.objects().find((o) => o.id === id)?.rig ?? null;
  }

  /** 고른 카메라 개체의 손잡이를 캔버스 CSS px(`width`·`height`) 또는 겹 캔버스 픽셀로 투영한다 */
  private rigShapes(rig: EditableRig, width: number, height: number): { shapes: RigHandleShape[]; center: Vec3; reach: number } | null {
    const viewProjection = this.scene?.viewProjection();
    if (!viewProjection || rig.locked?.()) return null;
    const pose = rig.get();
    const center = rig.part === 'eye' ? pose.position : pose.target;
    // 손잡이는 화면에서 늘 비슷한 크기로: 보는 사람과의 거리에 비례
    const viewer = rayFromScreen(viewProjection, 0, 0)?.origin;
    const distance = viewer ? Math.hypot(center[0] - viewer[0], center[1] - viewer[1], center[2] - viewer[2]) : 1;
    const reach = Math.max(0.05, distance * 0.14);
    const shapes = projectRigHandles(rigHandleWorld(this.tool, rig.part, pose, rig.axes(), reach), viewProjection, width, height);
    return { shapes, center, reach };
  }

  /** 화면 좌표(client px) 밑의 손잡이: 카메라 개체의 것, 또는 판 위 오브젝트의 옮기기 기즈모 */
  private rigHandleUnder(clientX: number, clientY: number): RigHandle | null {
    const canvas = this.scene?.canvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const point: [number, number] = [clientX - rect.left, clientY - rect.top];
    const rig = this.rigOf(this.selected);
    if (rig) {
      const found = this.rigShapes(rig, rect.width, rect.height);
      return found ? rigHandleAt(found.shapes, point, HANDLE_SLOP) : null;
    }
    const pose = this.poseOf(this.selected);
    if (pose) {
      const found = this.poseShapes(pose.link, rect.width, rect.height);
      return found ? rigHandleAt(found.shapes, point, HANDLE_SLOP) : null;
    }
    const placement = this.placementOf(this.selected);
    const gizmo = placement && this.tool === 'move' ? this.placeGizmo(placement, rect.width, rect.height) : null;
    return gizmo ? rigHandleAt(gizmo.shapes, point, HANDLE_SLOP) : null;
  }

  /** 오브젝트의 3D 자세 연결과 그 값의 스키마. 튜닝에 맞는 값이 없으면 `null` */
  private poseOf(id: string | null): { link: { page: string; key: string }; param: PoseParam } | null {
    const link = this.objects().find((o) => o.id === id)?.pose;
    const tuning = this.tuning();
    if (!link || !tuning || !tuning.pageIds().includes(link.page)) return null;
    const param = tuning.page(link.page).params[link.key];
    return param?.type === 'pose' ? { link, param } : null;
  }

  /** 3D 자세 값 (복사본: 튜닝은 배열을 제자리에서 고쳐 쓴다) */
  private poseValue(link: { page: string; key: string }): number[] | null {
    const tuning = this.tuning();
    if (!tuning || !(link.key in tuning.page(link.page).params)) return null;
    const value = tuning.get(link.page as never, link.key as never) as unknown;
    return Array.isArray(value) && value.length === 9 ? [...(value as number[])] : null;
  }

  private setPose(link: { page: string; key: string }, value: readonly number[]): void {
    this.tuning()?.set(link.page, link.key, roundObjectPose(value));
  }

  /**
   * 고른 것의 3D 자세 손잡이 (캔버스 CSS px 또는 겹 캔버스 픽셀): 옮기기는 월드 축 기즈모, 돌리기는 월드 축 고리 셋, 크기는 제 축 손잡이 셋.
   * 손잡이 크기는 오브젝트 상자와 보는 거리를 따른다
   */
  private poseShapes(link: { page: string; key: string }, width: number, height: number) {
    const value = this.poseValue(link);
    const viewProjection = this.scene?.viewProjection();
    const box = this.selected ? (this.boxes().get(this.selected) ?? null) : null;
    if (!value || !viewProjection) return null;
    const center: Vec3 = [value[0], value[1], value[2]];
    const viewer = rayFromScreen(viewProjection, 0, 0)?.origin;
    const distance = viewer ? Math.hypot(center[0] - viewer[0], center[1] - viewer[1], center[2] - viewer[2]) : 1;
    const size = box ? Math.max(...boxSize(box).size.map(Math.abs)) : 1;
    const reach = Math.max(distance * 0.08, size * 0.75);
    if (this.tool === 'move') {
      const frame = gizmoFrame(IDENTITY, center);
      if (!frame) return null;
      return { center, reach, frame, shapes: projectRigHandles(gizmoShapes(frame, center, reach, () => true), viewProjection, width, height) };
    }
    const world = this.tool === 'turn' ? poseRingShapes(value, reach * 0.9) : poseScaleShapes(value, reach * 0.8);
    return { center, reach, frame: null, shapes: projectRigHandles(world, viewProjection, width, height) };
  }

  /** 3D 자세 끌기 시작: 손잡이를 눌렀으면 그것, 아니면 고른 것의 몸을 누른 때 */
  private startPoseDrag(found: { link: { page: string; key: string }; param: PoseParam }, clientX: number, clientY: number): PoseDrag | null {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    const ray = this.rayAt(clientX, clientY);
    const start = this.poseValue(found.link);
    if (!canvas || !viewProjection || !ray || !start) return null;
    const rect = canvas.getBoundingClientRect();
    const shapes = this.poseShapes(found.link, rect.width, rect.height);
    const grabPx: [number, number] = [clientX - rect.left, clientY - rect.top];
    const handle: RigHandle | 'body' | null = (shapes && rigHandleAt(shapes.shapes, grabPx, HANDLE_SLOP)) ?? (this.downHits.includes(this.selected as string) ? 'body' : null);
    if (!handle) return null;
    const center: Vec3 = [start[0], start[1], start[2]];
    const centerPx = projectPoint(viewProjection, center, rect.width, rect.height) ?? grabPx;
    let gizmo: PoseDrag['gizmo'] = null;
    if (this.tool === 'move' && handle !== 'body' && shapes?.frame) {
      const grab = gizmoGrab(handle as GizmoHandle, shapes.frame, ray);
      if (grab === null) return null;
      gizmo = { frame: shapes.frame, grab };
    }
    const grabPoint = this.tool === 'move' && handle === 'body' ? planePoint(ray, center, [0, 1, 0]) : null;
    if (this.tool === 'move' && handle === 'body' && !grabPoint) return null;
    let grabT: number | null = null;
    if (this.tool === 'scale' && handle !== 'body') {
      grabT = axisParam(ray, center, poseAxes(start)[scaleAxisOf(handle as 'sx' | 'sy' | 'sz')]);
      if (grabT === null || Math.abs(grabT) < 1e-6) return null;
    }
    return { kind: 'pose', link: found.link, handle, start, center, centerPx, grabPx, view: ray.direction, gizmo, grabPoint, grabT, moved: false };
  }

  private movePoseDrag(drag: PoseDrag, clientX: number, clientY: number, snap: boolean): void {
    const canvas = this.scene?.canvas();
    const ray = this.rayAt(clientX, clientY);
    if (!canvas || !ray) return;
    const rect = canvas.getBoundingClientRect();
    const point: [number, number] = [clientX - rect.left, clientY - rect.top];
    const { start, handle } = drag;
    let next: number[] | null = null;
    if (this.tool === 'move') {
      if (drag.gizmo) {
        const delta = gizmoDelta(handle as GizmoHandle, drag.gizmo.frame, ray, drag.gizmo.grab);
        if (delta) next = moveObjectPose(start, delta, snap);
      } else if (drag.grabPoint) {
        const hit = planePoint(ray, drag.grabPoint, [0, 1, 0]);
        if (hit) next = moveObjectPose(start, [hit[0] - drag.grabPoint[0], 0, hit[2] - drag.grabPoint[2]], snap);
      }
    } else if (this.tool === 'turn') {
      if (handle === 'rx' || handle === 'ry' || handle === 'rz') {
        const axis = ringAxis(handle);
        next = rotateObjectPose(start, axis, ringAngle(drag.centerPx, drag.grabPx, point, axis, drag.view), snap);
      } else {
        next = rotateObjectPose(start, [0, 1, 0], (point[0] - drag.grabPx[0]) * POSE_TURN_PER_PIXEL, snap);
      }
    } else if (handle === 'sx' || handle === 'sy' || handle === 'sz') {
      const i = scaleAxisOf(handle);
      const t = axisParam(ray, drag.center, poseAxes(start)[i]);
      if (t !== null && drag.grabT) next = scaleObjectPose(start, i, Math.max(0.01, t / drag.grabT), snap);
    } else {
      next = scaleObjectPose(start, 'all', Math.exp(-(point[1] - drag.grabPx[1]) / POSE_SCALE_PIXELS), snap);
    }
    if (!next) return;
    drag.moved = true;
    this.setPose(drag.link, next);
  }

  /** 고른 것을 복제하거나 지운다 (Ctrl+D, Delete). 장면이 받지 않거나 고른 것이 없으면 `false` */
  editSelected(what: 'duplicate' | 'remove'): boolean {
    const list = this.scene?.objectList;
    if (!list || !this.active) return false;
    if (!this.selected) {
      this.setStatus('먼저 오브젝트를 고른다.');
      return true;
    }
    const label = this.labelOf(this.selected);
    if (what === 'remove') {
      const done = list.remove(this.selected);
      if (!done) return true;
      this.onEdit(done.action);
      this.select(null);
      this.setStatus(`${label}을 지웠다. 실행 취소(Ctrl+Z)로 되돌린다.`);
      return true;
    }
    const done = list.duplicate(this.selected);
    if (!done) {
      this.setStatus(`${label}: 복제하지 못했다 (오브젝트가 너무 많을 수 있다).`);
      return true;
    }
    this.onEdit(done.action);
    this.select(done.id);
    return true;
  }

  /** 오브젝트 더하기·복제·빼기 줄 */
  private renderListBar(): void {
    const list = this.scene?.objectList;
    const { listBar } = this.hierarchy;
    listBar.replaceChildren();
    listBar.hidden = !list;
    if (!list) return;
    const select = el('select', 'te-place-field');
    select.title = '더할 오브젝트 종류';
    // 무리가 있으면 무리마다 묶는다 (기본 도형, 공용 소품)
    const groups = new Map<string, HTMLOptGroupElement>();
    for (const kind of list.kinds) {
      const option = el('option', undefined, kind.label);
      option.value = kind.id;
      if (!kind.group) {
        select.append(option);
        continue;
      }
      let group = groups.get(kind.group);
      if (!group) {
        group = el('optgroup');
        group.label = kind.group;
        groups.set(kind.group, group);
        select.append(group);
      }
      group.append(option);
    }
    const add = el('button', 'te-action te-save', '＋ 추가');
    add.type = 'button';
    add.title = '고른 종류를 화면 가운데 바닥에 놓는다';
    add.addEventListener('click', () => {
      const done = list.add(select.value);
      if (!done) {
        this.setStatus('더하지 못했다 (오브젝트가 너무 많을 수 있다).', true);
        return;
      }
      this.onEdit(done.action);
      this.select(done.id);
    });
    const duplicate = el('button', 'te-action', '복제');
    duplicate.type = 'button';
    duplicate.title = '고른 것을 옆에 하나 더 놓는다 (Ctrl+D)';
    duplicate.addEventListener('click', () => this.editSelected('duplicate'));
    const remove = el('button', 'te-action', '지우기');
    remove.type = 'button';
    remove.title = '고른 것을 지운다 (Delete). 실행 취소로 되돌린다';
    remove.addEventListener('click', () => this.editSelected('remove'));
    listBar.append(select, add, duplicate, remove);
  }

  /** 카메라 개체 끌기 시작: 손잡이를 눌렀으면 그것, 아니면 몸체를 누른 때 도구의 기본 손잡이 */
  private startRigDrag(rig: EditableRig, clientX: number, clientY: number): RigDrag | null {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    const ray = this.rayAt(clientX, clientY);
    if (!canvas || !viewProjection || !ray) return null;
    const locked = rig.locked?.();
    if (locked) {
      this.setStatus(locked);
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    const fallback: RigHandle | null =
      this.tool === 'move' ? 'free' : this.tool === 'scale' ? 'fov' : rig.part === 'eye' ? 'look' : null;
    const handle = this.rigHandleUnder(clientX, clientY) ?? (this.downHits.includes(this.selected as string) ? fallback : null);
    if (!handle) return null;
    const start = rig.get();
    const center = rig.part === 'eye' ? start.position : start.target;
    const axes = rig.axes();
    const centerPx = projectPoint(viewProjection, center, rect.width, rect.height) ?? [clientX - rect.left, clientY - rect.top];
    const axis = handle === 'x' ? axes[0] : handle === 'y' ? axes[1] : handle === 'z' ? axes[2] : null;
    const grabT = axis ? axisParam(ray, center, axis) : null;
    if (axis && grabT === null) return null;
    const normal = RIG_PLANE_NORMAL[handle];
    const grabPoint = handle === 'free' ? planePoint(ray, center, ray.direction) : normal !== undefined ? planePoint(ray, center, axes[normal]) : null;
    if ((handle === 'free' || normal !== undefined) && !grabPoint) return null;
    return {
      kind: 'rig',
      rig,
      handle,
      start,
      axes,
      center,
      centerPx,
      grabPx: [clientX - rect.left, clientY - rect.top],
      view: ray.direction,
      grabT,
      grabPoint,
      moved: false,
    };
  }

  private moveRigDrag(drag: RigDrag, clientX: number, clientY: number, snap: boolean): void {
    const canvas = this.scene?.canvas();
    const ray = this.rayAt(clientX, clientY);
    if (!canvas || !ray) return;
    const rect = canvas.getBoundingClientRect();
    const point: [number, number] = [clientX - rect.left, clientY - rect.top];
    const { start, axes, handle } = drag;
    const up = axes[2];
    let next: RigPose | null = null;
    if (handle === 'x' || handle === 'y' || handle === 'z') {
      const axis = axes[handle === 'x' ? 0 : handle === 'y' ? 1 : 2];
      const t = axisParam(ray, drag.center, axis);
      if (t === null || drag.grabT === null) return;
      const amount = t - drag.grabT;
      let delta: Vec3 = [axis[0] * amount, axis[1] * amount, axis[2] * amount];
      if (snap) delta = snapDelta(drag.center, delta);
      next = moveRig(start, drag.rig.part, delta);
    } else if (handle === 'free' || handle === 'xy' || handle === 'xz' || handle === 'yz') {
      // 화면과 나란한 면(free) 또는 축 둘의 면: 누른 점을 지나는 면에서 움직인 만큼
      const normal = RIG_PLANE_NORMAL[handle];
      const hit = drag.grabPoint ? planePoint(ray, drag.grabPoint, normal !== undefined ? axes[normal] : drag.view) : null;
      if (!hit || !drag.grabPoint) return;
      let delta: Vec3 = [hit[0] - drag.grabPoint[0], hit[1] - drag.grabPoint[1], hit[2] - drag.grabPoint[2]];
      if (snap) delta = snapDelta(drag.center, delta);
      next = moveRig(start, drag.rig.part, delta);
    } else if (handle === 'yaw' || handle === 'pitch') {
      const axis = handle === 'yaw' ? up : rigRight(start, up);
      if (!axis) return;
      let angle = ringAngle(drag.centerPx, drag.grabPx, point, axis, drag.view);
      if (snap) angle = Math.round(angle / RIG_SNAP.turn) * RIG_SNAP.turn;
      next = handle === 'yaw' ? lookRig(start, up, angle, 0) : lookRig(start, up, 0, angle);
    } else if (handle === 'look') {
      let yaw = -(point[0] - drag.grabPx[0]) * LOOK_PER_PIXEL;
      let pitch = -(point[1] - drag.grabPx[1]) * LOOK_PER_PIXEL;
      if (snap) [yaw, pitch] = [yaw, pitch].map((a) => Math.round(a / RIG_SNAP.turn) * RIG_SNAP.turn);
      next = lookRig(start, up, yaw, pitch);
    } else {
      // 위로 끌면 좁아진다 (FOV_PIXELS px마다 e배)
      next = fovRig(start, Math.exp(-(point[1] - drag.grabPx[1]) / FOV_PIXELS), snap);
    }
    drag.moved = true;
    drag.rig.set(roundRig(next));
  }

  /** 고른 것을 누르면 끌기를 시작한다 (자리를 바꿀 수 있고, 누른 점에 그것이 그려져 있을 때. 앞에 다른 것이 겹쳐도 된다) */
  private startDrag(clientX: number, clientY: number): Drag | null {
    const rig = this.rigOf(this.selected);
    if (rig) return this.startRigDrag(rig, clientX, clientY);
    const pose = this.poseOf(this.selected);
    if (pose) return this.startPoseDrag(pose, clientX, clientY);
    const found = this.placementOf(this.selected);
    const gizmo = found && this.tool === 'move' ? this.gizmoDragAt(found, clientX, clientY) : null;
    if (gizmo) return gizmo;
    if (!found || !this.downHits.includes(this.selected as string)) return null;
    const ray = this.rayAt(clientX, clientY);
    const space = placementSpace(found.link);
    const grab = ray ? spaceHit(space, ray) : null;
    const start = this.placementValue(found.link);
    if (!grab || !start) return null;
    return { kind: 'place', placement: found.link, param: found.param, space, start, grab, point: grab, moved: false };
  }

  /**
   * 판 위 오브젝트의 옮기기 기즈모: 판 축 x(빨강)·y(초록)·z(파랑)와 면 xy·xz·yz. 기준 자리(x, y, 높이)에 놓고
   * 판 축 그대로(돌린 각과 상관없이) 그린다. 화면 좌표(canvas px)로 준다. 판 위가 아니면 `null`,
   * 바꿀 수 없는 축(`axes`)이 낀 손잡이는 뺀다.
   */
  private placeGizmo(found: { link: EditablePlacement; param: TransformParam }, width: number, height: number) {
    const value = this.placementValue(found.link);
    const box = this.selected ? (this.boxes().get(this.selected) ?? null) : null;
    const viewProjection = this.scene?.viewProjection();
    const space = placementSpace(found.link);
    if (!value || !box || !viewProjection || space.kind !== 'plane') return null;
    const place: Vec3 = [value[0], value[1], value[4]];
    const frame = gizmoFrame(space.frame, place);
    if (!frame) return null;
    const { size } = boxSize(box);
    const reach = Math.max(0.3, Math.max(size[0], size[1]) * 0.6);
    const editable = (component: number) => transformAxisEditable(found.param, (['x', 'y', 'z'] as const)[component]);
    const shapes = projectRigHandles(gizmoShapes(frame, place, reach, editable), viewProjection, width, height);
    return { frame, shapes };
  }

  /** 누른 점이 옮기기 기즈모의 축·면 위면 끌기를 시작한다 */
  private gizmoDragAt(found: { link: EditablePlacement; param: TransformParam }, clientX: number, clientY: number): PlaceDrag | null {
    const canvas = this.scene?.canvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const gizmo = this.placeGizmo(found, rect.width, rect.height);
    const handle = gizmo ? (rigHandleAt(gizmo.shapes, [clientX - rect.left, clientY - rect.top], HANDLE_SLOP) as GizmoHandle | null) : null;
    const ray = this.rayAt(clientX, clientY);
    const start = this.placementValue(found.link);
    const grab = gizmo && handle && ray ? gizmoGrab(handle, gizmo.frame, ray) : null;
    if (!gizmo || !handle || grab === null || !start) return null;
    const space = placementSpace(found.link);
    const origin: SpacePoint = [start[0], start[1], 0];
    return { kind: 'place', placement: found.link, param: found.param, space, start, grab: origin, point: origin, moved: false, gizmo: { handle, frame: gizmo.frame, grab } };
  }

  private moveDrag(drag: Drag, clientX: number, clientY: number, snap: boolean): void {
    const down = this.down;
    if (!drag.moved && down && Math.hypot(clientX - down.x, clientY - down.y) <= CLICK_SLOP) return;
    if (drag.kind === 'rig') {
      this.moveRigDrag(drag, clientX, clientY, snap);
      return;
    }
    if (drag.kind === 'pose') {
      this.movePoseDrag(drag, clientX, clientY, snap);
      return;
    }
    if (drag.gizmo) {
      const gizmoRay = this.rayAt(clientX, clientY);
      const delta = gizmoRay ? gizmoDelta(drag.gizmo.handle, drag.gizmo.frame, gizmoRay, drag.gizmo.grab) : null;
      if (!delta) return;
      drag.moved = true;
      this.setPlacement(drag.placement, applyGizmoDelta(drag.gizmo.handle, drag.start, delta, snap));
      return;
    }
    const ray = this.rayAt(clientX, clientY);
    const point = ray ? spaceHit(drag.space, ray) : null;
    if (!point) return;
    drag.moved = true;
    drag.point = point;
    this.setPlacement(drag.placement, dragInSpace(drag.space, this.tool, drag.start, drag.grab, point, snap));
  }

  private renderList(): void {
    this.hierarchy.render(this.objects(), this.scene ? '고를 오브젝트가 없다.' : NO_SCENE);
  }

  private renderInfo(): void {
    this.hierarchy.select(this.selected);
    const object = this.objects().find((o) => o.id === this.selected);
    if (!object) {
      // 지운 오브젝트의 칸을 남겨 두면 다음 그리기가 없는 값을 읽다 멈춘다
      this.materialSelect = null;
      this.propertyFields = [];
      this.slotFields = [];
      this.info.replaceChildren(el('p', 'te-chain-help', this.scene ? '고른 것 없음' : NO_SCENE));
      return;
    }
    const box = object.bounds();
    const rows: [string, string][] = [
      ['id', object.id],
      ['무리', object.group ?? '-'],
    ];
    if (box) {
      const { size, center } = boxSize(box);
      rows.push(['가운데', center.map(fixed).join(', ')], ['크기', size.map(fixed).join(' × ')]);
    } else {
      rows.push(['상자', '지금 보이지 않는다']);
    }
    const table = el('dl', 'te-object-facts');
    for (const [name, value] of rows) table.append(el('dt', undefined, name), el('dd', undefined, value));
    this.info.replaceChildren(
      el('strong', 'te-object-title', object.label),
      this.renderPlacement(object),
      this.renderProperties(object),
      this.renderSceneMaterial(object),
      this.renderMaterials(object),
      table,
    );
  }

  /**
   * 고른 메쉬의 재질 (편집기에서 만든 씬, 메쉬와 재질이 나뉜다): 재질 고르기, 새 재질(프리셋·지금 재질 본뜨기), 안 쓰는 재질 지우기,
   * 그리고 그 재질의 값 칸. 재질 값을 바꾸면 그 재질을 쓰는 메쉬가 모두 바뀐다
   */
  private renderSceneMaterial(object: EditableObject): HTMLElement {
    this.materialSelect = null;
    const wrap = el('section', 'te-place te-properties te-scene-material');
    const tuning = this.tuning();
    const materials = this.scene?.materials;
    const link = object.material;
    if (!tuning || !materials || !link || !tuning.pageIds().includes(link.page) || !tuning.page(link.page).params[link.key]) return wrap;
    const current = String(tuning.get(link.page as never, link.key as never));
    const list = materials.list();
    const mine = list.find((m) => m.id === current);
    wrap.append(el('p', 'te-object-group', '재질'));
    const select = el('select', 'te-place-field');
    select.title = link.label;
    for (const extra of link.extra ?? []) {
      const option = el('option', undefined, extra.label);
      option.value = extra.id;
      select.append(option);
    }
    for (const material of list) {
      const option = el('option', undefined, `${material.label} (메쉬 ${material.users})`);
      option.value = material.id;
      select.append(option);
    }
    select.value = current;
    select.addEventListener('change', () => {
      tuning.set(link.page, link.key, select.value);
      const name = list.find((m) => m.id === select.value)?.label ?? link.extra?.find((m) => m.id === select.value)?.label ?? select.value;
      this.setStatus(`${object.label}: 재질을 ${name}(으)로 바꿨다.`);
    });
    const choose = el('label', 'te-place-label te-property');
    choose.append(el('span', undefined, '쓰는 재질'), select);
    this.materialSelect = { page: link.page, key: link.key, select };
    // 새 재질: 프리셋에서 고르거나 지금 재질을 본떠 만들고 이 메쉬에 입힌다 (실행 취소 한 번에 둘 다 돌아간다)
    const preset = el('select', 'te-place-field');
    preset.title = '새 재질을 시작할 값';
    const copy = el('option', undefined, `지금 재질 본뜨기`);
    copy.value = '';
    preset.append(copy);
    for (const item of materials.presets) {
      const option = el('option', undefined, item.label);
      option.value = item.id;
      preset.append(option);
    }
    const add = el('button', 'te-action', '＋ 새 재질');
    add.type = 'button';
    add.title = '고른 값으로 새 재질을 만들어 이 메쉬에 입힌다';
    add.addEventListener('click', () => {
      const done = materials.add(preset.value ? { preset: preset.value } : { copy: current });
      if (!done) {
        this.setStatus('새 재질을 만들지 못했다 (재질이 너무 많을 수 있다).', true);
        return;
      }
      this.onEdit(done.action);
      tuning.set(link.page, link.key, done.id);
    });
    const clean = el('button', 'te-action', '안 쓰는 재질 지우기');
    clean.type = 'button';
    clean.title = '아무 메쉬도 쓰지 않는 재질을 지운다 (기본 재질은 남긴다). 실행 취소로 되돌린다';
    clean.disabled = !list.some((m) => !m.fixed && m.users === 0);
    clean.addEventListener('click', () => {
      const done = materials.removeUnused();
      if (!done) return;
      this.onEdit(done.action);
    });
    const actions = el('div', 'te-actions');
    actions.append(preset, add, clean);
    wrap.append(choose, actions);
    // 고른 재질의 값 칸 (여러 메쉬가 함께 쓴다)
    for (const field of materials.fields(current)) {
      const param = tuning.page(field.page).params[field.key];
      if (!param) continue;
      const made = propertyField(param, () => tuning.get(field.page as never, field.key as never), (value) => tuning.set(field.page, field.key, value));
      if (!made) continue;
      const label = el('label', 'te-place-label te-property');
      if (param.help) label.title = param.help;
      label.append(el('span', undefined, field.label), ...made.inputs);
      wrap.append(label);
      this.propertyFields.push({ page: field.page, key: field.key, ...made });
    }
    const users = mine?.users ?? 0;
    const note = !mine
      ? '모델 파일에 든 재질(그림 포함)을 그대로 쓴다. 씬 재질을 고르면 모든 면에 그 재질을 입힌다.'
      : users > 1
        ? `이 재질을 메쉬 ${users}개가 함께 쓴다. 값을 바꾸면 모두 바뀐다.`
        : '이 재질을 이 메쉬만 쓴다.';
    wrap.append(el('p', 'te-chain-help', note));
    this.syncProperties();
    return wrap;
  }

  /**
   * 속성 칸 (편집기에서 만든 씬의 이름·색·거칠기·금속성·모양 값): 튜닝 칸의 꼴대로 글·색·수·참거짓·고르기 칸을 그린다.
   * 바꾸면 그 튜닝 값을 넣는다 (실행 취소·저장은 다른 값과 같다)
   */
  private renderProperties(object: EditableObject): HTMLElement {
    this.propertyFields = [];
    const wrap = el('section', 'te-place te-properties');
    const tuning = this.tuning();
    const links = (object.properties ?? []).filter((link) => tuning?.pageIds().includes(link.page) && tuning.page(link.page).params[link.key]);
    if (!tuning || links.length === 0) return wrap;
    wrap.append(el('p', 'te-object-group', '속성'));
    for (const link of links) {
      const param = tuning.page(link.page).params[link.key];
      const field = propertyField(param, () => tuning.get(link.page as never, link.key as never), (value) => tuning.set(link.page, link.key, value));
      if (!field) continue;
      const label = el('label', 'te-place-label te-property');
      if (param.help) label.title = param.help;
      label.append(el('span', undefined, link.label), ...field.inputs);
      wrap.append(label);
      this.propertyFields.push({ page: link.page, key: link.key, ...field });
    }
    const reset = el('button', 'te-action', '⌂ 처음 속성');
    reset.type = 'button';
    reset.title = '이 편집기를 연 때(또는 더한 때)의 이름·색·모양으로 되돌린다';
    // 이 메쉬의 칸만 (함께 쓰는 재질 값은 다른 메쉬도 바꾸므로 두지 않는다)
    const own = this.propertyFields.map(({ page, key }) => ({ page, key }));
    reset.addEventListener('click', () => {
      for (const { page, key } of own) tuning.resetToDefault(page, key);
      this.setStatus(`${object.label}: 처음 속성으로 되돌렸다.`);
    });
    const actions = el('div', 'te-actions');
    actions.append(reset);
    wrap.append(actions, el('p', 'te-chain-help', '이름은 Enter나 다른 칸을 누를 때 들어간다. 저장 단추(Ctrl+S)로 씬 파일에 쓴다.'));
    this.syncProperties();
    return wrap;
  }

  /** 속성 칸을 지금 값으로 맞춘다 (입력 중인 칸은 건드리지 않는다) */
  private syncProperties(): void {
    const tuning = this.tuning();
    if (!tuning) return;
    if (this.materialSelect && document.activeElement !== this.materialSelect.select) {
      this.materialSelect.select.value = String(tuning.get(this.materialSelect.page as never, this.materialSelect.key as never));
    }
    for (const { page, key, inputs, sync } of this.propertyFields) {
      if (!inputs.includes(document.activeElement as HTMLElement)) sync();
      const dirty = tuning.isDirty(page, key);
      for (const input of inputs) input.classList.toggle('te-dirty', dirty);
    }
  }

  /** 재질 슬롯 칸: 슬롯마다 처음 재질이나 같은 스타일의 프리셋을 고른다 (결정 C6) */
  private renderMaterials(object: EditableObject): HTMLElement {
    this.slotFields = [];
    const wrap = el('section', 'te-place te-slots');
    const tuning = this.tuning();
    const links = (object.materials ?? []).filter((link) => {
      if (!tuning || !tuning.pageIds().includes(link.page)) return false;
      return tuning.page(link.page).params[link.key]?.type === 'material';
    });
    if (!tuning || links.length === 0) return wrap;
    wrap.append(el('p', 'te-object-group', '재질'));
    for (const link of links) {
      const param = tuning.page(link.page).params[link.key];
      if (param.type !== 'material') continue;
      const select = el('select', 'te-place-field');
      for (const id of param.options) {
        const option = el('option', undefined, materialLabel(id));
        option.value = id;
        select.append(option);
      }
      select.title = param.help ?? '';
      select.addEventListener('change', () => {
        tuning.set(link.page, link.key, select.value);
        this.setStatus(`${object.label} ${link.label}: ${materialLabel(select.value)}. 저장해야 파일에 남는다.`);
      });
      const label = el('label', 'te-place-label', link.label);
      label.append(select);
      wrap.append(label);
      this.slotFields.push({ page: link.page, key: link.key, select });
    }
    wrap.append(el('p', 'te-chain-help', '처음 재질은 콘텐츠가 만든 그대로다. 프리셋은 같은 스타일(PBR) 재질 목록에서 고르고, 그림이 있는 면은 그림 위에 바탕색·거칠기·결을 입힌다.'));
    this.syncSlots();
    return wrap;
  }

  /** 재질 칸을 지금 값으로 맞춘다 (펼친 칸은 건드리지 않는다) */
  private syncSlots(): void {
    const tuning = this.tuning();
    if (!tuning) return;
    for (const { page, key, select } of this.slotFields) {
      const value = String(tuning.get(page as never, key as never));
      if (document.activeElement !== select && select.value !== value) select.value = value;
      select.classList.toggle('te-dirty', tuning.isDirty(page, key));
    }
  }

  /** 기준 자리 칸: 도구 단추, x·y·돌린 각·크기, ↺ ⌂. 자리를 바꿀 수 없는 것은 그 까닭 */
  private renderPlacement(object: EditableObject): HTMLElement {
    this.fields = [];
    this.toolButtons.clear();
    this.placeButtons = null;
    this.shownValue = '';
    this.rigFacts = null;
    if (object.rig) return this.renderRig(object.rig);
    const pose = this.poseOf(object.id);
    if (pose) return this.renderPose(pose);
    const found = this.placementOf(object.id);
    if (!found) return el('p', 'te-chain-help', object.placement ? '이 콘텐츠의 튜닝에 이 오브젝트의 자리 값이 없다.' : '이것은 자리를 바꾸지 않는다 (고르기만 된다).');
    const { link, param } = found;
    const wrap = el('section', 'te-place');
    const tools = el('div', 'te-actions te-place-tools');
    for (const meta of TOOLS) {
      const item = el('button', 'te-action', `${meta.label} ${meta.key}`);
      item.type = 'button';
      item.title = `${meta.help} (${meta.key})`;
      item.classList.toggle('te-on', meta.tool === this.tool);
      item.addEventListener('click', () => this.setTool(meta.tool));
      this.toolButtons.set(meta.tool, item);
      tools.append(item);
    }
    const grid = el('div', 'te-place-fields');
    const fields = FIELDS[param.space];
    TRANSFORM_AXES.forEach((axis, i) => {
      const meta = fields[i];
      const input = el('input', 'te-place-field');
      input.type = 'number';
      input.step = String(meta.step);
      input.disabled = !transformAxisEditable(param, axis);
      input.title = input.disabled ? '이 오브젝트는 이 축을 바꾸지 않는다' : '';
      input.addEventListener('change', () => {
        const value = this.placementValue(link);
        const number = Number(input.value);
        if (!value || !Number.isFinite(number)) return;
        const next = [...value] as [number, number, number, number, number];
        next[i] = number / meta.scale;
        this.setPlacement(link, next);
      });
      const label = el('label', 'te-place-label', meta.label);
      label.append(input);
      grid.append(label);
      this.fields.push(input);
    });
    const tuning = this.tuning();
    const saved = el('button', 'te-action', '↺ 저장된 자리');
    saved.type = 'button';
    saved.title = '저장 파일의 자리로 되돌린다';
    saved.addEventListener('click', () => tuning?.resetToSaved(link.page, link.key));
    const reset = el('button', 'te-action', '⌂ 기본 자리');
    reset.type = 'button';
    reset.title = '코드의 기본 자리로 되돌린다';
    reset.addEventListener('click', () => tuning?.resetToDefault(link.page, link.key));
    this.placeButtons = { saved, reset };
    const actions = el('div', 'te-actions');
    actions.append(saved, reset);
    const snapHelp = param.space === 'sphere' ? `위도·경도 ${SURFACE_SNAP}°, 15°` : '0.05, 15°';
    const where = param.space === 'sphere' ? '표면을 따라 옮기고 표면 법선 둘레로 돌린다. ' : '';
    const help = el('p', 'te-chain-help', `화면에서 고른 것을 끌어 바꾼다. ${where}Shift는 격자 맞춤(${snapHelp}). 저장해야 파일에 남는다.`);
    if (param.help) wrap.title = param.help;
    wrap.append(tools, grid, actions, help);
    this.syncPlacement();
    return wrap;
  }

  /** 3D 자세 칸: 도구 단추, 자리·돌린 각·크기 아홉 칸, ↺ 저장된 자세 */
  private renderPose({ link }: { link: { page: string; key: string }; param: PoseParam }): HTMLElement {
    const wrap = el('section', 'te-place');
    const tools = el('div', 'te-actions te-place-tools');
    for (const meta of TOOLS) {
      const item = el('button', 'te-action', `${POSE_TOOLS[meta.tool].label} ${meta.key}`);
      item.type = 'button';
      item.title = `${POSE_TOOLS[meta.tool].help} (${meta.key})`;
      item.classList.toggle('te-on', meta.tool === this.tool);
      item.addEventListener('click', () => this.setTool(meta.tool));
      this.toolButtons.set(meta.tool, item);
      tools.append(item);
    }
    const grid = el('div', 'te-place-fields te-pose-fields');
    POSE_FIELDS.forEach((meta, i) => {
      const input = el('input', 'te-place-field');
      input.type = 'number';
      input.step = String(meta.step);
      input.addEventListener('change', () => {
        const value = this.poseValue(link);
        const number = Number(input.value);
        if (!value || !Number.isFinite(number)) return;
        value[i] = number;
        this.setPose(link, value);
      });
      const label = el('label', 'te-place-label', meta.label);
      label.append(input);
      grid.append(label);
      this.fields.push(input);
    });
    const tuning = this.tuning();
    const saved = el('button', 'te-action', '↺ 저장된 자세');
    saved.type = 'button';
    saved.title = '씬 파일에 저장된 자세로 되돌린다 (방금 더한 것은 저장된 자세가 없다)';
    saved.addEventListener('click', () => tuning?.resetToSaved(link.page, link.key));
    const reset = el('button', 'te-action', '⌂ 처음 자세');
    reset.type = 'button';
    reset.title = '이 편집기를 연 때(또는 더한 때)의 자세로 되돌린다';
    reset.addEventListener('click', () => tuning?.resetToDefault(link.page, link.key));
    this.placeButtons = { saved, reset };
    const actions = el('div', 'te-actions');
    actions.append(saved, reset);
    const help = el('p', 'te-chain-help', 'W·E·R로 도구를 바꾸고 화면에서 끈다. Shift는 맞춤(0.05, 15°, 0.05). Ctrl+D 복제, Delete 지우기. 저장 단추(Ctrl+S)로 씬 파일에 쓴다.');
    wrap.append(tools, grid, actions, help);
    this.syncPlacement();
    return wrap;
  }

  /** 카메라 개체 칸: 도구 단추(R은 시야각), 지금 값, 숫자로 고치기 */
  private renderRig(rig: EditableRig): HTMLElement {
    const wrap = el('section', 'te-place');
    const tools = el('div', 'te-actions te-place-tools');
    for (const meta of TOOLS) {
      const item = el('button', 'te-action', `${RIG_TOOLS[meta.tool].label} ${meta.key}`);
      item.type = 'button';
      item.title = `${RIG_TOOLS[meta.tool].help} (${meta.key})`;
      item.classList.toggle('te-on', meta.tool === this.tool);
      item.addEventListener('click', () => this.setTool(meta.tool));
      this.toolButtons.set(meta.tool, item);
      tools.append(item);
    }
    const facts = el('dl', 'te-object-facts');
    const position = el('dd');
    const target = el('dd');
    const fov = el('dd');
    facts.append(el('dt', undefined, '자리'), position, el('dt', undefined, '겨누는 곳'), target, el('dt', undefined, '시야각'), fov);
    this.rigFacts = { position, target, fov };
    wrap.append(tools, facts);
    if (rig.page && this.openPage) {
      const page = rig.page;
      const open = el('button', 'te-action', '숫자로 고치기');
      open.type = 'button';
      open.title = '셰이더 창에서 카메라 값 페이지를 연다 (되돌리기·기본값도 거기서)';
      open.addEventListener('click', () => this.openPage?.(page));
      const actions = el('div', 'te-actions');
      actions.append(open);
      wrap.append(actions);
    }
    const help =
      rig.part === 'eye'
        ? 'W: 화살표를 끌면 그 축으로, 몸체를 끌면 화면과 나란히 (겨누는 곳도 함께). E: 파란 고리 좌우, 빨간 고리 숙이기, 몸체 끌기는 고개 돌리기. R: 몸체를 위로 끌면 시야각이 좁아지고 아래로 끌면 넓어진다. Shift는 맞춤(0.05, 5°, 0.5°).'
        : 'W: 화살표를 끌면 그 축으로, ✕를 끌면 화면과 나란히 옮긴다. 카메라는 제자리에서 이곳을 본다. R: 시야각. Shift는 맞춤(0.05, 0.5°).';
    // 장면이 막을 때가 있다 (추상화 보기는 그 카메라로 보는 동안): 그때 끌면 상태 줄에 까닭이 나온다
    wrap.append(el('p', 'te-chain-help', `${help} 손잡이가 안 보이면 평면도나 자유 카메라로 본다.`));
    this.syncPlacement();
    return wrap;
  }

  /** 자리 칸을 지금 값으로 맞춘다 (입력 중인 칸은 건드리지 않는다) */
  private syncPlacement(): void {
    const rig = this.rigOf(this.selected);
    if (rig && this.rigFacts) {
      const pose = rig.get();
      const key = `${pose.position}|${pose.target}|${pose.fovY}`;
      if (key === this.shownValue) return;
      this.shownValue = key;
      this.rigFacts.position.textContent = pose.position.map(fixed).join(', ');
      this.rigFacts.target.textContent = pose.target.map(fixed).join(', ');
      this.rigFacts.fov.textContent = `${pose.fovY.toFixed(1)}°`;
      return;
    }
    const pose = this.poseOf(this.selected);
    if (pose) {
      const value = this.poseValue(pose.link);
      const tuning = this.tuning();
      if (!value || this.fields.length !== 9) return;
      const key = value.join(',');
      if (key !== this.shownValue) {
        this.shownValue = key;
        this.fields.forEach((input, i) => {
          if (document.activeElement !== input) input.value = String(Math.round(value[i] * 1000) / 1000);
        });
      }
      if (this.placeButtons && tuning) {
        this.placeButtons.saved.disabled = tuning.savedOf(pose.link.page, pose.link.key) === undefined || !tuning.isDirty(pose.link.page, pose.link.key);
        const fallback = tuning.defaultOf(pose.link.page, pose.link.key) as number[];
        this.placeButtons.reset.disabled = value.every((c, i) => c === fallback[i]);
      }
      return;
    }
    const found = this.placementOf(this.selected);
    if (!found || this.fields.length === 0) return;
    const value = this.placementValue(found.link);
    if (!value) return;
    const tuning = this.tuning();
    const key = value.join(',');
    if (key !== this.shownValue) {
      this.shownValue = key;
      this.fields.forEach((input, i) => {
        if (document.activeElement !== input) input.value = String(Math.round(value[i] * FIELDS[found.param.space][i].scale * 1000) / 1000);
      });
      // 크기·가운데 줄도 새 자리를 따른다
      const box = this.objects().find((o) => o.id === this.selected)?.bounds();
      const facts = this.info.querySelectorAll('.te-object-facts dd');
      if (box && facts.length >= 4) {
        const { size, center } = boxSize(box);
        facts[2].textContent = center.map(fixed).join(', ');
        facts[3].textContent = size.map(fixed).join(' × ');
      }
    }
    if (this.placeButtons && tuning) {
      this.placeButtons.saved.disabled = !tuning.isDirty(found.link.page, found.link.key);
      const fallback = tuning.defaultOf(found.link.page, found.link.key) as number[];
      this.placeButtons.reset.disabled = value.every((c, i) => c === fallback[i]);
    }
  }

  /** 하이라키의 흐림과 고른 것의 칸을 지금 값에 맞춘다 */
  private syncPanels(boxes: ReadonlyMap<string, Bounds | null>): void {
    this.hierarchy.setPresent((id) => Boolean(boxes.get(id)));
    this.syncPlacement();
    this.syncSlots();
    this.syncProperties();
  }

  /** 겹 캔버스를 콘텐츠 캔버스에 맞추고 가리킨 것·고른 것의 상자를 그린다. */
  private draw(): void {
    if (this.hoverDirty && !this.drag) this.updateHover();
    const canvas = this.scene?.canvas() ?? null;
    const viewProjection = this.scene?.viewProjection() ?? null;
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
    const context = overlay.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (!viewProjection) return;
    const boxes = this.boxes();
    this.syncPanels(boxes);
    const stroke = (id: string | null, color: string, lineWidth: number, dash: number[]) => {
      const box = id ? boxes.get(id) : null;
      if (!box) return null;
      const lines = projectBoxEdges(box, viewProjection, width, height);
      context.save();
      context.strokeStyle = color;
      context.lineWidth = lineWidth * ratio;
      context.setLineDash(dash.map((d) => d * ratio));
      context.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        context.moveTo(x0, y0);
        context.lineTo(x1, y1);
      }
      context.stroke();
      context.restore();
      return lines;
    };
    if (this.hovered !== this.selected) stroke(this.hovered, 'rgba(255, 255, 255, 0.85)', 1, [4, 3]);
    const lines = stroke(this.selected, '#ffcf5a', 2, []);
    this.drawHandles(context, viewProjection, boxes.get(this.selected ?? '') ?? null, width, height, ratio);
    const object = this.objects().find((o) => o.id === this.selected);
    if (lines?.length && object) {
      // 이름표: 상자 그림의 왼쪽 위
      const x = Math.max(4 * ratio, Math.min(...lines.flatMap(([a, , c]) => [a, c])));
      const y = Math.max(16 * ratio, Math.min(...lines.flatMap(([, b, , d]) => [b, d])) - 6 * ratio);
      context.font = `${12 * ratio}px system-ui, sans-serif`;
      const text = object.label;
      const w = context.measureText(text).width + 8 * ratio;
      context.fillStyle = 'rgba(30, 31, 36, 0.85)';
      context.fillRect(x, y - 14 * ratio, w, 18 * ratio);
      context.fillStyle = '#ffcf5a';
      context.fillText(text, x + 4 * ratio, y);
    }
  }

  /** 고른 것의 기준 자리 손잡이: 판 위 x(빨강)·y(초록) 축, 돌리기 고리, 크기 선. 지금 도구를 밝게 그린다 */
  private drawHandles(context: CanvasRenderingContext2D, viewProjection: readonly number[], box: Bounds | null, width: number, height: number, ratio: number): void {
    const rig = this.rigOf(this.selected);
    if (rig) {
      this.drawRigHandles(context, rig, viewProjection, width, height, ratio);
      return;
    }
    const pose = this.poseOf(this.selected);
    if (pose) {
      const found = this.poseShapes(pose.link, width, height);
      const lit = this.drag?.kind === 'pose' ? (this.drag.handle === 'body' ? null : this.drag.handle) : this.hoverHandle;
      if (found) this.drawShapes(context, found.shapes, lit, ratio, 1);
      return;
    }
    const found = this.placementOf(this.selected);
    const value = found ? this.placementValue(found.link) : null;
    if (!found || !value || !box) return;
    const space = placementSpace(found.link);
    const frame = placementFrameIn(space, value);
    const { size } = boxSize(box);
    const reach = Math.max(0.3, Math.max(size[0], size[1]) * 0.6);
    const toScreen = (points: readonly (readonly [number, number])[]) =>
      framePoints(frame, points).map((p) => projectPoint(viewProjection, p, width, height));
    const line = (points: readonly (readonly [number, number])[], color: string, lineWidth: number, dash: number[] = [], close = false) => {
      const screen = toScreen(points);
      if (screen.some((p) => !p)) return;
      context.save();
      context.strokeStyle = color;
      context.lineWidth = lineWidth * ratio;
      context.setLineDash(dash.map((d) => d * ratio));
      context.beginPath();
      screen.forEach((p, i) => (i === 0 ? context.moveTo(p![0], p![1]) : context.lineTo(p![0], p![1])));
      if (close) context.closePath();
      context.stroke();
      context.restore();
    };
    const active = (tool: PlaceTool) => this.tool === tool;
    const circle = Array.from({ length: 64 }, (_, i): [number, number] => [Math.cos((i / 64) * Math.PI * 2) * reach, Math.sin((i / 64) * Math.PI * 2) * reach]);
    line(circle, active('turn') ? '#5ad1ff' : 'rgba(90, 209, 255, 0.35)', active('turn') ? 2 : 1, [], true);
    const gizmo = this.placeGizmo(found, width, height);
    if (gizmo) {
      // 판 위: 옮기기 기즈모(축 셋과 면 셋). 옮기기 도구가 아니면 옅게 보이기만 한다
      const lit = this.drag?.kind === 'place' ? (this.drag.gizmo?.handle ?? null) : this.hoverHandle;
      this.drawShapes(context, gizmo.shapes, active('move') ? lit : null, ratio, active('move') ? 1 : 0.5);
    } else {
      const arrow = (x: number, y: number, color: string) => {
        line([[0, 0], [x, y]], color, active('move') ? 2.5 : 1.2);
        line([[x * 0.82 - y * 0.08, y * 0.82 + x * 0.08], [x, y], [x * 0.82 + y * 0.08, y * 0.82 - x * 0.08]], color, active('move') ? 2.5 : 1.2);
      };
      arrow(reach * 0.8, 0, active('move') ? '#ff6b6b' : 'rgba(255, 107, 107, 0.5)');
      arrow(0, reach * 0.8, active('move') ? '#7ee08a' : 'rgba(126, 224, 138, 0.5)');
    }
    if (active('scale')) {
      const s = reach * 0.7;
      line([[-s, -s], [s, -s], [s, s], [-s, s]], '#ffcf5a', 1.5, [5, 4], true);
    }
    const drag = this.drag?.kind === 'place' ? this.drag : null;
    const inverse = drag?.moved && (this.tool === 'turn' || this.tool === 'scale') ? invert4(frame) : null;
    if (drag && inverse) {
      // 끄는 점을 기준 자리 좌표로 옮겨 그린다
      const [x, y, , w] = transform4(inverse, spacePointToWorld(drag.space, drag.point));
      line([[0, 0], [x / w, y / w]], '#ffffff', 1, [3, 3]);
    }
  }

  /** 손잡이 모양을 그린다: 선은 축·고리, 닫힌 네모(면)는 옅게 채운다. `lit`은 밝게, `alpha`는 나머지의 투명도 */
  private drawShapes(context: CanvasRenderingContext2D, shapes: readonly RigHandleShape[], lit: RigHandle | null, ratio: number, alpha: number): void {
    for (const shape of shapes) {
      const on = shape.handle === lit;
      const plane = shape.closed && shape.handle.length === 2;
      context.save();
      context.strokeStyle = RIG_COLORS[shape.handle];
      context.fillStyle = RIG_COLORS[shape.handle];
      context.globalAlpha = on ? 1 : 0.75 * alpha;
      context.lineWidth = (on ? 4 : 2.2) * ratio;
      context.beginPath();
      shape.points.forEach((p, i) => (i === 0 ? context.moveTo(p[0], p[1]) : context.lineTo(p[0], p[1])));
      if (shape.closed) context.closePath();
      if (plane) {
        context.globalAlpha = (on ? 0.55 : 0.25) * (on ? 1 : alpha);
        context.fill();
        context.globalAlpha = on ? 1 : 0.75 * alpha;
      }
      context.stroke();
      if (!shape.closed && !/^r[xyz]$/.test(shape.handle)) {
        // 화살촉: 끝점에 작은 점 (돌리기 고리는 끝이 없다)
        const [x, y] = shape.points[shape.points.length - 1];
        context.beginPath();
        context.arc(x, y, (on ? 6 : 4.5) * ratio, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    }
  }

  /** 카메라 개체 손잡이: 옮기기 축 셋(빨강·초록·파랑), 돌리기 고리 둘, 시야각 글. 누른·가리킨 손잡이를 밝게 그린다 */
  private drawRigHandles(context: CanvasRenderingContext2D, rig: EditableRig, viewProjection: readonly number[], width: number, height: number, ratio: number): void {
    const found = this.rigShapes(rig, width, height);
    if (!found) return;
    this.drawShapes(context, found.shapes, this.drag?.kind === 'rig' ? this.drag.handle : this.hoverHandle, ratio, 1);
    const center = projectPoint(viewProjection, found.center, width, height);
    if (center && this.tool === 'scale') {
      context.save();
      context.font = `${12 * ratio}px system-ui, sans-serif`;
      const text = `시야각 ${rig.get().fovY.toFixed(1)}°`;
      const w = context.measureText(text).width + 8 * ratio;
      context.fillStyle = 'rgba(30, 31, 36, 0.85)';
      context.fillRect(center[0] + 10 * ratio, center[1] + 6 * ratio, w, 18 * ratio);
      context.fillStyle = '#ffcf5a';
      context.fillText(text, center[0] + 14 * ratio, center[1] + 20 * ratio);
      context.restore();
    }
  }
}

/** 상태 줄에 보일 카메라 값 */
function describeRig(pose: RigPose): string {
  return `자리 ${pose.position.map((v) => v.toFixed(2)).join(', ')}, 겨누는 곳 ${pose.target.map((v) => v.toFixed(2)).join(', ')}, 시야각 ${pose.fovY.toFixed(1)}°`;
}

/** 상태 줄에 보일 3D 자세 */
function describePose(pose: readonly number[]): string {
  const f = (values: readonly number[], digits: number) => values.map((v) => v.toFixed(digits)).join(', ');
  return `자리 ${f(pose.slice(0, 3), 2)}, 돌림 ${f(pose.slice(3, 6), 1)}°, 크기 ${f(pose.slice(6, 9), 2)}`;
}

/** 상태 줄에 보일 자리 */
function describe(param: TransformParam, [x, y, turn, scale]: Placement): string {
  if (param.space === 'sphere') return `위도 ${x.toFixed(2)}°, 경도 ${y.toFixed(2)}°, 방향 ${(turn * DEG).toFixed(1)}°`;
  return `x ${x.toFixed(2)}, y ${y.toFixed(2)}, 돌린 각 ${(turn * DEG).toFixed(1)}°, 크기 ${scale.toFixed(2)}`;
}

/** 0~1 RGB ↔ `#rrggbb` (색 고르기 칸) */
const toHex = (rgb: readonly number[]): string =>
  `#${rgb.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
const fromHex = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * 튜닝 칸 하나의 속성 칸 (오브젝트 창). 받지 않는 꼴(목록·자리·자세·재질)이면 `null`.
 * 글은 다 쓰고 나서(change), 색·수 끌기는 움직이는 동안(input) 값을 넣는다
 */
function propertyField(param: Param, read: () => unknown, write: (value: string | number | boolean | number[]) => void): { inputs: HTMLElement[]; sync: () => void } | null {
  switch (param.type) {
    case 'text': {
      const input = el('input', 'te-place-field');
      input.type = 'text';
      input.maxLength = param.maxLength;
      input.placeholder = '종류 이름과 번호';
      input.addEventListener('change', () => write(input.value));
      input.addEventListener('keydown', (event) => event.key === 'Enter' && input.blur());
      return { inputs: [input], sync: () => (input.value = String(read() ?? '')) };
    }
    case 'color': {
      const input = el('input', 'te-place-field te-property-color');
      input.type = 'color';
      input.addEventListener('input', () => write(storedColor(fromHex(input.value), param.space)));
      return { inputs: [input], sync: () => (input.value = toHex(displayColor(read() as number[], param.space))) };
    }
    case 'number':
    case 'int': {
      const step = param.type === 'int' ? 1 : (param.step ?? (param.max - param.min) / 100);
      const range = el('input', 'te-property-range');
      const box = el('input', 'te-place-field te-property-number');
      for (const input of [range, box]) {
        input.min = String(param.min);
        input.max = String(param.max);
        input.step = String(step);
      }
      range.type = 'range';
      box.type = 'number';
      range.addEventListener('input', () => write(Number(range.value)));
      box.addEventListener('change', () => {
        const value = Number(box.value);
        if (Number.isFinite(value)) write(Math.min(param.max, Math.max(param.min, param.type === 'int' ? Math.round(value) : value)));
      });
      return {
        inputs: [range, box],
        sync: () => {
          const value = String(read());
          if (document.activeElement !== range) range.value = value;
          if (document.activeElement !== box) box.value = value;
        },
      };
    }
    case 'bool': {
      const input = el('input');
      input.type = 'checkbox';
      input.addEventListener('change', () => write(input.checked));
      return { inputs: [input], sync: () => (input.checked = read() === true) };
    }
    case 'select': {
      const select = el('select', 'te-place-field');
      for (const option of param.options) {
        const item = el('option', undefined, option);
        item.value = option;
        select.append(item);
      }
      select.addEventListener('change', () => write(select.value));
      return { inputs: [select], sync: () => (select.value = String(read())) };
    }
    default:
      return null;
  }
}
