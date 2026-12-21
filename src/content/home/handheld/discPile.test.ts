import { describe, expect, it } from 'vitest';
import { dropPile, footprintPoints, PILE_SEARCH, type PileItem, type PilePose, type PileSupport } from './look/discPile';
import { discPileItems, pileSupports } from './graphics/deskDiscs';

const box = (x: number, y: number, turn = 0): PileItem => ({ shape: { kind: 'box', width: 1, depth: 1 }, thickness: 0.1, x, y, turn });

describe('떨어뜨린 무더기', () => {
  it('아무것도 없으면 책상에 판판하게 놓인다', () => {
    const [pose] = dropPile([box(0, 0)]);
    expect(pose.z).toBeCloseTo(0);
    expect(pose.slopeU).toBe(0);
    expect(pose.slopeV).toBe(0);
  });

  it('다 올라타면 아래 물건 위에 판판하게 놓인다', () => {
    const [, top] = dropPile([box(0, 0), box(0.05, 0)]);
    expect(top.z).toBeCloseTo(0.1, 2);
    expect(Math.abs(top.slopeU)).toBeLessThan(0.02);
  });

  it('일부만 걸치면 걸친 쪽이 들려 기운다', () => {
    // 오른쪽으로 0.7 비켜 떨어뜨리면 왼쪽 끝이 아래 상자에 걸치고 오른쪽 끝은 책상에 닿는다
    const [, top] = dropPile([box(0, 0), box(0.7, 0)]);
    expect(top.slopeU).toBeLessThan(-0.05);
    expect(top.z).toBeGreaterThan(0);
    expect(top.z).toBeLessThan(0.1);
  });

  it('빠른 기울기 찾기는 모든 기울기·모든 점을 다 보는 찾기와 같은 자리를 고른다', () => {
    const shapes = [
      { kind: 'box', width: 1.2, depth: 0.9 },
      { kind: 'disc', radius: 0.6 },
    ] as const;
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let round = 0; round < 6; round++) {
      const items: PileItem[] = Array.from({ length: 7 }, (_, i) => ({
        shape: shapes[i % 2],
        thickness: 0.05 + random() * 0.1,
        x: random() * 1.6 - 0.8,
        y: random() * 1.6 - 0.8,
        turn: random() * 6.28,
      }));
      const supports = [{ x: random() - 0.5, y: random() - 0.5, turn: random() * 3, width: 1.5, depth: 1.1, top: 0.08 }];
      expect(dropPile(items, supports)).toEqual(slowDropPile(items, supports));
    }
    const items = discPileItems();
    expect(dropPile(items, [...pileSupports()])).toEqual(slowDropPile(items, [...pileSupports()]));
  });

  it('디스크 무더기는 책상을 뚫지 않고 낮게 흐트러져 쌓인다', () => {
    const items = discPileItems();
    const poses = dropPile(items, [...pileSupports()]);
    poses.forEach((pose, i) => {
      for (const [u, v] of footprintPoints(items[i].shape)) {
        expect(pose.z + pose.slopeU * u + pose.slopeV * v).toBeGreaterThanOrEqual(-1e-9);
      }
    });
    // 한 줌을 쏟은 무더기라 가장 높이 얹힌 것도 케이스 다섯 장 높이(약 5cm)를 넘지 않는다
    expect(Math.max(...poses.map((p) => p.z))).toBeLessThan(0.55);
    // 가지런하지 않다: 여럿이 비스듬히 기댄다
    expect(poses.filter((p) => Math.hypot(p.slopeU, p.slopeV) > 0.03).length).toBeGreaterThanOrEqual(3);
  });
});

/** 빠르게 하기 전의 찾기 그대로 (모든 기울기에서 모든 점을 본다). 빠른 찾기가 같은 답을 내는지 견준다 */
function slowDropPile(items: readonly PileItem[], supports: readonly PileSupport[]): PilePose[] {
  type Surface = { x: number; y: number; cos: number; sin: number; contains: (u: number, v: number) => boolean; top: (u: number, v: number) => number };
  const local = (s: Surface, px: number, py: number): [number, number] => {
    const dx = px - s.x;
    const dy = py - s.y;
    return [dx * s.cos + dy * s.sin, -dx * s.sin + dy * s.cos];
  };
  const inside = (shape: PileItem['shape'], u: number, v: number) =>
    shape.kind === 'box' ? Math.abs(u) <= shape.width / 2 && Math.abs(v) <= shape.depth / 2 : u * u + v * v <= shape.radius * shape.radius;
  const surfaces: Surface[] = supports.map((s) => ({
    x: s.x,
    y: s.y,
    cos: Math.cos(s.turn),
    sin: Math.sin(s.turn),
    contains: (u, v) => Math.abs(u) <= s.width / 2 && Math.abs(v) <= s.depth / 2,
    top: () => s.top,
  }));
  return items.map((item) => {
    const cos = Math.cos(item.turn);
    const sin = Math.sin(item.turn);
    const points = footprintPoints(item.shape).map(([u, v]) => {
      const px = item.x + u * cos - v * sin;
      const py = item.y + u * sin + v * cos;
      let support = 0;
      for (const s of surfaces) {
        const [su, sv] = local(s, px, py);
        if (s.contains(su, sv)) support = Math.max(support, s.top(su, sv));
      }
      return { u, v, support };
    });
    let best = { c: Infinity, gu: 0, gv: 0 };
    const steps = Math.round(PILE_SEARCH.maxSlope / PILE_SEARCH.step);
    for (let i = -steps; i <= steps; i++) {
      for (let j = -steps; j <= steps; j++) {
        const gu = i * PILE_SEARCH.step;
        const gv = j * PILE_SEARCH.step;
        let c = -Infinity;
        for (const p of points) c = Math.max(c, p.support - gu * p.u - gv * p.v);
        const tilt = gu * gu + gv * gv;
        if (c < best.c - 1e-6 || (Math.abs(c - best.c) <= 1e-6 && tilt < best.gu ** 2 + best.gv ** 2)) best = { c, gu, gv };
      }
    }
    const pose = { x: item.x, y: item.y, z: best.c, turn: item.turn, slopeU: best.gu, slopeV: best.gv };
    const lift = item.thickness * Math.sqrt(1 + pose.slopeU ** 2 + pose.slopeV ** 2);
    surfaces.push({
      x: pose.x,
      y: pose.y,
      cos: Math.cos(pose.turn),
      sin: Math.sin(pose.turn),
      contains: (u, v) => inside(item.shape, u, v),
      top: (u, v) => pose.z + lift + pose.slopeU * u + pose.slopeV * v,
    });
    return pose;
  });
}
