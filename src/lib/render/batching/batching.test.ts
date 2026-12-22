import { describe, expect, it } from 'vitest';
import { boxGeometry } from '../../geometry';
import { Matrix4 } from '../../math';
import { Material, Mesh, Scene, SceneLights } from '../../scene';
import { RenderContext, ShadowFeature, assembleShader, type RenderContext as Context } from '..';
import { installShading } from '../../shading/wgsl';
import { fakeGpu, flush } from '../testing/fakeGpu';
import { BatchPlanner, type BatchCandidate } from './batchPlanner';
import { bakeMember } from './staticBatches';

const IDENTITY = new Matrix4().elements;
const moved = new Matrix4().makeTranslation(1, 0, 0).elements;

describe('묶는 판단 (BatchPlanner)', () => {
  const candidate = (item: object, key = 'a', matrix: ArrayLike<number> = IDENTITY, shape: string | number = 's'): BatchCandidate<object> => ({ item, key, matrix, shape });

  it('같은 열쇠인 메시가 정한 프레임 동안 멈춰 있으면 한 번 묶는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 3 });
    const [a, b] = [{}, {}];
    const builds: number[] = [];
    for (let frame = 0; frame < 10; frame++) {
      const { build, unbuild } = planner.update([candidate(a), candidate(b)]);
      expect(unbuild).toEqual([]);
      if (build.length) builds.push(frame);
      if (build.length) expect(build[0].members).toEqual([a, b]);
    }
    expect(builds).toHaveLength(1);
  });

  it('구성원 하나만 있는 열쇠는 묶지 않는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1 });
    const a = {};
    for (let frame = 0; frame < 5; frame++) expect(planner.update([candidate(a)]).build).toEqual([]);
  });

  it('구성원이 움직이면 바로 풀고, 남은 것끼리 다시 멈춘 뒤에 묶는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 2 });
    const [a, b, c] = [{}, {}, {}];
    const still = () => [candidate(a), candidate(b), candidate(c)];
    for (let frame = 0; frame < 6; frame++) planner.update(still());
    expect(planner.update([candidate(a, 'a', moved), candidate(b), candidate(c)]).unbuild).toEqual(['a']);
    let rebuilt: readonly object[] | null = null;
    for (let frame = 0; frame < 6 && !rebuilt; frame++) {
      const matrix = new Matrix4().makeTranslation(2 + frame, 0, 0).elements;
      const { build } = planner.update([candidate(a, 'a', matrix), candidate(b), candidate(c)]);
      if (build.length) rebuilt = build[0].members;
    }
    expect(rebuilt).toEqual([b, c]);
  });

  it('모양이 바뀌거나 후보에서 빠지면 푼다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1 });
    const [a, b, c] = [{}, {}, {}];
    for (let frame = 0; frame < 4; frame++) planner.update([candidate(a), candidate(b), candidate(c)]);
    expect(planner.update([candidate(a, 'a', IDENTITY, 2), candidate(b), candidate(c)]).unbuild).toEqual(['a']);
    for (let frame = 0; frame < 4; frame++) planner.update([candidate(a, 'a', IDENTITY, 2), candidate(b), candidate(c)]);
    expect(planner.update([candidate(a, 'a', IDENTITY, 2), candidate(b)]).unbuild).toEqual(['a']);
  });

  it('한 프레임에 새로 묶는 수를 넘지 않는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1, maxBuildsPerFrame: 2 });
    const items = Array.from({ length: 10 }, (_, i) => ({ item: {}, key: `k${i >> 1}` }));
    let total = 0;
    for (let frame = 0; frame < 6; frame++) {
      const { build } = planner.update(items.map(({ item, key }) => candidate(item, key)));
      expect(build.length).toBeLessThanOrEqual(2);
      total += build.length;
    }
    expect(total).toBe(5);
  });
});

describe('구성원 굽기 (bakeMember)', () => {
  it('월드 좌표로 옮기고 물체 자체 좌표 × 크기와 자체 법선을 남기며, 뒤집는 행렬도 감김은 따로 그릴 때처럼 그대로 둔다', () => {
    const mesh = new Mesh(boxGeometry(), new Material('pbr'));
    mesh.setPosition(5, 0, 0).setScale(2, 2, 2);
    mesh.updateWorld();
    const baked = bakeMember(mesh);
    const p = baked.attribute('position');
    const local = baked.attribute('localPosition');
    expect([p.get(0, 0), p.get(0, 1), p.get(0, 2)]).toEqual([5 + 2 * mesh.geometry.attribute('position').get(0, 0), 2 * mesh.geometry.attribute('position').get(0, 1), 2 * mesh.geometry.attribute('position').get(0, 2)]);
    expect(local.get(0, 0)).toBeCloseTo(2 * mesh.geometry.attribute('position').get(0, 0));
    expect(baked.attribute('localNormal').get(0, 1)).toBe(mesh.geometry.attribute('normal').get(0, 1));
    expect(baked.index).not.toBeNull();

    const flipped = new Mesh(boxGeometry(), new Material('pbr'));
    flipped.setScale(-1, 1, 1);
    flipped.updateWorld();
    const source = flipped.geometry.index!;
    const out = bakeMember(flipped).index!;
    expect([out[0], out[1], out[2]]).toEqual([source[0], source[1], source[2]]);
  });
});

describe('정적 묶음 (StaticBatches + SceneRenderer)', () => {
  async function setup(count = 6) {
    const fake = fakeGpu({ width: 64, height: 64 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    installShading(render);
    render.lights = new SceneLights();
    const scene = new Scene();
    const material = new Material('pbr', { baseColor: [0.5, 0.5, 0.5] });
    const meshes = Array.from({ length: count }, (_, i) => {
      const mesh = new Mesh(boxGeometry({ width: 0.5, height: 0.5, depth: 0.5 }), material, `box ${i}`);
      mesh.setPosition(i - count / 2, 0, 0);
      mesh.castShadow = true;
      scene.add(mesh);
      return mesh;
    });
    // 재질이 다른 것 하나는 따로 그린다
    const other = new Mesh(boxGeometry(), new Material('pbr', { baseColor: [1, 0, 0] }), 'other');
    scene.add(other);
    render.addScene(scene, { batch: true });
    const frames = async (n: number) => {
      let stats = render.render(VIEW);
      for (let i = 0; i < n; i++) {
        await flush();
        stats = render.render(VIEW);
      }
      return stats;
    };
    return { fake, render, scene, meshes, other, material, errors, frames };
  }

  it('오래(30+30프레임) 멈춘 같은 재질 메시를 한 그리기로 그리고, 끄면 바로 따로 그린다', async () => {
    const { render, frames, errors, meshes } = await setup();
    let stats = await frames(3);
    expect(stats.draws).toBe(7);
    stats = await frames(70);
    expect(errors).toEqual([]);
    expect(stats.draws).toBe(2);
    expect(render.batching.stats).toMatchObject({ batches: 1, members: 6, triangles: 6 * 12 });
    expect(render.batching.covers(meshes[0])).toBe(true);
    render.batching.enabled = false;
    expect(render.render(VIEW).draws).toBe(7);
    expect(render.batching.stats.batches).toBe(0);
  });

  it('구성원이 움직이면 그 묶음을 풀고, 남은 것끼리 다시 멈춘 뒤 묶는다', async () => {
    const { render, frames, meshes } = await setup();
    await frames(70);
    meshes[0].setPosition(0, 1, 0);
    expect(render.render(VIEW).draws).toBe(7);
    for (let i = 0; i < 70; i++) {
      meshes[0].setPosition(i * 0.01, 1, 0);
      render.render(VIEW);
    }
    expect(render.batching.stats).toMatchObject({ batches: 1, members: 5 });
    expect(render.render(VIEW).draws).toBe(3);
  });

  it('바꿔 그리기(편집기 렌더 모드)가 켜진 동안은 구성원을 따로 그린다', async () => {
    const { render, frames } = await setup();
    await frames(70);
    render.override = { material: (_node, material) => material };
    expect(render.render(VIEW).draws).toBe(7);
    render.override = null;
    expect(render.render(VIEW).draws).toBe(2);
  });

  it('그림자 보기도 묶음으로 그리고, 묶음 그리기는 구운 물체 좌표 흐름을 읽는다', async () => {
    const { render, frames, fake } = await setup();
    render.lights = SceneLights.fromEnvironment(VIEW.environment).setShadow({ center: [0, 0, 0], radius: 6 });
    render.enable(new ShadowFeature({ size: 64 }));
    await frames(70);
    fake.calls.length = 0;
    render.render(VIEW);
    // 장면 패스 둘(묶음, 다른 재질) + 그림자 하나(묶음; 다른 재질은 그림자를 던지지 않음)
    expect(fake.calls.filter((c) => c.startsWith('drawIndexed')).length).toBe(3);
    const code = assembleShaderFor(render);
    expect(code).toMatch(/@location\(6\) localPosition/);
    expect(code).toMatch(/fn vertexLocalPosition\(v: VertexIn\) -> vec3f \{\n {2}return v\.localPosition;/);
  });
});

/** 묶음 메시의 흐름으로 공용 PBR을 조립한다 (구운 좌표를 읽는지) */
function assembleShaderFor(render: Context): string {
  let code = '';
  render.batching.forEachMesh((mesh) => {
    const entry = render.materials.entry('pbr');
    const streams = mesh.geometry.vertexStreams([['position', 'normal', 'uv', 'localPosition', 'localNormal']]).map((s) => ({
      stride: s.stride,
      attributes: s.attributes.map((a) => ({ semantic: a.semantic as 'position', format: a.format, offset: a.offset })),
    }));
    code = assembleShader({ entry, streams, defines: [], library: render.shaders, flavor: 'color' });
  });
  return code;
}

/** 실행 틀 약속 타입(`runtime/frame`)은 lib 시험이 가져오지 않는다 (계층 규칙) */
const VIEW: Parameters<RenderContext['render']>[0] = {
  camera: { position: [0, 2, 10], target: [0, 0, 0], up: [0, 1, 0], fovY: Math.PI / 3, near: 0.1, far: 100 },
  environment: { lightDirection: [0, 2, 0], lightColor: [1, 1, 1], skyColor: [0.5, 0.6, 0.7], groundColor: [0.2, 0.2, 0.2], background: [0.1, 0.2, 0.3] },
};
