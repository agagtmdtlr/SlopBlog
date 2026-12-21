import { Euler, Matrix4, Mesh, type Object3D, PerspectiveCamera, Quaternion, Raycaster, Scene, Vector2, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { MAIN_CAMERA, type MainCamera } from '../cameraLayout';
import type { HandheldControl } from './handheldModel';
import type { MonitorSource } from './deskMonitor';
import { ENVIRONMENT } from './materials';
import { createDeskScene } from './deskScene';
import { deskGroup } from './deskObjects';
import { FIRST_TIER_KINDS, progressiveRequested } from '../progressive';
import { applyDeskSlot, type DeskSlotKey, type DeskSlots } from './deskMaterials';
import { msUntilNextTick } from '../clockFace';
import { disposeSunShadow, drawSunShadow, fitSunShadow } from './sunShadow';
import { DUST_MOTES, createDustMotes } from './dustMotes';
import { ROOM, WINDOW, renderWindowMask, windowMaskPending } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { disposeScreenShadows, drawScreenShadows, placeScreenShadow, setScreenShadowCount } from './screenShadow';
import { CEILING_LIGHT_AREA } from './ceilingLight';
import { createTitleCardImage } from './titleCardImage';
import { createLofiLoop } from './lofiLoop';
import { screenToSlide, slideToScreen } from './deskMouse';
import { HOME_LIGHT_PAGES, HOME_TUNING, TUNED } from '../tuning';
import { scaledSize } from '../../../../lib/shading/post';
import { FOLLOW_SPRING, type Spring, followTarget, idleShake, stepSpring } from '../cameraShake';
import { defineEditScene, isContentCovered, onEditScenesChanged, RENDER_MODES, type CameraPose, type RenderMode } from '../../../../lib/editable';
import type { DebugLight, DebugView } from '../../../../lib/editable/graphics/debugView';
import { StaticBatcher, batchRequested } from '../../../../lib/shading/batching/staticBatcher';
import { debugControls, loadTrace, profiler } from '../../../../lib/profiler';
import { createTitleMask } from './titleMask';
import { homeNodeShaders, pbrNodeModule } from './pbr';
import { RayPicker } from '../../../../lib/editable/graphics/rayPicker';
import { DUSK, sunColorOf, REFLECTION_STRIP, createDuskRoom, createReflectionStrip, disposeRoom } from './duskRoom';
import { createHoverHint, type HintTarget } from '../hoverHint';
import { createSwivel, dragSwivel, stepSwivel } from '../chairSwivel';
import { watchToneMapping } from './toneMapping';
import { prefersReducedMotion } from '../../canvasArt';

export type { HandheldControl } from './handheldModel';


export interface HandheldViewOptions {
  /** 액정 그림. 다시 그리면 `lcdChanged`를 부른다. */
  readonly lcdCanvas: HTMLCanvasElement;
  /** 상표 자리에 붙일 제목 그림 */
  readonly titleCanvas: HTMLCanvasElement;
  /** 블로그 제목 (책상 위 잡지의 마스트헤드) */
  readonly title: string;
  /** 버튼을 눌렀을 때 (화면은 밀지 않고 눌렀다 뗐을 때) */
  onPress(control: HandheldControl): void;
  /** 화면을 좌우로 밀었을 때. 오른쪽으로 밀면 +1 */
  onSwipe(direction: number): void;
  /** 옆 모니터(`monitor2`) 화면을 눌렀을 때 (다음 콘텐츠로 넘어간다). 옆 모니터는 로파이 반복 그림을 보여 준다 */
  onSideScreen(): void;
  /** 책상 스피커나 라디오를 눌렀을 때 (음악 켜고 끄기, `../../music.ts`) */
  onSpeaker(): void;
  /** 책상 위 키보드 키·마우스·게임기·모니터 버튼을 누르거나 뗄 때 (효과음, `../../clickSounds.ts`) */
  onDeskClick(kind: 'key' | 'mouse' | 'button' | 'monitor', down: boolean): void;
  /** 모니터 위 태엽 로봇을 눌렀을 때 ("위융위융", `../../clickSounds.ts`) */
  onRobot(): void;
  /** 의자를 잡았을 때 ("끼익끼익"을 낼 수 있게, `../../chairCreak.ts`) */
  onChairGrab(): void;
  /** 의자가 돈 프레임마다: 돈 각(rad)과 걸린 시간(초) ("끼익끼익", `../../chairCreak.ts`) */
  onChairTurn(delta: number, dt: number): void;
  /** 책상 밑 선풍기를 켜거나 껐을 때 (바람 소리, `../../fanWind.ts`) */
  onFan(on: boolean): void;
  /** 창이 열린 몫이 바뀐 프레임마다 (0 닫힘 ~ 1 끝까지, 창밖 소리, `../../outsideAmbience.ts`) */
  onWindowOpen(open: number): void;
}

export interface HandheldView {
  lcdChanged(): void;
  /** CRT 모니터 화면에 지금 콘텐츠의 미리 보기를 띄운다 (`deskMonitor.ts`) */
  showOnMonitor(source: MonitorSource): void;
  /** 모니터에 띄운 영상의 새 장면을 다시 그린다 */
  monitorFrameChanged(): void;
  /** 음악이 켜졌는지: 스피커 음량 손잡이와 라디오 눈금판이 그쪽으로 간다 */
  setMusic(on: boolean): void;
  /** 키보드 등으로 누른 버튼을 잠깐 눌린 모양으로 보여 준다. */
  flash(control: HandheldControl): void;
  /**
   * 그리기를 멈추거나 다시 한다. 로딩 덮개가 장면을 다 가린 동안 멈춰 둔다 (가려진 장면을 계속 그리면 느린 기기·GPU 없는 브라우저에서
   * 프레임이 넘어가지 않아 로딩 연출이 멈춘다). 멈춰도 이미 잡힌 한 장은 그린다.
   */
  setPaused(paused: boolean): void;
  /**
   * 장면의 재질(파이프라인)을 미리 컴파일한다 (`renderer.compileAsync`). 첫 그리기가 컴파일을 몰아서 해 멈추는 것을
   * 로딩 막 뒤로 옮긴다 (휴대폰 트레이스에서 첫 약 24초가 거의 멈춰 있었다). 실패해도 그리기는 그대로 컴파일한다.
   */
  warmUp(): Promise<void>;
  /**
   * 점진 공개의 2단: `warmUp`이 건너뛴 작은 소품을 하나씩 컴파일해 나타낸다 (docs/plans/progressiveLoad.md). 그리기는 멈추지 않는다.
   * 끝나면 풀린다. 주소 `?progressive=off`면 처음부터 다 보이고 `warmUp`이 다 컴파일하므로 바로 풀린다.
   */
  revealRest(): Promise<void>;
  /** 프레임마다 실행 틀이 부른다 (`now`: ms). 움직일 것이 있을 때만 그린다 */
  draw(now: number): void;
  /** 입력·타이머를 끊고 장면을 지운다. 렌더러는 실행 틀의 것이라 그대로 둔다 (캔버스만 뗀다) */
  dispose(): void;
}

/** 이만큼(px) 넘게 좌우로 움직여야 누르기가 아니라 밀기로 본다. */
/** 재질 미리 컴파일을 기다리는 가장 긴 시간 (ms). 넘으면 포기하고 그리기가 직접 컴파일한다 */
const WARM_UP_LIMIT_MS = 90_000;
/** 로딩 기록에 따로 적는 첫 그리기 횟수 (`loadTrace`) */
const FIRST_DRAWS = 3;const SWIPE_THRESHOLD = 24;
/** 마우스 버튼을 누른 채 이만큼(px) 넘게 움직이면 누른 채로 마우스를 끈다 (클릭 앤 드래그). 몸체를 잡으면 바로 끈다 */
const MOUSE_DRAG_THRESHOLD = 8;
/**
 * 카메라가 볼 수 있는 가장 먼 거리. 책상과 방은 60 안이지만 창밖 풍경(`outsideView.ts`)의 먼 건물과 뒤 하늘 판(`deskRoom.ts`의 `sky`,
 * 카메라에서 약 220~340)까지 보이게 400으로 늘렸다 (2026-12-13).
 */
const FAR = 400;
/** 편집기 자유 카메라의 가장 먼 거리: 책상에서 멀리 날아가도 장면이 잘리지 않게 늘린다 */
const EDITOR_FAR = 600;
/** 반사띠 방향을 구할 때 쓰는 카메라 거리 (가로로 넓은 화면에서의 거리. 화면 비율이 바뀌어도 반사 방향은 거의 같다) */
const NOMINAL_CAMERA_DISTANCE = 4.6;

/**
 * 게임기 3D 모델을 책상 위에 비스듬히 눕혀 그린다. 바닥에는 그림자만 받는 판을 깔고, 바탕은 투명해 페이지 색이 비친다.
 * 움직일 것이 있을 때만 그린다 (떠다니는 먼지가 있어 움직임 줄이기를 켜지 않았으면 늘 그린다). 버튼·화면 누르기는 레이캐스트로 고른다.
 * 렌더러는 실행 틀이 만든 것을 받는다 (`antialias: false`, `alpha: true`, 메인 페이지 콘텐츠의 `graphics`). 프레임은 실행 틀의 고리가 `draw`로 넘긴다.
 */
export function createHandheldView(container: HTMLElement, renderer: WebGPURenderer, options: HandheldViewOptions): HandheldView {
  // 재질·타깃·후처리는 TSL판이다. 재질은 `usePbrBackend()`를 기다린 뒤 지어진다.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = 'handheld-canvas';
  container.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(MAIN_CAMERA.fovY, 1, 0.1, FAR);
  let disposed = false;

  // 책상 장면 (게임기·학생 책상·소품·시계, `deskScene.ts`). 추상화 보기도 같은 장면을 만든다.
  const deskScene = createDeskScene(options);
  const { root: table, model, floorZ, clock, focusOutline, screenCenter } = deskScene;
  scene.add(table);
  // 점진 공개 (docs/plans/progressiveLoad.md): 1단이 아닌 소품은 숨겨 두어 `warmUp`·첫 그리기·묶음이 건너뛰게 하고, `revealRest`가 하나씩 컴파일해 나타낸다.
  // 숨긴 동안 묶음(`StaticBatcher`)은 이 그룹 아래를 보지 않고, 그림자·그리기도 `visible`로 건너뛴다.
  const progressive = progressiveRequested(typeof location === 'undefined' ? '' : location.search);
  debugControls.flag({ param: 'progressive', on: progressive });
  const laterGroups = progressive
    ? deskScene.deskObjects.filter((o) => !FIRST_TIER_KINDS.has(o.instance.kind)).map((o) => deskGroup(o.instance))
    : [];
  for (const group of laterGroups) group.visible = false;
  const laterSet = new Set<Object3D>(laterGroups);
  /** 아직 나타나지 않은 2단 소품 아래의 것인가 */
  const isHeldBack = (object: Object3D): boolean => {
    for (let node: Object3D | null = object; node; node = node.parent) if (laterSet.has(node) && !node.visible) return true;
    return false;
  };
  const magazineProp = deskScene.prop('magazine');
  const keyboard = deskScene.prop('keyboard');
  const mouse = deskScene.prop('mouse');
  const earphones = deskScene.prop('earphones');
  const monitor = deskScene.prop('monitor');
  // 끌어 여닫는 미닫이 창 (2026-12-14 사용자 요청, `deskWindow.ts`)
  const deskWindow = deskScene.room.window;
  /** 소리 쪽에 마지막으로 알린 창 열린 몫 */
  let windowHeard = deskWindow.open;
  // 옆 모니터 (2026-12-11 사용자 요청: 왼쪽 옆에 하나 더). 배치 파일의 `monitor2`이고, 없으면 한 대만 그린다.
  const sideObject = deskScene.deskObjects.find((o) => o.id === 'monitor2' && o.instance.kind === 'monitor');
  const sideMonitor = sideObject?.instance.kind === 'monitor' ? sideObject.instance.prop : null;
  const monitors = sideMonitor ? [monitor, sideMonitor] : [monitor];
  // 오른쪽 주인공 모니터 화면 오른쪽 아래 플레이 버튼: 누르면 지금 콘텐츠로 들어간다 (2026-12-14 사용자 요청, `../playButton.ts`)
  monitor.setPlayButton(true);
  // 옆 모니터 화면: 로파이 반복 그림 (2026-12-13 사용자 요청, `lofiLoop.ts`). 위 공 모양 웹캠은 모양만 있는 소품이다
  // (렌즈에서 본 방을 띄우던 웹캠 화면은 로파이로 바꾼 뒤 쓰지 않아 2026-12-14 사용자 요청으로 지웠다).
  const lofi = sideMonitor ? createLofiLoop() : null;
  if (lofi) sideMonitor?.show(lofi);
  // 음악 기기: 스피커 한 쌍(`speakerLeft`·`speakerRight`)과 나무 라디오(`radio`, 2026-12-13 사용자 결정: 음악을 켜는 곳).
  // 어느 것을 눌러도 음악을 켜고 끄고, 스피커 음량 손잡이와 라디오 눈금판 불·바늘·손잡이가 함께 움직인다.
  const speakers = deskScene.deskObjects.flatMap((o) => (o.instance.kind === 'speaker' || o.instance.kind === 'radio' ? [o.instance.prop] : []));
  // 책상 밑 바닥 선풍기: 누르면 켜고 끈다 (2026-12-14 사용자 요청, docs/content/home/fan.md "켜고 끄기")
  const fanObject = deskScene.deskObjects.find((o) => o.instance.kind === 'fan');
  const fan = fanObject?.instance.kind === 'fan' ? fanObject.instance.prop : null;
  // 학생 회전의자 (2026-12-14 사용자 요청: 끌어서 일정 범위 돌리기, `../chairSwivel.ts`): 좌판 위가 배치 파일의 돌림에서 ±40° 안에서 돈다.
  // 배치 파일에 없으면 돌릴 것이 없다.
  const chairObject = deskScene.deskObjects.find((o) => o.instance.kind === 'chair');
  const chair = chairObject?.instance.kind === 'chair' ? chairObject.instance.prop : null;
  const chairTurn = createSwivel();
  /** 소리에 알린 의자 각. 움직임 줄이기에서 바로 옮긴 것도 그리는 프레임에서 함께 알린다 */
  let chairHeard = 0;
  // 모니터 화면 빛 (`screenLight.ts`): 화면 가운데·앞쪽(그룹 −y)·화면 평균색 × 튜닝 세기를 모든 소품 재질이 함께 읽는다.
  // 노을 창빛과 같은 재질에서 더해지므로, 세기를 창빛에 맞춰 두어야 둘이 함께 보인다 (docs/content/home/crtMonitor.md "방 빛").
  // 천장 등 (`ceilingLight.ts`, 2026-12-13 사용자 요청)도 모니터 다음 자리에 아래를 보는 판 광원으로 넣는다. 세기·색은 튜닝 `ceilingLight`이고,
  // 유리 갓은 같은 빛을 갓 넓이로 나눈 밝기로 빛난다. 세기가 0이면 자리를 비운다.
  const ceiling = deskScene.ceilingLight;
  /** 책상 면 법선 (월드) */
  table.updateWorldMatrix(true, false);
  const deskNormal = new Vector3(0, 0, 1).transformDirection(table.matrixWorld);
  const placeScreenLights = () => {
    const lit = monitors.slice(0, SCREEN_LIGHTS.positions.length - 1);
    lit.forEach((each, i) => {
      each.group.updateWorldMatrix(true, false);
      SCREEN_LIGHTS.positions[i].copy(each.screenCenter).applyMatrix4(each.group.matrixWorld);
      SCREEN_LIGHTS.normals[i].set(0, -1, 0).transformDirection(each.group.matrixWorld);
      const { r, g, b } = each.screen.average;
      SCREEN_LIGHTS.colors[i].set(r, g, b).multiplyScalar(TUNED.screenLight.intensity);
      // 모니터 빛 그림자 카메라도 같은 자리·앞쪽에 둔다 (자리가 그대로면 아무것도 안 한다)
      placeScreenShadow(i, SCREEN_LIGHTS.positions[i], SCREEN_LIGHTS.normals[i], deskNormal);
    });
    setScreenShadowCount(lit.length);
    const lamp = TUNED.ceilingLight;
    const [r, g, b] = lamp.color;
    const glow = lamp.intensity / CEILING_LIGHT_AREA;
    ceiling.glow.value[0] = r * glow;
    ceiling.glow.value[1] = g * glow;
    ceiling.glow.value[2] = b * glow;
    if (lamp.intensity <= 0) {
      SCREEN_LIGHTS.count.value = lit.length;
      return;
    }
    const i = lit.length;
    const parent = ceiling.group.parent ?? table;
    parent.updateWorldMatrix(true, false);
    SCREEN_LIGHTS.positions[i].copy(ceiling.center).applyMatrix4(parent.matrixWorld);
    SCREEN_LIGHTS.normals[i].set(0, 0, -1).transformDirection(parent.matrixWorld);
    SCREEN_LIGHTS.colors[i].set(r, g, b).multiplyScalar(lamp.intensity);
    SCREEN_LIGHTS.count.value = i + 1;
  };
  placeScreenLights();

  // 책상 위 공기에 떠다니는 먼지. 창으로 든 빛줄기 안에서만 반짝인다 (2026-12-01 사용자 요청).
  // 움직임 줄이기를 켰으면 멈춘 채로 둔다. 지금은 꺼 두었다 (`DUST_MOTES.enabled`, 2026-12-18 사용자 요청: 다듬어 다시 넣기로).
  const dust = DUST_MOTES.enabled ? createDustMotes(floorZ) : null;
  if (dust) table.add(dust.points);


  // 둘레 반사광: 해 질 녘 방(노을 창, 벽의 햇빛 자국, 작은 전등) 환경 큐브 맵을 한 번 그려 모든 파츠 재질에 넣는다.
  // 화면 가운데에서 카메라 시선이 반사되는 방향을 구해, 그 방향을 사선으로 지나는 반사띠 판을 방에 더한다.
  scene.updateMatrixWorld(true);
  // 반사띠는 게임기 액정에서 본 방향으로 구한다 (게임기는 책상 소품으로 남아 있다).
  const display = model.root.getObjectByName('display');
  const lcdCenter = display ? display.getWorldPosition(new Vector3()) : new Vector3();
  const screenNormal = display ? new Vector3(0, 0, 1).transformDirection(display.matrixWorld) : new Vector3(0, 0, 1);
  const toEye = new Vector3(0, -0.06, NOMINAL_CAMERA_DISTANCE).sub(lcdCenter).normalize();
  const reflected = screenNormal.clone().multiplyScalar(2 * screenNormal.dot(toEye)).sub(toEye);
  const room = createDuskRoom([createReflectionStrip({ direction: reflected, ...REFLECTION_STRIP })]);
  const environment = pbrNodeModule().createNodeSceneEnvironment(renderer, room);
  disposeRoom(room);
  ENVIRONMENT.map.value = environment.texture;
  ENVIRONMENT.maxLod.value = environment.maxLod;
  // 노을 창빛·방 빛 (튜닝 `windowSun`): 소품·커튼·창밖·빛줄기가 함께 참조하는 `DUSK.sunColor`를 제자리에서 고친다
  const applyWindowSun = () => {
    sunColorOf(TUNED.windowSun, DUSK.sunColor);
    ENVIRONMENT.intensity.value = TUNED.windowSun.room;
  };
  applyWindowSun();

  // 움직일 것이 있을 때만 그린다. `active`면 다음 `draw`에 한 장 그리고, 그때 아직 움직이면 다음 프레임도 그린다.
  let active = false;
  let paused = false;
  let firstDraws = 0;
  /** `warmUp`이 도는 동안 true: 그리지 않는다 */
  let warming = false;
  let lastTime = 0;
  const focusOffset = new Vector3();
  const viewDirection = new Vector3();
  /** 틀이 숨었거나(크기 0) 편집기의 추상화 보기가 덮었으면 그리지 않는다. 다시 보이면 `resize`·`stopCovering`이 다시 그린다 */
  const hidden = () => !container.clientWidth || !container.clientHeight || isContentCovered('home');
  /**
   * `home:draw-N`은 명령을 보낸 JS 시간뿐이다 (WebGPU는 GPU가 뒤에서 도니 컴파일·그리기 끝이 안 들어간다). 보낸 일이 끝날 때까지를 `home:gpu-N`으로 따로 적는다.
   * 겹치는 단계라 트레이스에서 별도 줄로 나온다. `onSubmittedWorkDone`이 없으면(WebGL2 대체) 적지 않는다.
   */
  const trackGpuDone = (n: number) => {
    const queue = (renderer.backend as { device?: { queue?: { onSubmittedWorkDone?: () => Promise<unknown> } } }).device?.queue;
    if (!queue?.onSubmittedWorkDone) return;
    const end = loadTrace.begin(`home:gpu-${n}`);
    void queue.onSubmittedWorkDone().then(end, end);
  };
  const tick = (now: number) => {
    if (hidden()) {
      active = false;
      return;
    }
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    // 프레임 일을 구간으로 나눠 잰다: `?profile` 표시에 구간마다 시간·WebGL 호출 시간이 붙고, 단추로 구간을 끄고 켠다 (docs/lib/profiler.md "구간 시간").
    let moving = false;
    profiler.time('anim', () => {
      if (model.update(dt)) moving = true;
      if (keyboard.update(dt)) moving = true;
      if (mouse.update(dt)) moving = true;
      for (const each of speakers) if (each.update(dt)) moving = true;
      if (deskWindow.update(dt)) moving = true;
      if (deskWindow.open !== windowHeard) {
        windowHeard = deskWindow.open;
        options.onWindowOpen(windowHeard);
      }
      if (chair && stepSwivel(chairTurn, dt)) {
        chair.swivel.rotation.z = chairTurn.x;
        moving = true;
      }
      if (chair && chairTurn.x !== chairHeard) {
        options.onChairTurn(chairTurn.x - chairHeard, dt);
        chairHeard = chairTurn.x;
      }
      // 편집기 자유 카메라가 있으면 구도 대신 그 자리로 그린다. 아니면 지금 구도에 손에 든 카메라 흔들림을 더한다.
      if (editorPose) applyEditorPose(editorPose);
      else if (!reduceMotion) holdCamera(now / 1000, dt);
      // 마우스를 끄는 동안 카메라가 포인터 쪽으로 고개를 돌려도 마우스가 손가락·포인터 아래에 남게, 움직인 카메라로 다시 잰다
      if (mouseDrag?.moving) dragMouse();
      // 먼지: 초점은 모니터 화면 가운데다. 카메라 시선 방향으로 잰 거리를 넘긴다.
      if (dust) {
        const focus = focusOffset.copy(screenCenter).sub(camera.position).dot(camera.getWorldDirection(viewDirection));
        dust.update(reduceMotion ? 0 : now / 1000, focus);
      }
    });
    // 커튼·창밖: 창으로 든 바람에 천천히 흔들린다. 움직임 줄이기면 바람 없이 늘어진 채로 둔다.
    // 안에서 branch·cloth·drape 구간을 따로 잰다 (`deskRoom.ts`·`deskCurtain.ts`). 그늘 그림은 아래 `winlight`에서 다시 그린다
    if (!reduceMotion) deskScene.room.update(now / 1000);
    if (!reduceMotion) moving = true;
    profiler.time('batch', () => {
      if (batcher.update() || !batchNote) noteBatches();
    });
    // 창빛 가림 그림: 커튼·잎 그늘이 바뀌었으면 장면을 그리기 전에 GPU에서 다시 그린다 (초당 12번까지, `windowLight.ts`)
    profiler.time('winlight', () => renderWindowMask(renderer, now / 1000));
    // 창을 여닫은 뒤 가림 그림이 아직 따라오지 않았으면 (초당 12번 제한) 다음 프레임도 그린다 (움직임 줄이기일 때)
    if (windowMaskPending()) moving = true;
    // 햇빛 그림자: 공용 PBR 재질이 모두 같은 깊이 그림을 읽는다 (`SUN_SHADOW`). 키캡·소품이 움직일 수 있어 그릴 때마다 다시 그린다.
    // 로파이 반복 그림: 장이 바뀌거나 포인터·머그가 움직였을 때만 옆 모니터 화면을 다시 그린다. 움직임 줄이기면 첫 장에 멈추고 머그는 바로 내려앉는다.
    // 머그가 떨어지는 중이면 다음 프레임도 그린다 (docs/content/home/crtMonitor.md "포인터와 머그")
    profiler.time('lofi', () => {
      if (lofi?.update(now / 1000, reduceMotion)) sideMonitor?.frameChanged();
      if (lofi?.busy) moving = true;
    });
    // CRT 모니터 화면: 내용이 바뀌었을 때만 렌더 타깃에 다시 그린다 (`deskMonitor.ts`).
    profiler.time('monitor', () => {
      for (const each of monitors) if (each.render(renderer, now / 1000)) moving = true;
    });
    placeScreenLights();
    profiler.time('shadow', () => {
      drawSunShadow(renderer, scene);
      drawScreenShadows(renderer, scene);
    });
    // 장면·제목 가림·후처리는 `screenPasses.ts`가 구간을 나눠 잰다 (scene·mask·post).
    // 편집기의 렌더 모드(개발 서버에서만)면 후처리 없이 확인용 그림을 그린다. 묶음 대신 원래 메시로 그린다 (재질을 메시마다 바꾸므로)
    const debug = import.meta.env.DEV && renderMode !== 'lit' ? debugView : null;
    if (debug) {
      const mode = renderMode as Exclude<RenderMode, 'lit'>;
      batcher.withSources(() => debug.render(renderer, scene, camera, mode, mode === 'lighting' ? debugLights() : []));
    } else screenPasses.render(renderer, scene, camera, 1);
    active = moving && !paused;
  };
  /** 편집기의 렌더 모드 (docs/tools/editor.md "렌더 모드", 개발 서버에서만). 그리는 모듈은 처음 켤 때 내려받는다 */
  let renderMode: RenderMode = 'lit';
  let debugView: DebugView | null = null;
  const sunMarker = new Vector3();
  /** 광원 보기의 광원 표시: 모니터 화면 빛·천장 등(앞쪽으로 퍼지는 면 광원)과, 창 가운데에서 방으로 드는 노을 창빛 (월드) */
  const debugLights = (): DebugLight[] => {
    const lights: DebugLight[] = [];
    for (let i = 0; i < SCREEN_LIGHTS.count.value; i++) {
      const { x, y, z } = SCREEN_LIGHTS.colors[i];
      lights.push({ position: SCREEN_LIGHTS.positions[i].toArray(), direction: SCREEN_LIGHTS.normals[i].toArray(), color: [x, y, z], radius: 0.4, length: 4 });
    }
    const [y0, y1] = WINDOW.y;
    const [z0, z1] = WINDOW.z;
    table.localToWorld(sunMarker.set(WINDOW.wallX, (y0 + y1) / 2, (z0 + z1) / 2 + floorZ));
    // 해 쪽 방향(`sunDirection`)의 반대가 빛이 나가는 쪽이다. 공은 커튼에 가리지 않게 창에서 조금 방 안으로 들인다
    const [dx, dy, dz] = DUSK.sunDirection.toArray();
    sunMarker.addScaledVector(DUSK.sunDirection, -2);
    lights.push({ position: sunMarker.toArray(), direction: [-dx, -dy, -dz], color: [DUSK.sunColor[0], DUSK.sunColor[1], DUSK.sunColor[2]], radius: 0.8, length: 14 });
    return lights;
  };
  const setRenderMode = (mode: RenderMode) => {
    if (mode === renderMode) return;
    renderMode = mode;
    // 배포 빌드에서는 이 분기가 사라져 그리는 모듈이 번들에 들지 않는다
    if (import.meta.env.DEV && mode !== 'lit' && !debugView) {
      void import('../../../../lib/editable/graphics/debugView').then(({ createDebugView }) => {
        debugView ??= createDebugView();
        invalidate();
      });
    }
    invalidate();
  };
  const invalidate = () => {
    if (active || paused || hidden()) return;
    lastTime = performance.now();
    active = true;
  };

  const outline = focusOutline;
  // 제목 카드 그림: 글꼴을 다 불러오면 그려지고 다시 그린다
  const titleImage = createTitleCardImage(options.title, () => invalidate());
  // 제목을 앞에서 가리는 모니터 위 태엽 로봇 (2026-12-13 사용자 요청: 로봇을 키워 글자를 가리는 연출). 배치 파일에 없으면 가리지 않는다.
  const robotObject = deskScene.deskObjects.find((o) => o.instance.kind === 'robot');
  const robot = robotObject?.instance.kind === 'robot' ? robotObject.instance.prop : null;
  const titleMask = robot ? createTitleMask(robot.group, robot.meshes) : null;

  // 드로우콜 줄이기 (2026-12-14 사용자 요청, docs/lib/batching.md): 오래 멈춘 소품 메시를 재질이 같은 것끼리 한 메시로 이어 그린다.
  // 제목을 가리는 로봇은 가림 그림이 따로 그리므로 묶지 않는다. 편집기가 열려 있어도 묶는다 (2026-12-14: 편집기를 연 채 프로파일러를 보면
  // 묶음이 꺼져 있어 줄어든 것이 안 보였다). 편집기 픽셀 고르기는 묶음을 잠시 풀고, 고르기 상자는 숨긴 구성원도 본다(`traverseIntended`).
  // 주소에 `?batch=off`면 끈다 (비교용). 프로파일러(`?profile`)에 지금 묶음 수를 적는다.
  const robotParts = new Set<object>();
  robot?.group.traverse((object) => robotParts.add(object));
  for (const mesh of robot?.meshes ?? []) robotParts.add(mesh);
  const batchWanted = batchRequested(typeof location === 'undefined' ? '' : location.search);
  debugControls.flag({ param: 'batch', on: batchWanted });
  const batcher = new StaticBatcher(table, { exclude: (mesh) => robotParts.has(mesh) });
  batcher.setEnabled(batchWanted);
  let batchNote = '';
  const noteBatches = () => {
    const { batches, batched } = batcher.stats;
    const text = batchWanted ? `${batches}  mesh ${batched}  saved ${batched - batches}` : 'off';
    if (text === batchNote) return;
    batchNote = text;
    profiler.note('BATCH', text);
  };

  // 스크린 패스: 기본 체인은 SSAO → 창 틈새 햇빛이 공기 중에 보이는 부피 빛줄기 (2026-12-01 사용자 요청). 순서와 값은 `../tuning.json`에 있다.
  // 피사계 심도(게임기 몸체가 걸친 깊이는 선명하게, 책상·잡지는 흐리게, 2026-11-30 사용자 요청)는 기본 체인에서 뺐고 편집기에서 넣을 수 있다.
  // 넣으면 책상 위 시계의 숫자 창은 초점 구간 밖이어도 읽히게 선명하게 둔다.
  const screenPasses = homeNodeShaders().screenPasses.createHandheldNodeScreenPasses(
    table,
    floorZ,
    screenCenter,
    outline,
    (target) => clock.display.getWorldPosition(target),
    titleImage,
    titleMask,
  );


  // 카메라 자리: 처음부터 지금 구도(rest)에 둔다. 로딩 화면은 페이지 전체를 덮는 노이즈라 카메라는 움직이지 않는다 (2026-12-06 사용자 요청).
  const reduceMotion = prefersReducedMotion();
  const rest = { position: new Vector3(), quaternion: new Quaternion() };
  /** 편집기 자유 카메라 자리 (docs/tools/editor.md "카메라 바꾸기"). 있으면 구도 대신 이 자리로 그린다 */
  let editorPose: CameraPose | null = null;
  /** 화면 확대를 바꾼다 (바뀔 때만 투영을 다시 만든다) */
  const setZoom = (zoom: number) => {
    if (camera.zoom === zoom) return;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  };
  /** 지금 구도의 확대: 손에 든 카메라가 흔들릴 폭만큼 키운다 */
  const restZoom = () => (reduceMotion ? 1 : 1 + TUNED.handheldCamera.overscan);
  /** 먼 면을 바꾼다 (바뀔 때만 투영을 다시 만든다. 후처리는 매 프레임 `camera.far`를 읽는다) */
  const setFar = (far: number) => {
    if (camera.far === far) return;
    camera.far = far;
    camera.updateProjectionMatrix();
  };
  const applyEditorPose = (pose: CameraPose) => {
    setFar(EDITOR_FAR);
    setZoom(1);
    camera.position.set(...pose.position);
    camera.quaternion.set(...pose.orientation);
    camera.updateMatrixWorld();
  };
  const placeCamera = () => {
    camera.position.copy(rest.position);
    camera.quaternion.copy(rest.quaternion);
  };

  // 손에 든 카메라 (2026-12-06 사용자 요청, `../cameraShake.ts`): 지금 구도에 은은한 손떨림·숨과 포인터 쪽 고개를 더한다.
  // 움직임 줄이기를 켰거나 편집기 자유 카메라를 쓰는 동안에는 더하지 않는다. 화면은 `overscan`만큼 키워 흔들려도 가장자리가 비지 않게 한다.
  const follow = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 } } satisfies Record<string, Spring>;
  let followGoal = { yaw: 0, pitch: 0 };
  const shakeTurn = new Euler(0, 0, 0, 'YXZ');
  const shakeQuaternion = new Quaternion();
  const shakeForward = new Vector3();
  const holdCamera = (seconds: number, dt: number) => {
    const tuned = TUNED.handheldCamera;
    const idle = idleShake(seconds, tuned);
    stepSpring(follow.yaw, followGoal.yaw, dt, FOLLOW_SPRING.frequency, FOLLOW_SPRING.damping);
    stepSpring(follow.pitch, followGoal.pitch, dt, FOLLOW_SPRING.frequency, FOLLOW_SPRING.damping);
    shakeTurn.set(idle.pitch + follow.pitch.x, idle.yaw + follow.yaw.x, idle.roll);
    camera.quaternion.copy(rest.quaternion).multiply(shakeQuaternion.setFromEuler(shakeTurn));
    shakeForward.set(0, 0, -1).applyQuaternion(rest.quaternion);
    camera.position.copy(rest.position).addScaledVector(shakeForward, idle.push);
  };
  /** 포인터가 있는 쪽(화면 -1~1, 위가 +)으로 고개를 돌릴 목표. 화면을 벗어나면 정면 */
  const aimAt = (px: number, py: number) => {
    followGoal = followTarget(px, py, TUNED.handheldCamera.follow);
  };
  const onWindowPointer = (event: PointerEvent) => {
    if (reduceMotion || !event.isPrimary) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    aimAt(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
  };
  const onPageLeave = () => aimAt(0, 0);
  window.addEventListener('pointermove', onWindowPointer);
  window.addEventListener('pointerdown', onWindowPointer);
  document.documentElement.addEventListener('mouseleave', onPageLeave);
  window.addEventListener('blur', onPageLeave);
  /** 햇빛 깊이 그림을 맞출 때 쓰는 넓은 카메라 (흔들려도 가장자리 그림자가 잘리지 않게) */
  const shadowView = new PerspectiveCamera();

  const deskPoint = table.localToWorld(new Vector3(0, 0, floorZ));
  // 그림자를 받는 방 상자 (책상 판 좌표, 방 높이는 책상 윗면 기준이라 `floorZ`만큼 내린다)
  const shadowRoom = {
    min: new Vector3(ROOM.left, ROOM.front, ROOM.floor + floorZ),
    max: new Vector3(ROOM.right, ROOM.back, ROOM.ceiling + floorZ),
    worldToRoom: table.matrixWorld.clone().invert(),
  };
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 메인 카메라 (튜닝 `camera`, 배치 파일 `layout.json`): 소품과 따로 선 자리. 화면 위쪽은 책상 면 법선 (편집기 자유 카메라와 같은 기준)
    const main = TUNED.camera as unknown as MainCamera;
    camera.fov = main.fovY;
    camera.up.copy(deskNormal);
    camera.position.set(...main.position);
    camera.lookAt(...main.target);
    rest.position.copy(camera.position);
    rest.quaternion.copy(camera.quaternion);
    camera.zoom = editorPose ? 1 : restZoom();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // 햇빛 깊이 그림은 지금 구도에 보이는 책상 면을 덮게 맞춘다. 손에 든 카메라가 흔들려도 덮게 시야를 조금 넓혀 잰다.
    shadowView.copy(camera);
    shadowView.zoom = 0.9;
    shadowView.updateProjectionMatrix();
    fitSunShadow([shadowView], deskPoint, deskNormal, shadowRoom);
    placeCamera();
    // 먼지 크기는 메인 패스를 그리는 크기(내부 해상도, `post.renderScale`) 기준이다.
    const buffer = renderer.getDrawingBufferSize(new Vector2());
    dust?.resize(scaledSize(buffer.x, buffer.y, TUNED.post.renderScale)[1], (camera.fov * Math.PI) / 180);
    // 먼지 상자는 쉬는 구도(흔들림 없는 메인 카메라)의 시야 중 초점(모니터) 깊이 구간을 덮는다.
    if (dust && !editorPose) {
      table.updateMatrixWorld();
      dust.fit(camera, focusOffset.copy(screenCenter).sub(camera.position).dot(camera.getWorldDirection(viewDirection)));
    }
    invalidate();
  };
  // 편집기의 오브젝트 모드에서 고를 수 있는 것 (docs/tools/editor.md).
  // 상자는 오브젝트 제 방향(크기는 뺀 자리·회전) 좌표로 잰다. 월드 축이나 판 축 상자는 기운 판·돌린 소품 때문에 부풀어 몸에 붙지 않는다.
  // 크기를 빼므로 상자 크기는 월드 단위다.
  // 재질 슬롯 (튜닝 `materials`의 `material` 값). 바뀌면 그 재질의 uniform을 바꾼다.
  const deskMat = deskScene.prop('deskMat');
  const calendar = deskScene.prop('calendar');
  const phone = deskScene.prop('phone');
  const slots: DeskSlots = { ...magazineProp.slots, ...keyboard.slots, ...mouse.slots, ...deskMat.slots, ...calendar.slots };
  const editables = deskScene.editables;
  const viewProjection = new Matrix4();
  // 픽셀 고르기: 책상 장면만 번호 그림으로 그린다 (먼지 점은 빠진다). 지난 프레임을 그린 카메라 그대로 쓴다.
  // 고르기: WebGL은 번호 그림 한 픽셀을 읽고, WebGPU는 동기로 읽을 수 없어 광선을 쏜다 (단계 8d, `rayPicker.ts`).
  const picker = new RayPicker();
  const stopEditing = defineEditScene({
        content: 'home',
        canvas: () => (renderer.domElement.isConnected ? renderer.domElement : null),
        viewProjection: () => viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
        pick: (x, y, limit) => batcher.withSources(() => picker.pick(table, camera, deskScene.pickTargets, x, y, limit)),
        objects: () => editables,
        camera: {
          current: () => {
            // 지금 구도(rest)의 자리와 보는 방향 (카메라는 -Z를 본다)
            const forward = new Vector3(0, 0, -1).applyQuaternion(rest.quaternion);
            return { position: rest.position.toArray(), forward: forward.toArray() };
          },
          override: (pose) => {
            editorPose = pose;
            if (pose) applyEditorPose(pose);
            else {
              setFar(FAR);
              setZoom(restZoom());
              placeCamera();
              camera.updateMatrixWorld();
            }
            invalidate();
          },
          fovY: () => (camera.fov * Math.PI) / 180,
          // 책상 장면은 판째 눕혀 있다(`POSE.tiltX`): 월드 +Y가 아니라 책상 면 법선을 위로 삼아야 둘러볼 때 책상이 기울어 보이지 않는다
          up: () => deskNormal.toArray(),
        },
        // 렌더 모드 (개발 서버에서만): 광원 보기는 광원 세기·색 페이지만 넘긴다
        renderModes: import.meta.env.DEV ? { supported: RENDER_MODES, lightPages: HOME_LIGHT_PAGES, set: setRenderMode } : undefined,
      });
  const stopCovering = onEditScenesChanged(() => invalidate());
  // 편집기에서 값을 바꾸면 다시 그린다 (먼지가 멈춰 있으면 움직일 것이 없어 그리지 않으므로).
  // 소품 자리가 바뀌면 `followTuning`이 옮기고(종류의 `place`), 잡지가 움직이면 무더기도 다시 떨어뜨려 쌓는다.
  const stopFollowing = deskScene.follow();
  // PBR 재질의 톤 매핑 (튜닝 `toneMapping`, 2026-12-13 사용자 선택: AgX)
  const stopToneMapping = watchToneMapping();
  const stopTuning = HOME_TUNING.onChange((change) => {
    if (change.page === 'handheldCamera' && !editorPose) setZoom(restZoom());
    // 카메라 값이 바뀌면 다시 놓는다 (햇빛 그림자 범위·먼지 크기도 함께). 모니터를 옮겨도 카메라는 그대로다 (초점만 `follow`가 고친다).
    if (change.page === 'camera' || (change.page === 'post' && change.key === 'renderScale')) resize();
    if (change.page === 'windowSun') applyWindowSun();
    if (change.page === 'materials') {
      const slot = slots[change.key as DeskSlotKey] ?? earphones.slots[change.key as DeskSlotKey];
      if (slot) applyDeskSlot(slot, change.key as DeskSlotKey);
    }
    invalidate();
  });
  // 시계: 0.5초 경계마다 시각을 읽어 숫자나 콜론이 바뀌었을 때만 다시 그린다. 움직임 줄이기를 켰으면 콜론은 깜빡이지 않는다.
  let clockTimer = 0;
  const tickClock = () => {
    const now = new Date();
    // 스탠드 달력도 여기서 날짜를 읽어 날이 바뀔 때만, 스마트폰 잠금 화면은 분이 바뀔 때만 다시 그린다.
    const ticked = clock.update(now, !reduceMotion);
    const turned = calendar.update(now);
    if (phone.update(now) || turned || ticked) invalidate();
    clockTimer = window.setTimeout(tickClock, msUntilNextTick(now) + 5);
  };
  tickClock();
  void earphones.loaded.then(invalidate);
  void deskScene.prop('discs').loaded.then(invalidate);
  void magazineProp.loaded.then(invalidate);
  void deskMat.loaded.then(invalidate);
  void deskScene.room.loaded.then(invalidate);
  for (const each of monitors) void each.loaded.then(invalidate);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  // 누르기: 버튼은 누르는 순간 움직이고 동작한다. 화면은 뗄 때 밀었는지 눌렀는지 가린다.
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  /** 누른 곳: 게임기 버튼·화면, 모니터 화면·버튼, 또는 책상 위 키보드의 키캡·마우스 버튼 */
  type Target =
    | { kind: 'handheld'; control: HandheldControl }
    | { kind: 'monitor'; control: HandheldControl; side: boolean }
    | { kind: 'key'; mesh: Mesh }
    | { kind: 'mouse'; mesh: Mesh; button: boolean }
    | { kind: 'speaker' }
    | { kind: 'robot' }
    | { kind: 'fan' }
    | { kind: 'chair' }
    | { kind: 'window' };
  const speakerMeshes = new Set<object>(speakers.flatMap((each) => each.pickables));
  const pickables: object[] = [
    ...model.pickables,
    ...keyboard.keys,
    ...mouse.grabbables,
    ...speakerMeshes,
    ...(robot?.meshes ?? []),
    ...(fan?.pickables ?? []),
    ...(chair?.meshes ?? []),
    deskWindow.handle,
  ];
  /** 모니터 메시 → 그 모니터 */
  const monitorMeshes = new Map<object, typeof monitor>();
  for (const each of monitors)
    void each.loaded.then(() => {
      pickables.push(...each.pickables);
      for (const mesh of each.pickables) monitorMeshes.set(mesh, each);
    });
  const robotMeshes = new Set<object>(robot?.meshes ?? []);
  const fanMeshes = new Set<object>(fan?.pickables ?? []);
  const keyMeshes = new Set<object>(keyboard.keys);
  const mouseButtons = new Set<object>(mouse.buttons);
  const mouseParts = new Set<object>(mouse.grabbables);
  const chairMeshes = new Set<object>(chair?.meshes ?? []);
  // 의자에 걸친 옷은 따로 불러온다: 다 오면 의자처럼 잡히고 다시 그린다
  void chair?.garment.then((meshes) => {
    if (disposed) return;
    pickables.push(...meshes);
    for (const mesh of meshes) chairMeshes.add(mesh);
    invalidate();
  });
  /** 마지막으로 고른 곳 (월드). 의자를 잡은 곳이 손가락을 따라가게 돌림 빠르기를 구하고, 마우스를 잡은 곳을 기억한다 */
  const lastHit = new Vector3();
  /** 마지막으로 고른 모니터 화면 자리 (`DeskMonitor.screenUv`: u 왼쪽 → 오른쪽, v 아래 → 위) */
  const lastScreenUv = new Vector2();
  /** 포인터 자리 → 화면 -1~1 (`pointer`) */
  const toPointer = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  };
  const pick = (event: PointerEvent): Target | null => {
    toPointer(event.clientX, event.clientY);
    raycaster.setFromCamera(pointer, camera);
    // 아직 나타나지 않은 2단 소품은 누를 수 없다 (레이캐스트는 `visible`을 보지 않는다)
    const hit = raycaster.intersectObjects(pickables as never[], false).find((each) => !isHeldBack(each.object));
    if (!hit) return null;
    lastHit.copy(hit.point);
    if (chairMeshes.has(hit.object)) return { kind: 'chair' };
    if (keyMeshes.has(hit.object)) return { kind: 'key', mesh: hit.object as Mesh };
    if (mouseParts.has(hit.object)) return { kind: 'mouse', mesh: hit.object as Mesh, button: mouseButtons.has(hit.object) };
    if (speakerMeshes.has(hit.object)) return { kind: 'speaker' };
    if (robotMeshes.has(hit.object)) return { kind: 'robot' };
    if (fanMeshes.has(hit.object)) return { kind: 'fan' };
    if (hit.object === deskWindow.handle) return { kind: 'window' };
    const hitMonitor = monitorMeshes.get(hit.object);
    if (hitMonitor) {
      hitMonitor.screenUv(hit, lastScreenUv);
      const pressed = hitMonitor.controlAt(hit);
      return pressed ? { kind: 'monitor', control: pressed, side: hitMonitor === sideMonitor } : null;
    }
    const control = model.controlAt(hit);
    return control ? { kind: 'handheld', control } : null;
  };

  /**
   * 창 끌기 (2026-12-14 사용자 요청: 마우스로 끌어 창문을 열고 닫는다): 누른 순간 움직이는 짝이 닫힘·끝까지 열림일 때의 자리를 화면에 옮겨
   * 그 사이를 미는 방향(`ax`·`ay`, px)으로 삼는다. 포인터가 그 방향으로 간 몫만큼 열린 몫이 바뀐다 (카메라가 어디서 보든 손을 따라간다).
   */
  type WindowDrag = { open: number; ax: number; ay: number; length2: number; moved: boolean };
  const screenPoint = new Vector3();
  const windowDrag = (): WindowDrag => {
    const rect = renderer.domElement.getBoundingClientRect();
    const [a, b] = deskWindow.track.map((local) => {
      screenPoint.copy(local);
      deskWindow.group.localToWorld(screenPoint).project(camera);
      return [(screenPoint.x * 0.5 + 0.5) * rect.width, (0.5 - screenPoint.y * 0.5) * rect.height] as const;
    });
    let ax = b[0] - a[0];
    let ay = b[1] - a[1];
    // 화면에서 거의 겹쳐 보이면 가로로 밀어 여닫는다 (틀 너비 절반 = 끝까지)
    if (ax * ax + ay * ay < 400) {
      ax = -rect.width / 2;
      ay = 0;
    }
    return { open: deskWindow.open, ax, ay, length2: ax * ax + ay * ay, moved: false };
  };
  /** 창을 끌기 시작했다고 보는 거리 (px): 넘으면 말풍선을 숨긴다 */
  const WINDOW_DRAG_START = 6;

  let down: { id: number; target: Target; x: number; y: number; drag: WindowDrag | null } | null = null;
  /** 왼쪽 모니터 화면 속 포인터를 마지막으로 고른 화면 자리(`lastScreenUv`)로 옮기고, 책상 마우스도 맞는 자리에 둔다 */
  const pointLofiAtScreen = () => {
    if (!lofi) return;
    const u = lastScreenUv.x * 2 - 1;
    const v = lastScreenUv.y * 2 - 1;
    lofi.point(u, v);
    mouse.place(...screenToSlide(u, v));
    invalidate();
  };
  /**
   * 왼쪽 모니터 화면의 머그를 바로 눌러 끄는 중인지 (2026-12-15 사용자 요청: "왼쪽 모니터의 스크린 커피 클릭하고 드래그해도 안옮겨져").
   * 누른 곳이 머그면 집고, 끄는 동안 화면 속 포인터가 실제 포인터를 따라가며, 떼면 놓는다 (다음 콘텐츠로 넘기지 않는다).
   * 끄는 사건은 레이캐스트가 들어 프레임마다 한 번만 고른다
   */
  let screenGrab: { event: PointerEvent | null; frame: number } | null = null;
  const screenGrabStep = () => {
    if (!screenGrab) return;
    screenGrab.frame = 0;
    const event = screenGrab.event;
    screenGrab.event = null;
    if (!event) return;
    const target = pick(event);
    // 화면 밖으로 나가면 마지막 자리에 둔다
    if (target?.kind === 'monitor' && target.side && target.control === 'screen') pointLofiAtScreen();
  };
  /**
   * 책상 마우스 끌기 (2026-12-14 사용자 요청: 마우스를 잡고 끌면 일정 범위 안에서 움직인다, docs/content/home/mouse.md "끌어 옮기기").
   * 몸체를 잡으면 바로, 버튼을 누른 채 `MOUSE_DRAG_THRESHOLD`를 넘게 움직이면 누른 채로 끈다 (모니터 속 클릭 앤 드래그). 끄는 동안의 포인터 자리(화면 px)를 둔다
   */
  let mouseDrag: { clientX: number; clientY: number; moving: boolean } | null = null;
  const dragMouse = () => {
    if (!mouseDrag) return;
    camera.updateMatrixWorld();
    toPointer(mouseDrag.clientX, mouseDrag.clientY);
    raycaster.setFromCamera(pointer, camera);
    if (!mouse.drag(raycaster.ray)) return;
    // 왼쪽 모니터 속 포인터가 책상 마우스를 따라간다 (2026-12-14 사용자 요청)
    lofi?.point(...slideToScreen(mouse.slide.x, mouse.slide.y));
    invalidate();
  };
  /** 의자를 끄는 중: 누를 때의 목표 각과, 잡은 곳이 1 라디안 돌 때 화면에서 가로로 움직이는 거리(px) */
  let chairDrag: { start: number; pixelsPerRadian: number } | null = null;
  const chairPivot = new Vector3();
  const chairAxis = new Vector3();
  const grabbed = new Vector3();
  const turned = new Vector3();
  /** 잡은 곳(`lastHit`)을 기둥 축으로 조금 돌렸을 때 화면에서 가로로 움직이는 거리로 라디안당 픽셀을 구한다 */
  const chairPixelsPerRadian = (): number => {
    if (!chair) return 0;
    const step = 0.05;
    chair.swivel.updateWorldMatrix(true, false);
    chairPivot.setFromMatrixPosition(chair.swivel.matrixWorld);
    chairAxis.set(0, 0, 1).transformDirection(chair.swivel.matrixWorld);
    turned.copy(lastHit).sub(chairPivot).cross(chairAxis).negate().multiplyScalar(step).add(lastHit);
    grabbed.copy(lastHit).project(camera);
    turned.project(camera);
    return (((turned.x - grabbed.x) / 2) * renderer.domElement.getBoundingClientRect().width) / step;
  };
  const release = () => {
    if (screenGrab) {
      if (screenGrab.frame) cancelAnimationFrame(screenGrab.frame);
      screenGrab = null;
      lofi?.press(false);
      renderer.domElement.style.cursor = '';
    }
    if (down?.target.kind === 'window') deskWindow.release();
    if (down?.target.kind === 'chair' || down?.target.kind === 'window') renderer.domElement.style.cursor = '';
    chairDrag = null;
    if (down?.target.kind === 'key') options.onDeskClick('key', false);
    // 버튼은 끄는 동안에도 눌려 있다 (클릭 앤 드래그): 뗄 때 소리를 내고, 모니터 속 머그를 집고 있었으면 놓는다
    if (down?.target.kind === 'mouse' && down.target.button) {
      options.onDeskClick('mouse', false);
      lofi?.press(false);
    }
    if (mouseDrag) {
      mouse.drop();
      mouseDrag = null;
      renderer.domElement.style.cursor = '';
    }
    if (down?.target.kind === 'handheld' && down.target.control !== 'screen') options.onDeskClick('button', false);
    if (down?.target.kind === 'monitor' && down.target.control !== 'screen') options.onDeskClick('monitor', false);
    if (down?.target.kind === 'fan') options.onDeskClick('monitor', false);
    if (down?.target.kind === 'handheld') model.hold(down.target.control, false);
    else if (down?.target.kind === 'key') keyboard.hold(down.target.mesh, false);
    else if (down?.target.kind === 'mouse') mouse.hold(down.target.mesh, false);
    down = null;
    invalidate();
  };
  // 말풍선 안내 (`../hoverHint.ts`, 2026-12-13 사용자 요청): 포인터 아래 누를 수 있는 것의 쓰는 법. 편집기 자유 카메라에서는 띄우지 않는다.
  const hint = createHoverHint(container);
  const hintTarget = (target: Target | null): HintTarget | null => {
    if (!target || editorPose || paused) return null;
    if (target.kind === 'mouse') return { kind: 'mouse', button: target.button };
    if (target.kind === 'window') return { kind: 'window', open: deskWindow.open > 0.5 };
    return target.kind === 'key' ? { kind: target.kind } : target;
  };
  /** 틀 좌표의 포인터 자리 */
  const inFrame = (event: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const target = pick(event);
    if (!target) return;
    event.preventDefault();
    // 터치는 올려 둘 포인터가 없으니 누른 곳의 안내를 잠깐 보인다. 화면을 누르면 밀 수도 있으니 마우스는 숨긴다.
    const tapped = hintTarget(target);
    if (event.pointerType !== 'mouse' && tapped) {
      const at = inFrame(event);
      hint.tap(tapped, at.x, at.y);
    } else if (target.kind === 'chair' || target.kind === 'window' || ((target.kind === 'handheld' || target.kind === 'monitor') && target.control === 'screen')) hint.hide();
    down = { id: event.pointerId, target, x: event.clientX, y: event.clientY, drag: target.kind === 'window' ? windowDrag() : null };
    if (target.kind === 'window') renderer.domElement.style.cursor = 'grabbing';
    try {
      renderer.domElement.setPointerCapture(event.pointerId);
    } catch {
      // 붙잡지 못해도 누르기는 된다.
    }
    if (target.kind === 'key') options.onDeskClick('key', true);
    if (target.kind === 'key') keyboard.hold(target.mesh, true);
    else if (target.kind === 'mouse') {
      // 버튼은 누르고, 어디를 잡았든 끌 준비를 한다 (몸체는 바로 끈다)
      if (target.button) {
        options.onDeskClick('mouse', true);
        mouse.hold(target.mesh, true);
        // 모니터 속 포인터가 머그 위면 집는다
        lofi?.press(true);
      }
      mouse.grab(lastHit);
      mouseDrag = { clientX: event.clientX, clientY: event.clientY, moving: !target.button };
      if (mouseDrag.moving) renderer.domElement.style.cursor = 'grabbing';
    } else if (target.kind === 'chair') {
      chairDrag = { start: chairTurn.goal, pixelsPerRadian: chairPixelsPerRadian() };
      options.onChairGrab();
      renderer.domElement.style.cursor = 'grabbing';
    } else if (target.kind === 'speaker') options.onSpeaker();
    else if (target.kind === 'robot') {
      robot?.blink();
      options.onRobot();
    } else if (target.kind === 'fan') {
      // 스위치 딸깍은 모니터 누름 단추 소리를 쓴다
      options.onDeskClick('monitor', true);
      if (fan) {
        const on = fan.toggle();
        hint.setFan(on);
        options.onFan(on);
      }
    } else if (target.kind === 'window') {
      // 누르기만 해서는 움직이지 않는다 (끌어야 여닫힌다)
    }
    else if (target.kind === 'monitor') {
      if (target.control !== 'screen') {
        options.onDeskClick('monitor', true);
        options.onPress(target.control);
      } else if (target.side && lofi) {
        // 왼쪽 모니터 화면: 누른 자리로 화면 속 포인터를 옮기고 (터치는 올려 둘 수 없어 여기서), 머그 위면 집는다
        pointLofiAtScreen();
        lofi.press(true);
        if (lofi.play.held) {
          screenGrab = { event: null, frame: 0 };
          hint.hide();
          renderer.domElement.style.cursor = 'grabbing';
        }
      }
    } else if (target.control !== 'screen') {
      model.hold(target.control, true);
      if (target.kind === 'handheld') options.onDeskClick('button', true);
      options.onPress(target.control);
    }
    invalidate();
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!down || event.pointerId !== down.id) return;
    const { target, x, y } = down;
    const grabbed = screenGrab !== null;
    release();
    // 머그를 끌어 놓았다: 넘기기·다음 콘텐츠가 아니다
    if (grabbed) return;
    if (target.kind === 'key' || target.kind === 'mouse' || target.kind === 'speaker' || target.kind === 'robot' || target.kind === 'fan' || target.kind === 'chair' || target.kind === 'window' || target.control !== 'screen') return;
    const dx = event.clientX - x;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(event.clientY - y)) options.onSwipe(Math.sign(dx));
    else {
      const again = pick(event);
      if (!again || (again.kind !== 'handheld' && again.kind !== 'monitor') || again.kind !== target.kind || again.control !== 'screen') return;
      if (target.kind === 'monitor' && target.side) {
        if (again.kind === 'monitor' && again.side) options.onSideScreen();
      } else if (target.kind === 'handheld') options.onPress('screen');
      // 주인공 모니터 화면은 눌러도 열리지 않는다. 밀어 넘기기만 하고 열기는 PLAY 버튼으로만 (2026-12-14 사용자 결정: "PLAY 버튼으로만 열기")
    }
  };
  // 올려 두기: 레이캐스트는 프레임마다 한 번만 (움직임 사건을 모아 마지막 자리로 고른다)
  let hoverEvent: PointerEvent | null = null;
  let hoverFrame = 0;
  const hoverStep = () => {
    hoverFrame = 0;
    const event = hoverEvent;
    hoverEvent = null;
    if (!event || down) return;
    const target = pick(event);
    // 실제 포인터를 왼쪽 모니터 화면에 올리면 화면 속 포인터가 그 자리로 따라오고, 책상 마우스도 맞는 자리로 옮긴다
    // (2026-12-14 사용자 요청: "왼쪽 모니터 스크린에 실제 마우스 포인터가 호버되면 스크린의 마우스 포인터와 동기화", docs/content/home/crtMonitor.md "포인터와 머그")
    if (lofi && target?.kind === 'monitor' && target.side && target.control === 'screen') pointLofiAtScreen();
    const dragOnly = target?.kind === 'monitor' && !target.side && target.control === 'screen';
    renderer.domElement.style.cursor = !target ? '' : dragOnly || target.kind === 'chair' || target.kind === 'window' || (target.kind === 'mouse' && !target.button) ? 'grab' : 'pointer';
    const at = inFrame(event);
    hint.hover(hintTarget(target), at.x, at.y);
  };
  /** 창을 끄는 중이면 포인터가 미는 방향으로 간 몫만큼 열린 몫을 바꾼다 */
  const dragWindow = (event: PointerEvent, drag: WindowDrag, from: { x: number; y: number }) => {
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (!drag.moved && dx * dx + dy * dy > WINDOW_DRAG_START * WINDOW_DRAG_START) {
      drag.moved = true;
      hint.hide();
    }
    deskWindow.drag(drag.open + (dx * drag.ax + dy * drag.ay) / drag.length2);
    invalidate();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (down && mouseDrag && event.pointerId === down.id && down.target.kind === 'mouse') {
      mouseDrag.clientX = event.clientX;
      mouseDrag.clientY = event.clientY;
      const far = Math.hypot(event.clientX - down.x, event.clientY - down.y) >= MOUSE_DRAG_THRESHOLD;
      if (!mouseDrag.moving) {
        if (!far) return;
        // 버튼을 누른 채 움직였다: 누른 채로 끈다 (클릭 앤 드래그, 모니터 속 머그를 옮긴다)
        mouseDrag.moving = true;
        renderer.domElement.style.cursor = 'grabbing';
      }
      // 터치로 잡을 때 띄운 안내는 끌기 시작하면 걷는다
      if (far) hint.hide();
      dragMouse();
      return;
    }
    if (down?.drag && event.pointerId === down.id) {
      dragWindow(event, down.drag, down);
      return;
    }
    if (screenGrab && down && event.pointerId === down.id) {
      screenGrab.event = event;
      screenGrab.frame ||= requestAnimationFrame(screenGrabStep);
      return;
    }
    // 의자 끌기: 가로로 끈 만큼 돌 목표를 옮기고 그리기를 깨운다. 움직임 줄이기면 출렁임 없이 바로 그 자리로
    if (chairDrag && down && event.pointerId === down.id) {
      chairTurn.goal = dragSwivel(chairDrag.start, event.clientX - down.x, chairDrag.pixelsPerRadian);
      if (reduceMotion) {
        chairTurn.x = chairTurn.goal;
        chairTurn.v = 0;
        if (chair) chair.swivel.rotation.z = chairTurn.x;
      }
      invalidate();
      return;
    }
    if (down || !event.isPrimary) return;
    // 터치·펜은 올려 둘 수 없다 (누를 때 `tap`으로 보인다)
    if (event.pointerType !== 'mouse') return;
    hoverEvent = event;
    hoverFrame ||= requestAnimationFrame(hoverStep);
  };
  const onPointerLeave = () => {
    hoverEvent = null;
    hint.hide();
  };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  // 터치로 마우스·의자·창을 끄는 동안 브라우저가 그 손짓을 화면 밀기(스크롤·당겨서 새로 고침)·확대로 가져가 끌기가 끊기지 않게 막는다
  // (가져가면 pointercancel). 마우스는 잡는 순간부터 막는다: pointerdown이 touchstart보다 먼저 와서 `mouseDrag`로 가린다. 다른 곳을 누른 손짓은 그대로 둔다.
  const onTouchStart = (event: TouchEvent) => {
    if (mouseDrag && event.cancelable) event.preventDefault();
  };
  const onTouchMove = (event: TouchEvent) => {
    if ((mouseDrag || chairDrag || down?.drag || screenGrab) && event.cancelable) event.preventDefault();
  };
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  const flashTimers = new Set<number>();

  /** 미리 컴파일하는 동안 렌더러에 걸어 둘 타깃 (`undefined`면 컴파일 중이 아니다) */
  let compileTarget: ReturnType<typeof screenPasses.sceneTarget> | undefined;
  /**
   * `object`의 재질을 실제로 그릴 타깃(멀티샘플·깊이 형식)에 맞춰 미리 컴파일한다. 타깃을 안 걸면 캔버스용 파이프라인이 만들어져
   * 첫 그리기가 모두 다시 만든다 (2026-12-15에 고침). three.js는 사이사이 쉬면서 렌더러의 지금 타깃을 다시 읽으므로 끝날 때까지 걸어 둔다:
   * 그 사이 그린 프레임은 `draw`가 끝에 되돌려 놓는다.
   */
  const compile = async (object: Object3D, targetScene: Scene | null = null): Promise<void> => {
    compileTarget = screenPasses.sceneTarget(renderer);
    renderer.setRenderTarget(compileTarget);
    try {
      await renderer.compileAsync(object, camera, targetScene);
    } finally {
      compileTarget = undefined;
      renderer.setRenderTarget(null);
    }
  };

  return {
    async warmUp() {
      // 컴파일하는 동안 그리면 그리기가 같은 재질을 동기로 짓느라 미리 컴파일이 아무것도 못 한다 (2026-12-15 휴대폰 트레이스:
      // `home:compile`과 `home:draw-1`이 둘 다 약 31초). 끝날 때까지 그리지 않는다.
      warming = true;
      let giveUp: ReturnType<typeof setTimeout> | undefined;
      try {
        const timedOut = new Promise<'timeout'>((resolve) => {
          giveUp = setTimeout(() => resolve('timeout'), WARM_UP_LIMIT_MS);
        });
        const result = await Promise.race([compile(scene).then(() => 'done' as const), timedOut]);
        // 포기했으면 트레이스 머리에 남긴다: 이후 `home:draw-N`에 컴파일이 섞여 들어간다
        if (result === 'timeout') loadTrace.setInfo('warmUp', `포기 (${WARM_UP_LIMIT_MS}ms)`);
      } catch (error) {
        console.warn('재질 미리 컴파일에 실패했습니다', error);
      } finally {
        clearTimeout(giveUp);
        warming = false;
        invalidate();
      }
    },
    async revealRest() {
      if (!laterGroups.length) return;
      const end = loadTrace.begin('home:tier2');
      let finished = false;
      try {
        for (const group of laterGroups) {
          if (disposed) return;
          // `compileAsync`는 보이는 것만 훑고 그 훑기는 부르는 즉시 동기로 끝난다. 켰다가 바로 꺼서 그동안 그리기가 이 소품을 건드리지 않게 한다.
          group.visible = true;
          const compiling = compile(group, scene);
          group.visible = false;
          try {
            await compiling;
          } catch (error) {
            console.warn('소품 미리 컴파일에 실패했습니다', error);
          }
          if (disposed) return;
          group.visible = true;
          invalidate();
          // 다음 소품 전에 한 프레임 쉰다: 나타난 소품이 그려지고 입력이 처리된다
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
        finished = true;
      } finally {
        for (const group of laterGroups) group.visible = true;
        end();
        if (finished) loadTrace.mark('home:tier2-done');
      }
    },
    draw(now) {
      if (!active || warming) return;
      if (compileTarget !== undefined) renderer.setRenderTarget(null);
      // 첫 그리기는 파이프라인(셰이더) 컴파일이 몰려 오래 걸린다. 따로 재어 로딩 기록에 남긴다 (docs/lib/loadTrace.md)
      if (firstDraws < FIRST_DRAWS) {
        const n = ++firstDraws;
        loadTrace.time(`home:draw-${n}`, () => tick(now));
        trackGpuDone(n);
      } else tick(now);
      if (compileTarget !== undefined) renderer.setRenderTarget(compileTarget);
    },
    setPaused(value) {
      paused = value;
      if (paused) hint.hide();
      else invalidate();
    },
    lcdChanged() {
      model.lcdChanged();
      invalidate();
    },
    showOnMonitor(source) {
      monitor.show(source);
      invalidate();
    },
    monitorFrameChanged() {
      monitor.frameChanged();
      invalidate();
    },
    setMusic(on) {
      for (const each of speakers) each.setOn(on);
      hint.setMusic(on);
      invalidate();
    },
    flash(control) {
      model.hold(control, true);
      invalidate();
      const timer = window.setTimeout(() => {
        flashTimers.delete(timer);
        model.hold(control, false);
        invalidate();
      }, 140);
      flashTimers.add(timer);
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('pointermove', onWindowPointer);
      window.removeEventListener('pointerdown', onWindowPointer);
      document.documentElement.removeEventListener('mouseleave', onPageLeave);
      window.removeEventListener('blur', onPageLeave);
      stopFollowing();
      stopTuning();
      stopToneMapping();
      stopCovering();
      stopEditing();
      picker.dispose();
      batcher.dispose();
      profiler.note('BATCH', null);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      cancelAnimationFrame(hoverFrame);
      hint.dispose();
      window.clearTimeout(clockTimer);
      active = false;
      for (const timer of flashTimers) window.clearTimeout(timer);
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          const material = object.material as {
            map?: { dispose(): void } | null;
            uniforms?: { uMap?: { value: { dispose(): void } | null } };
            dispose(): void;
          };
          material.map?.dispose();
          material.uniforms?.uMap?.value?.dispose();
          material.dispose();
        }
      });
      screenPasses.dispose();
      debugView?.dispose();
      disposeSunShadow();
      disposeScreenShadows();
      environment.dispose();
      ENVIRONMENT.map.value = null;
      ENVIRONMENT.intensity.value = 0;
      canvas.remove();
    },
  };
}
