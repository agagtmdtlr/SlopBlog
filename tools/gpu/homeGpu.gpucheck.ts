import { describe, expect, it, vi } from 'vitest';
import { RenderContext } from '../../src/lib/render';
import { fakeGpu, flush } from '../../src/lib/render/testing/fakeGpu';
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
});
