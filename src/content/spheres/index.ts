import type { CameraView, Environment } from '../../runtime/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PointerControls, type Tap } from '../../runtime/controls/pointerControls';
import { PlayScreen, WALK_SCREEN_TEXT, type PlayScreenText } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { add, scale, type Vec3 } from '../../lib/math/math';
import { AimDot } from './aimDot';
import type { CullStats } from './graphics/cullView';
import { SpheresDebug } from './graphics/debugPanel';
import { fieldSpec, splitField } from './field';
import { aimDirection, nearestHit } from './objects/aim';
import { BurstPool } from './objects/burst';
import { buildSphereField, type SphereField } from './objects/sphereField';
import { PointerWake } from './objects/wake';
import { SPHERES_TUNING, TUNED } from './tuning';

const SCREEN_TEXT: PlayScreenText = {
  ...WALK_SCREEN_TEXT,
  ready: ['날아 보세요', '포인터를 움직이면 개체들이 물살처럼 흐르고, 클릭하면 그 자리에서 폭발이 퍼지며 새 개체가 생깁니다.', '시작하기'],
};

/** 그릴 것: 배치를 나눈 구와 도형, 클릭 폭발로 생기는 개체 */
interface FieldParts {
  spheres: SphereField;
  shapes: SphereField;
  burst: BurstPool;
}

/** 튜닝 값으로 들판을 뿌리고 빈 폭발 자리를 잡는다 */
function buildField(): FieldParts {
  const spec = fieldSpec();
  return { ...splitField(buildSphereField(spec)), burst: new BurstPool(TUNED.burst.capacity, spec) };
}

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: { spheres: typeof import('./graphics/sphereLayer'); shapes: typeof import('./graphics/shapeLayer') } | null = null;
let gpuGraphics: typeof import('./graphics/gpu/spheresGpuScene') | null = null;

/** 그리는 쪽 (두 길이 같은 꼴): 배치 바꾸기, 컬링 켜고 끄기, 프레임마다 카메라·씬 시간, 디버그 패널이 읽는 수 */
interface FieldView {
  setField(field: FieldParts): void;
  culling: boolean;
  sync(camera: CameraView, time: number): void;
  readonly sphereStats: CullStats;
  readonly shapeStats: CullStats;
  perShape(): { name: string; drawn: number; total: number }[];
  readonly debug: Readonly<Record<string, unknown>>;
}

/**
 * 수십만 개의 구와 여러 모양이 떠 있는 공간을 자유롭게 날아다니는 씬 (docs/content/spheres.md).
 * 구·정육면체·토러스·원뿔·원기둥·팔면체·토러스 매듭이 성운처럼 뭉친 무리와 흩어진 것으로 놓이고, 도형은 제 축으로 천천히 돈다.
 * 클릭하면 포인터가 가리키는 자리에서 새 개체들이 사방으로 터져 나와 들판에 남는다.
 * 카메라 시야 절두체 밖의 개체는 격자 칸 단위로 걸러 그리지 않는다.
 */
export const spheresContent: ContentDefinition = {
  id: 'spheres',
  engines: ['three', 'gpu'],
  async preload(engine: Engine) {
    if (engine === 'gpu') gpuGraphics ??= await import('./graphics/gpu/spheresGpuScene');
    else if (!threeGraphics) {
      const [spheres, shapes] = await Promise.all([import('./graphics/sphereLayer'), import('./graphics/shapeLayer')]);
      threeGraphics = { spheres, shapes };
    }
  },
  create(ctx) {
    return new SpheresContent(ctx);
  },
};

/** 튜닝 `environment` 페이지의 값으로 만든 조명·안개 */
export function spheresEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.lightDirection,
    lightColor: e.lightColor,
    skyColor: e.skyColor,
    groundColor: e.groundColor,
    background: e.background,
    fog: { near: e.fogNear, far: e.fogFar },
  };
}

class SpheresContent implements ContentInstance {
  private readonly controls: WalkFlyControls;
  // 공간 한쪽 바깥에서 가운데를 보고 시작한다.
  private readonly camera = new FlyCamera([0, 0, TUNED.field.halfSize + 40]);
  private readonly pointer: PointerControls;
  private readonly canvas: HTMLCanvasElement;
  private field: FieldParts;
  private readonly wake = new PointerWake();
  private readonly view: FieldView;
  /** 플레이한 시간 (초). 도형이 도는 각을 정한다. */
  private time = 0;
  /** 그린 인스턴스 수와 컬링 단추 (공용 디버그 패널에 붙는다) */
  private readonly panel: SpheresDebug;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    ctx.own(new PlayScreen(ctx.session, SCREEN_TEXT));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    this.pointer = ctx.own(new PointerControls(ctx));
    ctx.own(new AimDot(ctx));
    this.canvas = ctx.canvas;
    graphics.setSkybox(null);
    this.field = buildField();
    this.view = ctx.engine === 'gpu' ? gpuView(ctx, this.field, this.wake) : threeView(ctx, this.field, this.wake);
    // 배치 값을 편집기에서 바꾸면 새로 뿌린다. 도는 빠르기(spinMax)는 다시 뿌리지 않고 다음 프레임에 보인다.
    const scatter = () => {
      this.field = buildField();
      this.view.setField(this.field);
    };
    ctx.own(SPHERES_TUNING.onChange(({ key }) => key !== 'spinMax' && scatter(), 'field'));
    ctx.own(SPHERES_TUNING.onChange(({ key }) => key === 'capacity' && scatter(), 'burst'));
    // 재질 비중을 바꾸면 재질만 다시 고른다 (자리·모양은 같은 난수라 그대로).
    ctx.own(SPHERES_TUNING.onChange(scatter, 'materials'));
    this.debug = { camera: this.camera, wake: this.wake, ...this.view.debug };
    this.panel = ctx.own(new SpheresDebug(
      () => ({ spheres: this.view.sphereStats, shapes: this.view.shapeStats, perShape: this.view.perShape(), culling: this.view.culling }),
      (on) => {
        this.view.culling = on;
      },
    ));
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
    const { tap } = this.pointer.read();
    if (tap) this.explodeAt(tap);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
    this.time += dt;
    this.field.burst.step(dt);
    const { position } = this.pointer;
    this.wake.step(dt, this.camera.position, position && this.aim(position), TUNED.wake.seconds);
  }

  /** 화면의 한 점이 가리키는 월드 방향 */
  private aim(at: Tap): Vec3 {
    const { fovDegrees, far } = TUNED.environment;
    const aspect = Math.max(1, this.canvas.clientWidth) / Math.max(1, this.canvas.clientHeight);
    return aimDirection(this.camera.view(1, fovDegrees, far), at.x, at.y, aspect);
  }

  /** 누른 자리의 개체에서 터뜨린다. 개체가 없으면 그 방향의 허공에서 터뜨린다 */
  private explodeAt(tap: Tap): void {
    const { spheres, shapes, burst } = this.field;
    const { aimDistance, aimReach } = TUNED.burst;
    const eye = this.camera.position;
    const direction = this.aim(tap);
    const hits = [
      nearestHit(spheres.bounds, spheres.kinds.length, eye, direction, aimReach),
      nearestHit(shapes.bounds, shapes.kinds.length, eye, direction, aimReach),
      nearestHit(burst.field.bounds, burst.count, eye, direction, aimReach),
    ].filter((hit) => hit !== null);
    const distance = hits.length > 0 ? Math.min(...hits) : aimDistance;
    burst.explode(add(eye, scale(direction, distance)), TUNED.burst);
  }

  update(): void {
    this.panel.frame();
  }

  render(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    this.field.burst.update();
    this.view.sync(view, this.time);
    return {
      camera: view,
      environment: spheresEnvironment(),
    };
  }
}

/** three 길: 임포스터 구 층과 인스턴싱 도형 층 (층은 실행 틀이 콘텐츠를 닫을 때 지운다) */
function threeView(ctx: RuntimeContext, field: FieldParts, wake: PointerWake): FieldView {
  if (!threeGraphics) throw new Error('spheres: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
  const spheres = new threeGraphics.spheres.SphereLayer(field.spheres, ctx.graphics.canvas, undefined, field.burst, wake);
  const shapes = new threeGraphics.shapes.ShapeLayer(field.shapes, ctx.graphics.canvas, undefined, field.burst, wake);
  ctx.graphics.addLayer(spheres);
  ctx.graphics.addLayer(shapes);
  return {
    setField(next) {
      spheres.setField(next.spheres, next.burst);
      shapes.setField(next.shapes, next.burst);
    },
    get culling() {
      return spheres.culling;
    },
    set culling(on: boolean) {
      spheres.culling = on;
      shapes.culling = on;
    },
    sync: (_camera, time) => shapes.set(time),
    sphereStats: spheres.stats,
    shapeStats: shapes.stats,
    perShape: () => shapes.perShape(),
    debug: { spheres, shapes },
  };
}

/** gpu 길: scene 데이터 (`SpheresGpuScene`) */
function gpuView(ctx: RuntimeContext, field: FieldParts, wake: PointerWake): FieldView {
  if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('spheres: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
  const scene = new gpuGraphics.SpheresGpuScene(ctx.graphics.renderContext, ctx.graphics.canvas, field, wake);
  return {
    setField: (next) => scene.setField(next),
    get culling() {
      return scene.culling;
    },
    set culling(on: boolean) {
      scene.culling = on;
    },
    sync: (camera, time) => scene.sync(camera, time),
    sphereStats: scene.spheres.stats,
    shapeStats: scene.shapes.stats,
    perShape: () => scene.shapes.perShape(),
    debug: { spheres: scene.spheres, shapes: scene.shapes },
  };
}
