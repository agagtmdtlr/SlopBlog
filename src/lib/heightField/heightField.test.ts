import { describe, expect, it } from 'vitest';
import {
  BrushStroke,
  FACE_NAMES,
  PACK_STEPS,
  SphereHeightField,
  brushWeight,
  decodeTerrain,
  encodeTerrain,
  equirectHeights,
  equirectUv,
  faceCoords,
  faceDirection,
  fbm,
  fromBase64,
  generateTerrain,
  gradientNoise,
  packTerrain,
  replaceTerrain,
  rayHitSurface,
  sphereGrid,
  surfaceMesh,
  surfaceNormal,
  toBase64,
  unpackTerrain,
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

  it('형식 2는 같은 높이를 더 작게 담고, 형식 1도 그대로 읽는다', async () => {
    const field = new SphereHeightField(32, 0.25);
    generateTerrain(field, { seed: 7, seaLevel: -0.02 });
    const old = encodeTerrain(field);
    const packed = await packTerrain(field);
    expect(packed.format).toBe(2);
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(old).length * 0.7);
    const back = await unpackTerrain(JSON.parse(JSON.stringify(packed)));
    const fromOld = await unpackTerrain(JSON.parse(JSON.stringify(old)));
    expect(back.problem).toBeUndefined();
    const step = field.relief / PACK_STEPS;
    for (let k = 0; k < field.heights.length; k++) {
      expect(Math.abs(back.field!.heights[k] - field.heights[k])).toBeLessThanOrEqual(step / 2 + 1e-7);
      expect(fromOld.field!.heights[k]).toBeCloseTo(field.heights[k], 4);
    }
  });

  it('형식 2의 깨진 면은 까닭을 알린다', async () => {
    const packed = await packTerrain(new SphereHeightField(4, 0.1));
    expect((await unpackTerrain({ ...packed, resolution: 5 })).problem).toMatch(/길이/);
    expect((await unpackTerrain({ ...packed, faces: { ...packed.faces, px: 'AAAA' } })).problem).toMatch(/px/);
  });

  it('다른 해상도로 옮겨 읽는다', () => {
    const coarse = new SphereHeightField(8, 0.2);
    new BrushStroke(coarse).apply({ tool: 'raise', angle: 0.8, strength: 1, hardness: 0 }, [0, 1, 0], 0.3);
    const fine = new SphereHeightField(16, 0.2);
    fine.copyFrom(coarse);
    expect(fine.heightAt([0, 1, 0])).toBeCloseTo(coarse.heightAt([0, 1, 0]), 4);
  });
});

describe('무작위 지형', () => {
  it('잡음은 씨앗이 같으면 같고, 대략 -1~1이다', () => {
    const a = gradientNoise(3);
    const b = gradientNoise(3);
    const c = gradientNoise(4);
    let max = 0;
    for (let i = 0; i < 200; i++) {
      const p = [Math.sin(i) * 3, Math.cos(i * 1.3) * 3, i * 0.07] as const;
      expect(a(...p)).toBe(b(...p));
      max = Math.max(max, Math.abs(fbm(a, ...p, 4)));
    }
    expect(a(0.3, 0.6, 0.2)).not.toBe(c(0.3, 0.6, 0.2));
    expect(max).toBeLessThan(1.2);
  });

  it('씨앗마다 바다와 땅이 고루 있고, 한계 안이며, 이음매가 맞는다', () => {
    const field = new SphereHeightField(24, 0.25);
    generateTerrain(field, { seed: 11, seaLevel: -0.02, seaFraction: 0.4 });
    const { uniques } = field.grid;
    let sea = 0;
    for (const k of uniques) {
      expect(Math.abs(field.heights[k])).toBeLessThanOrEqual(field.relief);
      if (field.heights[k] < -0.02) sea++;
    }
    expect(sea / uniques.length).toBeGreaterThan(0.25);
    expect(sea / uniques.length).toBeLessThan(0.55);
    const pairs = field.grid.duplicates;
    for (let i = 0; i < pairs.length; i += 2) expect(field.heights[pairs[i]]).toBe(field.heights[pairs[i + 1]]);
    const again = new SphereHeightField(24, 0.25);
    generateTerrain(again, { seed: 11, seaLevel: -0.02, seaFraction: 0.4 });
    expect(again.heights).toEqual(field.heights);
  });

  it('땅 바꾸기는 한 번에 되돌린다', () => {
    const field = new SphereHeightField(8, 0.25);
    const before = Float32Array.from(field.heights);
    const edit = replaceTerrain(field, (f) => generateTerrain(f, { seed: 5, seaLevel: 0 }));
    const after = Float32Array.from(field.heights);
    expect(after).not.toEqual(before);
    edit.undo();
    expect(field.heights).toEqual(before);
    edit.redo();
    expect(field.heights).toEqual(after);
  });

  it('울퉁불퉁 붓은 고른 땅에 높낮이를 만든다', () => {
    const field = new SphereHeightField(32, 0.25);
    const stroke = new BrushStroke(field);
    for (let i = 0; i < 10; i++) stroke.apply({ tool: 'roughen', angle: 0.6, strength: 1, hardness: 0.3 }, [0, 1, 0], 0.05);
    let up = 0;
    let down = 0;
    for (const h of field.heights) {
      if (h > 1e-4) up++;
      if (h < -1e-4) down++;
    }
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
    expect(stroke.finish()).not.toBeNull();
  });
});

describe('높이 그림 (등장방형)', () => {
  it('칸 가운데 방향의 좌표가 그 칸 가운데이고, 칸 값이 그 방향의 높이다', () => {
    const field = new SphereHeightField(16, 0.25);
    generateTerrain(field, { seed: 3, seaLevel: 0 });
    const width = 32;
    const height = 16;
    const out = equirectHeights(field, width, height);
    for (const [i, j] of [[0, 0], [5, 3], [31, 15], [16, 8]]) {
      const lon = ((i + 0.5) / width) * Math.PI * 2 - Math.PI;
      const lat = ((j + 0.5) / height - 0.5) * Math.PI;
      const dir: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
      const [u, v] = equirectUv(dir);
      expect(u).toBeCloseTo((i + 0.5) / width, 6);
      expect(v).toBeCloseTo((j + 0.5) / height, 6);
      expect(out[j * width + i]).toBeCloseTo(field.heightAt(dir), 6);
    }
  });
});

/** 형식 있는 배열의 바이트 해시 (FNV-1a 32비트) */
function byteHash(a: ArrayBufferView): number {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

describe('메시·높이 그림 (three 길 기록값)', () => {
  // 기댓값은 WebGPU 포팅 단계 8c(docs/plans/webgpuPort/finishPort.md)에서 three 길(graphics/sphereTerrain.ts·graphics/heightTexture.ts)을 지우기 전에
  // 그 구현이 같은 마당으로 구운 값을 [길이, 바이트 해시]로 적어 둔 것이다. 그때 두 길은 비트까지 같았다.
  it('SphereTerrainMesh·HeightData는 three 길이 구운 것과 같은 자리·법선·색인·반정밀도 높이를 굽는다', async () => {
    const { SphereTerrainMesh, HeightData } = await import('./terrainData');
    const field = new SphereHeightField(16, 0.2);
    new BrushStroke(field).apply({ tool: 'raise', angle: 0.4, strength: 1, hardness: 0 }, faceDirection(0, 1, 0) as unknown as Vec3, 0.5);
    const ours = new SphereTerrainMesh(field, 1);
    const print = (a: Float32Array | Uint32Array | Uint16Array) => [a.length, byteHash(a)];
    expect(print(Float32Array.from(ours.geometry.attribute('position').array))).toEqual([5202, 2014925121]);
    expect(print(Float32Array.from(ours.geometry.attribute('normal').array))).toEqual([5202, 3622540091]);
    expect(print(Uint32Array.from(ours.geometry.index as ArrayLike<number>))).toEqual([9216, 2366349135]);
    expect(print(Uint16Array.from(new HeightData(field).texture.data as ArrayLike<number>))).toEqual([524288, 3696494213]);
  });
});
