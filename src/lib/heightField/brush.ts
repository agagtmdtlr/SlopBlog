import type { Vec3 } from './cubeSphere';
import { fbm, gradientNoise } from './noise';
import type { SphereHeightField } from './sphereHeightField';

/** 붓 종류 (docs/lib/heightField.md "붓"): 올리기, 내리기, 누른 곳 높이로 고르기, 이웃과 고르게, 잔 높낮이 얹기(울퉁불퉁) */
export type BrushTool = 'raise' | 'lower' | 'flatten' | 'smooth' | 'roughen';

export interface Brush {
  readonly tool: BrushTool;
  /** 붓 반지름 (rad, 구 가운데에서 본 각) */
  readonly angle: number;
  /** 세기 0~1. 올리기·내리기는 1초에 높이 한계의 이만큼(가운데에서) 민다 */
  readonly strength: number;
  /** 0이면 가운데에서 가장자리로 부드럽게 줄고, 1에 가까울수록 가장자리까지 세다 */
  readonly hardness: number;
}

/** 세기 1에서 1초에 높이 한계의 몇 배를 미는지 (올리기·내리기) */
const RAISE_RATE = 0.9;
/** 세기 1에서 1초에 목표(평탄화 높이·이웃 평균)로 얼마나 다가가는지 */
const BLEND_RATE = 6;
/** 울퉁불퉁: 세기 1에서 1초에 높이 한계의 몇 배까지 잔 높낮이를 얹는지 */
const ROUGHEN_RATE = 0.35;
/** 울퉁불퉁 무늬의 노이즈 (늘 같은 무늬라 같은 곳을 다시 칠하면 같은 높낮이가 짙어진다) */
const ROUGH = gradientNoise(9173);
/** 울퉁불퉁 무늬 하나의 크기: 붓 반지름의 이만큼 */
const ROUGH_SIZE = 0.3;

/** 가운데에서 떨어진 정도(0 가운데 ~ 1 가장자리)의 무게 */
export function brushWeight(distance: number, hardness: number): number {
  if (distance >= 1) return 0;
  const h = Math.min(0.95, Math.max(0, hardness));
  if (distance <= h) return 1;
  const x = (distance - h) / (1 - h);
  const w = 1 - x * x;
  return w * w;
}

/**
 * 붓 한 획 (누른 동안). 바꾼 정점의 처음 높이를 모아 두었다가 `finish`가 되돌리기 묶음으로 돌려준다.
 * 평탄화의 목표 높이는 획을 시작한 곳의 높이다.
 */
export class BrushStroke {
  private readonly before = new Map<number, number>();
  private target: number | null = null;
  private readonly scratch = new Map<number, number>();

  constructor(private readonly field: SphereHeightField) {}

  /** 붓을 `center`(단위 방향)에 `seconds`초 댄다. 바뀐 정점이 있으면 `true` */
  apply(brush: Brush, center: Vec3, seconds: number): boolean {
    const { field } = this;
    const { grid, heights, relief } = field;
    const d = grid.directions;
    const cosLimit = Math.cos(brush.angle);
    this.target ??= field.heightAt(center);
    const strength = Math.min(1, Math.max(0, brush.strength));
    const touched = this.scratch;
    touched.clear();
    for (const k of grid.uniques) {
      const cos = d[k * 3] * center[0] + d[k * 3 + 1] * center[1] + d[k * 3 + 2] * center[2];
      if (cos <= cosLimit) continue;
      const w = brushWeight(Math.acos(Math.min(1, cos)) / brush.angle, brush.hardness) * strength;
      if (w > 0) touched.set(k, w);
    }
    if (touched.size === 0) return false;
    // 부드럽게는 이웃 평균을 먼저 다 구한 뒤 넣는다 (넣는 차례에 따라 달라지지 않게)
    const smoothTo = brush.tool === 'smooth' ? this.neighborAverages(touched) : null;
    let changed = false;
    for (const [k, w] of touched) {
      const old = heights[k];
      let next = old;
      if (brush.tool === 'raise') next = old + relief * RAISE_RATE * w * seconds;
      else if (brush.tool === 'lower') next = old - relief * RAISE_RATE * w * seconds;
      else if (brush.tool === 'roughen') {
        const f = 1 / (brush.angle * ROUGH_SIZE);
        const n = fbm(ROUGH, d[k * 3] * f, d[k * 3 + 1] * f, d[k * 3 + 2] * f, 3);
        next = old + relief * ROUGHEN_RATE * w * seconds * n;
      } else {
        const goal = brush.tool === 'flatten' ? this.target : smoothTo!.get(k)!;
        next = old + (goal - old) * Math.min(1, w * BLEND_RATE * seconds);
      }
      next = Math.min(relief, Math.max(-relief, next));
      if (next === old) continue;
      if (!this.before.has(k)) this.before.set(k, old);
      heights[k] = next;
      changed = true;
    }
    if (changed) field.sync();
    return changed;
  }

  private neighborAverages(touched: ReadonlyMap<number, number>): Map<number, number> {
    const { grid, heights } = this.field;
    const out = new Map<number, number>();
    for (const k of touched.keys()) {
      const from = grid.neighborStart[k];
      const to = grid.neighborStart[k + 1];
      let sum = 0;
      for (let n = from; n < to; n++) sum += heights[grid.neighbors[n]];
      out.set(k, to > from ? sum / (to - from) : heights[k]);
    }
    return out;
  }

  /** 획을 끝낸다. 바뀐 것이 없으면 `null` */
  finish(): HeightEdit | null {
    if (this.before.size === 0) return null;
    const { heights } = this.field;
    const indices = Int32Array.from(this.before.keys());
    const before = Float32Array.from(this.before.values());
    const after = Float32Array.from(indices, (k) => heights[k]);
    return new HeightEdit(this.field, indices, before, after);
  }
}

/** 되돌릴 수 있는 높이 바뀜 하나 (붓 한 획) */
export class HeightEdit {
  constructor(
    private readonly field: SphereHeightField,
    private readonly indices: Int32Array,
    private readonly before: Float32Array,
    private readonly after: Float32Array,
  ) {}

  /** 바뀐 정점 수 */
  get size(): number {
    return this.indices.length;
  }

  undo(): void {
    this.put(this.before);
  }

  redo(): void {
    this.put(this.after);
  }

  private put(values: Float32Array): void {
    const { heights } = this.field;
    for (let n = 0; n < this.indices.length; n++) heights[this.indices[n]] = values[n];
    this.field.sync();
  }
}
