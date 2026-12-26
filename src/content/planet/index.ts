import { OrbitCamera } from '../../lib/camera/orbitCamera';
import {
  RENDER_MODES,
  defineEditScene,
  isEditorOpen,
  rayFromScreen,
  type EditSculpt,
  type RenderMode,
  type SculptBrush,
  type SculptHit,
  type Vec3,
} from '../../lib/editable';
import {
  BrushStroke,
  directionAround,
  generateTerrain,
  packTerrain,
  rayHitSurface,
  replaceTerrain,
  surfaceNormal,
  type HeightEdit,
  type SphereHeightField,
} from '../../lib/heightField';
import { normalize } from '../../lib/math/math';
import { debugControls } from '../../lib/profiler';
import { ScreenPassList } from '../../lib/shading/post';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { PointerControls, type Tap } from '../../runtime/controls/pointerControls';
import type { FrameView } from '../../runtime/frame';
import type { Graphics } from '../../runtime/render/graphics';
import { PlayScreen, type PlayScreenText } from '../../runtime/ui/playScreen';
import type { ControlHint } from '../../runtime/ui/screenCard';
import type { PlanetGpuScene } from './graphics/gpu/planetGpuScene';
import { PLANET_RADIUS, SEA_FRACTION, TERRAIN_FILE, savedTerrain } from './objects/terrain';
import { PLANET_PASS_OPTIONS, PLANET_TUNING, TUNED } from './tuning';
import { PlanetFocus } from './focus';
import { SPACES } from './placement';
import { sunAround } from './sun';
import { landUnder } from './village';
import { ClearHousesButton } from './clearButton';
import { openVillageBook, type VillageBook } from './records';
import { editableObjects, followTuning, type Kinds, type SpawnedObject } from '../../lib/sceneObjects';
import type { GpuRenderModes } from '../../lib/editable/gpu/renderModes';
import type { ScreenPass } from '../../lib/render';

const SCREEN_TEXT: PlayScreenText = {
  ready: ['작은 행성', '손바닥만 한 행성을 이리저리 돌려 봅니다.', '시작하기'],
  paused: ['일시 정지', '버튼을 누르면 이어서 봅니다.', '계속하기'],
  over: ['끝났습니다', '버튼을 누르면 처음부터 다시 봅니다.', '다시 하기'],
};
const CONTROLS: readonly ControlHint[] = [
  [['끌기', '바퀴'], '돌려 보기, 다가가기'],
  [['클릭'], '땅에 집 짓기'],
  [['Esc'], '일시 정지'],
];

const NEAR = 0.05;
const FAR = 40;
/** 행성 가운데 */
const CENTER: Vec3 = [0, 0, 0];
/** 붓 원의 점 수와, 땅에 묻히지 않게 띄우는 높이 (바탕 반지름에 대한 몫) */
const OUTLINE_POINTS = 48;
const OUTLINE_LIFT = 0.004;

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: { scene: typeof import('./graphics/gpu/planetGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/** 편집기가 그리는 쪽에 바라는 것 (`editScene`) */
interface PlanetEditView {
  readonly props: readonly SpawnedObject<unknown>[];
  readonly kinds: Kinds;
  /** 땅 높이가 바뀌었다 (붓·새 지형·되돌리기) */
  terrainChanged(): void;
  /** 화면 한 점(NDC)에 보이는 소품 id를 앞에서 뒤로. `aspect`는 캔버스 너비/높이 */
  pick(ndcX: number, ndcY: number, limit: number, aspect: number): string[];
  setRenderMode(mode: RenderMode): void;
}

/** 후처리 모듈 하나: 미니어처 흐림은 초점을 받는다 */
interface PlanetPass extends ScreenPass {
  setFocus?(near: number, far: number): void;
  setApertureScale?(scale: number): void;
}

/**
 * 손바닥만 한 구 행성 디오라마 (docs/content/planet.md). 편집기 지형 도구로 땅 높낮이를 고친다.
 * 순수 WebGPU 길(`PlanetGpuScene`)로 그린다 (three 길은 WebGPU 포팅 단계 8c에서 지웠다).
 */
export const planetContent: ContentDefinition = {
  id: 'planet',
  async preload() {
    if (!gpuGraphics) {
      const [scene, post] = await Promise.all([import('./graphics/gpu/planetGpuScene'), import('../../lib/shading/post/gpu')]);
      gpuGraphics = { scene, post };
    }
  },
  create(ctx) {
    return new PlanetContent(ctx);
  },
};

class PlanetContent implements ContentInstance {
  private readonly pointer: PointerControls;
  // 위아래로 거의 다 돌아간다 (행성은 어느 쪽에서 보아도 된다)
  private readonly camera = new OrbitCamera({
    target: [0, 0, 0], distance: 5.2, minDistance: 1.8, maxDistance: 10, yaw: 0.5, pitch: 0.45, minPitch: -1.45, maxPitch: 1.45,
  });
  private readonly scene: PlanetGpuScene;
  private readonly field: SphereHeightField;
  private readonly focus: PlanetFocus;
  private readonly passes: ScreenPassList<PlanetPass>;
  /** 마지막으로 끌거나 굴린 뒤 지난 초 (가만히 두면 저절로 돈다) */
  private idle = 0;
  /** 해가 처음 방향에서 돈 각 (라디안) */
  private sunAngle = 0;
  /** 후처리를 쓰는지 (`?post=off`면 끈다). 렌더 모드가 실제가 아니면 땅 모양을 보도록 끈다 */
  private readonly post = new URLSearchParams(location.search).get('post') !== 'off';
  private renderMode: RenderMode = 'lit';
  /** 지은 집을 남기는 기록장. 저장한 집을 다 읽기 전에는 `null`이다 */
  private book: VillageBook | null = null;
  private readonly clearButton: ClearHousesButton;
  /** 화면 한 점에서 나가는 광선에 쓸 투영 × 뷰 행렬 */
  private readonly viewProjection: () => readonly number[] | null;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT, CONTROLS));
    this.pointer = ctx.own(new PointerControls(ctx));
    this.field = savedTerrain();
    this.focus = new PlanetFocus(this.field, PLANET_RADIUS);
    this.viewProjection = () => ctx.graphics.viewProjection();
    if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('planet: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    const post = gpuGraphics.post;
    const scene = (this.scene = new gpuGraphics.scene.PlanetGpuScene(ctx.graphics.renderContext, this.field));
    this.passes = new ScreenPassList<PlanetPass>({ ...post.standaloneGpuPassFactories(TUNED), depthOfField: () => post.createDepthOfFieldGpu(TUNED.depthOfField, { soft: true }) }, false);
    ctx.own(PLANET_TUNING.onChange(() => scene.markForest(), 'forest'));
    ctx.own(PLANET_TUNING.onChange(() => scene.markForest(), 'sea', 'level'));
    ctx.own(PLANET_TUNING.onChange(({ key }) => key !== 'speed' && key !== 'wake' && scene.launchBoats(), 'boats'));
    ctx.own(PLANET_TUNING.onChange(() => scene.launchBoats(), 'sea', 'level'));
    ctx.own(PLANET_TUNING.onChange(({ key }) => key !== 'speed' && key !== 'shadowRate' && scene.rebuildClouds(), 'clouds'));
    // 후처리: 순서는 튜닝 `post.chain`(처음 수채화). 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다)
    debugControls.flag({ param: 'post', on: this.post });
    ctx.own(this.passes);
    ctx.graphics.setScreenPasses(this.chain());
    ctx.own(PLANET_TUNING.onChange(() => ctx.graphics.setScreenPasses(this.chain()), 'post', 'chain'));
    this.clearButton = ctx.own(new ClearHousesButton(ctx.session, () => scene.village.length, () => this.clearHouses()));
    let left = false;
    ctx.own(() => (left = true));
    void this.restoreHouses(() => left);
    // 편집기(지형 붓·오브젝트 모드·렌더 모드, 개발 서버에서만)
    if (import.meta.env.DEV) ctx.own(this.editScene(ctx.graphics, this.gpuEditView(ctx.graphics, scene)));
    this.debug = { camera: this.camera, scene, field: this.field };
  }

  /** 지금 넣을 스크린 패스 */
  private chain(): PlanetPass[] {
    const names = this.post && this.renderMode === 'lit' ? TUNED.post.chain : [];
    for (const name of PLANET_PASS_OPTIONS) PLANET_TUNING.setActive(name, names.includes(name));
    return this.passes.update(names);
  }

  /**
   * 편집기 창구 (WebGPU 포팅 단계 7): 고르기는 scene 노드 광선(`ScenePicker`), 렌더 모드는 render 층 바꿔 그리기(`GpuRenderModes`,
   * 처음 켤 때 내려받는다). 소품을 옮기면 숲·그림자를 다시 한다
   */
  private gpuEditView(graphics: Graphics, scene: PlanetGpuScene): PlanetEditView & { dispose(): void } {
    const render = graphics.renderContext!;
    const stopFollow = followTuning(PLANET_TUNING, 'objects', scene.props, scene.propKinds, () => scene.propsMoved());
    let modes: GpuRenderModes | null = null;
    let mode: RenderMode = 'lit';
    let disposed = false;
    return {
      props: scene.props,
      kinds: scene.propKinds,
      terrainChanged: () => scene.terrainChanged(),
      pick: (x, y, limit) => scene.pick(x, y, limit, graphics.viewProjection()),
      setRenderMode: (next) => {
        mode = next;
        if (modes) modes.set(next);
        else if (import.meta.env.DEV && next !== 'lit')
          void import('../../lib/editable/gpu/renderModes').then(({ GpuRenderModes }) => {
            if (disposed) return;
            modes ??= new GpuRenderModes(render);
            modes.set(mode);
          });
      },
      dispose: () => {
        disposed = true;
        modes?.dispose();
        stopFollow();
      },
    };
  }

  /** 편집기 장면: 손으로 놓은 소품(오브젝트 모드, 구 표면 끌기), 지형 도구의 붓, 렌더 모드를 밝힌다 (개발 서버에서만) */
  private editScene(graphics: Graphics, view: PlanetEditView & { dispose?(): void }): () => void {
    const field = this.field;
    let stroke: BrushStroke | null = null;
    const angleOf = (brush: SculptBrush) => brush.radius / PLANET_RADIUS;
    const directionOf = (hit: SculptHit): Vec3 => normalize([hit.point[0] - CENTER[0], hit.point[1] - CENTER[1], hit.point[2] - CENTER[2]]) as Vec3;
    const sculptEdit = (edit: HeightEdit) => ({
      undo: () => {
        edit.undo();
        view.terrainChanged();
      },
      redo: () => {
        edit.redo();
        view.terrainChanged();
      },
    });
    const toolBrush = (brush: SculptBrush) => ({ tool: brush.tool, angle: angleOf(brush), strength: brush.strength, hardness: brush.hardness });
    const sculpt: EditSculpt = {
      label: '행성 지형',
      radius: { min: 0.03, max: 0.8, initial: 0.18 },
      hit: (x, y) => {
        const viewProjection = graphics.viewProjection();
        const ray = viewProjection && rayFromScreen(viewProjection, x, y);
        const hit = ray && rayHitSurface(field, CENTER, PLANET_RADIUS, ray.origin, ray.direction);
        return hit ? { point: hit.point, normal: surfaceNormal(field, PLANET_RADIUS, hit.direction) } : null;
      },
      outline: (hit, radius) => {
        const center = directionOf(hit);
        const angle = radius / PLANET_RADIUS;
        return Array.from({ length: OUTLINE_POINTS }, (_, i) => {
          const dir = directionAround(center, angle, (i / OUTLINE_POINTS) * Math.PI * 2);
          const r = PLANET_RADIUS * (1 + OUTLINE_LIFT) + field.heightAt(dir);
          return [CENTER[0] + dir[0] * r, CENTER[1] + dir[1] * r, CENTER[2] + dir[2] * r] as Vec3;
        });
      },
      begin: (hit, brush) => {
        stroke = new BrushStroke(field);
        sculpt.paint(hit, brush, 0);
      },
      paint: (hit, brush, seconds) => {
        if (stroke?.apply(toolBrush(brush), directionOf(hit), seconds)) view.terrainChanged();
      },
      end: () => {
        const edit = stroke?.finish() ?? null;
        stroke = null;
        return edit && sculptEdit(edit);
      },
      generate: (seed) => {
        const edit = replaceTerrain(field, () => generateTerrain(field, { seed, seaLevel: TUNED.sea.level, seaFraction: SEA_FRACTION }));
        view.terrainChanged();
        return sculptEdit(edit);
      },
      file: async () => ({ file: TERRAIN_FILE, values: await packTerrain(field) }),
      orbit: (dx, dy) => this.camera.drag(dx, dy),
      zoom: (wheel) => this.camera.zoom(wheel),
    };
    const editables = editableObjects(view.props, { kinds: view.kinds, spaces: SPACES, page: 'objects', group: '소품' });
    const stop = defineEditScene({
      content: 'planet',
      canvas: () => (graphics.canvas.isConnected ? graphics.canvas : null),
      viewProjection: () => graphics.viewProjection(),
      pick: (x, y, limit) => {
        const { clientWidth, clientHeight } = graphics.canvas;
        return view.pick(x, y, limit, clientWidth / Math.max(1, clientHeight));
      },
      objects: () => editables,
      renderModes: {
        supported: RENDER_MODES,
        lightPages: ['light'],
        set: (mode: RenderMode) => {
          view.setRenderMode(mode);
          this.renderMode = mode;
          graphics.setScreenPasses(this.chain());
        },
      },
      sculpt,
    });
    return () => {
      stop();
      view.dispose?.();
    };
  }

  beforeStep(): void {
    const { dragX, dragY, wheel, tap } = this.pointer.read();
    this.camera.drag(dragX, dragY);
    this.camera.zoom(wheel);
    if (dragX !== 0 || dragY !== 0 || wheel !== 0 || tap) this.idle = 0;
    if (tap && !isEditorOpen()) this.buildHouse(tap);
  }

  /** 누른 자리가 집이 설 만한 땅이면 집을 세운다 (docs/content/planet/objects.md "누르면 서는 집") */
  private buildHouse({ x, y }: Tap): void {
    const viewProjection = this.viewProjection();
    const ray = viewProjection && rayFromScreen(viewProjection, x, y);
    const land = ray && landUnder(this.field, PLANET_RADIUS, TUNED.sea.level, ray.origin, ray.direction);
    if (land && this.scene.addHouse(land)) this.housesChanged();
  }

  /** 지난번에 지은 집을 다시 세운다. 읽는 동안 새로 지은 집이 있으면 함께 남긴다 */
  private async restoreHouses(left: () => boolean): Promise<void> {
    try {
      const book = await openVillageBook();
      const saved = await book.progress();
      if (left()) return;
      this.book = book;
      const built = this.scene.village.length > 0;
      if (saved) this.scene.restoreHouses(saved.houses);
      if (built) this.housesChanged();
      else this.clearButton.refresh();
    } catch (error) {
      console.warn('지난번에 지은 집을 읽지 못했습니다.', error);
    }
  }

  /** 집이 늘었다: 곧바로 남긴다. 저장이 안 돼도 놀이는 이어 간다 */
  private housesChanged(): void {
    this.clearButton.refresh();
    this.book?.saveProgress({ houses: this.scene.village }).catch((error) => console.warn('지은 집을 남기지 못했습니다.', error));
  }

  private clearHouses(): void {
    this.scene.clearHouses();
    this.book?.clearProgress().catch((error) => console.warn('남긴 집을 지우지 못했습니다.', error));
  }

  update(seconds: number): void {
    // 가만히 두면 천천히 돈다: 기다린 뒤 2초에 걸쳐 빨라진다. 편집기가 열려 있으면 돌지 않는다
    this.idle += seconds;
    const { spin, idleDelay } = TUNED.camera;
    if (spin > 0 && !isEditorOpen()) this.camera.turn(spin * seconds * Math.min(1, Math.max(0, (this.idle - idleDelay) / 2)));
    // 해도 행성 둘레를 돈다. 편집기에서는 튜닝의 해 방향 그대로 멈춘다 (값을 맞추기 쉽게)
    this.sunAngle = isEditorOpen() ? 0 : (this.sunAngle + TUNED.light.sunSpeed * seconds) % (Math.PI * 2);
    this.camera.update(seconds);
    this.aimFocus(seconds);
    // 수채화는 시각을 쓰지 않지만 필름 룩을 넣으면 그레인이 흐른다
    this.passes.tick({ clock: (performance.now() / 1000) % 1000, scene: seconds });
  }

  /** 미니어처 흐림의 초점: 화면 가운데의 땅이나 바다 (focus.ts) */
  private aimFocus(seconds: number): void {
    const fovY = (TUNED.camera.fovDegrees * Math.PI) / 180;
    const { near, far, aperture } = this.focus.update(seconds, this.camera.position, fovY, TUNED.sea.level, TUNED.depthOfField);
    const pass = this.passes.get('depthOfField');
    pass?.setFocus?.(Math.max(NEAR, near), far);
    pass?.setApertureScale?.(aperture);
  }

  render(): FrameView {
    const l = TUNED.light;
    const sun = sunAround(normalize(l.sunDirection) as Vec3, this.sunAngle);
    this.scene.sync(sun);
    return {
      camera: this.camera.view(TUNED.camera.fovDegrees, NEAR, FAR),
      environment: {
        lightDirection: sun,
        lightColor: l.sunColor,
        skyColor: l.sky,
        groundColor: l.ground,
        background: l.background,
      },
    };
  }
}
