import { describe, expect, it } from 'vitest';
import { TextureUsage } from '../gpu';
import { boxGeometry, planeGeometry } from '../geometry';
import { InstanceSet, Material, Mesh, Node, Scene, SceneLights, Skeleton, SkinnedMesh } from '../scene';
import {
  assembleShader,
  FRAME_LAYOUT,
  PASS_LAYOUT,
  ShadowFeature,
  SkyOcclusionFeature,
  PanelShadowFeature,
  OCCLUSION_LAYOUT,
  PANEL_SHADOW_LAYOUT,
  MaterialRegistry,
  POOL_EVICT_FRAMES,
  RenderContext,
  RenderGraph,
  RenderQueue,
  UNLIT_MATERIAL,
  type MaterialType,
  type RenderFeature,
  type RenderPass,
} from '.';
import { fakeGpu, flush } from './testing/fakeGpu';

/** 실행 틀 약속 타입(`runtime/frame`)은 lib 시험이 가져오지 않는다 (계층 규칙) */
const VIEW: Parameters<RenderContext['render']>[0] = {
  camera: { position: [0, 2, 10], target: [0, 0, 0], up: [0, 1, 0], fovY: Math.PI / 3, near: 0.1, far: 100 },
  environment: { lightDirection: [0, 2, 0], lightColor: [1, 1, 1], skyColor: [0.5, 0.6, 0.7], groundColor: [0.2, 0.2, 0.2], background: [0.1, 0.2, 0.3] },
};

const TOON: MaterialType = {
  name: 'test.toon',
  params: [
    { name: 'color', type: 'vec3f', default: [1, 1, 1] },
    { name: 'rim', type: 'f32' },
  ],
  vertex: ['position', 'normal'],
  defines: ['FOG'],
  shader: '@vertex fn vs(v: VertexIn) -> @builtin(position) vec4f { return vec4f(0.0); }\n@fragment fn fs() -> @location(0) vec4f { return vec4f(1.0); }',
};

describe('재질 타입 등록부', () => {
  it('같은 객체는 다시 등록해도 되고, 같은 이름의 다른 정의는 막는다. 콘텐츠를 바꾸면 기본 타입만 남는다', () => {
    const registry = new MaterialRegistry();
    registry.register(UNLIT_MATERIAL, true);
    const entry = registry.register(TOON);
    expect(registry.register(TOON)).toBe(entry);
    expect(() => registry.register({ ...TOON })).toThrow(/이미 다른 정의/);
    expect(entry.layout.has('rim')).toBe(true);
    registry.resetContent();
    expect(registry.names).toEqual(['unlit']);
    expect(() => registry.entry('test.toon')).toThrow(/등록되지 않았습니다 \(등록: unlit\)/);
  });

  it('이름·변형·진입점을 검사한다', () => {
    const registry = new MaterialRegistry();
    expect(() => registry.register({ ...TOON, name: 'Bad Name' })).toThrow(/이름/);
    expect(() => registry.register({ ...TOON, defines: ['fog'] })).toThrow(/대문자/);
    expect(() => registry.register({ ...TOON, shader: '@vertex fn vs() {}' })).toThrow(/@fragment/);
  });
});

describe('셰이더 조립', () => {
  const registry = new MaterialRegistry();
  const entry = registry.register({ ...TOON, textures: [{ name: 'base' }] });
  const geometryStream = { stride: 24, attributes: [{ semantic: 'position', format: 'float32x3' }, { semantic: 'normal', format: 'float32x3', offset: 12 }] } as const;
  const instanceStream = {
    stepMode: 'instance',
    stride: 76,
    attributes: [{ semantic: 'instanceMatrix', format: 'float32x4', offset: 0 }, { semantic: 'instanceColor', format: 'float32x3', offset: 64 }],
  } as const;

  it('꼭짓점 레이아웃에서 VertexIn과 읽기 함수를, 변형에서 const를 만든다', () => {
    const code = assembleShader({ entry, streams: [geometryStream, instanceStream], defines: [['FOG', true]] });
    expect(code).toContain('@location(0) position: vec3f,');
    expect(code).toContain('@location(11) instanceMatrix3: vec4f,');
    expect(code).toContain('@location(12) instanceColor: vec3f,');
    expect(code).toContain('return object.world * mat4x4f(v.instanceMatrix0, v.instanceMatrix1, v.instanceMatrix2, v.instanceMatrix3);');
    expect(code).toContain('const FOG = true;');
    expect(code).toContain('const INSTANCED = true;');
    expect(code).toContain('@group(2) @binding(1) var baseTexture: texture_2d<f32>;');
    expect(code).toContain('@group(3) @binding(0) var<uniform> object: ObjectData;');
    // 없는 속성은 기본값
    expect(code).toMatch(/fn vertexUv\(v: VertexIn\) -> vec2f \{\n {2}return vec2f\(0\.0\);/);
  });

  it('자유 값 인스턴스 속성은 자리 14·15에 두고 읽기 함수를 만든다 (없으면 0)', () => {
    const free = { stepMode: 'instance', stride: 24, attributes: [{ semantic: 'instanceTag', format: 'float32x2', offset: 0 }, { semantic: 'instanceData1', format: 'float32x4', offset: 8 }] } as const;
    const code = assembleShader({ entry, streams: [geometryStream, free], defines: [] });
    expect(code).toContain('@location(14) instanceTag: vec2f,');
    expect(code).toContain('@location(15) instanceData1: vec4f,');
    expect(code).toContain('fn instanceTag(v: VertexIn) -> vec2f {\n  return v.instanceTag;');
    expect(assembleShader({ entry, streams: [geometryStream], defines: [] })).toContain('fn instanceData1(v: VertexIn) -> vec4f {\n  return vec4f(0.0);');
  });

  it('인스턴싱이 아니면 객체 행렬만, 켜지 않은 변형은 false, 등록하지 않은 변형은 막는다', () => {
    const code = assembleShader({ entry, streams: [geometryStream], defines: [] });
    expect(code).toContain('return object.world;');
    expect(code).toContain('const FOG = false;');
    expect(code).toContain('return vec3f(1.0);');
    expect(() => assembleShader({ entry, streams: [geometryStream], defines: [['SHADOW', true]] })).toThrow(/등록하지 않은 변형/);
  });
});

/** 그래프 시험용 패스: 밝힌 대로 읽고 쓰며, 돈 차례를 적는다 */
function pass(name: string, ran: string[], setup: RenderPass['setup']): RenderPass {
  return { name, setup, execute: () => ran.push(name) };
}

describe('렌더 그래프', () => {
  it('읽는 패스는 쓰는 패스 뒤에 돌고, 결과가 밖으로 닿지 않는 패스는 건너뛴다', () => {
    const { gpu } = fakeGpu();
    const graph = new RenderGraph(gpu);
    const ran: string[] = [];
    let color!: ReturnType<RenderGraph['importTexture']>;
    const handles: Record<string, ReturnType<RenderGraph['importTexture']>> = {};
    // 앞에 더한 후처리가 뒤에 더한 장면의 타깃을 읽는다 → 장면이 먼저
    graph.addPass(pass('scene', ran, (b) => {
      color = b.create({ label: 'hdr', format: 'rgba16float' });
      handles.hdr = color;
    }));
    graph.addPass(pass('unused', ran, (b) => void b.create({ label: 'debug', format: 'rgba8unorm' })));
    graph.addPass(pass('tonemap', ran, (b) => {
      b.read(handles.hdr);
      b.write(b.canvas);
    }));
    expect(graph.plan()).toEqual({ order: ['scene', 'tonemap'], culled: ['unused'] });
    graph.execute(gpu.beginFrame());
    expect(ran).toEqual(['scene', 'tonemap']);
  });

  it('차례를 더한 순서와 다르게도 정하고, 고리와 쓰기 전 읽기를 막는다', () => {
    const { gpu } = fakeGpu();
    const graph = new RenderGraph(gpu);
    const shadow = gpu.texture({ width: 64, height: 64, format: 'depth32float', usage: TextureUsage.RENDER_ATTACHMENT, label: 'shadow' });
    const imported = graph.importTexture(shadow, 'shadow');
    const ran: string[] = [];
    graph.addPass(pass('main', ran, (b) => {
      b.read(imported);
      b.write(b.canvas);
    }));
    graph.addPass(pass('shadow', ran, (b) => void b.write(imported)));
    expect(graph.plan().order).toEqual(['shadow', 'main']);
    graph.endFrame();
    const orphan = new RenderGraph(gpu);
    let handle!: ReturnType<RenderGraph['importTexture']>;
    orphan.addPass(pass('a', ran, (b) => {
      handle = b.create({ label: 'a', format: 'rgba8unorm' });
      b.write(b.canvas);
    }));
    orphan.addPass(pass('b', ran, (b) => {
      b.read(handle);
      b.write(b.canvas);
    }));
    // a가 쓴 뒤 b가 읽고, 둘 다 캔버스를 쓴다 (캔버스 쓰기 차례는 더한 차례)
    expect(orphan.plan().order).toEqual(['a', 'b']);
  });

  it('임시 타깃은 모양이 같으면 풀에서 다시 빌린다: 같은 프레임의 겹치지 않는 쓰임과 다음 프레임', () => {
    const fake = fakeGpu();
    const graph = new RenderGraph(fake.gpu);
    const frame = () => {
      const ran: string[] = [];
      const h: Record<string, ReturnType<RenderGraph['importTexture']>> = {};
      graph.addPass(pass('a', ran, (b) => void (h.a = b.create({ label: 'a', format: 'rgba8unorm' }))));
      graph.addPass(pass('b', ran, (b) => {
        b.read(h.a);
        h.b = b.create({ label: 'b', format: 'rgba8unorm' });
      }));
      graph.addPass(pass('c', ran, (b) => {
        b.read(h.b);
        h.c = b.create({ label: 'c', format: 'rgba8unorm' });
      }));
      graph.addPass(pass('out', ran, (b) => {
        b.read(h.c);
        b.write(b.canvas);
      }));
      graph.execute(fake.gpu.beginFrame());
    };
    frame();
    // a는 b 뒤에 풀로 돌아가 c가 다시 쓴다: 셋이 아니라 둘
    expect(graph.poolSize).toBe(2);
    const created = fake.textures().created;
    frame();
    expect(fake.textures().created).toBe(created);
    for (let i = 0; i <= POOL_EVICT_FRAMES; i++) graph.endFrame();
    expect(graph.poolSize).toBe(0);
  });
});

describe('그리기 목록', () => {
  it('불투명은 파이프라인·재질로 묶고 앞→뒤, 반투명은 뒤→앞', () => {
    const queue = new RenderQueue();
    const pipeline = (id: number) => ({ id }) as never;
    const material = (id: number) => ({ id }) as never;
    const add = (name: string, bucket: 'opaque' | 'transparent', p: number, m: number, distance: number) => {
      const item = queue.push();
      Object.assign(item, { pipeline: pipeline(p), material: material(m), bucket, distance, geometry: { name } });
    };
    add('glass far', 'transparent', 1, 1, 50);
    add('rock near', 'opaque', 2, 1, 1);
    add('box far', 'opaque', 1, 1, 40);
    add('glass near', 'transparent', 1, 1, 5);
    add('box near', 'opaque', 1, 1, 2);
    const names = [...queue.sort(0.1, 100)].map((i) => (queue.item(i).geometry as unknown as { name: string }).name);
    expect(names).toEqual(['box near', 'box far', 'rock near', 'glass far', 'glass near']);
  });
});

/** 장면 하나: 바닥 메시 + 상자 인스턴스 묶음 */
function testScene() {
  const scene = new Scene('test');
  const groundMaterial = new Material('test.toon', { color: [0.3, 0.5, 0.2] });
  const ground = new Mesh(planeGeometry({ width: 10, height: 10 }).rotateX(-Math.PI / 2), groundMaterial, 'ground');
  const boxes = new InstanceSet(boxGeometry(), new Material('test.toon', { rim: 0.2 }), ['instanceMatrix', 'instanceColor'], 4, 'boxes');
  boxes.setCount(3);
  for (let i = 0; i < 3; i++) boxes.setMatrix(i, [i, 0.5, 0], [0, 0, 0, 1], 1).setColor(i, [1, 0, 0]);
  scene.add(ground, boxes);
  return { scene, ground, boxes, groundMaterial };
}

const countOf = (calls: string[], prefix: string) => calls.filter((c) => c.startsWith(prefix)).length;

describe('RenderContext: 장면 → 그리기', () => {
  it('파이프라인이 준비되기 전에는 건너뛰고, 준비되면 메시·인스턴스를 동적 오프셋으로 그린다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(TOON);
    const { scene } = testScene();
    render.addScene(scene);
    const ready = render.pipelinesReady();
    const first = render.render(VIEW);
    expect(first).toMatchObject({ draws: 0, pending: 2 });
    await flush();
    fake.calls.length = 0;
    const second = render.render(VIEW);
    expect(second).toMatchObject({ draws: 2, pending: 0, failed: 0 });
    await ready;
    expect(fake.calls).toContain('drawIndexed 6x1');
    expect(fake.calls).toContain('drawIndexed 36x3');
    expect(fake.calls.filter((c) => c.startsWith('setBindGroup 3'))).toEqual(expect.arrayContaining(['setBindGroup 3 @0', 'setBindGroup 3 @256']));
    expect(errors).toEqual([]);
    expect(render.viewProjection()).toHaveLength(16);
  });

  it('메시의 instanceCount만큼 인스턴스 버퍼 없이 그리고, 0이면 건너뛴다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu, { onError: (e) => { throw e; } });
    render.materials.register(TOON);
    const { scene, ground } = testScene();
    ground.instanceCount = 5;
    render.addScene(scene);
    render.render(VIEW);
    await flush();
    fake.calls.length = 0;
    render.render(VIEW);
    expect(fake.calls).toContain('drawIndexed 6x5');
    ground.instanceCount = 0;
    fake.calls.length = 0;
    expect(render.render(VIEW).draws).toBe(1);
    expect(fake.calls.some((c) => c.startsWith('drawIndexed 6x'))).toBe(false);
  });

  it('바뀐 것만 다시 올린다: 지오메트리 version, 재질 값, 인스턴스', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(TOON);
    const { scene, ground, boxes, groundMaterial } = testScene();
    render.addScene(scene);
    render.render(VIEW);
    await flush();
    render.render(VIEW);
    fake.calls.length = 0;
    render.render(VIEW);
    // 프레임 uniform과 객체 칸만 올린다
    expect(countOf(fake.calls, 'createBuffer')).toBe(0);
    expect(countOf(fake.calls, 'writeBuffer')).toBe(2);
    fake.calls.length = 0;
    groundMaterial.set('color', [1, 1, 1]);
    boxes.setColor(0, [0, 1, 0]);
    ground.geometry.markChanged();
    render.render(VIEW);
    expect(fake.calls.filter((c) => c.startsWith('createBuffer'))).toEqual([expect.stringMatching(/vertices/), expect.stringMatching(/indices/)]);
    expect(countOf(fake.calls, 'writeBuffer')).toBeGreaterThanOrEqual(5);
  });

  it('화면 밖 메시는 고르고, 꺼진 노드는 그리지 않는다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(TOON);
    const { scene, ground, boxes } = testScene();
    render.addScene(scene);
    ground.setPosition(0, 0, 50);
    boxes.visible = false;
    render.render(VIEW);
    await flush();
    expect(render.render(VIEW)).toMatchObject({ draws: 0, culled: 1 });
  });

  it('오류는 한 번만 알리고 건너뛴다: 없는 재질 타입, 스키마에 없는 값, 셰이더 컴파일 실패', async () => {
    const fake = fakeGpu();
    const errors: string[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push((e as Error).message) });
    render.materials.register(TOON);
    const scene = new Scene();
    scene.add(new Mesh(boxGeometry(), new Material('nope')), new Mesh(boxGeometry(), new Material('test.toon', { roughness: 1 })));
    render.addScene(scene);
    render.render(VIEW);
    render.render(VIEW);
    expect(errors).toEqual([expect.stringMatching(/nope이 등록되지 않았습니다/), expect.stringMatching(/없는 값입니다: roughness/)]);

    const broken = fakeGpu();
    broken.failShader('test.toon');
    const brokenErrors: string[] = [];
    const other = new RenderContext(broken.gpu, { onError: (e) => brokenErrors.push((e as Error).message) });
    other.materials.register(TOON);
    other.addScene(testScene().scene);
    other.render(VIEW);
    await flush();
    expect(other.render(VIEW)).toMatchObject({ draws: 0, failed: 2 });
    other.render(VIEW);
    expect(brokenErrors).toEqual(['셰이더 오류 (test.toon)']);
    expect(countOf(broken.calls, 'pipeline')).toBe(2);
  });

  it('장치를 다시 얻으면 GPU 짝만 새로 만들고 장면·재질 타입·기능은 그대로 이어 그린다', async () => {
    const first = fakeGpu();
    const render = new RenderContext(first.gpu);
    render.materials.register(TOON);
    const log: string[] = [];
    const feature: RenderFeature = {
      name: 'probe',
      attach: (gpu) => log.push(`attach ${gpu === first.gpu ? 'first' : 'second'}`),
      afterScene: () => log.push('after'),
      detach: () => log.push('detach'),
    };
    render.enable(feature);
    render.addScene(testScene().scene);
    render.render(VIEW);
    await flush();
    expect(render.render(VIEW).draws).toBe(2);
    first.lose();
    expect(render.render(VIEW).draws).toBe(0);
    const second = fakeGpu();
    render.attach(second.gpu);
    render.render(VIEW);
    await flush();
    expect(render.render(VIEW).draws).toBe(2);
    expect(countOf(second.calls, 'pipeline')).toBe(2);
    expect(log).toEqual(['attach first', 'after', 'after', 'detach', 'attach second', 'after', 'after']);
  });

  it('콘텐츠를 바꾸면 장면·기능·콘텐츠 재질 타입을 비운다', () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(TOON);
    render.addScene(new Scene());
    render.enable({ name: 'x' });
    render.reset();
    expect(render.scenes).toEqual([]);
    expect(render.feature('x')).toBeUndefined();
    expect(render.materials.names).toEqual(['unlit']);
  });

  it('메인 패스는 MSAA 색에 그려 캔버스로 푼다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('unlit'))));
    render.render(VIEW);
    await flush();
    fake.calls.length = 0;
    render.render(VIEW);
    expect(fake.calls).toContain('beginRenderPass scene msaa color');
    expect(fake.calls.at(-1)).toBe('submit');
  });

  it('캔버스에 sRGB 보기가 있으면 메인 패스는 sRGB 형식으로 그려 선형으로 풀고 재질은 선형 값을 낸다 (three 길과 같은 MSAA 가장자리)', async () => {
    const at = (name: string) => FRAME_LAYOUT.slot(name).offset / 4;
    for (const srgbView of [false, true]) {
      const fake = fakeGpu({ srgbView });
      const render = new RenderContext(fake.gpu);
      render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('unlit'))));
      render.render(VIEW);
      await flush();
      render.render(VIEW);
      expect(fake.textureFormats.get('scene msaa color')).toBe(srgbView ? 'bgra8unorm-srgb' : 'bgra8unorm');
      expect(fake.resolves.at(-1)).toBe(srgbView ? 'canvas srgb' : 'canvas');
      expect(fake.buffer('frame uniforms')![at('outputLinear')]).toBe(srgbView ? 1 : 0);
    }
  });
});


const LIT: MaterialType = {
  name: 'test.lit',
  params: [{ name: 'color', type: 'vec3f', default: [1, 1, 1] }],
  vertex: ['position'],
  optionalVertex: ['normal'],
  shader: '#import test.light\n@vertex fn vs(v: VertexIn) -> @builtin(position) vec4f { return frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0); }\n@fragment fn fs() -> @location(0) vec4f { return vec4f(material.color * lightAmount(), 1.0); }',
};

describe('셰이더 조각 모음 (#import)', () => {
  it('템플릿의 #import를 펼쳐 조립하고, 콘텐츠를 바꾸면 콘텐츠 조각을 지운다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.shaders.register({ name: 'test.light', source: 'fn lightAmount() -> f32 { return frame.lightColor.x * passData.shadowParams.x; }' });
    render.materials.register(LIT);
    render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('test.lit'))));
    render.render(VIEW);
    await flush();
    expect(render.render(VIEW).draws).toBe(1);
    expect(errors).toEqual([]);
    render.reset();
    expect(render.shaders.names).toEqual([]);
    // 조각이 없으면 그리지 않고 한 번 알린다
    render.materials.register(LIT);
    render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('test.lit'))));
    expect(render.render(VIEW)).toMatchObject({ draws: 0, failed: 1 });
    expect(String(errors[0])).toMatch(/test.light이 등록되지 않았습니다/);
  });
});

describe('빛 묶음 (SceneLights)', () => {
  it('묶음이 없으면 환경의 해·하늘·땅을, 있으면 묶음의 해·판 광원·톤 매핑을 프레임 uniform에 쓴다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.addScene(new Scene().add(new Mesh(boxGeometry(), new Material('unlit'))));
    render.render(VIEW);
    const frame = () => fake.buffer('frame uniforms')!;
    const at = (name: string) => FRAME_LAYOUT.slot(name).offset / 4;
    expect([...frame().subarray(at('skyColor'), at('skyColor') + 3)].map((x) => +x.toFixed(2))).toEqual([0.5, 0.6, 0.7]);
    expect(frame()[at('lightDirection') + 1]).toBeCloseTo(1);
    expect(frame()[at('panelCount')]).toBe(0);

    const lights = new SceneLights()
      .setSun([1, 0, 0], [2, 2, 2])
      .setPanels([{ position: [0, 1, 0], normal: [0, 0, 3], color: [4, 5, 6] }], 0.3);
    render.lights = lights;
    render.tone = { kind: 1, exposure: 1.5, saturation: 0.9, contrast: 1.1 };
    render.render(VIEW);
    expect(frame()[at('lightDirection')]).toBeCloseTo(1);
    expect(frame()[at('lightColor')]).toBe(2);
    expect(frame()[at('panelCount')]).toBe(1);
    expect(frame()[at('panelSize')]).toBeCloseTo(0.3);
    expect([...frame().subarray(at('panelNormal'), at('panelNormal') + 3)]).toEqual([0, 0, 1]);
    expect([...frame().subarray(at('panelColor'), at('panelColor') + 3)]).toEqual([4, 5, 6]);
    expect([...frame().subarray(at('tone'), at('tone') + 4)].map((x) => +x.toFixed(2))).toEqual([1, 1.5, 0.9, 1.1]);
    expect(() => lights.setPanels(new Array(4).fill({ position: [0, 0, 0], normal: [0, 1, 0], color: [1, 1, 1] }))).toThrow(/3개까지/);
  });
});

describe('그림자 기능 (ShadowFeature)', () => {
  function shadowScene() {
    const scene = new Scene('shadow');
    const ground = new Mesh(planeGeometry({ width: 10, height: 10 }).rotateX(-Math.PI / 2), new Material('test.lit'), 'ground');
    ground.receiveShadow = true;
    const boxes = new InstanceSet(boxGeometry(), new Material('test.lit'), ['instanceMatrix', 'instanceColor'], 4, 'boxes');
    boxes.castShadow = true;
    boxes.setCount(2);
    for (let i = 0; i < 2; i++) boxes.setMatrix(i, [i, 0.5, 0], [0, 0, 0, 1], 1).setColor(i, [1, 0, 0]);
    const glass = new Mesh(boxGeometry(), new Material('unlit', { opacity: 0.5 }), 'glass');
    glass.castShadow = true;
    scene.add(ground, boxes, glass);
    return { scene, ground, boxes, glass };
  }

  async function setup(withShadow: boolean) {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.shaders.register({ name: 'test.light', source: 'fn lightAmount() -> f32 { return receivedShadow(vec3f(0.0), vec3f(0.0, 1.0, 0.0)); }' });
    render.materials.register(LIT);
    const parts = shadowScene();
    render.addScene(parts.scene);
    const lights = SceneLights.fromEnvironment(VIEW.environment);
    if (withShadow) lights.setShadow({ center: [0, 0, 0], radius: 6 });
    render.lights = lights;
    const shadow = new ShadowFeature({ size: 512 });
    render.enable(shadow);
    render.render(VIEW);
    await flush();
    render.render(VIEW);
    await flush();
    const earlier = fake.calls.splice(0);
    const stats = render.render(VIEW);
    return { fake, render, stats, shadow, errors, earlier, ...parts };
  }

  it('그림자를 드리우는 불투명 노드만 깊이 그림에 먼저 그리고, 메인 패스가 그 그림을 패스 묶음으로 읽는다', async () => {
    const { fake, stats, errors, shadow, earlier } = await setup(true);
    expect(errors).toEqual([]);
    expect(stats).toMatchObject({ draws: 3, pending: 0 });
    const passes = fake.calls.filter((c) => c.startsWith('beginRenderPass'));
    expect(passes).toEqual(['beginRenderPass sun shadow map [depth]', 'beginRenderPass scene msaa color']);
    // 깊이 패스에는 상자 인스턴스만 (바닥은 드리우지 않고, 반투명 유리는 재질이 드리우지 않는다)
    const depthDraws = fake.calls.slice(0, fake.calls.indexOf('beginRenderPass scene msaa color')).filter((c) => c.startsWith('draw'));
    expect(depthDraws).toEqual(['drawIndexed 36x2']);
    // 그림자 묶음은 한 번 만들어 프레임마다 다시 쓴다
    expect(countOf([...earlier, ...fake.calls], 'createBindGroup pass (shadow)')).toBe(1);
    expect(fake.calls.filter((c) => c.startsWith('setBindGroup 1'))).toHaveLength(2);
    // 바닥 받기 표시, 빛 행렬
    const objects = fake.buffer('object uniforms')!;
    const flags = [0, 1, 2].map((slot) => objects[slot * 64 + 32]);
    expect(flags).toContain(1);
    const sun = fake.buffer('sun shadow uniforms')!;
    expect(sun[PASS_LAYOUT.slot('shadowParams').offset / 4]).toBe(1);
    expect(sun[PASS_LAYOUT.slot('shadowParams').offset / 4 + 3]).toBeCloseTo(1 / 512);
    // 둘레 가운데는 깊이 그림 가운데로 간다
    const center = shadow.matrix.transformPoint([0, 0, 0]);
    expect(center[0]).toBeCloseTo(0);
    expect(center[1]).toBeCloseTo(0);
    expect(center[2]).toBeGreaterThan(0);
    expect(center[2]).toBeLessThan(1);
  });

  it('깊이만 그리는 변형은 조각 단계 없이 따로 컴파일한다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.shaders.register({ name: 'test.light', source: 'fn lightAmount() -> f32 { return 1.0; }' });
    render.materials.register(LIT);
    render.addScene(shadowScene().scene);
    render.lights = SceneLights.fromEnvironment(VIEW.environment).setShadow({ center: [0, 0, 0], radius: 6 });
    render.enable(new ShadowFeature());
    render.render(VIEW);
    await flush();
    expect(fake.calls.filter((c) => c.startsWith('pipeline'))).toEqual(
      expect.arrayContaining(['pipeline test.lit', 'pipeline test.lit (sun shadow) [depth only]', 'pipeline unlit']),
    );
    expect(fake.calls.filter((c) => c.startsWith('pipeline unlit (sun shadow)'))).toEqual([]);
  });

  it('둘레가 없으면 깊이 그림을 그리지 않고 그림자 없는 패스 묶음을 꽂는다', async () => {
    const { fake, stats, earlier } = await setup(false);
    expect(stats.draws).toBe(3);
    expect(fake.calls.filter((c) => c.startsWith('beginRenderPass'))).toEqual(['beginRenderPass scene msaa color']);
    expect(countOf([...earlier, ...fake.calls], 'createBindGroup pass (shadow)')).toBe(0);
    expect(countOf(earlier, 'createBindGroup pass (no shadow)')).toBe(1);
  });

  it('바뀔 때만 다시 그리는 그림자(redraw changed)는 파이프라인이 덜 준비돼 빠진 그림을 다음 프레임에 다시 그리고, 바뀐 게 없으면 지난 그림을 읽는다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.shaders.register({ name: 'test.light', source: 'fn lightAmount() -> f32 { return receivedShadow(vec3f(0.0), vec3f(0.0, 1.0, 0.0)); }' });
    render.materials.register(LIT);
    render.addScene(shadowScene().scene);
    render.lights = SceneLights.fromEnvironment(VIEW.environment).setShadow({ center: [0, 0, 0], radius: 6 });
    const shadow = new ShadowFeature({ size: 512, redraw: 'changed' });
    render.enable(shadow);
    const shadowPasses = () => fake.calls.splice(0).filter((c) => c === 'beginRenderPass sun shadow map [depth]').length;
    // 첫 프레임은 깊이 파이프라인이 아직 없어 상자가 빠진다: 덜 그린 그림이니 다음 프레임에 다시 그린다
    expect(render.render(VIEW).pending).toBeGreaterThan(0);
    expect(shadowPasses()).toBe(1);
    await flush();
    expect(render.render(VIEW).pending).toBe(0);
    expect(shadowPasses()).toBe(1);
    // 다 그렸고 해·둘레가 그대로면 다시 그리지 않는다 (메인 패스는 지난 그림을 읽는다)
    render.render(VIEW);
    expect(shadowPasses()).toBe(0);
    shadow.invalidate();
    render.render(VIEW);
    expect(shadowPasses()).toBe(1);
    render.lights.setShadow({ center: [1, 0, 0], radius: 6 });
    render.render(VIEW);
    expect(shadowPasses()).toBe(1);
  });

  it('기능을 끄면 깊이 그림과 버퍼를 놓는다', async () => {
    const { fake, render } = await setup(true);
    const before = fake.textures().destroyed;
    render.disable('shadow');
    expect(fake.textures().destroyed).toBe(before + 1);
    expect(fake.calls).toContain('destroyBuffer sun shadow uniforms');
  });
});

/** 알파로 자르는 변형이 있는 재질 (깊이 보기에서 `fsDepth`로 자른다) */
const CUTOUT: MaterialType = {
  name: 'test.cutout',
  params: [{ name: 'cut', type: 'f32', default: 0.5 }],
  vertex: ['position'],
  defines: ['ALPHA_TEST'],
  depthFragment: { entry: 'fsDepth', when: 'ALPHA_TEST' },
  shader:
    '@vertex fn vs(v: VertexIn) -> @builtin(position) vec4f { return frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0); }\n@fragment fn fs() -> @location(0) vec4f { return vec4f(skyVisibility(vec3f(0.0), vec3f(0.0, 1.0, 0.0))); }\n@fragment fn fsDepth() { if (ALPHA_TEST && material.cut > 0.5) { discard; } }',
};

describe('뼈로 움직이는 메시 (SkinnedMesh)', () => {
  it('뼈 번호·무게를 읽고 modelMatrix가 스킨 행렬이 되며, 이번 프레임 뼈 행렬을 객체 칸 flags.y부터 읽는다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(LIT);
    render.shaders.register({ name: 'test.light', source: 'fn lightAmount() -> f32 { return 1.0; }' });
    const geometry = boxGeometry();
    const count = geometry.vertexCount;
    geometry.setAttribute('skinIndex', new Float32Array(count * 4).fill(1), 4);
    geometry.setAttribute('skinWeight', new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4);
    const a = new Node('a');
    const b = new Node('b').setPosition(0, 2, 0);
    const skeleton = new Skeleton([a, b]);
    const plain = new Mesh(boxGeometry(), new Material('test.lit'), 'plain');
    const body = new SkinnedMesh(geometry, new Material('test.lit'), skeleton, 'body');
    // 같은 뼈대의 껍데기는 뼈 행렬을 다시 쓰지 않는다
    const hull = new SkinnedMesh(geometry, new Material('test.lit'), skeleton, 'hull');
    const scene = new Scene('skin');
    scene.add(a.add(b), plain, body, hull);
    render.addScene(scene);
    render.render(VIEW);
    await flush();
    fake.calls.splice(0);
    expect(render.render(VIEW).draws).toBe(3);
    expect(errors).toEqual([]);
    const bones = fake.buffer('bone matrices')!;
    // 두 번째 뼈의 월드 행렬 (역행렬은 단위): 이동 (0, 2, 0)
    expect(Array.from(bones.slice(16 + 12, 16 + 15))).toEqual([0, 2, 0]);
    expect(bones.length).toBeGreaterThanOrEqual(32);
    const objects = fake.buffer('object uniforms')!;
    const firstBones = [0, 1, 2].map((slot) => objects[slot * 64 + 33]);
    expect(firstBones).toEqual([0, 0, 0]);
    const code = assembleShader({
      entry: new MaterialRegistry().register(TOON),
      streams: [{ stride: 48, stepMode: 'vertex', attributes: [{ semantic: 'position', format: 'float32x3', offset: 0 }, { semantic: 'skinIndex', format: 'float32x4', offset: 12 }, { semantic: 'skinWeight', format: 'float32x4', offset: 28 }] }],
      defines: [],
    });
    expect(code).toContain('var<storage, read> bones: array<mat4x4f>;');
    expect(code).toContain('return skinMatrix(v);');
    expect(code).toContain('transpose(objectNormal) * skinNormalMatrix(v)');
  });
});

describe('하늘 가림 기능 (SkyOcclusionFeature)과 깊이 보기 설정', () => {
  function occlusionScene() {
    const scene = new Scene('occlusion');
    const wall = new Mesh(boxGeometry(), new Material('test.cutout'), 'wall');
    const leaves = new Mesh(boxGeometry(), new Material('test.cutout').define('ALPHA_TEST', true), 'leaves');
    wall.castShadow = leaves.castShadow = true;
    leaves.setPosition(2, 0, 0);
    scene.add(wall, leaves);
    return scene;
  }

  it('처음 한 번 방향마다 층에 깊이를 그리고, 메인 패스는 그 묶음과 행렬·값을 패스 묶음으로 읽는다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(CUTOUT);
    render.addScene(occlusionScene());
    const occlusion = new SkyOcclusionFeature({ size: 64, directions: [[0, 1, 0], [1, 1, 0], [0, 1, 1]] });
    render.enable(occlusion);
    const layers = () => fake.calls.splice(0).filter((c) => c === 'beginRenderPass sky occlusion maps [depth]').length;
    // 둘레가 없으면 그리지 않는다
    render.render(VIEW);
    expect(layers()).toBe(0);
    occlusion.setArea({ center: [0, 0, 0], radius: 4 }).setReading(0.05, 0.9);
    // 첫 프레임은 깊이 파이프라인이 없어 빠진다: 다음 프레임에 다시 그린다
    expect(render.render(VIEW).pending).toBeGreaterThan(0);
    expect(layers()).toBe(3);
    await flush();
    expect(render.render(VIEW).pending).toBe(0);
    expect(layers()).toBe(3);
    render.render(VIEW);
    expect(layers()).toBe(0);
    occlusion.invalidate();
    render.render(VIEW);
    expect(layers()).toBe(3);
    expect(errors).toEqual([]);
    const data = fake.buffer('sky occlusion uniforms')!;
    const params = OCCLUSION_LAYOUT.slot('params').offset / 4;
    expect(Array.from(data.slice(params, params + 3)).map((v) => +v.toFixed(3))).toEqual([3, 0.05, 0.9]);
    // 위에서 내려다본 행렬은 둘레 가운데를 그림 가운데(자르기 공간 원점)로 보낸다
    const m = Array.from(data.slice(0, 16));
    expect(m[12]).toBeCloseTo(0);
    expect(m[13]).toBeCloseTo(0);
  });

  it('깊이 보기는 보기의 면 고르기를 쓰고, 자르는 변형을 켠 재질만 깊이 조각 함수를 단다', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(CUTOUT);
    render.addScene(occlusionScene());
    render.enable(new SkyOcclusionFeature({ directions: [[0, 1, 0]] }).setArea({ center: [0, 0, 0], radius: 4 }));
    render.render(VIEW);
    await flush();
    const pipelines = fake.calls.filter((c) => c.startsWith('pipeline test.cutout'));
    expect(pipelines).toEqual(expect.arrayContaining(['pipeline test.cutout', 'pipeline test.cutout (sky occlusion 0) [depth only]', 'pipeline test.cutout (sky occlusion 0)']));
  });

  it('하늘 가림이 없으면 방향 수 0인 빈 묶음을 꽂는다 (재질의 skyVisibility가 1)', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(CUTOUT);
    render.addScene(occlusionScene());
    render.render(VIEW);
    await flush();
    render.render(VIEW);
    expect(fake.buffer('sky occlusion uniforms (none)')!.every((v) => v === 0)).toBe(true);
    expect(fake.calls).toContain('createBindGroup pass (no shadow)');
  });

  it('방향 수는 1~16개다', () => {
    expect(() => new SkyOcclusionFeature({ directions: [] })).toThrow(/1~16/);
  });
});

describe('깊이 보기의 only (고른 노드만)', () => {
  it('only를 준 보기는 그 노드만 그린다 (그림자를 드리우지 않아도), 없으면 그림자를 드리우는 노드 모두', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(CUTOUT);
    const scene = new Scene('only');
    const caster = new Mesh(boxGeometry(), new Material('test.cutout'), 'caster');
    caster.castShadow = true;
    const picked = new Mesh(boxGeometry(), new Material('test.cutout'), 'picked');
    scene.add(caster, picked);
    render.addScene(scene);
    const counts: number[][] = [];
    let views: { draws: number }[] = [];
    const feature: RenderFeature = {
      name: 'test.only',
      prepare(frame) {
        const camera = frame.camera;
        const base = { flavor: 'depth' as const, view: camera.view.elements, projection: camera.projection.elements, position: camera.position, near: 0.1, far: 100, depthFormat: 'depth32float' as GPUTextureFormat };
        views = [frame.addView({ ...base, name: 'only picked', only: new Set([picked]) }), frame.addView({ ...base, name: 'casters' })];
      },
      afterScene() {
        counts.push(views.map((v) => v.draws));
      },
    };
    render.enable(feature);
    render.render(VIEW);
    await flush();
    render.render(VIEW);
    expect(errors).toEqual([]);
    expect(counts.at(-1)).toEqual([1, 1]);
    caster.castShadow = false;
    render.render(VIEW);
    expect(counts.at(-1)).toEqual([1, 0]);
  });
});

describe('판 광원 그림자 기능 (PanelShadowFeature)', () => {
  function panelScene() {
    const scene = new Scene('panel');
    const wall = new Mesh(boxGeometry(), new Material('test.cutout'), 'wall');
    wall.castShadow = true;
    scene.add(wall);
    return scene;
  }

  it('카메라를 놓은 앞쪽 판만 층에 그리고, 옮기거나 invalidate할 때만 다시 그린다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(CUTOUT);
    render.addScene(panelScene());
    const panels = new PanelShadowFeature({ panels: 2, size: 64 });
    render.enable(panels);
    const layers = () => fake.calls.splice(0).filter((c) => c === 'beginRenderPass panel shadow maps [depth]').length;
    render.render(VIEW);
    expect(layers()).toBe(0);
    panels
      .setCount(2)
      .setPanel(0, { eye: [0, 0, 3], target: [0, 0, 0], up: [0, 1, 0] })
      .setReading(0.001, 0.05);
    // 판 1은 카메라가 없어 그림자를 쓰는 판은 하나다
    render.render(VIEW);
    expect(layers()).toBe(1);
    await flush();
    render.render(VIEW);
    expect(layers()).toBe(1);
    render.render(VIEW);
    expect(layers()).toBe(0);
    panels.setPanel(0, { eye: [0, 0, 3], target: [0, 0, 0], up: [0, 1, 0] });
    render.render(VIEW);
    expect(layers()).toBe(0);
    panels.setPanel(1, { eye: [3, 0, 0], target: [0, 0, 0], up: [0, 1, 0] });
    render.render(VIEW);
    expect(layers()).toBe(2);
    panels.invalidate();
    render.render(VIEW);
    expect(layers()).toBe(2);
    expect(errors).toEqual([]);
    const data = fake.buffer('panel shadow uniforms')!;
    const params = PANEL_SHADOW_LAYOUT.slot('params').offset / 4;
    expect(Array.from(data.slice(params, params + 4)).map((v) => +v.toFixed(4))).toEqual([2, 0.001, 0.05, 0.0156]);
    // 판 0 카메라는 원점을 그림 가운데(자르기 공간 x·y 0)로 본다
    const m = Array.from(data.slice(0, 16));
    expect(m[12]).toBeCloseTo(0);
    expect(m[13]).toBeCloseTo(0);
    expect(fake.calls).not.toContain('createBindGroup pass (no shadow)');
  });

  it('기능이 없으면 판 수 0인 빈 묶음을 꽂는다 (재질의 panelShadow가 1)', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    render.materials.register(CUTOUT);
    render.addScene(panelScene());
    render.render(VIEW);
    await flush();
    render.render(VIEW);
    expect(fake.buffer('panel shadow uniforms (none)')!.every((v) => v === 0)).toBe(true);
  });

  it('판 수는 1~4개다', () => {
    expect(() => new PanelShadowFeature({ panels: 0 })).toThrow(/1~4/);
    expect(() => new PanelShadowFeature({ panels: 5 })).toThrow(/1~4/);
  });
});

const BACKDROP_READER: MaterialType = {
  name: 'test.backdrop',
  params: [{ name: 'mip', type: 'f32', default: 2 }],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, readsScene: true },
  shader:
    'struct Out { @builtin(position) clip: vec4f }\n@vertex fn vs(v: VertexIn) -> Out { var o: Out; o.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0); return o; }\n@fragment fn fs(i: Out) -> @location(0) vec4f { return vec4f(sceneColorAt(screenUv(i.clip), material.mip), 1.0); }',
};

describe('그리는 차례와 뒷배경 읽기', () => {
  it('renderOrder가 같은 통 안에서 거리보다 앞선다 (반투명도 작은 차례 먼저)', async () => {
    const fake = fakeGpu();
    const render = new RenderContext(fake.gpu);
    const near = new Mesh(boxGeometry(), new Material('unlit', { opacity: 0.5 }), 'near');
    const far = new Mesh(planeGeometry(), new Material('unlit', { opacity: 0.5 }), 'far');
    far.setPosition(0, 0, -20);
    render.addScene(new Scene().add(near, far));
    render.render(VIEW);
    await flush();
    const draws = () => fake.calls.filter((c) => c.startsWith('drawIndexed'));
    fake.calls.length = 0;
    render.render(VIEW);
    expect(draws()).toEqual(['drawIndexed 6x1', 'drawIndexed 36x1']);
    far.renderOrder = 1;
    fake.calls.length = 0;
    render.render(VIEW);
    expect(draws()).toEqual(['drawIndexed 36x1', 'drawIndexed 6x1']);
  });

  it('뒷배경을 읽는 재질이 있으면 메인 패스를 그 앞에서 나눠 밉맵 그림에 풀고, 뒷부분이 이어 그린다', async () => {
    const fake = fakeGpu();
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    render.materials.register(BACKDROP_READER);
    const scene = new Scene().add(new Mesh(boxGeometry(), new Material('unlit')), new Mesh(planeGeometry(), new Material('test.backdrop')));
    render.addScene(scene);
    for (let i = 0; i < 3; i++) {
      render.render(VIEW);
      await flush();
    }
    fake.calls.length = 0;
    fake.resolves.length = 0;
    const stats = render.render(VIEW);
    expect(errors).toEqual([]);
    expect(stats).toMatchObject({ draws: 2, pending: 0 });
    const passes = fake.calls.filter((c) => c.startsWith('beginRenderPass') || c.startsWith('draw'));
    // 앞부분(상자) → 밉 채우기 → 뒷부분(읽는 판)
    expect(passes[0]).toBe('beginRenderPass scene msaa color');
    expect(passes[1]).toBe('drawIndexed 36x1');
    expect(passes.at(-2)).toBe('beginRenderPass scene msaa color');
    expect(passes.at(-1)).toBe('drawIndexed 6x1');
    expect(passes.filter((c) => c.startsWith('beginRenderPass scene backdrop')).length).toBeGreaterThan(3);
    expect(fake.resolves[0]).toBe('scene backdrop');
    expect(fake.resolves.at(-1)).toBe('canvas');
    // 읽는 재질이 없으면 나누지 않는다
    scene.remove(scene.children[1]);
    fake.calls.length = 0;
    render.render(VIEW);
    expect(fake.calls.filter((c) => c.startsWith('beginRenderPass'))).toEqual(['beginRenderPass scene msaa color']);
  });

  it('지역 행렬을 직접 주면 자리·회전·크기 대신 쓴다 (나눌 수 없는 누르기)', () => {
    const node = new Mesh(boxGeometry(), new Material('unlit'));
    node.setPosition(5, 0, 0);
    const squash = [1.2, 0, 0, 0, 0, 0.6, 0, 0, 0, 0, 1.2, 0, 1, 2, 3, 1];
    new Scene().add(node.setLocalMatrix(squash)).updateWorld();
    expect(Array.from(node.world)).toEqual(squash.map((v) => Math.fround(v)));
    node.setLocalMatrix(null);
    node.parent!.updateWorld();
    expect(node.world[12]).toBe(5);
  });
});
