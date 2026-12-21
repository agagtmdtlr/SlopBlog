import { describe, expect, it, vi } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { fakeGpu, flush } from '../../src/lib/render/testing/fakeGpu';
import { writeGlb, type GltfJson } from '../../src/lib/gltf';
import { installFakeDom } from './fakeDom';

/**
 * 메인 페이지 gpu 길 장면 (`HomeGpuScene`, docs/plans/webgpuPort/homePort.md H5): Node에는 캔버스 그림이 없어 실제 GPU로 그려 견줄 수 없으므로,
 * 가짜 GPU(`fakeGpu`)와 DOM 흉내로 장면을 짓고 몇 프레임 그려 오류 없이 모든 소품이 그려지는지, 기능이 제 그림을 그리는지 본다.
 * 화면 모습은 브라우저에서 `?engine=gpu`로 연다.
 */
vi.useFakeTimers({ now: new Date('2026-12-21T19:30:00+09:00'), toFake: ['Date', 'performance'] });
installFakeDom();

describe('메인 페이지 gpu 길 장면', () => {
  it('방·책상·소품을 오류 없이 그리고, 해 그림자·창빛 가림·화면 빛 그림자·환경 큐브를 그린다', async () => {
    const { HomeGpuScene } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const scene = new HomeGpuScene(render, 'GameBlog');
    let stats = render.render(scene.view());
    for (let i = 0; i < 20 && stats.pending > 0; i++) {
      await flush();
      scene.update(i / 30);
      stats = render.render(scene.view());
    }
    expect(errors).toEqual([]);
    expect(stats.pending).toBe(0);
    let meshes = 0;
    scene.nodes.root.traverse((node) => {
      if ((node as { kind?: string }).kind === 'mesh' && node.visible) meshes++;
    });
    console.log('그리기', stats, '메시', meshes);
    expect(stats.draws).toBeGreaterThan(100);
    const passes = new Set(fake.calls.filter((c) => c.startsWith('beginRenderPass')));
    console.log([...passes].join('\n'));
    for (const name of ['shadow map', 'panel shadow maps', 'window mask'])
      expect(
        [...passes].some((p) => p.includes(name)),
        name,
      ).toBe(true);
    scene.dispose();
    render.dispose();
  });

  it('모델 소품을 불러 제자리에 달고 메시 이름대로 재질을 입힌다 (모니터 화면 유리, 가디건 단추)', async () => {
    // 모든 모델 주소에 삼각형 둘짜리 GLB를 낸다: 노드 `crt_screen`(모니터 화면)과 `cardigan_buttons`(단추)
    const glb = tinyGlb(['crt_screen', 'cardigan_buttons']);
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, arrayBuffer: async () => glb.slice(0) }));
    const { HomeGpuScene } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const scene = new HomeGpuScene(render, 'GameBlog', (e) => errors.push(e));
    await scene.ready;
    let stats = render.render(scene.view());
    for (let i = 0; i < 20 && stats.pending > 0; i++) {
      await flush();
      stats = render.render(scene.view());
    }
    expect(errors).toEqual([]);
    const meshesUnder = (kind: string) => {
      const out: { name: string; type: string; castShadow: boolean }[] = [];
      for (const { instance } of scene.nodes.objects)
        if (instance.kind === kind)
          instance.node.traverse((node) => {
            const mesh = node as unknown as { kind?: string; material?: { type: string }; castShadow?: boolean; parent?: { name: string } | null };
            if (mesh.kind === 'mesh' && mesh.parent?.name && ['crt_screen', 'cardigan_buttons'].includes(mesh.parent.name))
              out.push({ name: mesh.parent.name, type: mesh.material!.type, castShadow: mesh.castShadow! });
          });
      return out;
    };
    const monitor = meshesUnder('monitor');
    expect(monitor.length).toBeGreaterThan(0);
    expect(monitor.find((m) => m.name === 'crt_screen')).toMatchObject({ type: 'home.crt', castShadow: false });
    expect(monitor.find((m) => m.name === 'cardigan_buttons')).toMatchObject({ type: 'pbr', castShadow: true });
    expect(meshesUnder('chair').find((m) => m.name === 'cardigan_buttons')).toMatchObject({ type: 'pbr', castShadow: true });
    expect(meshesUnder('earphones').length).toBe(2);
    scene.dispose();
    render.dispose();
  });

  it('프레임마다 소품이 저절로 움직이고 카메라가 손에 든 듯 흔들린다 (선풍기 날개·로봇·머그 김)', async () => {
    const { HomeGpuScene } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const fake = fakeGpu({ width: 320, height: 240 });
    const render = new RenderContext(fake.gpu, { onError: () => {} });
    const scene = new HomeGpuScene(render, 'GameBlog');
    const poses = (kind: string): string => {
      const parts: string[] = [];
      for (const { instance } of scene.nodes.objects)
        if (instance.kind === kind) instance.node.traverse((node) => parts.push(Array.from(node.worldMatrix.elements, (v) => v.toFixed(5)).join(',')));
      return parts.join('|');
    };
    scene.update(1);
    scene.view();
    scene.nodes.root.updateWorld();
    const before = { fan: poses('fan'), robot: poses('robot'), mug: poses('mug'), camera: scene.view().camera.target.join(',') };
    vi.advanceTimersByTime(500);
    scene.update(1.03);
    scene.update(1.5);
    scene.nodes.root.updateWorld();
    expect(poses('fan')).not.toBe(before.fan);
    expect(poses('robot')).not.toBe(before.robot);
    expect(poses('mug')).not.toBe(before.mug);
    expect(scene.view().camera.target.join(',')).not.toBe(before.camera);
    scene.dispose();
    render.dispose();
  });

  it('후처리 체인(SSAO → 빛줄기 → 제목 카드 → 레트로 → 필름 룩)을 장면 뒤에 그리고, 제목은 로봇 깊이 그림이 가린다', async () => {
    const { HomeGpuScene, connectHomePost } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const scene = new HomeGpuScene(render, 'GameBlog');
    const post = connectHomePost(render, scene.postSource(), 'GameBlog', (passes) => render.setScreenPasses(passes));
    let stats = render.render(scene.view());
    for (let i = 0; i < 30 && stats.pending > 0; i++) {
      await flush();
      scene.update(i / 30);
      post.tick();
      stats = render.render(scene.view());
    }
    expect(errors).toEqual([]);
    expect(stats.pending).toBe(0);
    const used = new Set(fake.calls.filter((c) => c.startsWith('setPipeline ')).map((c) => c.slice('setPipeline '.length)));
    for (const name of ['ssao.composite', 'lightShafts.composite', 'titleCard (depth mask)', 'retro', 'filmLook']) expect(used.has(name), name).toBe(true);
    // 모니터 화면: 주인공과 옆 모니터 화면 (옆은 로파이 픽셀 그림을 그대로 읽는다)
    expect(scene.screens.size).toBe(2);
    expect(scene.screens.get('monitor2')!.material.texture('map')).not.toBe(scene.screens.get('monitor')!.material.texture('map'));
    // 창밖 풍경: 집·전깃줄(흔들림 없음)과 나뭇가지(BRANCH) 두 메시, 잎 그늘이 창빛 가림 그림에 든다
    expect(used.has('home.outside')).toBe(true);
    expect(scene.outside.leafShadow.leaves.length).toBeGreaterThan(0);
    // 제목 가림: 로봇 메시만 메인 카메라 깊이 그림에 그린다
    expect([...used].some((name) => name.endsWith('(home title mask)'))).toBe(true);
    expect(scene.titleMask.texture).not.toBeNull();
    post.dispose();
    scene.dispose();
    render.dispose();
  });

  it('메인 페이지 보기(gpu 짝)가 액정·모니터 미리 보기·음악·단추를 장면에 잇는다', async () => {
    const { createGpuHandheldView } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuView');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const canvas = () => document.createElement('canvas');
    const noop = () => {};
    const lcdCanvas = canvas();
    const titleCanvas = canvas();
    const { view, scene } = createGpuHandheldView(
      render,
      document.createElement('div'),
      { lcdCanvas, titleCanvas, title: 'GameBlog', onPress: noop, onSwipe: noop, onSideScreen: noop, onSpeaker: noop, onDeskClick: noop, onRobot: noop, onChairGrab: noop, onChairTurn: noop, onFan: noop, onWindowOpen: noop },
      (passes) => render.setScreenPasses(passes),
    );
    const lcdVersion = scene.lcd.version;
    view.lcdChanged();
    expect(scene.lcd.version).toBeGreaterThan(lcdVersion);
    const hero = scene.screens.get('monitor')!;
    const before = hero.material.texture('map');
    view.showOnMonitor(canvas());
    expect(hero.material.texture('map')).toBe(before);
    view.setMusic(true);
    view.flash('a');
    for (let i = 0; i < 3; i++) {
      view.draw(1000 + i * 16);
      render.render(scene.view());
      await flush();
    }
    view.setPaused(true);
    view.draw(2000);
    expect(errors).toEqual([]);
    view.dispose();
    render.dispose();
  });
});

/** 노드마다 삼각형 하나인 GLB (자리·법선·uv) */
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
