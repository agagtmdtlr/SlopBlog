import { describe, expect, it, vi } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { fakeGpu, flush } from '../../src/lib/render/testing/fakeGpu';
import { writeGlb, type GltfJson } from '../../src/lib/gltf';
import { fakeElement, installFakeDom } from './fakeDom';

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
    // 톤 매핑은 튜닝 `toneMapping`(AgX·노출·채도·대비)을 프레임 uniform으로 잇는다 (three 길 `watchToneMapping` 시험을 옮겼다)
    const { HOME_TUNING } = await import('../../src/content/home/handheld/tuning');
    const tone = HOME_TUNING.values.toneMapping;
    expect(render.tone).toEqual({ kind: 1, exposure: tone.exposure, saturation: tone.saturation, contrast: tone.contrast });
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

  it('편집기 렌더 모드(광원·와이어·노멀)로 오류 없이 그리고, 광원 표시를 놓는다 (포팅 단계 7)', async () => {
    const { HomeGpuScene } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const { GpuRenderModes } = await import('../../src/lib/editable/gpu/renderModes');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const scene = new HomeGpuScene(render, 'GameBlog');
    const modes = new GpuRenderModes(render);
    const draws: Record<string, number> = {};
    for (const mode of ['lit', 'lighting', 'wireframe', 'normals', 'lit'] as const) {
      modes.set(mode, scene.debugLights());
      let stats = render.render(scene.view());
      for (let i = 0; i < 20 && stats.pending > 0; i++) {
        await flush();
        stats = render.render(scene.view());
      }
      expect(stats.pending, mode).toBe(0);
      draws[mode] = stats.draws;
    }
    console.log('렌더 모드 그리기', draws);
    expect(errors).toEqual([]);
    // 광원 표시: 판 광원 셋(모니터 둘·천장 등)과 노을 창빛
    expect(scene.debugLights().length).toBe(4);
    expect(draws.lighting).toBeGreaterThan(draws.lit);
    // 와이어·노멀은 더하는 빛판·외곽선 껍데기·김 같은 것을 숨긴다
    expect(draws.wireframe).toBeLessThan(draws.lit);
    // 노멀은 창유리(`debugClear`)도 빼 창밖이 보인다
    expect(draws.normals).toBeLessThan(draws.wireframe);
    expect(fake.calls.some((c) => c === 'setPipeline debug.wire')).toBe(true);
    expect(fake.calls.some((c) => c === 'setPipeline debug.normals')).toBe(true);
    modes.dispose();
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
    Object.assign(fake.gpu.canvas, fakeElement(320, 240));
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

  it('장면 누르기: 게임기 단추·키캡·마우스 끌기·선풍기·의자·창을 고르고 움직인다', async () => {
    const { createGpuHandheldView } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuView');
    const { HomeTouch } = await import('../../src/content/home/handheld/graphics/gpu/homeTouch');
    const fake = fakeGpu({ width: 320, height: 240 });
    const errors: unknown[] = [];
    const render = new RenderContext(fake.gpu, { onError: (e) => errors.push(e) });
    const surface = fakeElement(320, 240);
    Object.assign(fake.gpu.canvas, surface);
    const heard: string[] = [];
    const say = (name: string) => (...args: unknown[]) => heard.push(`${name}(${args.join(',')})`);
    const { view, scene } = createGpuHandheldView(
      render,
      fakeElement(320, 240) as unknown as HTMLElement,
      {
        lcdCanvas: document.createElement('canvas'),
        titleCanvas: document.createElement('canvas'),
        title: 'GameBlog',
        onPress: say('press'),
        onSwipe: say('swipe'),
        onSideScreen: say('side'),
        onSpeaker: say('speaker'),
        onDeskClick: say('click'),
        onRobot: say('robot'),
        onChairGrab: say('chairGrab'),
        onChairTurn: () => heard.push('chairTurn'),
        onFan: say('fan'),
        onWindowOpen: () => heard.push('windowOpen'),
      },
      (passes) => render.setScreenPasses(passes),
    );
    let now = 1000;
    const frame = async () => {
      view.draw((now += 16));
      render.render(scene.view());
      await flush();
    };
    for (let i = 0; i < 3; i++) await frame();
    const touch = new HomeTouch(scene, () => render.viewProjection());
    type Pickable = { worldMatrix: { transformPoint(p: [number, number, number]): [number, number, number] }; geometry: { boundingSphere: { center: { toTuple(): [number, number, number] } } } };
    const centerOf = (mesh: Pickable) => mesh.worldMatrix.transformPoint(mesh.geometry.boundingSphere.center.toTuple());
    const client = (point: [number, number, number]) => {
      const p = touch.project(point)!;
      return [(p[0] * 0.5 + 0.5) * 320, (0.5 - p[1] * 0.5) * 240] as const;
    };
    const kindAt = (point: [number, number, number]) => {
      const [x, y] = client(point);
      return touch.pick((x / 320) * 2 - 1, -(y / 240) * 2 + 1)?.target.kind;
    };
    const press = (point: [number, number, number], move?: [number, number]) => {
      const [x, y] = client(point);
      surface.dispatch('pointerdown', x, y);
      if (move) surface.dispatch('pointermove', x + move[0], y + move[1]);
      surface.dispatch('pointerup', x + (move?.[0] ?? 0), y + (move?.[1] ?? 0));
    };
    const object = (kind: string) => scene.nodes.objects.find((o) => o.instance.kind === kind)!.instance;

    // 게임기 A 단추: 누르는 순간 동작하고 단추 소리, 떼면 뗀 소리
    const handheld = scene.handheld;
    const aButton = handheld.pickables.find((mesh) => handheld.controlAt(mesh, centerOf(mesh as unknown as Pickable)) === 'a')!;
    expect(kindAt(centerOf(aButton as unknown as Pickable))).toBe('handheld');
    press(centerOf(aButton as unknown as Pickable));
    expect(heard).toEqual(['click(button,true)', 'press(a)', 'click(button,false)']);

    // 키캡
    heard.length = 0;
    const cap = object('keyboard').keyboard!.caps[20];
    press(centerOf(cap as unknown as Pickable));
    expect(heard).toEqual(['click(key,true)', 'click(key,false)']);

    // 선풍기: 켜져 있다 끈다
    heard.length = 0;
    press(centerOf(object('fan').pickables![0] as unknown as Pickable));
    expect(heard).toEqual(['click(monitor,true)', 'fan(false)', 'click(monitor,false)']);

    // 마우스 몸체를 잡고 끌면 자리가 바뀐다
    const mouse = object('mouse').mouse!;
    const slide = [mouse.slide.x, mouse.slide.y];
    press(centerOf(mouse.grabbables[0] as unknown as Pickable), [12, -6]);
    expect([mouse.slide.x, mouse.slide.y]).not.toEqual(slide);

    // 의자를 잡고 가로로 끌면 돌고 "끼익끼익"을 알린다
    heard.length = 0;
    const chair = object('chair');
    const seat = [] as Pickable[];
    chair.node.traverse((node) => {
      if ((node as { kind?: string }).kind === 'mesh') seat.push(node as unknown as Pickable);
    });
    const [cx, cy] = client(centerOf(seat[seat.length - 1]));
    expect(kindAt(centerOf(seat[seat.length - 1]))).toBe('chair');
    surface.dispatch('pointerdown', cx, cy);
    surface.dispatch('pointermove', cx + 60, cy);
    for (let i = 0; i < 4; i++) await frame();
    surface.dispatch('pointerup', cx + 60, cy);
    expect(scene.chairTurn.goal).not.toBe(0);
    expect(heard).toContain('chairGrab()');
    expect(heard).toContain('chairTurn');

    // 창 고르기 판을 끌면 열린 몫이 바뀐다
    heard.length = 0;
    const handle = centerOf(scene.windowHandle as unknown as Pickable);
    expect(kindAt(handle)).toBe('window');
    const before = scene.nodes.room.window.open;
    const [wx, wy] = client(handle);
    surface.dispatch('pointerdown', wx, wy);
    surface.dispatch('pointermove', wx - 80, wy);
    for (let i = 0; i < 6; i++) await frame();
    surface.dispatch('pointerup', wx - 80, wy);
    expect(scene.nodes.room.window.open).not.toBe(before);
    expect(heard).toContain('windowOpen');

    // 편집기 창구: 편집 대상·고르기·배치 값 따라가기·자유 카메라
    const { findEditScene } = await import('../../src/lib/editable');
    const { HOME_TUNING } = await import('../../src/content/home/handheld/tuning');
    const edit = findEditScene('home')!;
    expect(edit.objects().length).toBeGreaterThan(20);
    expect(edit.objects().find((o) => o.id === 'keyboard')?.bounds()).not.toBeNull();
    const keyCenter = centerOf(cap as unknown as Pickable);
    const [kx, ky] = client(keyCenter);
    expect(edit.pick((kx / 320) * 2 - 1, -(ky / 240) * 2 + 1, 3)[0]).toBe('keyboard');
    const keyboardNode = object('keyboard').node;
    const spot = [...(HOME_TUNING.values.objects as Record<string, number[]>).keyboard];
    const placed = [...keyboardNode.position];
    HOME_TUNING.set('objects', 'keyboard', [spot[0] + 1, spot[1], spot[2], spot[3]] as never);
    expect([...keyboardNode.position]).not.toEqual(placed);
    HOME_TUNING.set('objects', 'keyboard', spot as never);
    expect([...keyboardNode.position]).toEqual(placed);
    edit.camera!.override({ position: [1, 2, 3], orientation: [0, 0, 0, 1] });
    expect(scene.view().camera.position).toEqual([1, 2, 3]);
    edit.camera!.override(null);
    expect(scene.view().camera.position).not.toEqual([1, 2, 3]);

    expect(errors).toEqual([]);
    view.dispose();
    expect(findEditScene('home')).toBeUndefined();
    expect(surface.listenerCount()).toBe(0);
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
