import type { CameraView } from '../../runtime/frame';
import { Matrix4, type Vec3 } from '../math';

/**
 * 원근 카메라 (docs/lib/scene.md). 자리·바라보는 점·위쪽과 시야로 정하고, 가로세로 비율을 받아 투영(깊이 0~1, WebGPU)·뷰 행렬을 만든다.
 * 실행 틀이 프레임마다 주는 `CameraView`(three 길과 같은 꼴)를 그대로 받는다.
 */
export class Camera {
  position: Vec3 = [0, 0, 5];
  target: Vec3 = [0, 0, 0];
  up: Vec3 = [0, 1, 0];
  /** 세로 시야각 (라디안) */
  fovY = Math.PI / 4;
  near = 0.1;
  far = 1000;
  readonly view = new Matrix4();
  readonly projection = new Matrix4();
  readonly viewProjection = new Matrix4();

  /** 프레임의 카메라 값을 받는다 */
  setFromView(view: CameraView): this {
    this.position = view.position;
    this.target = view.target;
    this.up = view.up;
    this.fovY = view.fovY;
    this.near = view.near;
    this.far = view.far;
    return this;
  }

  /** 행렬을 다시 계산한다 */
  update(aspect: number): this {
    this.view.makeView(this.position, this.target, this.up);
    this.projection.makePerspective(this.fovY, aspect, this.near, this.far, 'webgpu');
    this.viewProjection.multiplyMatrices(this.projection, this.view);
    return this;
  }
}
