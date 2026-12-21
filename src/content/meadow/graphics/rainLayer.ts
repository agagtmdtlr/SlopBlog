import { BufferAttribute, InstancedBufferGeometry, Mesh, Sphere } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { MeadowFrame } from '../shaders/frame';
import { createRainMaterial, createRainUniforms } from '../shaders/rain';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { RAIN } from '../objects/rain';
import type { WindFrame } from '../objects/wind';
import { RAIN_CORNERS, RainMotion } from './look';

/**
 * 카메라 둘레에 내리는 비를 그린다. 빗줄기 자리는 정점 셰이더가 정하고, 이 층은 떨어진 거리와 바람에 밀린 거리를 쌓아 넘긴다.
 * 바람 방향이 바뀌어도 줄기가 튀지 않도록 밀린 거리는 프레임마다 그때의 바람 속도로 더한다.
 * 깊이 검사를 하므로 잔디·땅·텔레비전 뒤의 줄기는 가려진다. 깊이는 쓰지 않는다.
 */
export class RainLayer implements RenderLayer {
  readonly object: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly frame = new MeadowFrame();
  private readonly u = createRainUniforms();
  private wind: WindFrame | undefined;
  private readonly motion = new RainMotion();

  constructor() {
    const geometry = new InstancedBufferGeometry();
    // 두 삼각형: (폭 방향, 머리→꼬리). three.js는 `position` 속성의 개수로 그릴 정점 수를 정하므로 이 이름을 쓴다.
    geometry.setAttribute('position', new BufferAttribute(RAIN_CORNERS, 2));
    geometry.instanceCount = RAIN.count;
    // 2성분 `position`으로는 경계 구를 계산할 수 없으므로(NaN) 미리 둔다. 컬링은 끄므로 값은 쓰이지 않는다.
    geometry.boundingSphere = new Sphere();
    this.object = new Mesh(
      geometry,
      createRainMaterial(this.frame, this.u),
    );
    this.object.frustumCulled = false;
    const u = this.u;
    u.boxMin.value.set(-RAIN.radius, -RAIN.below, -RAIN.radius);
    u.boxSize.value.set(RAIN.radius * 2, RAIN.below + RAIN.above, RAIN.radius * 2);
  }

  /** 이번 프레임의 바람. 씬이 `frame`을 만들 때 넘긴다. 바람의 시간으로 비가 흐른다. */
  set(wind: WindFrame): void {
    this.wind = wind;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const wind = this.wind;
    if (!wind) return;
    const motion = this.motion;
    motion.advance(wind);
    const size = RAIN.radius * 2;
    const height = RAIN.below + RAIN.above;

    const u = this.u;
    this.frame.update(camera, environment);
    // 튜닝 값(`tuning.ts`의 rain)은 편집기에서 바꾸면 다음 프레임에 보인다.
    this.object.geometry.instanceCount = RAIN.count;
    u.boxMin.value.set(-RAIN.radius, -RAIN.below, -RAIN.radius);
    u.boxSize.value.set(size, height, size);
    u.fallJitter.value = RAIN.fallJitter;
    u.streakSeconds.value = RAIN.streakSeconds;
    u.width.value = RAIN.width;
    u.opacity.value = RAIN.opacity;
    u.fall.value = motion.fall;
    u.drift.value.set(motion.drift[0], motion.drift[1]);
    u.velocity.value.fromArray(motion.velocity);
    u.color.value.fromArray(RainMotion.color(environment.background));
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
