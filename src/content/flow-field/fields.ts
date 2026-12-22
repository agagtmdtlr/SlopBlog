import { curlNoise, sumFields, thomasAttractor, tornado, VectorField, vortexRing, type FieldFunction } from '../../lib/vectorField';

/** 필드 상자의 반 크기 (월드)와 축마다 격자점 수 */
export const FIELD_HALF_SIZE = 12;
export const FIELD_CELLS = 33;
/** 고른 필드에서 가장 긴 벡터 (제곱평균제곱근 1에 대해). 소용돌이 심이 혼자 너무 빠르지 않게 한다 */
const LONGEST = 2.6;

/** 돌려 가며 보여 주는 필드 모양 (차례대로) */
export const FIELD_SHAPES: readonly { readonly name: string; readonly make: () => FieldFunction }[] = [
  {
    name: 'tornado',
    make: () => sumFields([1, tornado({ bottomRadius: 0.7, topRadius: 8.5, pull: 0.7, lift: 0.6, bottom: -FIELD_HALF_SIZE, top: FIELD_HALF_SIZE })], [0.12, curlNoise(11, 5)]),
  },
  { name: 'ring', make: () => sumFields([1, vortexRing(6, 1.6, 2.2)], [0.02, curlNoise(5, 5)]) },
  { name: 'turbulence', make: () => curlNoise(3, 6) },
  { name: 'attractor', make: () => thomasAttractor(2.6) },
];

export const emptyField = (): VectorField =>
  new VectorField({
    size: [FIELD_CELLS, FIELD_CELLS, FIELD_CELLS],
    min: [-FIELD_HALF_SIZE, -FIELD_HALF_SIZE, -FIELD_HALF_SIZE],
    max: [FIELD_HALF_SIZE, FIELD_HALF_SIZE, FIELD_HALF_SIZE],
  });

/**
 * 지금 흐르는 필드와 다음 모양으로 넘어가기 (docs/content/flowField.md). 모양마다 격자에 한 번 굽고, 넘어가는 동안 두 격자를 섞는다.
 * 넘어가는 중에 또 넘기면 섞인 그 상태에서 새 모양으로 간다. GPU와 DOM에 의존하지 않는다.
 */
export class FieldSequence {
  /** 파티클과 화살표가 읽는 필드 */
  readonly current = emptyField();
  index = 0;
  private readonly from = emptyField();
  private readonly baked = new Map<number, VectorField>();
  /** 넘어가기가 지난 몫 (1이면 다 넘어갔다) */
  private progress = 1;
  /** 다 넘어간 뒤 지난 시간 (초) */
  private held = 0;

  constructor(start = 0) {
    this.index = start % FIELD_SHAPES.length;
    const shape = this.shape(this.index);
    this.current.mix(shape, shape, 0);
  }

  get name(): string {
    return FIELD_SHAPES[this.index].name;
  }

  get changing(): boolean {
    return this.progress < 1;
  }

  /** 다음 모양으로 넘어가기 시작한다 */
  next(): void {
    this.from.mix(this.current, this.current, 0);
    this.index = (this.index + 1) % FIELD_SHAPES.length;
    this.progress = 0;
    this.held = 0;
  }

  /** `holdSeconds`마다 저절로 넘긴다 (0이면 넘기지 않는다). `blendSeconds` 동안 섞는다 */
  step(dt: number, blendSeconds: number, holdSeconds: number): void {
    if (this.progress < 1) {
      this.progress = Math.min(1, this.progress + dt / Math.max(blendSeconds, 1e-3));
      const t = this.progress;
      this.current.mix(this.from, this.shape(this.index), t * t * (3 - 2 * t));
      return;
    }
    this.held += dt;
    if (holdSeconds > 0 && this.held >= holdSeconds) this.next();
  }

  private shape(index: number): VectorField {
    let field = this.baked.get(index);
    if (!field) this.baked.set(index, (field = emptyField().fill(FIELD_SHAPES[index].make()).normalize(LONGEST)));
    return field;
  }
}
