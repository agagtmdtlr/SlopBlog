import { DepthTexture, LessEqualCompare, LinearFilter, type Material, Matrix4, Mesh, type Object3D, OrthographicCamera, RenderTarget, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { PbrShadow } from '../../../lib/shading';

/** 깊이 그림 크기. 행성(지름 약 2.5)을 덮어 한 칸이 0.0007쯤이라 산 그림자 끝이 또렷하다 (PC 품질, 2026-12-21 사용자 결정) */
export const SHADOW_SIZE = 4096;

/** 그림자 카메라가 덮는 반 폭 (바탕 반지름 1 + 높이 한계 0.25 + 여유) */
const HALF = 1.32;

/** 그림자 카메라를 놓는 거리 (행성 가운데에서 해 쪽) */
const DISTANCE = 4;

/**
 * 해 그림자 (docs/content/planet.md "장면"): 해 쪽에서 내려다본 땅·소품 깊이 그림. 해 방향이나 땅·소품이 바뀔 때만 다시 그린다
 * (`markDirty`). 바다(반투명)는 그리지 않는다. 가장자리 부드럽기는 재질의 비교 표본 간격(`texel`)을 넓혀 낸다.
 */
export class PlanetShadow {
  readonly matrix = new Matrix4();
  readonly texture: DepthTexture;
  /** 재질에 넘기는 그림자 (`SceneLights.sun.shadow`). `texel`은 부드럽기에 따라 매 프레임 바꾼다 */
  readonly shadow: PbrShadow & { texel: { value: number }; bias: { value: number }; normalBias: { value: number } };
  private readonly camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, DISTANCE - HALF, DISTANCE + HALF);
  private readonly target: RenderTarget;
  private readonly depthOnly = new MeshBasicNodeMaterial({ colorWrite: false });
  private readonly drawn = new Vector3(Number.NaN, 0, 0);
  private dirty = true;
  private cleared = false;

  constructor(uniforms: { texel: { value: number }; bias: { value: number }; normalBias: { value: number } }) {
    this.texture = new DepthTexture(SHADOW_SIZE, SHADOW_SIZE);
    this.texture.compareFunction = LessEqualCompare;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.target = new RenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthTexture: this.texture, depthBuffer: true, count: 0 });
    this.shadow = { texture: this.texture, matrix: this.matrix, ...uniforms };
  }

  /** 땅 높이가 바뀌었다: 다음 프레임에 다시 그린다 */
  markDirty(): void {
    this.dirty = true;
  }

  /** 해 방향(`sun`, 길이 1)이나 땅·소품이 바뀌었으면 `root`의 불투명 메시를 깊이 그림에 그린다. 끄면 깊이 그림을 비워(가장 멂) 모두 해를 받는다 */
  draw(renderer: WebGPURenderer, root: Object3D, sun: Vector3, enabled: boolean): void {
    if (!enabled) {
      if (this.cleared) return;
      renderer.setRenderTarget(this.target);
      renderer.clear();
      this.cleared = true;
      this.dirty = true;
      return;
    }
    if (!this.dirty && this.drawn.equals(sun)) return;
    this.dirty = false;
    this.cleared = false;
    this.drawn.copy(sun);
    const camera = this.camera;
    const gpu = renderer.coordinateSystem === WebGPUCoordinateSystem;
    camera.coordinateSystem = gpu ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
    camera.position.copy(sun).multiplyScalar(DISTANCE);
    // 해가 바로 위(+Y)에 있어도 위쪽 방향이 겹치지 않게 고른다
    camera.up.set(Math.abs(sun.y) > 0.99 ? 1 : 0, Math.abs(sun.y) > 0.99 ? 0 : 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    // 깊이 그림은 행이 위부터라 y를 뒤집는다. 깊이는 WebGPU면 0~1 그대로다
    const [z, w] = gpu ? [1, 0] : [0.5, 0.5];
    this.matrix.set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, z, w, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    const swapped: [Mesh, Material | Material[]][] = [];
    const hidden: Object3D[] = [];
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if ((o.material as Material).transparent) {
        hidden.push(o);
        return;
      }
      swapped.push([o, o.material]);
      o.material = this.depthOnly;
    });
    for (const o of hidden) o.visible = false;
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.render(root as never, camera);
    } finally {
      for (const [mesh, material] of swapped) mesh.material = material;
      for (const o of hidden) o.visible = true;
    }
  }

  dispose(): void {
    this.texture.dispose();
    this.target.dispose();
    this.depthOnly.dispose();
  }
}
