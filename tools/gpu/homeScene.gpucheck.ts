import { describe, expect, it, vi } from 'vitest';
import REFERENCE from './homeScene.reference.json';
import { installFakeDom } from './fakeDom';

/**
 * 메인 방 장면 트리 자리 (WebGPU 포팅 6단계 메인 페이지 이식, docs/plans/webgpuPort/homePort.md "방 구성").
 * three 없는 장면 트리(`look/deskNodes.ts`)의 책상·방·천장 등·소품 월드 행렬이 예전 three 길(`graphics/deskScene.ts`, 8d에 지웠다)과 같은지 본다.
 * three 길 행렬은 지우기 전에 떠 둔 `homeScene.reference.json`이다. 배치는 실제 자리(사용자가 편집기로 옮기는 값) 대신 떠 둔 자리(`layoutSample.json`)로 본다.
 * GPU 없이 돈다.
 */
vi.useFakeTimers({ now: new Date('2026-12-21T19:30:00+09:00'), toFake: ['Date', 'performance'] });
vi.mock('../../src/content/home/handheld/layout.json', () => import('../../src/content/home/handheld/layoutSample.json'));
installFakeDom();

describe('메인 방 장면 트리', () => {
  it('three 없는 장면 트리(`look/deskNodes.ts`)는 예전 three 장면과 소품·책상·방 자리가 같다', async () => {
    const { deskSceneNodes } = await import('../../src/content/home/handheld/look/deskNodes');
    const nodes = deskSceneNodes('GameBlog');
    nodes.root.updateWorld();
    const same = (label: string, three: readonly number[], node: { worldMatrix: { elements: ArrayLike<number> } }) => {
      Array.from(node.worldMatrix.elements).forEach((v, i) => expect(v, `${label} ${i}`).toBeCloseTo(three[i], 6));
    };
    same('desk', REFERENCE.desk, nodes.desk);
    same('room', REFERENCE.room, nodes.room.root);
    same('ceilingLight', REFERENCE.ceilingLight, nodes.ceilingLight.root);
    expect(nodes.objects.map((o) => o.id)).toEqual(REFERENCE.objects.map((o) => o.id));
    for (const object of REFERENCE.objects) {
      const node = nodes.object(object.id)!;
      // 디스크 무더기는 조각마다 자리를 쌓는다
      if (object.pieces) {
        expect(node.discs!.pieces.length, object.id).toBe(object.pieces.length);
        node.discs!.pieces.forEach((piece, i) => same(`${object.id} ${i}`, object.pieces![i], piece));
      }
      same(object.id, object.world, node.node);
    }
  });
});
