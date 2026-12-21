import type { Box3, Sphere } from './bounds';
import type { DepthRange } from './matrix4';

/**
 * 시야 절두체(frustum)와 경계 부피 검사 (docs/lib/culling.md). 단계 2에서 `lib/culling`에서 `lib/math`로 옮겼다 (`lib/culling`이 다시 내보낸다).
 * 카메라의 투영 × 뷰 행렬에서 면 여섯 개를 뽑고, 상자·구가 그 안에 드는지 본다. GPU와 DOM에 의존하지 않는다.
 */

/** 상자·구가 절두체와 어떻게 만나는가 */
export const Containment = { Outside: 0, Inside: 1, Partial: 2 } as const;
export type Containment = (typeof Containment)[keyof typeof Containment];

/**
 * 면 여섯 개(왼·오른·아래·위·가까운·먼). 면마다 `(nx, ny, nz, d)`이고 법선은 절두체 안쪽을 향하며 정규화돼 있다.
 * 점 p가 면의 안쪽이면 `n·p + d >= 0`이다.
 */
export class Frustum {
  readonly planes = new Float32Array(24);

  /**
   * 투영 × 뷰 행렬(열 우선 16개)에서 면을 뽑는다 (Gribb–Hartmann).
   * 클립 공간에서 `-w <= x <= w` 같은 조건을 행렬의 행으로 풀어 쓴 것이다. `depth`는 그 투영의 깊이 범위다:
   * 기본 `webgl`(z -w~w, 지금 three 길), `webgpu`(z 0~w)면 가까운 면이 `z >= 0`이다.
   */
  setFromMatrix(m: ArrayLike<number>, depth: DepthRange = 'webgl'): this {
    const p = this.planes;
    // 행 i는 (m[i], m[4 + i], m[8 + i], m[12 + i])이다.
    for (let side = 0; side < 6; side++) {
      const row = side >> 1; // 0: x, 1: y, 2: z
      const sign = side & 1 ? -1 : 1;
      // WebGPU의 가까운 면은 `0 <= z`라 w 행을 더하지 않는다
      const w = depth === 'webgpu' && side === 4 ? 0 : 1;
      const nx = w * m[3] + sign * m[row];
      const ny = w * m[7] + sign * m[4 + row];
      const nz = w * m[11] + sign * m[8 + row];
      const d = w * m[15] + sign * m[12 + row];
      const inv = 1 / Math.hypot(nx, ny, nz);
      p[side * 4] = nx * inv;
      p[side * 4 + 1] = ny * inv;
      p[side * 4 + 2] = nz * inv;
      p[side * 4 + 3] = d * inv;
    }
    return this;
  }

  /** 축 정렬 상자 `[min, max]`. 모서리 대신 면마다 가장 안쪽·바깥쪽 꼭짓점 두 개만 본다. */
  containsBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Containment {
    const p = this.planes;
    let partial = false;
    for (let i = 0; i < 24; i += 4) {
      const nx = p[i];
      const ny = p[i + 1];
      const nz = p[i + 2];
      const d = p[i + 3];
      // 법선 쪽으로 가장 먼 꼭짓점이 면 밖이면 상자 전체가 밖이다.
      const far = nx * (nx > 0 ? maxX : minX) + ny * (ny > 0 ? maxY : minY) + nz * (nz > 0 ? maxZ : minZ) + d;
      if (far < 0) return Containment.Outside;
      // 법선 반대쪽으로 가장 먼 꼭짓점이 면 밖이면 면에 걸쳐 있다.
      const near = nx * (nx > 0 ? minX : maxX) + ny * (ny > 0 ? minY : maxY) + nz * (nz > 0 ? minZ : maxZ) + d;
      if (near < 0) partial = true;
    }
    return partial ? Containment.Partial : Containment.Inside;
  }

  /** 구가 절두체에 조금이라도 들면 `true` (모서리 근처에서는 조금 넉넉하게 `true`가 된다) */
  intersectsSphere(x: number, y: number, z: number, radius: number): boolean {
    const p = this.planes;
    for (let i = 0; i < 24; i += 4) {
      if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -radius) return false;
    }
    return true;
  }

  /** 경계 상자 (`containsBox`를 `Box3`로) */
  intersectsBox(box: Box3): boolean {
    return this.containsBox(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z) !== Containment.Outside;
  }

  /** 경계 구 (`intersectsSphere`를 `Sphere`로) */
  intersectsBoundingSphere(sphere: Sphere): boolean {
    return this.intersectsSphere(sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius);
  }
}
