import { add, normalize, scale, sub, type Vec3 } from '../../../lib/math/math';

/** 물살 토막 수. 셰이더(TSL·WGSL)의 배열 크기와 같다 */
export const WAKE_SEGMENTS = 16;
/** 토막 하나의 수: (눈 자리 xyz, 세기), (쓸기 시작 방향, 0), (끝 방향, 0) */
export const WAKE_STRIDE = 12;

/** 포인터 방향을 따라잡는 빠르기와, 포인터가 나타나고 사라질 때 벌어짐이 따라가는 빠르기 (1/초) */
const FOLLOW = 14;
const APPEAR = 5;
/** 토막의 수명 가운데 세기가 차오르는 몫. 나머지 동안 잦아든다 */
const RISE = 0.2;
/** 한 토막 동안 이보다 적게 움직였으면(라디안쯤) 물살을 만들지 않는다 */
const STILL = 0.002;

/**
 * 포인터에 반응하는 흐름 (docs/content/spheres.md "포인터 반응"). 화면에서 포인터가 가리키는 광선 둘레의 개체를 벌리고(`hover`),
 * 광선이 쓸고 간 자리를 짧은 토막으로 남겨(`segments`) 개체가 그쪽으로 흘렀다 돌아오게 한다.
 * 개체마다의 자리는 정점 셰이더가 이 값에서 구한다 (`shaders/wake.ts`, `graphics/gpu/fieldTypes.ts`의 `fieldWake`). GPU와 DOM에 의존하지 않는다.
 */
export class PointerWake {
  /** (포인터 방향 xyz, 벌리는 세기 0~1) */
  readonly hover: [number, number, number, number] = [0, 0, -1, 0];
  /** 토막 `WAKE_SEGMENTS`개를 이어 붙인 값. 끝 방향은 단위 벡터다 */
  readonly segments: number[] = new Array<number>(WAKE_SEGMENTS * WAKE_STRIDE).fill(0);

  private readonly ages = new Float64Array(WAKE_SEGMENTS).fill(Infinity);
  private cursor = 0;
  private clock = 0;
  /** 지금 토막이 시작된 방향 */
  private from: Vec3 | null = null;

  /** 아직 개체를 옮기고 있는 토막이 있는가. 있으면 화면 밖 개체가 안으로 흘러들 수 있다 */
  get flowing(): boolean {
    return this.ages.some((age) => age !== Infinity);
  }

  /**
   * 시간을 `dt`초 보낸다.
   * @param target 포인터가 가리키는 단위 방향. 포인터가 화면에 없으면 `null`
   * @param seconds 물살 한 토막이 잦아들 때까지 (초)
   */
  step(dt: number, eye: Vec3, target: Vec3 | null, seconds: number): void {
    const { hover, segments, ages } = this;
    if (target) {
      // 처음 나타날 때는 옛 방향에서 끌려오지 않게 바로 옮긴다
      const now: Vec3 = [hover[0], hover[1], hover[2]];
      const next = this.from ? normalize(add(now, scale(sub(target, now), 1 - Math.exp(-FOLLOW * dt)))) : target;
      [hover[0], hover[1], hover[2]] = next;
      this.from ??= next;
    } else {
      this.from = null;
    }
    hover[3] += ((target ? 1 : 0) - hover[3]) * (1 - Math.exp(-APPEAR * dt));

    const life = Math.max(0.1, seconds);
    for (let i = 0; i < WAKE_SEGMENTS; i++) {
      if (ages[i] === Infinity) continue;
      ages[i] += dt;
      const x = ages[i] / life;
      if (x >= 1) ages[i] = Infinity;
      const up = Math.min(1, x / RISE);
      const down = Math.max(0, 1 - Math.max(0, x - RISE) / (1 - RISE));
      segments[i * WAKE_STRIDE + 3] = up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
    }

    // 자리는 움직이지 않아도 차례로 넘긴다. 그래야 다시 쓸 때 그 토막이 이미 잦아들어 있다
    this.clock += dt;
    if (this.clock < life / (WAKE_SEGMENTS - 1)) return;
    this.clock = 0;
    this.cursor = (this.cursor + 1) % WAKE_SEGMENTS;
    ages[this.cursor] = Infinity;
    segments[this.cursor * WAKE_STRIDE + 3] = 0;
    if (!this.from) return;
    const to: Vec3 = [hover[0], hover[1], hover[2]];
    const from = this.from;
    this.from = to;
    if (Math.hypot(...sub(to, from)) < STILL) return;
    const values = [...eye, 0, ...from, 0, ...to, 0];
    for (let k = 0; k < WAKE_STRIDE; k++) segments[this.cursor * WAKE_STRIDE + k] = values[k];
    ages[this.cursor] = 0;
  }
}
