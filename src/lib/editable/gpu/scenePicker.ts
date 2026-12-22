import { intersectGeometry } from '../../geometry';
import { Matrix4, Ray } from '../../math';
import { Mesh, type Material, type Node } from '../../scene';

/**
 * 편집기 고르기의 gpu 길 (docs/tools/editor/objects.md "화면에서 고르기"). three 길 `graphics/rayPicker.ts`와 같은 계획을 scene 노드로 한다:
 * 대상 메시는 가장 가까운 대상 뿌리 조상의 번호를 받고, 대상이 아닌 불투명 메시는 뒤를 가린다(번호 0). 대상이 아닌 반투명 메시와 삼각형이 아닌 것은
 * 건너뛰고, `userData.pickable === false`인 것(김·빛 번짐 같은 효과 판)은 대상 안에 있어도 건너뛴다.
 * 누른 점에서 나간 광선이 닿는 메시를 가까운 순서로 훑어 대상 id를 `limit`개까지 모으고, 가리는 메시가 나오면 멈춘다. GPU와 DOM에 의존하지 않는다.
 *
 * 한계도 three 길과 같다: 정점 셰이더가 모양을 바꾸는 재질과 알파로 구멍 낸 판은 원래 지오메트리 모양으로 골라진다. 인스턴스 묶음(`InstanceSet`)은 고르지 않는다.
 */

/** 고를 수 있는 것 하나: 편집 대상 id와 그 뿌리 노드 (아래 메시가 모두 이 id다. 뿌리가 겹치면 가까운 뿌리가 이긴다) */
export interface ScenePickTarget {
  readonly id: string;
  readonly node: Node;
}

/** 대상이 아닌 메시 중 뒤를 가리지 않는 것 (반투명). 콘텐츠가 재질 상태로 답한다 (render 층 `materialState`) */
export type SeeThrough = (material: Material) => boolean;

/** 고르기 계획의 메시 하나: 번호(대상 차례 + 1, 가리기만 하면 0) */
export interface ScenePickMesh {
  readonly mesh: Mesh;
  readonly code: number;
}

/** 훑을 메시와 번호 (GPU 없이 시험한다) */
export function planScenePick(root: Node, targets: readonly ScenePickTarget[], seeThrough: SeeThrough = () => false): ScenePickMesh[] {
  const codes = new Map<Node, number>(targets.map((t, i) => [t.node, i + 1]));
  const out: ScenePickMesh[] = [];
  const visit = (node: Node, code: number) => {
    if (!node.visible) return;
    const own = codes.get(node) ?? code;
    if (node instanceof Mesh && node.userData.pickable !== false && node.geometry.topology === 'triangle-list' && !(own === 0 && seeThrough(node.material))) {
      out.push({ mesh: node, code: own });
    }
    for (const child of node.children) visit(child, own);
  };
  visit(root, 0);
  return out;
}

/** 광선을 쏴 고른다. 월드 행렬은 부르는 쪽이 `updateWorld`로 맞춰 둔다 */
export class ScenePicker {
  private readonly ray = new Ray();
  private readonly inverse = new Matrix4();

  constructor(private readonly seeThrough: SeeThrough = () => false) {}

  /** 화면의 한 점(NDC)에 그려진 대상 id를 앞에서 뒤로. `viewProjection`은 그 프레임의 투영 × 뷰 (열 우선 16) */
  pick(root: Node, targets: readonly ScenePickTarget[], viewProjection: readonly number[] | null, ndcX: number, ndcY: number, limit = 1): string[] {
    if (!viewProjection || limit < 1 || Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1 || targets.length === 0) return [];
    this.ray.setFromCamera(ndcX, ndcY, this.inverse.fromArray(viewProjection).invert());
    return this.pickRay(root, targets, this.ray, limit);
  }

  /** 광선 하나로 고른다 */
  pickRay(root: Node, targets: readonly ScenePickTarget[], ray: Ray, limit = 1): string[] {
    root.updateWorld();
    const plan = planScenePick(root, targets, this.seeThrough);
    if (!plan.some((m) => m.code > 0)) return [];
    const hits: { code: number; distance: number }[] = [];
    for (const { mesh, code } of plan) {
      const hit = intersectGeometry(ray, mesh.geometry, mesh.worldMatrix);
      if (hit) hits.push({ code, distance: hit.distance });
    }
    hits.sort((a, b) => a.distance - b.distance);
    const found: string[] = [];
    for (const hit of hits) {
      // 가리는 메시가 앞에 있으면 그 뒤는 보이지 않는다
      if (hit.code === 0) break;
      const id = targets[hit.code - 1].id;
      if (found.includes(id)) continue;
      found.push(id);
      if (found.length >= limit) break;
    }
    return found;
  }
}
