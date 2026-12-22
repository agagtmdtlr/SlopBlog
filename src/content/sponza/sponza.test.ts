import { describe, expect, it } from 'vitest';
import { PBR_OCCLUSION_VIEWS } from '../../lib/shading';
import type { Vec3 } from '../../lib/math/math';
import { inView, sponzaClothKind } from './graphics/sponzaCloth';
import { clothEnabled, skyDirections } from './look';
import { SPONZA_TUNING } from './tuning';
import { hdrActive, postEnabled, sponzaEnvironment } from '.';
import { writeGlb } from '../../lib/gltf';
import { RenderContext } from '../../lib/render';
import { fakeGpu, flush } from '../../lib/render/testing/fakeGpu';
import { Mesh } from '../../lib/scene';
import { SponzaGpuScene } from './graphics/gpu/sponzaGpuScene';

describe('Sponza', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPONZA_TUNING.problems).toEqual([]);
  });

  it('처음 후처리는 블룸 → HDR 카메라이고 그때 재질은 톤 매핑하지 않는다', () => {
    const { chain } = SPONZA_TUNING.values.post;
    expect(chain).toEqual(['bloom', 'hdrCamera']);
    expect(hdrActive(chain, SPONZA_TUNING.values.hdrCamera.enabled)).toBe(true);
    expect(hdrActive(['bloom'], true)).toBe(false);
    expect(hdrActive(chain, false)).toBe(false);
    expect(hdrActive(chain, true, false)).toBe(false);
  });

  it('`?post=off`면 후처리 없이 예전처럼 그린다', () => {
    expect(postEnabled('?post=off')).toBe(false);
    expect(postEnabled('?profile')).toBe(true);
  });

  it('하늘 가림 방향은 셰이더가 받는 수만큼이고 모두 하늘 쪽 단위 벡터다', () => {
    const directions = skyDirections();
    expect(directions).toHaveLength(PBR_OCCLUSION_VIEWS);
    for (const d of directions) {
      expect(Math.hypot(...d)).toBeCloseTo(1, 6);
      expect(d[1]).toBeGreaterThan(0.3);
    }
  });
});

describe('Sponza 천', () => {
  it('glTF 재질 번호로 1층 커튼과 2층 장식천을 고른다', () => {
    expect(sponzaClothKind(17)).toBe('hanging');
    expect(sponzaClothKind(14)).toBe('draped');
    expect(sponzaClothKind(3)).toBeNull();
    expect(sponzaClothKind(undefined)).toBeNull();
  });

  it('`?cloth=off`면 천이 움직이지 않는다', () => {
    expect(clothEnabled('?cloth=off')).toBe(false);
    expect(clothEnabled('?profile')).toBe(true);
  });

  it('카메라 앞에 있고 가까운 천만 본다', () => {
    const camera = { position: [0, 0, 0] as Vec3, target: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, fovY: 1, near: 0.05, far: 100 };
    expect(inView(camera, [5, 0, 0], 1)).toBe(true);
    expect(inView(camera, [-5, 0, 0], 1)).toBe(false);
    expect(inView(camera, [-0.5, 0, 0], 1)).toBe(true);
    expect(inView(camera, [30, 0, 0], 1, 18)).toBe(false);
  });
});

describe('Sponza gpu 길', () => {
  /** 삼각형 하나짜리 GLB (재질: 알파로 자르는 양면) */
  function triangleGlb(): ArrayBuffer {
    const positions = new Float32Array([0, 0, 0, 2, 0, 0, 0, 4, 0]);
    return writeGlb(
      {
        asset: { version: '2.0' },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, scale: [2, 2, 2] }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
        buffers: [{ byteLength: 36 }],
        materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.5, 0.4, 0.3, 1], metallicFactor: 0 }, alphaMode: 'MASK', doubleSided: true }],
      },
      new Uint8Array(positions.buffer),
    );
  }

  /** 1층 커튼 재질(17)을 입힌 2×3m 평평한 천 하나짜리 GLB (z = -3) */
  function curtainGlb(): ArrayBuffer {
    const columns = 10;
    const rows = 15;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        positions.push((i / columns) * 2, (j / rows) * 3, -3);
        normals.push(0, 0, 1);
        if (i === columns || j === rows) continue;
        const a = j * (columns + 1) + i;
        indices.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
      }
    }
    const vertices = new Float32Array([...positions, ...normals]);
    const index = new Uint32Array(indices);
    const bytes = new Uint8Array(vertices.byteLength + index.byteLength);
    bytes.set(new Uint8Array(vertices.buffer), 0);
    bytes.set(new Uint8Array(index.buffer), vertices.byteLength);
    const half = vertices.byteLength / 2;
    const count = positions.length / 3;
    return writeGlb(
      {
        asset: { version: '2.0' },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 17 }] }],
        accessors: [
          { bufferView: 0, componentType: 5126, count, type: 'VEC3' },
          { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
          { bufferView: 2, componentType: 5125, count: index.length, type: 'SCALAR' },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: half },
          { buffer: 0, byteOffset: half, byteLength: half },
          { buffer: 0, byteOffset: vertices.byteLength, byteLength: index.byteLength },
        ],
        buffers: [{ byteLength: bytes.byteLength }],
        materials: Array.from({ length: 18 }, () => ({ doubleSided: true })),
      },
      bytes,
    );
  }

  it('glTF 재질을 공용 PBR로 바꾸고, 모델 둘레로 그림자·하늘 가림을 잡는다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const scene = new SponzaGpuScene(render, { source: async () => triangleGlb(), decode: null, cloth: false, onError: (e) => errors.push(e) });
    await scene.ready;
    expect(errors).toEqual([]);
    expect(scene.stats).toMatchObject({ meshes: 1, triangles: 1 });
    const view = { camera: { position: [0, 1, 5] as Vec3, target: [0, 1, 0] as Vec3, up: [0, 1, 0] as Vec3, fovY: 1, near: 0.05, far: 120 }, environment: sponzaEnvironment() };
    scene.sync(view, false);
    // 월드 상자 (0,0,0)~(4,8,0): 가운데 (2,4,0), 반 대각선
    const shadow = render.lights!.sun.shadow!;
    expect(shadow.center).toEqual([2, 4, 0]);
    expect(shadow.radius).toBeCloseTo(Math.hypot(4, 8) / 2);
    expect(shadow.distance).toBeCloseTo(shadow.radius * 2);
    let part: Mesh | null = null;
    scene.scene.traverse((n) => {
      if (n instanceof Mesh && n.name !== 'sponza sky') part = n;
    });
    const material = (part as Mesh | null)!.material;
    expect(material.get('baseColor')).toEqual([0.5, 0.4, 0.3]);
    expect(material.get('alphaTest')).toBe(0.5);
    expect(material.defines()).toEqual([
      ['ALPHA_TEST', true],
      ['DOUBLE_SIDED', true],
    ]);
    render.render(view);
    await flush();
    expect(render.render(view).draws).toBeGreaterThan(0);
    scene.dispose();
  });

  it('프레임 시간을 넘기면 천이 바람에 계속 움직인다', async () => {
    const errors: unknown[] = [];
    const render = new RenderContext(fakeGpu().gpu, { onError: (e) => errors.push(e) });
    const scene = new SponzaGpuScene(render, { source: async () => curtainGlb(), decode: null, cloth: true, onError: (e) => errors.push(e) });
    await scene.ready;
    expect(errors).toEqual([]);
    expect(scene.cloth!.stats.pieces).toBe(1);
    let updated = 0;
    for (let frame = 0; frame < 120; frame++) {
      scene.advance(1 / 60);
      updated += scene.cloth!.stats.updated;
    }
    expect(scene.seconds).toBeCloseTo(2);
    // 한 걸음이 1/30초라 2초면 약 60걸음이다
    expect(updated).toBeGreaterThan(50);
    let moved = 0;
    scene.scene.traverse((n) => {
      if (!(n instanceof Mesh) || n.name === 'sponza sky') return;
      const position = n.geometry.getAttribute('position')!;
      for (let k = 0; k < position.count; k++) moved = Math.max(moved, Math.abs(position.get(k, 2) + 3));
    });
    expect(moved).toBeGreaterThan(0.02);
    scene.dispose();
  });
});
