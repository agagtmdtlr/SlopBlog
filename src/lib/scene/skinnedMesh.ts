import type { Geometry } from '../geometry';
import { Matrix4 } from '../math/matrix4';
import type { Material } from './material';
import { Mesh } from './mesh';
import type { Node } from './node';

/**
 * 뼈대 (docs/lib/scene.md "뼈와 셰이프 키"): 뼈 노드들과 뼈마다 묶을 때의 역행렬 (glTF `inverseBindMatrices`, 열 우선 16 × 뼈 수).
 * 뼈는 장면 나무 안의 보통 노드라, 콘텐츠가 자리·회전을 고치면 다음 프레임에 그대로 따라간다.
 */
export class Skeleton {
  readonly inverseBind: Float64Array;

  constructor(
    readonly bones: readonly Node[],
    inverseBind?: ArrayLike<number>,
  ) {
    this.inverseBind = new Float64Array(bones.length * 16);
    for (let i = 0; i < bones.length; i++) {
      if (inverseBind) for (let k = 0; k < 16; k++) this.inverseBind[i * 16 + k] = inverseBind[i * 16 + k];
      else this.inverseBind.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], i * 16);
    }
  }
}

const scratch = new Matrix4();
const ibm = new Matrix4();

/**
 * 뼈로 움직이는 메시 (three `SkinnedMesh`의 붙어 묶음 `attached`와 같은 식): 꼭짓점의 월드 자리는
 * Σ 무게 × (뼈 월드 × 뼈 역행렬 × 묶음 행렬) × 자리다 (메시 자신의 월드 행렬은 자리에 들지 않는다).
 * 지오메트리에 `skinIndex`(뼈 번호 넷)·`skinWeight`(무게 넷)가 있어야 한다. 같은 뼈대·지오메트리로 메시를 여럿 둘 수 있다 (외곽선 껍데기).
 * 법선은 three와 같게 메시 월드 행렬의 법선 행렬로도 한 번 더 옮긴다 (render 층 `normalMatrix(v)`, 늘인 몸에서 음영이 같다).
 */
export class SkinnedMesh extends Mesh {
  /** 묶음 행렬 (묶을 때 메시의 월드 행렬, glTF는 단위 행렬) */
  readonly bindMatrix = new Matrix4();

  constructor(
    geometry: Geometry,
    material: Material,
    readonly skeleton: Skeleton,
    name = '',
  ) {
    super(geometry, material, name);
    // 뼈로 움직이므로 묶을 때 자세의 경계로 거르지 않는다
    this.frustumCulled = false;
  }

  /** 뼈마다 월드 스킨 행렬 (뼈 월드 × 역행렬 × 묶음 행렬, 열 우선 16 × 뼈 수)을 `out`의 `offset`부터 쓴다. 뼈의 월드 행렬은 미리 갱신해 둔다 */
  writeBoneMatrices(out: Float32Array, offset = 0): void {
    const bones = this.skeleton.bones;
    for (let i = 0; i < bones.length; i++) {
      ibm.fromArray(this.skeleton.inverseBind, i * 16);
      scratch.multiplyMatrices(bones[i].worldMatrix, ibm).multiply(this.bindMatrix);
      scratch.toArray(out, offset + i * 16);
    }
  }
}
