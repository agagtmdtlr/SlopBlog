import { dot, float, floor, Loop, normalize, select, sqrt, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { hash3 } from './hash';

/**
 * 3D 보로노이 칸 (TSL, docs/lib/shading/modules.md "조립 모듈"). 자리 `p`(칸 하나 = 1)에서 가장 가까운 점과 둘째로 가까운 점을 찾는다.
 * 칸마다 점 하나를 `hash3`로 흩는다 (`jitter` 0이면 칸 가운데, 1이면 칸 전체). 거리는 `flow` 방향으로 `stretch`배 늘인 잣대로 재서
 * 칸이 그 방향으로 길쭉해진다 (붓질처럼). 둘레 27칸을 본다. 돌려줄 값이 여럿이라 부르는 자리에 펼쳐지는 JS 함수다.
 *
 * - `nearest`, `second`: 두 점의 자리 (`p`와 같은 공간)
 * - `gap`: 둘째 거리 - 첫째 거리 (칸 경계에서 0). 경계를 흐리게 섞는 데 쓴다
 */
export function voronoi3(p: Node<'vec3'>, flow: Node<'vec3'>, stretch: Node<'float'>, jitter: Node<'float'> | number = 0.85) {
  const cell = floor(p).toVar();
  const f = normalize(flow).toVar();
  // 흐름 방향 성분을 1/stretch로 줄여 재면 그 방향으로 stretch배 긴 칸이 된다
  const squeeze = float(1).div(stretch.mul(stretch)).sub(1).toVar();
  const nearest = vec3(0).toVar();
  const second = vec3(0).toVar();
  const d1 = float(1e9).toVar();
  const d2 = float(1e9).toVar();
  // 겹친 반복의 변수 이름을 따로 준다 (타입 선언에는 아직 `name`이 없다). 반복 변수는 그 이름으로 넘어온다:
  // `{ i }`로 받으면 비어 0이 되어 제 칸 하나만 보게 된다 (2026-12-21 포팅 단계 6에서 찾아 고침)
  const range = (name: string) => ({ start: -1, end: 2, name, type: 'int' }) as { start: number; end: number; type: 'int' };
  type Index = Record<string, Node<'int'>>;
  Loop(range('vz'), (({ vz: z }: Index) => {
    Loop(range('vy'), (({ vy: y }: Index) => {
      Loop(range('vx'), (({ vx: x }: Index) => {
        const c = cell.add(vec3(float(x), float(y), float(z))).toVar();
        const jit = vec3(hash3(c), hash3(c.add(vec3(17.1, 3.7, 9.3))), hash3(c.add(vec3(5.3, 21.9, 13.7))));
        const point = c.add(jit.sub(0.5).mul(jitter).add(0.5)).toVar();
        const delta = point.sub(p);
        const along = dot(delta, f);
        const d = dot(delta, delta).add(along.mul(along).mul(squeeze)).toVar();
        const isFirst = d.lessThan(d1).toVar();
        const isSecond = d.lessThan(d2).toVar();
        // 첫째가 바뀌면 옛 첫째가 둘째로 내려간다
        second.assign(select(isFirst, nearest, select(isSecond, point, second)));
        d2.assign(select(isFirst, d1, select(isSecond, d, d2)));
        nearest.assign(select(isFirst, point, nearest));
        d1.assign(select(isFirst, d, d1));
      }) as never);
    }) as never);
  }) as never);
  return { nearest, second, gap: sqrt(d2).sub(sqrt(d1)) };
}
