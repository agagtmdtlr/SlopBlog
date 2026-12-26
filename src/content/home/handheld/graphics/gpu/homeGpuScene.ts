import { qualitySettings, TextureUsage, type GpuContext, type GpuTexture } from '../../../../../lib/gpu';
import { Matrix4, type Vec3 } from '../../../../../lib/math';
import type { CameraPose, DebugLight } from '../../../../../lib/editable';
import { ShadowFeature, type RenderContext } from '../../../../../lib/render';
import { Material, Mesh, Scene, SceneLights, type Node } from '../../../../../lib/scene';
import { installShading } from '../../../../../lib/shading/wgsl';
import { createRansomCanvas } from '../../../../../lib/ransomText';
import type { HandheldScene } from '../../../../../lib/handheld/model';
import { resourceCache } from '../../../../../lib/resourceCache';
import { debugControls } from '../../../../../lib/profiler/debugControls';
import type { FrameView } from '../../../../../runtime/frame';
import { drawSunsetSky } from '../../../sunsetSky';
import type { MainCamera } from '../../cameraLayout';
import { CEILING_LIGHT_AREA, CEILING_LIGHT_CENTER } from '../../look/ceilingLight';
import { DUSK_SKY_SIZE, reflectionDirection, reflectionStripFrame } from '../../look/duskEnvironment';
import { deskSceneNodes, type DeskSceneNodes } from '../../look/deskNodes';
import { HOME_LIGHT_MASK, HOME_ROOM, SUN_ON_DESK } from '../../look/homeLights';
import { HOME_WEAR_REF, syncHomeSceneMaterial } from '../../look/homeSceneMaterial';
import { syncHomeUnlitMaterial } from '../../look/homeUnlit';
import type { SteamUniforms } from '../../look/mug';
import { MONITOR, MONITOR_SCREEN_CENTER } from '../../look/monitor';
import { WINDOW } from '../../look/room';
import { shadowTriangles, WINDOW_MASK_SIZE, drawWindowHole } from '../../look/windowMask';
import { POSE } from '../../layout';
import { runPaintJob, wearJob } from '../../paintJobs';
import { TUNED } from '../../tuning';
import { enableCurtainMask, type CurtainMaskGpu } from './curtainMask';
import { enableDuskEnvironment } from './duskEnvironment';
import { enableScreenShadow, type ScreenShadowGpu } from './screenShadow';
import { HOME_TYPES } from './homeTypes';
import { HomeOutside } from './homeOutside';
import { MonitorScreen } from './homeScreens';
import { createLofiLoop, type LofiLoop } from '../lofiLoop';
import { createSwivel, stepSwivel, type Swivel } from '../../chairSwivel';
import { homeUnlitMaterial } from '../../look/homeUnlit';
import { windowHandleGeometry } from '../../look/window';
import type { ImageTexture } from '../../../../../lib/texture';
import type { CurtainShadow } from '../../look/windowMask';
import { blankLcd, homeHandheld, loadBedding, loadEarphones, loadGarment, loadMonitor, loadSitter } from './homeModels';
import { SEATED, SITTER, poseArms, sitterHeadPose } from '../../look/chairSitter';
import { WindowMaskFeature } from './windowMaskFeature';
import { TitleMaskFeature } from './titleMaskFeature';
import { HomeCamera, followPointer } from './homeCamera';
export { connectHomePost } from './homePost';
import type { HomePostSource } from './homePost';


/** 튜닝 `toneMapping.mapping` → 프레임 uniform `tone` 종류 */
const TONE_KINDS: Record<string, 0 | 1 | 2> = { aces: 0, agx: 1, none: 2 };
/**
 * 메인 방의 gpu 길 장면 (docs/plans/webgpuPort/homePort.md H5): three 없는 장면 트리(`look/deskNodes.ts`) 한 벌을 render 층으로 그린다.
 * 빛 값은 `look/homeLights.ts`와 튜닝에 있다: 노을 창빛(해)과 그 그림자, 창빛 가림 그림(커튼 그늘 포함),
 * 노을 방 환경 큐브 맵, 모니터 화면 빛 둘과 천장 등(판 광원)과 화면 빛 그림자, 커튼 비침 가림 그림, 해진 느낌 그림.
 * 장면 속 물건 누르기는 `homeTouch.ts`(고르기)와 `homeInput.ts`(포인터 손짓)가 한다. 아직 없는 것: 편집기 연결, 게임기 액정 반사띠.
 */
export class HomeGpuScene {
  readonly scene = new Scene('home');
  readonly nodes: DeskSceneNodes;
  private readonly lights = new SceneLights();
  private readonly shadow = new ShadowFeature({ size: SUN_SHADOW.size * qualitySettings().shadowScale, depthBias: 0, slopeBias: 0, redraw: 'changed', cull: 'none' });
  private readonly windowMask: WindowMaskFeature;
  private readonly screenShadow: ScreenShadowGpu;
  private readonly curtainMask: CurtainMaskGpu;
  /** 제목을 앞에서 가리는 로봇의 깊이 그림 (후처리 제목 카드가 읽는다) */
  readonly titleMask: TitleMaskFeature;
  private readonly materials: Material[] = [];
  /** 창밖 이웃 지붕·전깃줄·나뭇가지 (하늘 판 앞, 잎 그늘을 창빛 가림 그림에 넣는다) */
  readonly outside: HomeOutside;
  /** 모니터 화면 (배치 이름 → 화면). 주인공 `monitor`는 콘텐츠 미리 보기와 플레이 버튼, 옆 `monitor2`는 로파이 반복 그림 */
  readonly screens = new Map<string, MonitorScreen>();
  /** 옆 모니터의 로파이 반복 그림 (포인터·머그는 누르기가 움직인다) */
  readonly lofi: LofiLoop | null;
  /** 모니터마다 불러온 모델 메시와 화면 유리 (배치 이름 → 메시, 누르기가 쓴다) */
  readonly monitorParts = new Map<string, { readonly meshes: readonly Mesh[]; readonly screen: Mesh | null }>();
  /** 창을 끄는 고르기 판 (그리지 않는다) */
  readonly windowHandle: Mesh;
  /** 의자 돌림 (끌면 목표가 바뀌고 프레임마다 용수철로 따라간다, `../../chairSwivel.ts`) */
  readonly chairTurn: Swivel = createSwivel();
  /** 의자에 앉은 로봇의 목 관절 노드 (다 불러오면 생긴다, `look/chairSitter.ts`) */
  private sitterNeck: Node | null = null;
  private sitterJoints: ReadonlyMap<string, Node> | null = null;
  private curtainShadow: readonly CurtainShadow[] | null = null;
  private readonly wear: GpuTexture;
  /** 책상 면 법선 (월드, 편집기 자유 카메라가 위로 삼는다) */
  readonly deskUp: Vec3;
  /** 책상 위 휴대용 게임기 (공용 모델의 scene 판) */
  readonly handheld: HandheldScene;
  /** 게임기 액정 그림 (액정 캔버스를 다시 그리면 `needsUpdate()`) */
  readonly lcd: ImageTexture;
  /** 모델을 다 불러와 단 때 (못 불러온 것은 빈 채로 둔다) */
  readonly ready: Promise<void>;
  /** 편집기 자유 카메라 자리 (있는 동안 구도 대신 이 자리로 그린다, `homeGpuView.ts`의 편집 창구) */
  editorPose: CameraPose | null = null;
  /** 손에 든 메인 카메라 (포인터는 `followPointer`로 잇는다) */
  readonly camera = new HomeCamera();
  private lastSeconds: number | null = null;
  private cameraPosition: Vec3 = [0, 0, 0];
  private readonly batchToggle: { dispose(): void };
  private disposed = false;

  constructor(
    private readonly render: RenderContext,
    title: string,
    onError: (error: unknown) => void = (error) => console.warn(error),
    /** 게임기 액정·제목 스티커 그림 (메인 페이지가 그린다. 없으면 빈 액정과 제목 글자) */
    skin: { readonly lcdCanvas: HTMLCanvasElement; readonly titleCanvas: HTMLCanvasElement } = { lcdCanvas: blankLcd(), titleCanvas: createRansomCanvas(title, { letterSize: 72 }) },
  ) {
    installShading(render);
    for (const type of HOME_TYPES) render.materials.register(type);
    this.nodes = deskSceneNodes(title);
    this.scene.add(this.nodes.root);
    this.nodes.root.updateWorld();
    this.deskUp = normalized(this.nodes.root.worldMatrix.transformDirection([0, 0, 1]));
    const handheld = homeHandheld(skin.lcdCanvas, skin.titleCanvas);
    this.handheld = handheld.model;
    this.lcd = handheld.lcd;
    this.nodes.object('handheld')?.node.add(this.handheld.root);
    for (const { id, instance } of this.nodes.objects) {
      if (instance.kind !== 'monitor') continue;
      const screen = new MonitorScreen();
      instance.node.add(screen.glow);
      this.screens.set(id, screen);
    }
    this.screens.get('monitor')?.setPlayButton(true);
    const side = this.screens.get('monitor2');
    this.lofi = side ? createLofiLoop() : null;
    if (side && this.lofi) side.show(this.lofi);
    this.ready = this.loadModels(onError);
    const room = this.nodes.room;
    this.windowHandle = new Mesh(windowHandleGeometry(), homeUnlitMaterial({ color: [0, 0, 0], label: 'window handle' }));
    this.windowHandle.visible = false;
    room.window.root.add(this.windowHandle);
    this.outside = new HomeOutside({ mesh: room.sky, texture: room.skyMaterial.texture('map') as ImageTexture }, { direction: SUN_WORLD, ambient: DUSK_AMBIENT.sky });
    room.root.add(this.outside.root);
    this.collectMaterials(this.nodes.root);

    // 해: 판 좌표의 해 쪽(`SUN_ON_DESK`)을 판 기울기만큼 돌린 월드 방향, 색은 튜닝 `windowSun`
    this.lights.setAmbient(DUSK_AMBIENT.sky, DUSK_AMBIENT.ground, this.deskUp);
    this.lights.setShadow({ center: [0, 0, 0], radius: SUN_SHADOW.radius, distance: SUN_SHADOW.distance, bias: SUN_SHADOW.bias, normalBias: SUN_SHADOW.normalBias });
    render.lights = this.lights;
    render.enable(this.shadow);

    // 창빛 가림 그림: 창 구멍 캔버스 위에 커튼·창짝 그늘 층을 곱하고 흐린다
    const hole = drawWindowHole(WINDOW_MASK_SIZE, WINDOW.blur * Math.SQRT2, false);
    this.windowMask = new WindowMaskFeature(HOME_LIGHT_MASK, render.textures, { size: WINDOW_MASK.size, hole, blurPixels: (WINDOW.blur * WINDOW_MASK.size) / WINDOW_MASK_SIZE });
    this.windowMask.setTriangles(shadowTriangles(null, this.outside.leafShadow));
    render.enable(this.windowMask);
    this.titleMask = new TitleMaskFeature(this.nodes.objects.flatMap(({ instance }) => instance.titleMask ?? []));
    render.enable(this.titleMask);

    // 노을 방 환경 큐브 맵과 화면 렌즈의 사선 반사띠: 게임기 액정 가운데에서 시선이 반사되는 방향으로 판을 놓는다
    enableDuskEnvironment(render, drawSunsetSky(DUSK_SKY_SIZE, DUSK_SKY_SIZE), reflectionStripFrame(this.lcdReflection()));
    this.screenShadow = enableScreenShadow(render);
    this.curtainMask = enableCurtainMask(render);
    this.wear = wearTexture(render.gpu);
    render.textures.set(WEAR_REF, this.wear);
    // 정적 묶음 (docs/lib/render/batching.md): 멈춘 같은 재질 소품을 한 그리기로. `?batch=off`면 꺼 두고, 디버그 패널 `batch` 단추로 바로 끄고 켠다
    render.addScene(this.scene, { batch: true });
    render.batching.enabled = batchRequested(typeof location === 'undefined' ? '' : location.search);
    this.batchToggle = debugControls.toggle('batch', () => render.batching.enabled, (on) => (render.batching.enabled = on));
    this.applyLights();
  }

  /** glTF 모델 소품을 불러 제자리 노드에 단다 (모니터마다 한 벌, 이어폰, 의자에 걸친 가디건). 단 뒤 재질을 다시 모은다 */
  private async loadModels(onError: (error: unknown) => void): Promise<void> {
    const jobs: Promise<void>[] = [];
    const attach = (slot: Node | undefined, load: () => Promise<Node>) => {
      if (!slot) return;
      jobs.push(
        load()
          .then((model) => {
            if (this.disposed) return;
            slot.add(model);
            this.collectMaterials(model);
          })
          .catch(onError),
      );
    };
    for (const { id, instance } of this.nodes.objects) {
      if (instance.kind === 'monitor')
        attach(instance.node, () =>
          loadMonitor(this.screens.get(id)?.material).then(({ root, meshes, screen }) => {
            this.monitorParts.set(id, { meshes, screen });
            return root;
          }),
        );
      if (instance.kind === 'earphones') attach(instance.node, loadEarphones);
      if (instance.kind === 'bed') attach(instance.node, loadBedding);
      if (instance.kind === 'chair' && instance.chair) {
        const chair = instance.chair;
        attach(chair.swivel, () =>
          SITTER.enabled
            ? loadSitter().then(({ root, neck, joints }) => {
                this.sitterNeck = neck;
                this.sitterJoints = joints;
                return root;
              })
            : loadGarment(chair.pvc),
        );
      }
    }
    await Promise.all(jobs);
    // 모델이 그림자를 드리우므로 깊이 그림을 다시 그린다
    this.shadow.invalidate();
    this.screenShadow.feature.invalidate();
  }

  /** 소품 재질을 모은다 (그리는 동안 바뀌는 값을 프레임마다 다시 넣는다) */
  private collectMaterials(root: Node): void {
    const seen = new Set<Material>(this.materials);
    root.traverse((node) => {
      if (node instanceof Mesh && !seen.has(node.material)) {
        seen.add(node.material);
        this.materials.push(node.material);
      }
    });
  }

  /** 튜닝으로 바뀌는 빛: 해 색, 방 빛 세기, 화면 빛·천장 등 판 광원 */
  private applyLights(): void {
    const sun = TUNED.windowSun;
    this.lights.setSun(SUN_WORLD, [sun.color[0] * sun.intensity, sun.color[1] * sun.intensity, sun.color[2] * sun.intensity]);
    HOME_ROOM.intensity.value = sun.room;
    this.lights.setPanels(this.panelLights(), TUNED.screenLight.size);
    // 톤 매핑: 튜닝 `toneMapping`(AgX·노출·채도·대비)을 따른다
    const tone = TUNED.toneMapping;
    this.render.tone = { kind: TONE_KINDS[tone.mapping] ?? 0, exposure: tone.exposure, saturation: tone.saturation, contrast: tone.contrast };
  }

  /**
   * 판 광원: 모니터 화면 둘(화면 가운데·앞쪽, 화면 그림 평균색 × 세기)과 천장 등.
   * 화면 빛 그림자 카메라도 같은 자리에 둔다
   */
  private panelLights(): { position: Vec3; normal: Vec3; color: Vec3 }[] {
    const out: { position: Vec3; normal: Vec3; color: Vec3 }[] = [];
    const monitors = this.nodes.objects.filter((o) => o.instance.kind === 'monitor').slice(0, 2);
    const scale = MONITOR.scale;
    for (const monitor of monitors) {
      const average = this.screens.get(monitor.id)?.average ?? SCREEN_IDLE;
      const world = monitor.instance.node.worldMatrix;
      const position = world.transformPoint([MONITOR_SCREEN_CENTER[0] * scale, MONITOR_SCREEN_CENTER[1] * scale, MONITOR_SCREEN_CENTER[2] * scale]);
      const normal = normalized(world.transformDirection([0, -1, 0]));
      const k = TUNED.screenLight.intensity;
      this.screenShadow.place(out.length, position, normal, this.deskUp);
      out.push({ position, normal, color: [average[0] * k, average[1] * k, average[2] * k] });
    }
    this.screenShadow.setCount(out.length);
    const lamp = TUNED.ceilingLight;
    const glow = this.nodes.ceilingLight.glow.value;
    for (let c = 0; c < 3; c++) glow[c] = lamp.color[c] * (lamp.intensity / CEILING_LIGHT_AREA);
    if (lamp.intensity > 0) {
      // 천장 등은 방 무리 안에 있다 (자리 `CEILING_LIGHT_CENTER`는 방 좌표)
      const parent = this.nodes.ceilingLight.root.parent ?? this.nodes.root;
      const center = CEILING_LIGHT_CENTER;
      out.push({
        position: parent.worldMatrix.transformPoint([center.x, center.y, center.z]),
        normal: normalized(parent.worldMatrix.transformDirection([0, 0, -1])),
        color: [lamp.color[0] * lamp.intensity, lamp.color[1] * lamp.intensity, lamp.color[2] * lamp.intensity],
      });
    }
    return out;
  }

  /** 소품·게임기 단추·창짝·카메라를 한 프레임 움직인다. 움직임 줄이기면 시각 숫자·창짝만 따른다 */
  private animate(seconds: number, dt: number): void {
    const still = this.camera.still;
    const frame = { dt, seconds: still ? 0 : seconds, time: new Date(), blink: !still, camera: this.cameraPosition };
    for (const { instance } of this.nodes.objects) instance.animate?.(frame);
    this.handheld.update(dt);
    this.nodes.room.window.update(dt);
    const chair = this.nodes.objects.find((o) => o.instance.chair)?.instance.chair;
    if (chair && stepSwivel(this.chairTurn, dt)) chair.swivel.setRotation(0, 0, this.chairTurn.x);
    if (this.sitterJoints) poseArms(this.sitterJoints, this.chairTurn.x);
    if (this.sitterNeck) {
      const pose = sitterHeadPose(still ? 0 : seconds);
      this.sitterNeck.setRotation(SEATED.neck + pose.pitch, pose.yaw, 0);
    }
    this.camera.step(seconds, dt, TUNED.handheldCamera);
    this.camera.stepLook(dt);
    // 모니터 화면: 로파이 장이 바뀌면 옆 화면을 다시 올리고, 화면마다 번쩍임·깜빡임 시계를 맞춘다
    if (this.lofi?.update(seconds, still)) this.screens.get('monitor2')?.frameChanged();
    for (const screen of this.screens.values()) screen.update(seconds);
  }

  /** 프레임마다 (초): 커튼이 바람에 흔들리면 창빛 가림 그림의 커튼 그늘을 다시 그리고, 커튼 뒤 그림·바뀌는 재질 값을 따라간다. 지난 프레임부터 걸린 초를 돌려준다 */
  update(seconds: number): number {
    const dt = this.lastSeconds === null ? 0 : Math.min(Math.max(seconds - this.lastSeconds, 0), 0.05);
    this.lastSeconds = seconds;
    this.animate(seconds, dt);
    // 커튼이 바람에 움직였거나 잎 그늘을 다시 셌으면 창빛 가림 그림의 그늘을 다시 그린다 (둘을 합친다)
    const shadows = this.nodes.room.curtain.update(seconds);
    if (shadows) this.curtainShadow = shadows;
    const leaves = this.outside.update(seconds);
    if (shadows || leaves) this.windowMask.setTriangles(shadowTriangles(this.curtainShadow, this.outside.leafShadow));
    this.curtainMask.update(seconds);
    this.applyLights();
    for (const material of this.materials) syncMaterial(material);
    return dt;
  }

  /** 메인 카메라 (튜닝 `camera`에 손떨림·포인터 쪽 고개, `HomeCamera`) */
  view(): FrameView {
    let camera = this.camera.view(TUNED.camera as unknown as MainCamera, this.deskUp, TUNED.handheldCamera);
    const pose = this.editorPose;
    if (pose) {
      const rotation = new Matrix4().makeRotationFromQuaternion(pose.orientation);
      const forward = rotation.transformDirection([0, 0, -1]);
      const [px, py, pz] = pose.position;
      const main = TUNED.camera as unknown as MainCamera;
      camera = { ...camera, position: [px, py, pz], target: [px + forward[0], py + forward[1], pz + forward[2]], up: rotation.transformDirection([0, 1, 0]), fovY: (main.fovY * Math.PI) / 180 };
    }
    this.cameraPosition = camera.position as Vec3;
    return { camera, environment: ENVIRONMENT };
  }

  /** 게임기 액정 가운데에서 본 반사 방향 (월드, 반사띠 판 자리) */
  private lcdReflection(): Vec3 {
    this.nodes.root.updateWorld();
    let display: Node | null = null;
    this.handheld.root.traverse((node) => {
      if (!display && node.name === 'display') display = node;
    });
    const world = (display ?? this.handheld.root).worldMatrix;
    return reflectionDirection(world.transformPoint([0, 0, 0]), world.transformDirection([0, 0, 1]));
  }

  /**
   * 편집기 광원 보기의 광원 표시: 판 광원(모니터 화면 빛·천장 등, 앞쪽으로 퍼지는 면)과
   * 창 가운데에서 방으로 드는 노을 창빛. 창빛 공은 커튼에 가리지 않게 창에서 조금 방 안으로 들인다
   */
  debugLights(): DebugLight[] {
    const lights: DebugLight[] = this.lights.panels.map((p) => ({ position: p.position, direction: normalized(p.normal), color: p.color, radius: 0.4, length: 4 }));
    const [y0, y1] = WINDOW.y;
    const [z0, z1] = WINDOW.z;
    this.nodes.root.updateWorld();
    const center = this.nodes.root.worldMatrix.transformPoint([WINDOW.wallX, (y0 + y1) / 2, (z0 + z1) / 2 + this.nodes.floorZ]);
    const sun = TUNED.windowSun;
    lights.push({
      position: [center[0] - SUN_WORLD[0] * 2, center[1] - SUN_WORLD[1] * 2, center[2] - SUN_WORLD[2] * 2],
      direction: [-SUN_WORLD[0], -SUN_WORLD[1], -SUN_WORLD[2]],
      color: [sun.color[0] * sun.intensity, sun.color[1] * sun.intensity, sun.color[2] * sun.intensity],
      radius: 0.8,
      length: 14,
    });
    return lights;
  }

  /** 이번 프레임의 창빛 가림 그림 (후처리 빛줄기가 읽는다, 아직 안 그렸으면 null) */
  windowLight(): GpuTexture | null {
    return this.windowMask.texture;
  }

  /** 후처리가 읽는 것 (빛 상자 뿌리·책상 높이·창빛 가림·제목 가림) */
  postSource(): HomePostSource {
    return { table: this.nodes.root, floorZ: this.nodes.floorZ, windowLight: () => this.windowLight(), titleMask: () => this.titleMask.texture };
  }

  /** 창 전체의 포인터를 따라 카메라 고개를 돌린다 (`container`는 그림이 덮는 요소). 돌려준 함수로 뗀다 */
  followPointer(container: HTMLElement): () => void {
    return followPointer(this.camera, container, () => TUNED.handheldCamera);
  }

  dispose(): void {
    this.disposed = true;
    this.batchToggle.dispose();
    this.curtainMask.dispose();
    this.wear.destroy();
    this.render.textures.delete(WEAR_REF);
  }
}

/** 주소 `?batch=off`(`0`·`false`)면 정적 묶음을 끈다 */
export function batchRequested(search: string): boolean {
  const value = new URLSearchParams(search).get('batch');
  return value === null || !['off', '0', 'false'].includes(value);
}

/** 장면을 아직 짓지 않았을 때 그릴 보기 (지금 구도 그대로, 빛 묶음 밖의 어두운 환경) */
export function homeIdleView(): FrameView {
  return { camera: new HomeCamera(true).view(TUNED.camera as unknown as MainCamera, [0, 0, 1], TUNED.handheldCamera), environment: ENVIRONMENT };
}

/** 노을 창빛 그림자: 그림 한 변, 덮는 둘레 반지름(맞춘 범위 한 변 최대 34의 반), 빛 카메라 거리, 비교 여유 */
const SUN_SHADOW = { size: 2048, radius: 17, distance: 30, bias: 0.003 / 34, normalBias: 0.006 } as const;
/** 창빛 가림 그림 크기 */
const WINDOW_MASK = { size: 1024 } as const;
/** 환경 맵을 넣기 전의 하늘·땅 반구 앰비언트 */
const DUSK_AMBIENT = { sky: [0.12, 0.09, 0.12] as Vec3, ground: [0.05, 0.035, 0.035] as Vec3 } as const;
/** 화면 그림이 없을 때의 화면 평균색 (선형, 꺼진 CRT의 푸른 바탕빛, `MONITOR.glow.base`) */
const SCREEN_IDLE: Vec3 = [MONITOR.glow.base[0], MONITOR.glow.base[1], MONITOR.glow.base[2]];
/** 해진 느낌 그림 이름표 (`homeSceneMaterial.ts`) */
const WEAR_REF = HOME_WEAR_REF;
/** 빛 묶음이 있어 쓰지 않는 환경 값 (실행 틀 약속 꼴) */
const ENVIRONMENT: FrameView['environment'] = {
  lightDirection: [0, 1, 0],
  lightColor: [0, 0, 0],
  skyColor: DUSK_AMBIENT.sky,
  groundColor: DUSK_AMBIENT.ground,
  background: [0, 0, 0],
};

/** 해 방향 (월드): 판 좌표를 x축으로 −`tiltX` 돌린다 */
const SUN_WORLD: Vec3 = (() => {
  const [x, y, z] = SUN_ON_DESK;
  const c = Math.cos(-POSE.tiltX);
  const s = Math.sin(-POSE.tiltX);
  return [x, y * c - z * s, y * s + z * c];
})();

function normalized(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** 그리는 동안 바뀌는 재질 값을 지금 값으로 (소품 PBR, 빛 안 받는 재질, 커피 김) */
function syncMaterial(material: Material): void {
  syncHomeSceneMaterial(material);
  syncHomeUnlitMaterial(material);
  const steam = material.userData.homeSteam as SteamUniforms | undefined;
  if (steam) {
    material.set('time', steam.uTime.value).set('rise', steam.uRise.value).set('sway', steam.uSway.value).set('opacity', steam.uOpacity.value);
    material.set('color', steam.uColor.value);
  }
}


/** 모든 소품이 함께 쓰는 해진 느낌 그림 (512², `paintJobs.ts`의 `wearJob` 그림·저장본). 밉맵은 상자 거르기로 줄인다 */
function wearTexture(gpu: GpuContext): GpuTexture {
  const job = wearJob();
  const cache = resourceCache();
  const bytes = cache.bytes(job, () => cache.takeMade(job, Uint8Array) ?? (runPaintJob(job) as Uint8Array));
  return mippedTexture(gpu, bytes, job.size, 'home wear');
}

/** RGBA 바이트 한 장과 상자 거르기 밉맵 (선형 값) */
function mippedTexture(gpu: GpuContext, bytes: Uint8Array, size: number, label: string): GpuTexture {
  const levels = Math.floor(Math.log2(size)) + 1;
  const texture = gpu.texture({ width: size, height: size, format: 'rgba8unorm', mipLevelCount: levels, usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label });
  let level = bytes;
  let width = size;
  for (let mip = 0; mip < levels; mip++) {
    texture.write(level, width * 4, 0, mip);
    if (width === 1) break;
    const half = width >> 1;
    const next = new Uint8Array(half * half * 4);
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++)
        for (let c = 0; c < 4; c++) {
          const a = (y * 2 * width + x * 2) * 4 + c;
          next[(y * half + x) * 4 + c] = (level[a] + level[a + 4] + level[a + width * 4] + level[a + width * 4 + 4] + 2) >> 2;
        }
    level = next;
    width = half;
  }
  return texture;
}
