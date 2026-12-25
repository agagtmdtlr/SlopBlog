import { describe, expect, it } from 'vitest';
import { MURAL, MURAL_RUNS, muralGeometry } from './look/wallMural';
import { ROOM } from './look/room';

describe('벽 아래쪽 벽화 (look/wallMural.ts)', () => {
  it('벽 셋이 모서리에서 이어지고 방 안쪽을 본다', () => {
    const [a, b, c] = MURAL_RUNS();
    expect(a.to).toEqual(b.from);
    expect(b.to).toEqual(c.from);
    for (const r of [a, b, c]) {
      const mid = [(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2];
      // 안쪽 법선 방향에 방 가운데가 있다
      const toRoom = [(ROOM.left + ROOM.right) / 2 - mid[0], (ROOM.front + ROOM.back) / 2 - mid[1]];
      expect(toRoom[0] * r.normal[0] + toRoom[1] * r.normal[1]).toBeGreaterThan(0);
    }
  });

  it('바닥에서 띠 윗끝까지, 벽 안쪽 면 바로 앞에 있다', () => {
    const p = muralGeometry().attribute('position');
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < p.count; i++) {
      minZ = Math.min(minZ, p.get(i, 2));
      maxZ = Math.max(maxZ, p.get(i, 2));
      expect(p.get(i, 0)).toBeGreaterThanOrEqual(ROOM.left - 1e-4);
      expect(p.get(i, 0)).toBeLessThanOrEqual(ROOM.right + 1e-4);
      expect(p.get(i, 1)).toBeLessThanOrEqual(ROOM.back + 1e-4);
    }
    expect(minZ).toBeCloseTo(ROOM.floor);
    expect(maxZ).toBeCloseTo(MURAL.top);
  });
});
