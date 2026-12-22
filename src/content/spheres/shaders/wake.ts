import { Vector4 } from 'three';
import { dot, float, Fn, If, Loop, uniform, uniformArray, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { WAKE_SEGMENTS, WAKE_STRIDE, type PointerWake } from '../objects/wake';
import { TUNED } from '../tuning';

type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
type F = Node<'float'>;

/**
 * 포인터 반응의 정점 셰이더 쪽 (TSL판, WGSL판은 `graphics/gpu/fieldTypes.ts`의 `fieldWake`): 개체 가운데를 포인터 광선 둘레에서 얼마나 옮길지 구한다.
 * 폭과 옮기는 거리는 각으로 재므로 가깝든 멀든 화면에서 같은 크기로 보인다.
 */
export class WakeUniforms {
  private readonly hover = uniform(new Vector4(0, 0, -1, 0));
  /** (폭, 벌어짐, 흐름, 가장 멀리 옮기는 각) */
  private readonly shape = uniform(new Vector4());
  private readonly values = Array.from({ length: (WAKE_SEGMENTS * WAKE_STRIDE) / 4 }, () => new Vector4());
  private readonly segments = uniformArray(this.values, 'vec4');

  constructor(private readonly wake: PointerWake) {}

  update(): void {
    const w = TUNED.wake;
    this.hover.value.fromArray(this.wake.hover);
    this.shape.value.set(w.radius, w.spread, w.flow, w.limit);
    for (const [i, v] of this.values.entries()) v.fromArray(this.wake.segments, i * 4);
  }

  /** `center`에 있는 반지름 `radius` 개체를 옮길 월드 벡터 */
  offset(center: V3, radius: F, cameraPos: V3): V3 {
    const width = this.shape.x;
    const segment = (i: Node<'int'>, k: number) => this.segments.element(i.mul(3).add(k)) as unknown as V4;
    return Fn(() => {
      const toCenter = center.sub(cameraPos).toVar();
      const dist = toCenter.length().max(1e-4).toVar();
      const moved = vec3(0).toVar();

      // 포인터 둘레를 벌린다. 한가운데는 그대로 두고 둘레로 갈수록 밀었다가 폭 끝에서 0이 된다
      const off = toCenter.div(dist).sub(this.hover.xyz).toVar();
      const rest = float(1).sub(off.length().div(width)).max(0);
      moved.addAssign(off.mul(rest).mul(rest).mul(this.shape.y).mul(this.hover.w).mul(dist));

      // 쓸고 간 토막마다 쓸린 쪽으로 옮긴다. 물살 가장자리는 조금 되돌아 흐른다
      Loop(WAKE_SEGMENTS, ({ i }: { i: Node<'int'> }) => {
        const head = segment(i, 0).toVar();
        If(head.w.greaterThan(0), () => {
          const a = segment(i, 1).xyz.toVar();
          const sweep = segment(i, 2).xyz.sub(a).toVar();
          const from = center.sub(head.xyz).toVar();
          const away = from.length().max(1e-4).toVar();
          const p = from.div(away).sub(a).toVar();
          const t = dot(p, sweep).div(dot(sweep, sweep)).clamp(0, 1);
          const q = p.sub(sweep.mul(t)).length().div(width).toVar();
          If(q.lessThan(1), () => {
            const q2 = q.mul(q);
            const fade = float(1).sub(q2).toVar();
            moved.addAssign(sweep.mul(fade.mul(fade).mul(float(1).sub(q2.mul(1.5))).mul(head.w).mul(this.shape.z).mul(away)));
          });
        });
      });

      // 큰 개체는 덜 흐르고, 아무리 휘저어도 정한 각을 넘지 않는다
      moved.divAssign(radius.mul(0.15).add(1));
      const most = this.shape.w.mul(dist).max(1e-4);
      const ratio = moved.length().div(most);
      return moved.div(ratio.mul(ratio).add(1).sqrt());
    })() as unknown as V3;
  }
}
