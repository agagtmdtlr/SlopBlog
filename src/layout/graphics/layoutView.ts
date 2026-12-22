import { defineEditScene, type CameraPose, type EditScene, type EditableObject, type EditableRig, type Vec3 } from '../../lib/editable';
import { ScenePicker } from '../../lib/editable/gpu/scenePicker';
import { GpuContext, GpuDevice } from '../../lib/gpu';
import { Matrix4, normalize } from '../../lib/math';
import { RenderContext } from '../../lib/render';
import { Node, Scene, SceneLights } from '../../lib/scene';
import { installShading } from '../../lib/shading/wgsl';
import type { LayoutSceneView } from '../contents';
import { RATIOS, clipToRect, guideLines, planPose, stripCells, type Rect } from '../frames';
import { createCameraRig } from './cameraRig';

/** 자유 카메라·평면도의 가장 먼 거리 */
const FAR = 200;
const NEAR = 0.01;
/** 바탕색 (sRGB 0~1, CSS `#f4f1ea`) */
const PAPER: Vec3 = [0xf4 / 255, 0xf1 / 255, 0xea / 255];
/** 비율 띠의 바탕색 (CSS) */
const STRIP = '#dcd7cc';
/** 평면도에서 카메라 개체 위로 적어도 더 물러날 거리 */
const PLAN_ABOVE_RIG = 4;
/** 위 앞에서 오는 빛 하나와 고른 둘레빛 (three 길 추상화 보기의 해 1.6·둘레빛 1.4) */
const SUN_DIRECTION = normalize([-1, 2, 3]) as Vec3;
const SUN = 1.6;
const AMBIENT = 1.4;
/** 카메라 개체의 편집 대상 id (콘텐츠 오브젝트 id와 겹치지 않게) */
export const RIG_IDS = { eye: 'layout-main-camera', target: 'layout-camera-target' } as const;

/** 추상화 보기 화면의 단추들 */
export interface LayoutViewControls {
  /** 작업 화면을 그리는 창구 (편집기가 원점 그리드를 더한다. 비율 띠에는 나오지 않는다) */
  readonly render: RenderContext;
  /** 평면도(위에서 내려다보기)를 켜고 끈다. 켜졌는지 돌려준다 */
  togglePlan(): boolean;
  /** 구도 안내선을 켜고 끈다. 켜졌는지 돌려준다 */
  toggleGuides(): boolean;
  /** 자유 카메라 시점을 콘텐츠 카메라 값으로 넣는다. 자유 카메라가 아니면 넣지 않고 false */
  cameraFromView(): boolean;
  /** 켜면 편집 장면을 덮고 그리고, 끄면 멈춘다 (장면과 렌더러는 남겨 다시 켤 때 바로 나온다). 처음에는 꺼져 있다 */
  setActive(active: boolean): void;
}

/** render 층이 그릴 한 프레임 (실행 틀 약속 꼴 `FrameView`, 추상화 보기는 실행 틀을 가져오지 않는다) */
type FrameView = Parameters<RenderContext['render']>[0];

/** 작업 화면·비율 띠 칸 카메라 하나 (월드, 세로 시야각은 도) */
interface ViewCamera {
  position: Vec3;
  target: Vec3;
  up: Vec3;
  fovY: number;
}

/** 캔버스 하나에 그리는 render 층 창구 (작업 화면, 비율 띠 칸마다 하나. 장치는 함께 쓴다) */
interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly render: RenderContext;
}

/**
 * 추상화 보기의 그리기 (docs/tools/abstractView.md): 콘텐츠 등록부가 만든 가벼운 장면(scene 노드)을 gpu 길 render 층으로 그리고 편집 장면으로 올린다 (포팅 단계 7).
 *
 * - **작업 화면(위):** 고르기·손잡이·자유 카메라가 여기서만 된다. 카메라는 편집기 자유 카메라 > 평면도 > 콘텐츠 구도 차례다.
 * - **비율 띠(아래):** PC 화면 비율(4:3 메인 페이지 틀·16:9·16:10)에서 콘텐츠 카메라가 보이는 모습을 작게 나란히 그린다 (같은 자리, 비율만 다름).
 *   칸마다 캔버스 하나이고, 작업 화면과 같은 GPU 장치를 쓴다 (`GpuDevice.alongside`).
 * - **안내선:** 콘텐츠 구도로 볼 때 삼분할 선·안전 여백·가운데 표시(메인 페이지는 게임기 액정 가운데 ✕)를 겹친다.
 * - **카메라 개체:** 콘텐츠 카메라를 몸체·절두체·겨누는 곳으로 장면에 그려 오브젝트처럼 고르고 끈다 (`cameraRig.ts`).
 *   자유 카메라·평면도로 볼 때만 그린다: 콘텐츠 구도와 비율 띠는 그 카메라로 보는 것이라 그리지 않는다.
 *
 * 빛은 위 앞에서 오는 하나와 고른 둘레빛뿐이다. 손에 든 카메라의 흔들림·확대(overscan)는 넣지 않는다.
 */
export async function createLayoutView(container: HTMLElement, content: string, view: LayoutSceneView): Promise<LayoutViewControls> {
  const work = layer(container, 'layout-work');
  const strip = layer(container, 'layout-strip');
  strip.style.background = STRIP;

  const workCanvas = document.createElement('canvas');
  work.append(workCanvas);
  const device = await GpuDevice.create(workCanvas, { onLost: (message) => console.error(`추상화 보기: WebGPU 장치를 잃었습니다 (${message})`) });
  const lights = new SceneLights().setSun(SUN_DIRECTION, [SUN, SUN, SUN]).setAmbient([AMBIENT, AMBIENT, AMBIENT], [AMBIENT, AMBIENT, AMBIENT]);
  const surface = (canvas: HTMLCanvasElement, backend: GpuDevice): Surface => {
    const render = new RenderContext(new GpuContext(backend));
    installShading(render);
    render.lights = lights;
    return { canvas, render };
  };
  const main = surface(workCanvas, device);
  const cells = RATIOS.map(() => {
    const canvas = document.createElement('canvas');
    strip.append(canvas);
    return surface(canvas, device.alongside(canvas));
  });
  const workGuides = overlay(work);
  const stripGuides = overlay(strip);

  const scene = new Scene('layout');
  const rig = createCameraRig();
  // 고르기 뿌리: 콘텐츠 장면과 카메라 개체 (카메라 개체는 월드 좌표라 콘텐츠 뿌리 밖에 둔다)
  const world = new Node('layout-world');
  world.add(view.root, rig.root);
  scene.add(world);
  for (const s of [main, ...cells]) s.render.addScene(scene);

  const camera: ViewCamera = { position: [0, 0, 1], target: [0, 0, 0], up: [0, 1, 0], fovY: 30 };
  let editorPose: CameraPose | null = null;
  let plan = false;
  /** 평면도가 적어도 물러날 거리 (켤 때 카메라 개체가 들어오게 잰다) */
  let planMin = 0;
  /** 평면도의 세로 시야각 (도, 켤 때의 콘텐츠 시야각). 카메라 개체의 시야각을 바꿔도 평면도는 확대되지 않는다 */
  let planFov = 30;
  let guides = true;

  /** 콘텐츠 카메라 자리 */
  const composed = (): ViewCamera => {
    const framed = view.frame();
    return { position: [...framed.position], target: [...framed.target], up: [...framed.up], fovY: framed.fovY };
  };
  /** 작업 화면 카메라: 자유 카메라 > 평면도 > 콘텐츠 구도 */
  const placeCamera = () => {
    Object.assign(camera, composed());
    if (editorPose) {
      const rotation = new Matrix4().makeRotationFromQuaternion(editorPose.orientation);
      const forward = rotation.transformDirection([0, 0, -1]);
      const [px, py, pz] = editorPose.position;
      camera.position = [px, py, pz];
      camera.target = [px + forward[0], py + forward[1], pz + forward[2]];
      camera.up = rotation.transformDirection([0, 1, 0]);
    } else if (plan) {
      camera.fovY = planFov;
      const pose = planPose(view.plan(), (planFov * Math.PI) / 180, planMin);
      camera.position = [...pose.position];
      camera.target = [...pose.target];
      camera.up = [...pose.up];
    }
    const framed = view.frame();
    rig.update({ position: [...framed.position], target: [...framed.target], up: [...framed.up], fovY: framed.fovY });
    rig.root.visible = !composing();
  };
  /** 카메라 개체가 평면도 화면 안(세로 시야의 85%)에 들어오는 거리: 판 위 높이에, 판 가운데에서 비껴 난 만큼 그 깊이에서 보이게 */
  const rigPlanDistance = () => {
    const surface = view.plan();
    const n = surface.normal;
    const p = view.frame().position;
    const eye = [p[0] - surface.center[0], p[1] - surface.center[1], p[2] - surface.center[2]];
    const height = eye[0] * n[0] + eye[1] * n[1] + eye[2] * n[2];
    const offset = Math.hypot(eye[0] - n[0] * height, eye[1] - n[1] * height, eye[2] - n[2] * height);
    const fov = (planFov * Math.PI) / 180;
    return height + Math.max(PLAN_ABOVE_RIG, offset / (0.85 * Math.tan(fov / 2)));
  };
  /** 콘텐츠 구도로 보고 있는지 (작업 화면의 안내선은 그때만) */
  const composing = () => !editorPose && !plan;

  const frameView = (c: ViewCamera): FrameView => ({
    camera: { position: c.position, target: c.target, up: c.up, fovY: (c.fovY * Math.PI) / 180, near: NEAR, far: FAR },
    environment: { lightDirection: SUN_DIRECTION, lightColor: [SUN, SUN, SUN], skyColor: [AMBIENT, AMBIENT, AMBIENT], groundColor: [AMBIENT, AMBIENT, AMBIENT], background: PAPER },
  });
  /** 투영 × 뷰 (열 우선 16, WebGPU 깊이) */
  const viewProjectionOf = (c: ViewCamera, aspect: number): number[] => {
    const projection = new Matrix4().makePerspective((c.fovY * Math.PI) / 180, aspect, NEAR, FAR);
    return Array.from(projection.multiply(new Matrix4().makeView(c.position, c.target, c.up)).elements);
  };

  let rects: Rect[] = [];
  const resize = () => {
    const width = work.clientWidth;
    const height = work.clientHeight;
    if (width && height) sizeOverlay(workGuides, width, height);
    const stripWidth = strip.clientWidth;
    const stripHeight = strip.clientHeight;
    if (stripWidth && stripHeight) {
      sizeOverlay(stripGuides, stripWidth, stripHeight);
      rects = stripCells(stripWidth, stripHeight, RATIOS.map((r) => r.aspect));
      rects.forEach((rect, i) => {
        const style = cells[i].canvas.style;
        style.left = `${rect.x}px`;
        style.top = `${rect.y}px`;
        style.width = `${Math.max(1, rect.width)}px`;
        style.height = `${Math.max(1, rect.height)}px`;
        style.visibility = rect.width < 2 || rect.height < 2 ? 'hidden' : 'visible';
      });
    }
    placeCamera();
  };

  const focusPoint = (c: ViewCamera, rect: Rect) => {
    const [x, y, z] = view.focus();
    const m = viewProjectionOf(c, rect.width / Math.max(1, rect.height));
    const clip: [number, number, number, number] = [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
      m[3] * x + m[7] * y + m[11] * z + m[15],
    ];
    return clipToRect(clip, rect);
  };
  const drawGuides = (context: CanvasRenderingContext2D, rect: Rect, c: ViewCamera) => {
    const { thirds, safe } = guideLines(rect);
    context.save();
    context.strokeStyle = 'rgba(40, 38, 44, 0.45)';
    context.lineWidth = 1;
    context.setLineDash([4, 4]);
    for (const [x1, y1, x2, y2] of thirds) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    context.strokeStyle = 'rgba(192, 57, 43, 0.6)';
    context.setLineDash([]);
    context.strokeRect(safe.x, safe.y, safe.width, safe.height);
    const focus = focusPoint(c, rect);
    if (focus) {
      const [fx, fy] = focus;
      const r = Math.max(4, Math.min(rect.width, rect.height) * 0.03);
      context.strokeStyle = 'rgba(192, 57, 43, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(fx - r, fy - r);
      context.lineTo(fx + r, fy + r);
      context.moveTo(fx + r, fy - r);
      context.lineTo(fx - r, fy + r);
      context.stroke();
    }
    context.restore();
  };

  const drawStrip = () => {
    const context = stripGuides.getContext('2d')!;
    context.clearRect(0, 0, strip.clientWidth, strip.clientHeight);
    context.font = '12px system-ui, sans-serif';
    context.fillStyle = '#3a3640';
    const content = composed();
    // 비율 띠는 콘텐츠 카메라로 보는 것이라 카메라 개체를 그리지 않는다
    const shown = rig.root.visible;
    rig.root.visible = false;
    rects.forEach((rect, i) => {
      if (rect.width < 2 || rect.height < 2) return;
      cells[i].render.render(frameView(content));
      // 좁은 틀은 이름을 틀 너비에 맞춰 줄인다
      context.fillText(RATIOS[i].label, rect.x, rect.y - 5, rect.width);
      if (guides) drawGuides(context, rect, content);
    });
    rig.root.visible = shown;
  };

  let raf = 0;
  const tick = () => {
    if (editorPose) placeCamera();
    main.render.render(frameView(camera));
    const context = workGuides.getContext('2d')!;
    context.clearRect(0, 0, work.clientWidth, work.clientHeight);
    if (guides && composing()) drawGuides(context, { x: 0, y: 0, width: work.clientWidth, height: work.clientHeight }, camera);
    drawStrip();
    raf = requestAnimationFrame(tick);
  };

  // 카메라 개체: 몸체(자리)와 겨누는 곳이 같은 콘텐츠 카메라 값을 나눠 쓴다
  const axes = (): readonly [Vec3, Vec3, Vec3] => {
    const { normal: n, up: u } = view.plan();
    const x = normalize([u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]]) as Vec3;
    return [x, [...u], [...n]];
  };
  const rigPart = (part: EditableRig['part']): EditableRig => ({
    part,
    page: view.cameraPage,
    get: () => {
      const framed = view.frame();
      return { position: [...framed.position], target: [...framed.target], fovY: framed.fovY };
    },
    set: (pose) => view.setFrame(pose),
    axes,
    // 그 카메라로 보는 동안 끌면 보는 화면이 함께 움직여 끌기가 엉킨다
    locked: () => (composing() ? '카메라 개체는 평면도나 자유 카메라(오른쪽 끌기, F)에서 끈다. 지금은 그 카메라로 보고 있다.' : null),
  });
  const rigObjects: EditableObject[] = [
    { id: RIG_IDS.eye, label: '메인 카메라', group: '카메라', bounds: () => rig.bodyBounds(), rig: rigPart('eye') },
    { id: RIG_IDS.target, label: '겨누는 곳', group: '카메라', bounds: () => rig.markerBounds(), rig: rigPart('target') },
  ];
  const pickTargets = [...view.pickTargets, { id: RIG_IDS.eye, node: rig.body }, { id: RIG_IDS.target, node: rig.marker }];

  const workAspect = () => work.clientWidth / Math.max(1, work.clientHeight);
  // 고르기: 누른 점에서 광선을 쏴 등록부 장면만 훑는다 (WebGPU는 한 픽셀을 동기로 읽을 수 없다)
  const picker = new ScenePicker();
  const editScene: EditScene = {
    content,
    cover: true,
    canvas: () => (workCanvas.isConnected ? workCanvas : null),
    viewProjection: () => viewProjectionOf(camera, workAspect()),
    pick: (x, y, limit) => picker.pick(world, pickTargets, viewProjectionOf(camera, workAspect()), x, y, limit),
    objects: () => [...view.editables, ...rigObjects],
    camera: {
      // 자유 카메라는 지금 보는 자리(콘텐츠 구도나 평면도)에서 시작한다
      current: () => ({
        position: [...camera.position],
        forward: [camera.target[0] - camera.position[0], camera.target[1] - camera.position[1], camera.target[2] - camera.position[2]],
      }),
      override: (pose) => {
        editorPose = pose;
        placeCamera();
      },
      fovY: () => (camera.fovY * Math.PI) / 180,
      // 책상 장면은 판째 눕혀 있다: 월드 +Y가 아니라 판 법선을 위로 삼아야 둘러볼 때 책상이 기울어 보이지 않는다
      up: () => [...view.plan().normal],
    },
  };
  // 꺼져 있는 동안에도 값은 따라간다 (그래픽스에서 옮긴 자리가 켜는 순간 맞아 있게)
  view.follow(() => {}, placeCamera);
  const observer = new ResizeObserver(resize);
  observer.observe(work);
  observer.observe(strip);
  let stopEditing: (() => void) | null = null;

  return {
    render: main.render,
    togglePlan() {
      plan = !plan;
      // 켤 때 한 번 잰다: 카메라 개체를 끄는 동안 평면도가 따라 움직이면 끌기가 어긋난다
      if (plan) {
        planFov = view.frame().fovY;
        planMin = rigPlanDistance();
      }
      placeCamera();
      return plan;
    },
    toggleGuides() {
      guides = !guides;
      return guides;
    },
    cameraFromView() {
      if (!editorPose) return false;
      const forward = new Matrix4().makeRotationFromQuaternion(editorPose.orientation).transformDirection([0, 0, -1]);
      view.setCamera(editorPose.position, forward);
      return true;
    },
    setActive(active) {
      if (active === (stopEditing !== null)) return;
      if (stopEditing) {
        cancelAnimationFrame(raf);
        stopEditing();
        stopEditing = null;
        return;
      }
      resize();
      stopEditing = defineEditScene(editScene);
      tick();
    },
  };
}

function layer(container: HTMLElement, className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  container.append(element);
  return element;
}

/** 캔버스 위에 겹치는 2D 그림판 (누르기는 아래 캔버스로 지나간다) */
function overlay(parent: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'layout-guides';
  parent.append(canvas);
  return canvas;
}

function sizeOverlay(canvas: HTMLCanvasElement, width: number, height: number): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0);
}
