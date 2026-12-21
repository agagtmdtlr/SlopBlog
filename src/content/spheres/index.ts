import type { Environment } from '../../runtime/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { SpheresDebug } from './graphics/debugPanel';
import { ShapeLayer } from './graphics/shapeLayer';
import { SphereLayer } from './graphics/sphereLayer';
import { fieldSpec, splitField } from './field';
import { buildSphereField } from './objects/sphereField';
import { SPHERES_TUNING, TUNED } from './tuning';

/**
 * 수십만 개의 구와 여러 모양이 떠 있는 공간을 자유롭게 날아다니는 씬 (docs/content/spheres.md).
 * 구·정육면체·토러스·원뿔·원기둥·팔면체·토러스 매듭이 성운처럼 뭉친 무리와 흩어진 것으로 놓이고, 도형은 제 축으로 천천히 돈다.
 * 카메라 시야 절두체 밖의 개체는 격자 칸 단위로 걸러 그리지 않는다.
 */
export const spheresContent: ContentDefinition = {
  id: 'spheres',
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
  private readonly spheres: SphereLayer;
  private readonly shapes: ShapeLayer;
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
    const { spheres, shapes } = splitField(buildSphereField(fieldSpec()));
    this.spheres = new SphereLayer(spheres, graphics.canvas);
    this.shapes = new ShapeLayer(shapes, graphics.canvas);
    graphics.addLayer(this.spheres);
    graphics.addLayer(this.shapes);
    // 배치 값을 편집기에서 바꾸면 새로 뿌린다. 도는 빠르기(spinMax)는 다시 뿌리지 않고 다음 프레임에 보인다.
    const scatter = () => {
      const next = splitField(buildSphereField(fieldSpec()));
      this.spheres.setField(next.spheres);
      this.shapes.setField(next.shapes);
    };
    ctx.own(SPHERES_TUNING.onChange(({ key }) => key !== 'spinMax' && scatter(), 'field'));
    // 재질 비중을 바꾸면 재질만 다시 고른다 (자리·모양은 같은 난수라 그대로).
    ctx.own(SPHERES_TUNING.onChange(scatter, 'materials'));
    this.debug = { camera: this.camera, spheres: this.spheres, shapes: this.shapes };
    this.panel = ctx.own(new SpheresDebug(
      () => ({ spheres: this.spheres.stats, shapes: this.shapes.stats, perShape: this.shapes.perShape(), culling: this.spheres.culling }),
      (on) => {
        this.spheres.culling = on;
        this.shapes.culling = on;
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
    this.shapes.set(this.time);
    return {
      camera: view,
      environment: spheresEnvironment(),
    };
  }
}
