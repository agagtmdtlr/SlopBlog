import type { CameraView } from '../../runtime/frame';

/**
 * Jelly Squish 눌러 보기의 GPU 없는 계산 (docs/content/materials.md "젤리 누르기"):
 * 눌림 스프링, 화면 점에서 나가는 광선, 광선과 구의 만남. 그리는 쪽은 `graphics/gpu/materialTypes.ts`의 `squashPosition`·`squashNormal`.
 */

type Vec3 = readonly [number, number, number];

/** 눌림 양의 한계: 1 − 양이 0에 닿으면 몸이 납작해져 법선 계산이 깨진다. 음수는 늘어남 */
export const SQUISH_LIMIT = { min: -0.35, max: 0.5 } as const;

/** 스프링 값: 단단함(1/s²), 감쇠(1/s), 한 번 누를 때 더하는 눌림 속도(1/s). 덜 감쇠해 서너 번 출렁이고 선다 */
export const JELLY_SPRING = { stiffness: 180, damping: 7, impulse: 4.5 } as const;

/** 쉴 때 위아래로 숨 쉬듯 출렁이는 폭 (눌림 양, 음수가 위로 늘어남) */
const IDLE_WOBBLE = 0.05;

/** 쉴 때 출렁임: 위(y) 축 눌림 양. `seconds`는 아무 시계나 (초) */
export function jellyIdle(seconds: number): number {
  return -Math.sin(seconds * 3) * IDLE_WOBBLE;
}

/** 고정 걸음 (초). 화면 프레임이 길어도 이 간격으로 나눠 풀어 튀지 않는다 */
const STEP = 1 / 120;
/** 한 번에 풀 시간의 한도 (탭을 다녀온 뒤 한꺼번에 풀지 않게) */
const MAX_FRAME = 1 / 15;
/** 눌림이 이보다 작으면 새로 누른 방향으로 축을 바꾼다 (출렁이는 중에는 축을 지킨다) */
const RETARGET = 0.15;

/** 감쇠 스프링 하나로 푼 눌림: `amount` 양수는 `axis` 방향으로 눌림, 음수는 늘어남 */
export class JellySpring {
  amount = 0;
  velocity = 0;
  /** 몸 좌표에서 누르는 축 (단위 벡터) */
  axis: [number, number, number] = [0, 1, 0];
  private pending = 0;

  /** 몸 좌표의 한 점(몸 겉)을 누른다: 그 점의 바깥 방향이 축이 된다 */
  press(localPoint: Vec3, impulse: number = JELLY_SPRING.impulse): void {
    const length = Math.hypot(localPoint[0], localPoint[1], localPoint[2]);
    if (length > 1e-6 && Math.abs(this.amount) < RETARGET) {
      this.axis = [localPoint[0] / length, localPoint[1] / length, localPoint[2] / length];
    }
    this.velocity += impulse;
  }

  /** `seconds`만큼 시간을 보낸다 */
  advance(seconds: number): void {
    this.pending += Math.min(Math.max(seconds, 0), MAX_FRAME);
    const { stiffness, damping } = JELLY_SPRING;
    while (this.pending >= STEP) {
      this.pending -= STEP;
      this.velocity += (-stiffness * this.amount - damping * this.velocity) * STEP;
      this.amount += this.velocity * STEP;
      if (this.amount > SQUISH_LIMIT.max || this.amount < SQUISH_LIMIT.min) {
        this.amount = Math.min(SQUISH_LIMIT.max, Math.max(SQUISH_LIMIT.min, this.amount));
        this.velocity = 0;
      }
    }
  }
}

/**
 * 축 방향 눌림의 3 × 3 행렬(행 우선): 축 방향은 1 − s배, 옆으로는 1 + s/2배 (부피가 대략 같게 옆으로 부푼다).
 * GPU의 `squashPosition`과 같은 식이라 젤리 속 물체·눈이 몸과 함께 눌린다.
 */
export function squashMatrix(axis: Vec3, s: number): number[] {
  const along = 1 - s;
  const side = 1 + s * 0.5;
  const m: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m.push((r === c ? side : 0) + axis[r] * axis[c] * (along - side));
  return m;
}

/** 화면 점(NDC, −1~1, 위가 +y)에서 카메라가 쏘는 광선의 방향 (단위 벡터). `aspect`는 가로:세로 */
export function pickRay(camera: CameraView, ndcX: number, ndcY: number, aspect: number): [number, number, number] {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const forward = norm(sub(camera.target, camera.position));
  const right = norm(cross(forward, camera.up));
  const up = cross(right, forward);
  const h = Math.tan(camera.fovY / 2);
  const x = ndcX * h * aspect;
  const y = ndcY * h;
  return norm([forward[0] + right[0] * x + up[0] * y, forward[1] + right[1] * x + up[1] * y, forward[2] + right[2] * x + up[2] * y]) as [number, number, number];
}

/** 광선(`origin`, 단위 `dir`)이 구(`center`, `radius`)에 처음 닿는 점. 안 닿으면 null */
export function raySphere(origin: Vec3, dir: Vec3, center: Vec3, radius: number): [number, number, number] | null {
  const oc = [origin[0] - center[0], origin[1] - center[1], origin[2] - center[2]];
  const b = oc[0] * dir[0] + oc[1] * dir[1] + oc[2] * dir[2];
  const c = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t < 0) return null;
  return [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
}
