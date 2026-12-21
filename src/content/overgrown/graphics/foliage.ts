import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';

/** 잎·풀 한 개의 자리. `forward`가 있으면 그쪽으로 뻗고, 없으면 `up`을 축으로 `spin`만큼 돈다 */
export interface Leaf {
  readonly position: Vector3;
  readonly up: Vector3;
  readonly forward?: Vector3;
  readonly spin?: number;
  readonly scale: readonly [number, number, number];
  /** 색 묶음에서 고르는 자리 (0 어두움 ~ 1 밝음) */
  readonly tint: number;
}

export { GREENS } from './foliageColors';

const UP = new Vector3(0, 1, 0);

/** 잎 모양 하나를 여러 자리에 한 번에 그린다 */
export function leafInstances(geometry: BufferGeometry, material: Material, leaves: readonly Leaf[], palette: readonly number[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, leaves.length);
  const colors = palette.map((hex) => new Color(hex));
  const color = new Color();
  const matrix = new Matrix4();
  const basis = new Matrix4();
  const turn = new Quaternion();
  const spin = new Quaternion();
  const x = new Vector3();
  const y = new Vector3();
  const size = new Vector3();
  leaves.forEach((leaf, i) => {
    if (leaf.forward) {
      x.crossVectors(leaf.up, leaf.forward);
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
      x.normalize();
      basis.makeBasis(x, y.crossVectors(leaf.forward, x), leaf.forward);
      turn.setFromRotationMatrix(basis);
    } else {
      turn.setFromUnitVectors(UP, leaf.up).multiply(spin.setFromAxisAngle(UP, leaf.spin ?? 0));
    }
    mesh.setMatrixAt(i, matrix.compose(leaf.position, turn, size.set(...leaf.scale)));
    const at = Math.min(0.999, Math.max(0, leaf.tint)) * (colors.length - 1);
    const k = Math.floor(at);
    mesh.setColorAt(i, color.copy(colors[k]).lerp(colors[k + 1], at - k));
  });
  return mesh;
}
