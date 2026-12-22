import { describe, expect, it, vi } from 'vitest';
import { Matrix4 } from '../../src/lib/math';
import { RenderContext } from '../../src/lib/render';
import { fakeGpu, flush } from '../../src/lib/render/testing/fakeGpu';
import { Scene, SceneLights } from '../../src/lib/scene';
import { installShading } from '../../src/lib/shading/wgsl';
import { ScenePicker } from '../../src/lib/editable/gpu/scenePicker';
import { writeGlb, type GltfJson } from '../../src/lib/gltf';
import { installFakeDom } from './fakeDom';

/**
 * 추상화 보기의 메인 페이지 등록부(`objects.ts`)와 카메라 개체(`src/layout/graphics/cameraRig.ts`)를 gpu 길 render 층으로 짓는다 (포팅 단계 7, 7b).
 * 화면 그리기(`layoutView.ts`)는 브라우저의 WebGPU 장치가 있어야 해 여기서는 장면을 가짜 GPU로 그려 오류가 없는지, 콘텐츠 구도 가운데를 누르면
 * 소품이 골라지는지, 모델 소품이 칠해지는지 본다.
 */
vi.useFakeTimers({ now: new Date('2026-12-22T09:00:00+09:00'), toFake: ['Date', 'performance'] });
installFakeDom();

describe('추상화 보기 (gpu 길)', () => {
  it('메인 페이지 장면을 단색 툰·외곽선으로 그리고 고른다', async () => {
    const glb = tinyGlb(['crt_screen', 'body']);
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, arrayBuffer: async () => glb.slice(0) }));
    const { createLayoutScene } = await import('../../src/content/home/handheld/graphics/objects');
    const { createCameraRig } = await import('../../src/layout/graphics/cameraRig');
    const view = createLayoutScene();
    const stop = view.follow(() => {}, () => {});
    for (let i = 0; i < 10; i++) await flush();
    const rig = createCameraRig();
    const framed = view.frame();
    rig.update({ position: [...framed.position], target: [...framed.target], up: [...framed.up], fovY: framed.fovY });
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    installShading(render);
    render.lights = new SceneLights().setSun([0, 0.8, 0.6], [1.6, 1.6, 1.6]).setAmbient([1.4, 1.4, 1.4], [1.4, 1.4, 1.4]);
    const scene = new Scene('layout');
    scene.add(view.root, rig.root);
    render.addScene(scene);
    const frame = {
      camera: { position: [...framed.position] as [number, number, number], target: [...framed.target] as [number, number, number], up: [...framed.up] as [number, number, number], fovY: (framed.fovY * Math.PI) / 180, near: 0.01, far: 200 },
      environment: { lightDirection: [0, 1, 0] as [number, number, number], lightColor: [1, 1, 1] as [number, number, number], skyColor: [1, 1, 1] as [number, number, number], groundColor: [1, 1, 1] as [number, number, number], background: [0.95, 0.94, 0.92] as [number, number, number] },
    };
    let stats = render.render(frame);
    for (let i = 0; i < 20 && stats.pending > 0; i++) {
      await flush();
      stats = render.render(frame);
    }
    expect(errors).toEqual([]);
    expect(stats.pending).toBe(0);
    console.log('추상화 보기 그리기', stats);
    expect(stats.draws).toBeGreaterThan(200);
    // 칠한 재질은 툰·외곽선뿐이다 (카메라 개체 선은 unlit)
    const types = new Set<string>();
    scene.traverseVisible((node) => {
      const material = (node as { material?: { type: string } }).material;
      if (material) types.add(material.type);
    });
    expect([...types].sort()).toEqual(['outline', 'toon', 'unlit']);
    // 콘텐츠 구도로 화면 가운데 아래(게임기 쪽)를 누르면 소품이 골라진다
    const vp = Array.from(new Matrix4().makePerspective(frame.camera.fovY, 4 / 3, 0.01, 200).multiply(new Matrix4().makeView(frame.camera.position, frame.camera.target, frame.camera.up)).elements);
    // 콘텐츠 구도로 볼 때는 카메라 개체를 그리지 않는다 (눈 자리의 몸체가 광선을 가린다)
    rig.root.visible = false;
    const picker = new ScenePicker();
    const hits = new Set<string>();
    for (const [x, y] of [[0, 0], [0, -0.4], [0.3, -0.3], [-0.3, -0.3], [0, -0.7]]) for (const id of picker.pick(scene, view.pickTargets, vp, x, y, 3)) hits.add(id);
    console.log('고른 것', [...hits]);
    expect(hits.size).toBeGreaterThan(1);
    expect(view.editables.length).toBeGreaterThan(20);
    expect(rig.bodyBounds().matrix?.length).toBe(16);
    stop();
    render.dispose();
  });
});

function tinyGlb(names: readonly string[]): ArrayBuffer {
  const positions = new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
  const bytes: number[] = [];
  const views: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  for (const part of [positions, normals, uvs]) {
    const u8 = new Uint8Array(part.buffer);
    views.push({ buffer: 0, byteOffset: bytes.length, byteLength: u8.length });
    bytes.push(...u8);
  }
  const json: GltfJson = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: names.map((_, i) => i) }],
    nodes: names.map((name) => ({ name, mesh: 0 })),
    meshes: [{ name: 'tri', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, material: 0 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: bytes.length }],
    materials: [{ pbrMetallicRoughness: {} }],
  };
  return writeGlb(json, new Uint8Array(bytes));
}
