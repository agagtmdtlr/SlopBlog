import { describe, expect, it } from 'vitest';
import {
  BrushStroke,
  FACE_NAMES,
  SphereHeightField,
  brushWeight,
  decodeTerrain,
  encodeTerrain,
  faceCoords,
  faceDirection,
  fromBase64,
  rayHitSurface,
  sphereGrid,
  surfaceMesh,
  surfaceNormal,
  toBase64,
  type Brush,
  type Vec3,
} from '.';

const dirOf = (field: SphereHeightField, k: number): Vec3 => {
  const d = field.grid.directions;
  return [d[k * 3], d[k * 3 + 1], d[k * 3 + 2]];
};

describe('정육면체 구 격자', () => {
  it('방향은 단위 벡터이고 모서리를 겹쳐 세면 6r²+2개다', () => {
    for (const r of [1, 3, 16]) {
      const grid = sphereGrid(r);
      expect(grid.uniques.length).toBe(6 * r * r + 2);
      for (let k = 0; k < grid.count; k++) {
        expect(Math.hypot(grid.directions[k * 3], grid.directions[k * 3 + 1], grid.directions[k * 3 + 2])).toBeCloseTo(1, 6);
      }
    }
  });

  it('면 좌표와 방향은 서로 되돌아온다', () => {
    for (let face = 0; face < 6; face++) {
      const dir = faceDirection(face, 0.3, -0.7) as unknown as Vec3;
      const back = faceCoords(dir);
      expect(back.face).toBe(face);
      expect(back.s).toBeCloseTo(0.3, 6);
      expect(back.t).toBeCloseTo(-0.7, 6);
    }
  });

  it('삼각형은 바깥을 본다', () => {
    const grid = sphereGrid(4);
    const d = grid.directions;
    for (let t = 0; t < grid.indices.length; t += 3) {
      const [a, b, c] = [grid.indices[t], grid.indices[t + 1], grid.indices[t + 2]].map((k) => [d[k * 3], d[k * 3 + 1], d[k * 3 + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(n[0] * a[0] + n[1] * a[1] + n[2] * a[2]).toBeGreaterThan(0);
    }
  });

  it('대표 정점은 이웃이 셋이나 넷이다 (모서리 꼭짓점 셋)', () => {
    const grid = sphereGrid(5);
    for (const k of grid.uniques) {
      const count = grid.neighborStart[k + 1] - grid.neighborStart[k];
      expect([3, 4]).toContain(count);
    }
  });
});

describe('높이와 붓', () => {
  const brush = (tool: Brush['tool'], angle = 0.4): Brush => ({ tool, angle, strength: 1, hardness: 0 });

  it('무게는 가운데 1에서 가장자리 0으로 준다', () => {
    expect(brushWeight(0, 0)).toBe(1);
    expect(brushWeight(1, 0)).toBe(0);
    expect(brushWeight(0.5, 0)).toBeGreaterThan(brushWeight(0.8, 0));
    expect(brushWeight(0.5, 0.6)).toBe(1);
  });

  it('올리기는 붓 안만 올리고 모서리 정점을 같게 둔다', () => {
    const field = new SphereHeightField(16, 0.2);
    // 면 모서리 위에 붓을 대 모서리가 함께 바뀌게 한다
    const center = faceDirection(0, 1, 0) as unknown as Vec3;
    const stroke = new BrushStroke(field);
    expect(stroke.apply(brush('raise'), center, 0.5)).toBe(true);
    expect(field.heightAt(center)).toBeGreaterThan(0);
    expect(field.heightAt([-center[0], -center[1], -center[2]])).toBe(0);
    const { duplicates } = field.grid;
    for (let k = 0; k < duplicates.length; k += 2) expect(field.heights[duplicates[k]]).toBe(field.heights[duplicates[k + 1]]);
    for (let k = 0; k < field.heights.length; k++) expect(Math.abs(field.heights[k])).toBeLessThanOrEqual(0.2);
  });

  it('높이 한계를 넘지 않는다', () => {
    const field = new SphereHeightField(8, 0.1);
    const stroke = new BrushStroke(field);
    for (let i = 0; i < 50; i++) stroke.apply(brush('raise'), [0, 1, 0], 1);
    expect(Math.max(...field.heights)).toBeCloseTo(0.1, 6);
  });

  it('한 획은 되돌리고 다시 할 수 있다', () => {
    const field = new SphereHeightField(8, 0.2);
    const stroke = new BrushStroke(field);
    stroke.apply(brush('raise'), [0, 0, 1], 0.3);
    const after = Float32Array.from(field.heights);
    const edit = stroke.finish()!;
    expect(edit.size).toBeGreaterThan(0);
    edit.undo();
    expect(field.heights.every((h) => h === 0)).toBe(true);
    edit.redo();
    expect(field.heights).toEqual(after);
    expect(new BrushStroke(field).finish()).toBeNull();
  });

  it('부드럽게는 솟은 곳을 낮추고 평탄화는 시작한 곳의 높이로 모은다', () => {
    const field = new SphereHeightField(16, 0.3);
    new BrushStroke(field).apply(brush('raise', 0.15), [1, 0, 0], 0.4);
    const peak = field.heightAt([1, 0, 0]);
    new BrushStroke(field).apply(brush('smooth', 0.5), [1, 0, 0], 0.5);
    expect(field.heightAt([1, 0, 0])).toBeLessThan(peak);

    const flat = new SphereHeightField(16, 0.3);
    new BrushStroke(flat).apply(brush('raise', 0.2), [0, 1, 0], 0.5);
    const flatten = new BrushStroke(flat);
    // 붓 가장자리 바깥 (높이 0)에서 시작해 가운데로 끈다
    const outside = faceDirection(2, 0.35, 0) as unknown as Vec3;
    for (let i = 0; i < 40; i++) flatten.apply(brush('flatten', 0.5), outside, 0.1);
    expect(Math.abs(flat.heightAt([0, 1, 0]))).toBeLessThan(0.02);
  });

  it('광선은 솟은 땅에 먼저 닿는다', () => {
    const field = new SphereHeightField(16, 0.3);
    const ray = { origin: [0, 0, 5] as Vec3, direction: [0, 0, -1] as Vec3 };
    const flat = rayHitSurface(field, [0, 0, 0], 1, ray.origin, ray.direction)!;
    expect(flat.point[2]).toBeCloseTo(1, 3);
    const stroke = new BrushStroke(field);
    for (let i = 0; i < 10; i++) stroke.apply(brush('raise', 0.3), [0, 0, 1], 0.1);
    const hill = rayHitSurface(field, [0, 0, 0], 1, ray.origin, ray.direction)!;
    expect(hill.point[2]).toBeCloseTo(1 + field.heightAt([0, 0, 1]), 3);
    expect(rayHitSurface(field, [0, 0, 0], 1, [0, 3, 5], [0, 0, -1])).toBeNull();
    expect(surfaceNormal(field, 1, [0, 0, 1])[2]).toBeCloseTo(1, 3);
  });

  it('메시 법선은 매끈한 구에서 방향과 같다', () => {
    const field = new SphereHeightField(6, 0.2);
    const positions = new Float32Array(field.grid.count * 3);
    const normals = new Float32Array(field.grid.count * 3);
    surfaceMesh(field, 2, positions, normals);
    for (let k = 0; k < field.grid.count; k++) {
      const dir = dirOf(field, k);
      expect(positions[k * 3 + 1]).toBeCloseTo(dir[1] * 2, 5);
      expect(normals[k * 3] * dir[0] + normals[k * 3 + 1] * dir[1] + normals[k * 3 + 2] * dir[2]).toBeGreaterThan(0.99);
    }
  });
});

describe('저장 파일', () => {
  it('base64는 되돌아온다', () => {
    for (const length of [0, 1, 2, 3, 10]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 255);
      expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    }
    expect(toBase64(Uint8Array.from([104, 105]))).toBe('aGk=');
  });

  it('높이를 16비트로 담았다 되읽는다', () => {
    const field = new SphereHeightField(8, 0.25);
    new BrushStroke(field).apply({ tool: 'raise', angle: 0.6, strength: 1, hardness: 0.2 }, [0.3, 0.8, 0.5], 0.4);
    const file = encodeTerrain(field);
    expect(Object.keys(file.faces)).toEqual([...FACE_NAMES]);
    const back = decodeTerrain(JSON.parse(JSON.stringify(file)));
    expect(back.problem).toBeUndefined();
    for (let k = 0; k < field.heights.length; k++) expect(back.field!.heights[k]).toBeCloseTo(field.heights[k], 4);
  });

  it('틀린 파일은 까닭을 알린다', () => {
    expect(decodeTerrain(null).problem).toBeTruthy();
    expect(decodeTerrain({ format: 2 }).problem).toMatch(/형식/);
    const file = encodeTerrain(new SphereHeightField(4, 0.1));
    expect(decodeTerrain({ ...file, resolution: 5 }).problem).toMatch(/길이/);
  });

  it('다른 해상도로 옮겨 읽는다', () => {
    const coarse = new SphereHeightField(8, 0.2);
    new BrushStroke(coarse).apply({ tool: 'raise', angle: 0.8, strength: 1, hardness: 0 }, [0, 1, 0], 0.3);
    const fine = new SphereHeightField(16, 0.2);
    fine.copyFrom(coarse);
    expect(fine.heightAt([0, 1, 0])).toBeCloseTo(coarse.heightAt([0, 1, 0]), 4);
  });
});
