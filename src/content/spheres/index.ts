import type { CameraView, Environment } from '../../runtime/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import type { CullStats } from './graphics/cullView';
import { SpheresDebug } from './graphics/debugPanel';
import { fieldSpec, splitField } from './field';
import { buildSphereField, type SphereField } from './objects/sphereField';
import { SPHERES_TUNING, TUNED } from './tuning';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: { spheres: typeof import('./graphics/sphereLayer'); shapes: typeof import('./graphics/shapeLayer') } | null = null;
let gpuGraphics: typeof import('./graphics/gpu/spheresGpuScene') | null = null;

/** 그리는 쪽 (두 길이 같은 꼴): 배치 바꾸기, 컬링 켜고 끄기, 프레임마다 카메라·씬 시간, 디버그 패널이 읽는 수 */
interface FieldView {
  setField(field: { spheres: SphereField; shapes: SphereField }): void;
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
  private readonly view: FieldView;
  /** 플레이한 시간 (초). 도형이 도는 각을 정한다. */
  private time = 0;
  /** 그린 인스턴스 수와 컬링 단추 (공용 디버그 패널에 붙는다) */
  private readonly panel: SpheresDebug;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    ctx.own(new PlayScreen(ctx.session));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    graphics.setSkybox(null);
    const field = splitField(buildSphereField(fieldSpec()));
    this.view = ctx.engine === 'gpu' ? gpuView(ctx, field) : threeView(ctx, field);
    // 배치 값을 편집기에서 바꾸면 새로 뿌린다. 도는 빠르기(spinMax)는 다시 뿌리지 않고 다음 프레임에 보인다.
    const scatter = () => this.view.setField(splitField(buildSphereField(fieldSpec())));
    ctx.own(SPHERES_TUNING.onChange(({ key }) => key !== 'spinMax' && scatter(), 'field'));
    // 재질 비중을 바꾸면 재질만 다시 고른다 (자리·모양은 같은 난수라 그대로).
    ctx.own(SPHERES_TUNING.onChange(scatter, 'materials'));
    this.debug = { camera: this.camera, ...this.view.debug };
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
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
    this.time += dt;
  }

  update(): void {
    this.panel.frame();
  }

  render(alpha: number) {
    const e = TUNED.environment;
    const view = this.camera.view(alpha, e.fovDegrees, e.far);
    this.view.sync(view, this.time);
    return {
      camera: view,
      environment: spheresEnvironment(),
    };
  }
}

/** three 길: 임포스터 구 층과 인스턴싱 도형 층 (층은 실행 틀이 콘텐츠를 닫을 때 지운다) */
function threeView(ctx: RuntimeContext, field: { spheres: SphereField; shapes: SphereField }): FieldView {
  if (!threeGraphics) throw new Error('spheres: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
  const spheres = new threeGraphics.spheres.SphereLayer(field.spheres, ctx.graphics.canvas);
  const shapes = new threeGraphics.shapes.ShapeLayer(field.shapes, ctx.graphics.canvas);
  ctx.graphics.addLayer(spheres);
  ctx.graphics.addLayer(shapes);
  return {
    setField(next) {
      spheres.setField(next.spheres);
      shapes.setField(next.shapes);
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
function gpuView(ctx: RuntimeContext, field: { spheres: SphereField; shapes: SphereField }): FieldView {
  if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('spheres: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
  const scene = new gpuGraphics.SpheresGpuScene(ctx.graphics.renderContext, ctx.graphics.canvas, field);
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
