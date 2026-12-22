import type { CameraView } from '../../../runtime/frame';
import type { Frustum } from '../../../lib/culling';
import { mat4LookAt, mat4Multiply, mat4Perspective } from '../../../lib/math/math';
import type { BurstPool } from '../objects/burst';
import type { PointerWake } from '../objects/wake';
import { TUNED } from '../tuning';

/** 한 프레임의 컬링 결과 (개발 콘솔 `__content.spheres.stats`, `__content.shapes.stats`) */
export interface CullStats {
  total: number;
  visible: number;
  cellsInside: number;
  cellsPartial: number;
  cellsOutside: number;
  ranges: number;
  /** 컬링과 버퍼 채우기에 쓴 시간 (밀리초) */
  milliseconds: number;
}

export const emptyStats = (): CullStats => ({ total: 0, visible: 0, cellsInside: 0, cellsPartial: 0, cellsOutside: 0, ranges: 0, milliseconds: 0 });

/**
 * 컬링에 쓰는 투영 × 뷰 행렬. 렌더러와 같은 비율(캔버스 `clientWidth / clientHeight`)로 만들어야
 * 화면 가장자리 개체가 빠지지 않는다.
 */
export function cullMatrix(camera: CameraView, canvas: HTMLCanvasElement, wake: PointerWake | null = null): Float32Array {
  let aspect = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
  let { fovY } = camera;
  if (wake?.flowing) {
    // 물살은 정점 셰이더가 옮긴다: 화면 밖에서 흘러들 수 있는 개체까지 넣게 시야를 그만큼 넓힌다 (구석은 각이 더 벌어져 1.25배)
    const widen = (tangent: number) => Math.tan(Math.min(1.5, Math.atan(tangent) + TUNED.wake.limit * 1.25));
    const y = widen(Math.tan(fovY / 2));
    aspect = widen(Math.tan(fovY / 2) * aspect) / y;
    fovY = 2 * Math.atan(y);
  }
  return mat4Multiply(mat4Perspective(fovY, aspect, camera.near, camera.far), mat4LookAt(camera.position, camera.target, camera.up));
}

export function sameMatrix(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * 클릭 폭발로 생긴 개체 가운데 이 층이 그릴 것(구 또는 도형)을 고른다. 움직이는 개체라 격자에 넣지 않고 하나씩 절두체로 본다.
 * 층은 격자에서 모은 개체 뒤에 이어 붙여 같은 그리기 호출로 그린다.
 */
export class BurstCull {
  /** 고른 개체의 자리 번호 (앞 `length`개) */
  readonly slots: Uint32Array;
  length = 0;
  private version = -1;

  constructor(
    readonly pool: BurstPool,
    private readonly spheres: boolean,
  ) {
    this.slots = new Uint32Array(pool.capacity);
  }

  /** 지난번 고른 뒤로 개체가 생기거나 움직였는가 */
  get changed(): boolean {
    return this.version !== this.pool.version;
  }

  /** 이 층의 개체 수 (보이든 안 보이든) */
  get total(): number {
    const spheres = this.pool.kindCount[0];
    return this.spheres ? spheres : this.pool.count - spheres;
  }

  /** `frustum`이 `null`이면 모두 고른다. 아직 태어나지 않은 것(반지름 0)은 뺀다 */
  collect(frustum: Frustum | null): void {
    const { pool, slots } = this;
    const { bounds, kinds } = pool.field;
    this.version = pool.version;
    let n = 0;
    for (let i = 0; i < pool.count; i++) {
      if ((kinds[i] === 0) !== this.spheres) continue;
      const at = i * 4;
      const radius = bounds[at + 3];
      if (radius > 0 && (!frustum || frustum.intersectsSphere(bounds[at], bounds[at + 1], bounds[at + 2], radius))) slots[n++] = i;
    }
    this.length = n;
  }
}
