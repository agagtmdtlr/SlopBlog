import { coneGeometry } from '../../../../lib/geometry';
import { length, quatFromUnitVectors, scale, type Vec3 } from '../../../../lib/math/math';
import { FieldParticles, STREAK_MATERIAL, streakMesh } from '../../../../lib/particles';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, type Mesh, Scene } from '../../../../lib/scene';
import { installShading } from '../../../../lib/shading/wgsl';
import type { VectorField } from '../../../../lib/vectorField';
import { TUNED } from '../../tuning';

/** 처음 보일 때 미리 흘려 둘 걸음 수 (3초쯤) */
const WARMUP_STEPS = 60;

/** 파티클과 필드 화살표의 장면. 시뮬레이션은 기능(`FieldParticles`)이, 그리기는 재질 `particle-streak`이 한다 */
export class FlowFieldGpuScene {
  readonly scene = new Scene('flow-field');
  readonly particles: FieldParticles;
  arrowsVisible: boolean = TUNED.arrows.visible;
  private readonly streaks: Mesh;
  private readonly arrows: InstanceSet;
  /** 화살표를 마지막으로 놓은 때의 필드 판과 튜닝 값 */
  private arrowsKey = '';

  constructor(
    render: RenderContext,
    private readonly field: VectorField,
  ) {
    // 후처리 모듈이 공용 조각(`color` 따위)을 부른다
    installShading(render);
    render.materials.register(STREAK_MATERIAL);
    this.particles = new FieldParticles(render.buffers, { field, motion: TUNED.flow, count: TUNED.flow.count, warmup: WARMUP_STEPS });
    render.enable(this.particles);
    this.streaks = streakMesh(this.particles);
    // 밑면이 원점에 오는 가는 원뿔: +Y가 벡터 방향
    const cone = coneGeometry({ radius: 0.09, height: 1, radialSegments: 6 }).translate(0, 0.5, 0);
    cone.label = 'field arrow';
    this.arrows = new InstanceSet(cone, new Material('unlit', {}, 'field arrows'), ['instanceMatrix'], 1331, 'field arrows');
    this.scene.add(this.arrows, this.streaks);
    render.addScene(this.scene);
  }

  advance(seconds: number): void {
    this.particles.advance(seconds);
  }

  /** 튜닝 값을 재질과 시뮬레이션에 쓰고, 필드가 바뀌었으면 화살표를 다시 놓는다 */
  sync(): void {
    const { flow, streak } = TUNED;
    this.particles.motion = { speed: flow.speed, response: flow.response, life: flow.life, spawn: flow.spawn };
    this.particles.count = this.streaks.instanceCount = flow.count;
    for (const name of ['slow', 'mid', 'fast', 'speedRange', 'brightness', 'width', 'trail', 'fade'] as const) this.streaks.material.set(name, streak[name]);
    this.placeArrows();
  }

  private placeArrows(): void {
    const { perAxis, size, color, opacity } = TUNED.arrows;
    if (!this.arrowsVisible) {
      this.arrows.setCount(0);
      this.arrowsKey = '';
      return;
    }
    this.arrows.material.set('color', color).set('opacity', opacity);
    const key = `${this.field.version}/${perAxis}/${size}`;
    if (key === this.arrowsKey) return;
    this.arrowsKey = key;
    this.arrows.setCount(perAxis ** 3);
    const { min, max } = this.field;
    for (let i = 0; i < perAxis ** 3; i++) {
      const at = [i % perAxis, Math.floor(i / perAxis) % perAxis, Math.floor(i / perAxis ** 2)];
      // 상자 면에 붙지 않게 칸 가운데에 놓는다
      const position = at.map((n, k) => min[k] + ((max[k] - min[k]) * (n + 0.5)) / perAxis) as unknown as Vec3;
      const v = this.field.sample(position);
      const l = length(v);
      const direction: Vec3 = l > 1e-5 ? scale(v, 1 / l) : [0, 1, 0];
      this.arrows.setMatrix(i, position, quatFromUnitVectors([0, 1, 0], direction), size * (0.25 + 0.75 * Math.min(1.5, l)));
    }
  }
}
