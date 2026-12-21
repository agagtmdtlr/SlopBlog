import { boxGeometry, planeGeometry, sphereGeometry } from '../../../../lib/geometry';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { TOON_DEFAULTS } from '../../../../lib/shading/styles/toon/toonMaterial';
import { TUNED } from '../../tuning';
import { BALL_COUNT, GROUND_HALF_SIZE, type BoxStackWorld } from '../../world';
import { BOX_STACK_TOON } from './toonMaterial';

const BOX_COLORS = ['boxA', 'boxB', 'boxC'] as const;

/** 상자·공 툰 값 (three 길 `BoxStackLayer`와 같다). 바닥은 툰 기본값에 rim 0 */
const BODY_TOON = { shadeEdges: [0.55, 0.15], shadeLevels: [1, 0.8, 0.62], rim: 0.2 } as const;
const GROUND_TOON = { shadeEdges: TOON_DEFAULTS.shadeEdges, shadeLevels: TOON_DEFAULTS.shadeLevels, rim: 0 } as const;

/**
 * 상자 쌓기를 순수 WebGPU 길(`?engine=gpu`, docs/plans/webgpuPort.md)의 scene 데이터로 둔다. three 길의 `BoxStackLayer`와 같은 장면이다:
 * 바닥 메시 하나, 상자·공 인스턴스 묶음 둘, 툰 재질 타입 `box-stack.toon`. 단계 3부터 파이프라인·버퍼·바인드 그룹은 render 층이 맡고
 * (재질 등록·그리기 목록·렌더 그래프), 이 파일은 장면을 만들고 프레임마다 자세·색만 쓴다. 장치를 잃었다 다시 얻어도 장면은 그대로다.
 */
export class BoxStackGpuScene {
  readonly scene = new Scene('box-stack');
  private readonly ground: Mesh;
  private readonly boxes: InstanceSet;
  private readonly balls: InstanceSet;

  constructor(render: RenderContext) {
    render.materials.register(BOX_STACK_TOON);
    // three 길과 같은 모양: BoxGeometry(1, 1, 1), SphereGeometry(1, 24, 16), 눕힌 PlaneGeometry
    const groundShape = planeGeometry({ width: GROUND_HALF_SIZE * 2, height: GROUND_HALF_SIZE * 2 }).rotateX(-Math.PI / 2);
    groundShape.label = 'box-stack ground';
    const cube = boxGeometry();
    cube.label = 'box-stack cube';
    const sphere = sphereGeometry({ widthSegments: 24, heightSegments: 16 });
    sphere.label = 'box-stack sphere';
    const body = new Material(BOX_STACK_TOON.name, BODY_TOON, 'box-stack toon body');
    this.ground = new Mesh(groundShape, new Material(BOX_STACK_TOON.name, { ...GROUND_TOON, color: TUNED.look.ground }, 'box-stack toon ground'), 'ground');
    this.boxes = new InstanceSet(cube, body, ['instanceMatrix', 'instanceColor'], 128, 'boxes');
    this.balls = new InstanceSet(sphere, body, ['instanceMatrix', 'instanceColor'], BALL_COUNT, 'balls');
    this.scene.add(this.ground, this.boxes, this.balls);
    render.addScene(this.scene);
  }

  /** 이번 프레임의 자세와 색을 쓴다. `alpha`는 지난 고정 걸음과 이번 걸음 사이의 보간 비율 */
  sync(world: BoxStackWorld, alpha: number): void {
    const look = TUNED.look;
    this.ground.material.set('color', look.ground);
    const boxes = this.boxes.setCount(world.boxCount);
    for (let i = 0; i < world.boxCount; i++) {
      const pose = world.boxPose(i, alpha);
      boxes.setMatrix(i, pose.position, pose.rotation, world.boxSize).setColor(i, look[BOX_COLORS[(i * 7) % 3]]);
    }
    let count = 0;
    for (let i = 0; i < BALL_COUNT; i++) if (world.ballActive[i]) count++;
    const balls = this.balls.setCount(count);
    let at = 0;
    for (let i = 0; i < BALL_COUNT; i++) {
      if (!world.ballActive[i]) continue;
      const pose = world.ballPose(i, alpha);
      balls.setMatrix(at, pose.position, pose.rotation, world.ballRadius).setColor(at, look.ball);
      at++;
    }
  }
}

