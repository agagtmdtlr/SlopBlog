import type { Geometry } from './geometry';

/** 셰이프 키 하나: 꼭짓점마다 자리(·법선)에 더하는 차이 (glTF 모프 타깃, 상대값) */
export interface MorphTarget {
  readonly name: string;
  readonly position: Float32Array;
  readonly normal?: Float32Array;
}

/**
 * 셰이프 키 묶음 (docs/lib/scene.md "뼈와 셰이프 키"): 바탕 자리·법선에 키마다 무게 × 차이를 더해 지오메트리의 `position`·`normal`에 쓴다
 * (three 모프와 같은 상대 모프, CPU에서 무게가 바뀐 프레임에만). 같은 지오메트리를 쓰는 메시(외곽선 껍데기)는 함께 바뀐다.
 * 지오메트리의 자리·법선 배열은 이 묶음이 제 것으로 떼어 낸다.
 */
export class MorphTargets {
  readonly names: readonly string[];
  private readonly basePosition: Float32Array;
  private readonly baseNormal: Float32Array | null;
  private readonly position: Float32Array;
  private readonly normal: Float32Array | null;
  private readonly last: Float32Array;

  constructor(
    private readonly geometry: Geometry,
    private readonly targets: readonly MorphTarget[],
  ) {
    this.names = targets.map((t) => t.name);
    this.basePosition = Float32Array.from(geometry.attribute('position').array as ArrayLike<number>);
    const normal = geometry.getAttribute('normal');
    this.baseNormal = normal ? Float32Array.from(normal.array as ArrayLike<number>) : null;
    this.position = Float32Array.from(this.basePosition);
    this.normal = this.baseNormal ? Float32Array.from(this.baseNormal) : null;
    geometry.setAttribute('position', this.position, 3);
    if (this.normal) geometry.setAttribute('normal', this.normal, 3);
    this.last = new Float32Array(targets.length).fill(Number.NaN);
  }

  /** 셰이프 키를 넣기 전 자리 (기본 자세) */
  get restPosition(): Float32Array {
    return this.basePosition;
  }

  /** 지금 무게 (`names` 차례, 아직 넣지 않았으면 0) */
  get influences(): number[] {
    return Array.from(this.last, (w) => (Number.isNaN(w) ? 0 : w));
  }

  /** 키마다 무게 (`names` 차례). 지난번과 같으면 아무것도 하지 않는다 */
  apply(influences: ArrayLike<number>): void {
    let changed = false;
    for (let i = 0; i < this.targets.length; i++) {
      const w = influences[i] ?? 0;
      if (w !== this.last[i]) changed = true;
      this.last[i] = w;
    }
    if (!changed) return;
    this.position.set(this.basePosition);
    if (this.normal && this.baseNormal) this.normal.set(this.baseNormal);
    this.targets.forEach((target, i) => {
      const w = this.last[i];
      if (w === 0) return;
      const p = target.position;
      for (let k = 0; k < p.length; k++) this.position[k] += w * p[k];
      const n = target.normal;
      if (n && this.normal) for (let k = 0; k < n.length; k++) this.normal[k] += w * n[k];
    });
    this.geometry.markChanged();
  }
}
