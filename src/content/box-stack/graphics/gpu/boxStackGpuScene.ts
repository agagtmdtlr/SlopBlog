import { boxGeometry, planeGeometry, sphereGeometry } from '../../../../lib/geometry';
import { ShadowFeature, type RenderContext } from '../../../../lib/render';
import type { FilmLookGpuPass } from '../../../../lib/shading/post/gpu';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { TOON_DEFAULTS } from '../../../../lib/shading/styles/toon/toonMaterial';
import { installShading, PBR_MATERIAL, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { TUNED } from '../../tuning';
import { BALL_COUNT, GROUND_HALF_SIZE, type BoxStackWorld } from '../../world';

const BOX_COLORS = ['boxA', 'boxB', 'boxC'] as const;

/** 상자·공 툰 값 (three 길 `BoxStackLayer`와 같다). 바닥은 툰 기본값에 rim 0 */
const BODY_TOON = { shadeEdges: [0.55, 0.15], shadeLevels: [1, 0.8, 0.62], rim: 0.2 } as const;
const GROUND_TOON = { shadeEdges: TOON_DEFAULTS.shadeEdges, shadeLevels: TOON_DEFAULTS.shadeLevels, rim: 0 } as const;

/**
 * 공용 셰이더 확인 모드 (`?shading=pbr`, 포팅 단계 4): 상자·공·바닥을 공용 PBR로 바꾸고 해 그림자 기능을 켠다. 기본 화면은 three 길과 같은 툰이고,
 * 이 모드는 로컬에서 PBR·그림자 WGSL을 눈으로 보는 자리다 (재질 격자 콘텐츠를 옮기는 단계 6까지).
 */
export function shadingCheckMode(search = typeof location === 'undefined' ? '' : location.search): 'pbr' | null {
  return new URLSearchParams(search).get('shading') === 'pbr' ? 'pbr' : null;
}

/**
 * 후처리 확인 모드 (`?post=check`, 포팅 단계 5): gpu 길 후처리 체인에 둘레 빛 가림·블룸·필름 룩을 건다. three 길 상자 쌓기에는 후처리가 없어
 * 이 모드는 로컬에서 체인(선형 타깃·깊이·키우기·display)과 WGSL 모듈을 눈으로 보는 자리다 (후처리를 쓰는 콘텐츠를 옮기는 단계 6까지).
 */
export function postCheckMode(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('post') === 'check';
}

/**
 * 상자 쌓기를 순수 WebGPU 길(`?engine=gpu`, docs/plans/webgpuPort.md)의 scene 데이터로 둔다. three 길의 `BoxStackLayer`와 같은 장면이다:
 * 바닥 메시 하나, 상자·공 인스턴스 묶음 둘, 공용 툰 재질 타입 `toon`(단계 4, `lib/shading/wgsl`). 단계 3부터 파이프라인·버퍼·바인드 그룹은 render 층이 맡고
 * (재질 등록·그리기 목록·렌더 그래프), 이 파일은 장면을 만들고 프레임마다 자세·색만 쓴다. 장치를 잃었다 다시 얻어도 장면은 그대로다.
 */
export class BoxStackGpuScene {
  readonly scene = new Scene('box-stack');
  private readonly ground: Mesh;
  private readonly boxes: InstanceSet;
  private readonly balls: InstanceSet;

  private readonly pbr: boolean;
  private filmLook: FilmLookGpuPass | null = null;

  constructor(render: RenderContext, mode: 'pbr' | null = shadingCheckMode()) {
    installShading(render);
    this.pbr = mode === 'pbr';
    // three 길과 같은 모양: BoxGeometry(1, 1, 1), SphereGeometry(1, 24, 16), 눕힌 PlaneGeometry
    const groundShape = planeGeometry({ width: GROUND_HALF_SIZE * 2, height: GROUND_HALF_SIZE * 2 }).rotateX(-Math.PI / 2);
    groundShape.label = 'box-stack ground';
    const cube = boxGeometry();
    cube.label = 'box-stack cube';
    const sphere = sphereGeometry({ widthSegments: 24, heightSegments: 16 });
    sphere.label = 'box-stack sphere';
    const body = this.pbr
      ? new Material(PBR_MATERIAL.name, { roughness: 0.45, metallic: 0 }, 'box-stack pbr body').define('SURFACE', true).set('surface', 13)
      : new Material(TOON_MATERIAL.name, BODY_TOON, 'box-stack toon body');
    const groundMaterial = this.pbr
      ? new Material(PBR_MATERIAL.name, { roughness: 0.85 }, 'box-stack pbr ground').define('SURFACE', true).set('surface', 7)
      : new Material(TOON_MATERIAL.name, { ...GROUND_TOON, color: TUNED.look.ground }, 'box-stack toon ground');
    this.ground = new Mesh(groundShape, groundMaterial, 'ground');
    this.boxes = new InstanceSet(cube, body, ['instanceMatrix', 'instanceColor'], 128, 'boxes');
    this.balls = new InstanceSet(sphere, body, ['instanceMatrix', 'instanceColor'], BALL_COUNT, 'balls');
    this.scene.add(this.ground, this.boxes, this.balls);
    if (this.pbr) {
      this.ground.receiveShadow = this.boxes.receiveShadow = this.balls.receiveShadow = true;
      this.boxes.castShadow = this.balls.castShadow = true;
      render.enable(new ShadowFeature({ area: { center: [0, 0, 0], radius: GROUND_HALF_SIZE * 1.2 } }));
    }
    render.addScene(this.scene);
    // 확인 모드에서만 모듈 코드를 받는다 (기본 화면의 번들에 넣지 않는다)
    if (postCheckMode()) void import('./postCheck').then(({ postCheckPasses }) => {
      const passes = postCheckPasses();
      this.filmLook = passes.filmLook;
      render.setScreenPasses(passes.list);
    });
  }

  /** 이번 프레임의 자세와 색을 쓴다. `alpha`는 지난 고정 걸음과 이번 걸음 사이의 보간 비율 */
  sync(world: BoxStackWorld, alpha: number): void {
    this.filmLook?.setClock(performance.now() / 1000);
    const look = TUNED.look;
    // 툰은 sRGB 바탕색을, PBR은 선형 바탕색(`baseColor`)을 받는다: 확인 모드는 같은 튜닝 색을 선형으로 바꿔 넣는다
    if (this.pbr) this.ground.material.set('baseColor', toLinear(look.ground));
    else this.ground.material.set('color', look.ground);
    const boxes = this.boxes.setCount(world.boxCount);
    for (let i = 0; i < world.boxCount; i++) {
      const pose = world.boxPose(i, alpha);
      const color = look[BOX_COLORS[(i * 7) % 3]];
      boxes.setMatrix(i, pose.position, pose.rotation, world.boxSize).setColor(i, this.pbr ? toLinear(color) : color);
    }
    let count = 0;
    for (let i = 0; i < BALL_COUNT; i++) if (world.ballActive[i]) count++;
    const balls = this.balls.setCount(count);
    let at = 0;
    for (let i = 0; i < BALL_COUNT; i++) {
      if (!world.ballActive[i]) continue;
      const pose = world.ballPose(i, alpha);
      balls.setMatrix(at, pose.position, pose.rotation, world.ballRadius).setColor(at, this.pbr ? toLinear(look.ball) : look.ball);
      at++;
    }
  }
}


/** sRGB 값 → 선형 (확인 모드의 PBR 바탕색) */
function toLinear(c: readonly number[]): [number, number, number] {
  const f = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return [f(c[0]), f(c[1]), f(c[2])];
}
