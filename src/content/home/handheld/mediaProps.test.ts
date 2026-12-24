import { describe, expect, it, vi } from 'vitest';

// 시험 환경에는 캔버스가 없다: 아틀라스 그림은 빈 캔버스로, 그림 텍스처는 빈 값으로 둔다 (모양만 본다)
vi.mock('../canvasArt', async (orig) => ({ ...(await orig<typeof import('../canvasArt')>()), newCanvas: (width: number, height = width) => ({ width, height, getContext: () => null }) }));
vi.mock('./look/studentDesk', async (orig) => ({ ...(await orig<typeof import('./look/studentDesk')>()), textureOf: () => undefined }));
import { Mesh, type Node } from '../../../lib/scene';
import { DESK_LAYOUT } from './deskLayout';
import { DESK_EDGES } from './look/studentDesk';
import { MEDIA, atlasBox, magazinePileNode, tvCrateNode, wallLampNode, wallShelfNode } from './look/mediaProps';
import { ROOM } from './look/room';

/** 노드 아래 모든 메시 꼭짓점의 범위 (노드 자기 좌표) */
function bounds(node: Node) {
  node.updateWorld(true);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  node.traverse((n) => {
    if (!(n instanceof Mesh)) return;
    const p = n.geometry.attribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = n.worldMatrix.transformPoint([p.get(i, 0), p.get(i, 1), p.get(i, 2)]);
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], v[k]);
        hi[k] = Math.max(hi[k], v[k]);
      }
    }
  });
  return { lo, hi };
}

describe('침대 쪽 소품 (look/mediaProps.ts)', () => {
  const spot = (kind: string) => DESK_LAYOUT.objects.find((o) => o.kind === kind)!;

  it('아틀라스 상자는 면마다 고른 칸 안의 uv만 쓴다', () => {
    const g = atlasBox([0, 0, 0], [1, 2, 3], [0, 1, 2, 3, 4, 5]);
    const uv = g.attribute('uv');
    const n = MEDIA.grid;
    for (let face = 0; face < 6; face++) {
      const col = face % n;
      for (let k = 0; k < 4; k++) {
        const u = uv.get(face * 4 + k, 0);
        const v = uv.get(face * 4 + k, 1);
        expect(u).toBeGreaterThan(col / n);
        expect(u).toBeLessThan((col + 1) / n);
        expect(v).toBeGreaterThan(1 - 1 / n);
      }
    }
  });

  it('벽 선반은 벽에서 나오고 테이프·케이스가 선반 판 위, 판 길이 안에 있다', () => {
    const { lo, hi } = bounds(wallShelfNode());
    expect(lo[2]).toBeGreaterThan(-0.02);
    expect(hi[2]).toBeLessThan(MEDIA.shelf.depth + 0.2);
    expect(lo[0]).toBeGreaterThan(-MEDIA.shelf.length / 2 - 0.3);
    expect(hi[0]).toBeLessThan(MEDIA.shelf.length / 2 + 0.3);
    // 테이프 더미 높이 (선반 위아래 포스터 무더기가 이 위를 비운다)
    expect(hi[1]).toBeLessThan(2.4);
    // 선반은 뒤 벽 오른쪽 모서리 안에 있다
    expect(spot('wallShelf').spot[0] + MEDIA.shelf.length / 2).toBeLessThan(ROOM.right);
  });

  it('상자 위 TV와 잡지 더미는 바닥에 서고, 책상과 침대 사이 바닥에 놓인다', () => {
    const tv = bounds(tvCrateNode());
    expect(tv.lo[2]).toBeGreaterThan(-0.02);
    expect(tv.hi[2]).toBeGreaterThan(MEDIA.crate.height + MEDIA.tv.height - 0.1);
    const mags = bounds(magazinePileNode());
    expect(mags.lo[2]).toBeGreaterThan(-0.02);
    expect(mags.hi[2]).toBeLessThan(MEDIA.magazine.thickness * MEDIA.magazine.count * 1.4);
    const bed = spot('bed').spot;
    for (const kind of ['tvCrate', 'magazinePile']) {
      const [x, y] = spot(kind).spot;
      // 침대 왼쪽 끝보다 왼쪽(침대 폭 9.4), 방 안
      expect(x + (kind === 'tvCrate' ? MEDIA.tv.width / 2 : 2.2), kind).toBeLessThan(bed[0] - 5.2);
      expect(x - 2.7, kind).toBeGreaterThan(ROOM.left);
      expect(y, kind).toBeLessThan(0);
    }
    // 둘 다 책상 앞 끝보다 앞(책상 판에 가리지 않는다)
    for (const kind of ['tvCrate', 'magazinePile']) expect(spot(kind).spot[1] + 1.9, kind).toBeLessThan(DESK_EDGES.front);
  });

  it('벽 조명은 벽에서 나와 갓과 켜진 전구가 있다', () => {
    const lamp = wallLampNode();
    const { lo } = bounds(lamp);
    expect(lo[2]).toBeGreaterThan(-0.02);
    let meshes = 0;
    lamp.traverse((n) => {
      if (n instanceof Mesh) meshes++;
    });
    expect(meshes).toBeGreaterThan(6);
  });
});
