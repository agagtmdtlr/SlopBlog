import { describe, expect, it } from 'vitest';
import { Vector3 } from '../../../lib/math';
import type { Geometry, GeometryAttribute } from '../../../lib/geometry';
import { SASH_VERTICES, shadowTriangles } from './look/windowMask';
import { WINDOW } from './look/room';
import { sashGlass, sashSlide, setWindowOpenAmount, windowOpenAmount, windowOpening, windowSashes } from './look/sash';
import { gaussianWeights } from './look/windowMask';
import { windAt } from './look/curtain';
import { WINDOW_TRIM, stepSash, sweep, windowGeometries, type SashState } from './look/window';

/** 모든 삼각형의 돌림(면 법선)이 정점 법선과 같은 쪽을 보는지 */
const at = (v: Vector3, attribute: GeometryAttribute, i: number) => v.set(attribute.get(i, 0), attribute.get(i, 1), attribute.get(i, 2));

function windingAgrees(geometry: Geometry): boolean {
  const p = geometry.attribute('position');
  const n = geometry.attribute('normal');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const v = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    at(a, p, i);
    at(b, p, i + 1).sub(a);
    at(c, p, i + 2).sub(a);
    const face = b.cross(c);
    if (face.lengthSq() < 1e-12) continue;
    at(v, n, i).add(at(new Vector3(), n, i + 1)).add(at(new Vector3(), n, i + 2));
    if (face.dot(v) <= 0) return false;
  }
  return true;
}

describe('미닫이 창', () => {
  it('단면을 밀어 낸 막대는 바깥을 보고, 축 순서가 달라도 돌림이 맞다', () => {
    const square = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
    for (const [a, b, along] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]] as const) {
      const g = sweep(square, a, b, along, 0, 2);
      expect(windingAgrees(g)).toBe(true);
      // 옆면 법선은 단면 가운데(0.5, 0.5)에서 멀어지는 쪽
      const p = g.attribute('position');
      const n = g.attribute('normal');
      for (let i = 0; i < p.count; i++) {
        const d = [p.get(i, 0) - 0.5, p.get(i, 1) - 0.5, p.get(i, 2) - 0.5];
        d[along] = 0;
        const out = new Vector3(d[0], d[1], d[2]);
        expect(out.dot(new Vector3(n.get(i, 0), n.get(i, 1), n.get(i, 2)))).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('모양이 모두 유한하고 법선과 돌림이 맞다', () => {
    const shapes = windowGeometries();
    for (const [name, g] of Object.entries(shapes)) {
      const p = g.attribute('position').array;
      expect(p.length, name).toBeGreaterThan(0);
      expect(Array.from(p).every(Number.isFinite), name).toBe(true);
      expect(windingAgrees(g), name).toBe(true);
    }
  });

  it('창짝 둘은 다른 홈에 끼워져 닫으면 가운데서 겹치고, 유리는 벽 구멍 안에 있다', () => {
    // [움직이는 오른쪽(뒤) 짝: 바깥 홈, 고정된 앞 짝: 안쪽 홈]
    const [moving, fixed] = windowSashes();
    const h = WINDOW.sash.depth / 2;
    expect(moving.x + h).toBeLessThan(fixed.x - h);
    expect(moving.y[0]).toBeGreaterThan(fixed.y[0]);
    const frameX = [WINDOW.wallX - WINDOW.frame.depth[1], WINDOW.wallX - WINDOW.frame.depth[0]];
    for (const s of [moving, fixed]) {
      expect(s.x - h).toBeGreaterThan(frameX[0]);
      expect(s.x + h).toBeLessThan(frameX[1]);
      const g = sashGlass(s);
      expect(g.y[0]).toBeGreaterThan(WINDOW.y[0]);
      expect(g.y[1]).toBeLessThan(WINDOW.y[1]);
      expect(g.z[0]).toBeGreaterThan(WINDOW.z[0]);
      expect(g.z[1]).toBeLessThan(WINDOW.z[1]);
      expect(g.y[1] - g.y[0]).toBeGreaterThan(4);
    }
    // 처음엔 닫혀 있고, 닫으면 가운데서 겹친 선대 너비만큼 겹친다
    expect(WINDOW.sash.open).toBe(0);
    const [closedMoving, closedFixed] = windowSashes(0);
    expect(closedFixed.y[1] - closedMoving.y[0]).toBeCloseTo(WINDOW.sash.meeting);
    expect(fixed).toEqual(closedFixed);
    expect(windowSashes(1)[1]).toEqual(closedFixed);
  });

  it('끝까지 연 창: 오른쪽 짝이 앞 짝 뒤로 밀려 창틀 안에 있고, 창 뒤쪽이 트여 바람이 커튼 뒤 자락에 든다', () => {
    const before = windowOpenAmount();
    setWindowOpenAmount(1);
    const [moving, fixed] = windowSashes();
    const [closedMoving] = windowSashes(0);
    expect(moving.y[1] - moving.y[0]).toBeCloseTo(closedMoving.y[1] - closedMoving.y[0]);
    expect(moving.y[1]).toBeLessThan(closedMoving.y[1] - 4);
    expect(moving.y[0]).toBeGreaterThanOrEqual(WINDOW.y[0] + WINDOW.frame.base - 1e-6);
    expect(moving.y[1]).toBeLessThanOrEqual(fixed.y[1] + 1e-6);
    // 트인 자리: 창 뒤쪽, 커튼 뒤 자락 앞
    const open = windowOpening();
    expect(open.y[1] - open.y[0]).toBeGreaterThan(4);
    expect(open.y[0]).toBeGreaterThanOrEqual(fixed.y[1] - 1e-6);
    const panel = WINDOW.curtain.panels[1];
    expect(panel.y[0]).toBeLessThan(open.y[1]);
    expect(panel.y[1]).toBeGreaterThan(open.y[1]);
    // 트인 자리 앞의 바람이 닫힌 유리 앞보다 세다 (펄럭임이 자리마다 들쭉날쭉해 여러 때의 평균으로 본다)
    const out: [number, number, number] = [0, 0, 0];
    const average = (y: number) => {
      let sum = 0;
      for (let t = 0; t < 30; t += 0.25) {
        windAt(y, 8, t, 1, 1, out);
        sum += Math.abs(out[0]);
      }
      return sum;
    };
    try {
      expect(average((open.y[0] + open.y[1]) / 2)).toBeGreaterThan(average(fixed.y[0] + 1) * 2);
    } finally {
      setWindowOpenAmount(before);
    }
  });

  it('창은 벽 안팎을 넘지 않고 커튼 봉 아래, 커튼 걸린 자리 안쪽에 있다', () => {
    const g = windowGeometries().paint;
    const box = g.boundingBox;
    expect(box.min.x).toBeGreaterThanOrEqual(WINDOW.wallX - WINDOW.thickness);
    expect(box.max.x).toBeLessThanOrEqual(WINDOW.wallX + WINDOW.sill.reach + 1e-6);
    // 창턱 양끝은 몰딩보다 더 나온다
    expect(WINDOW.sill.overhang).toBeGreaterThan(WINDOW_TRIM.casing.width);
    expect(box.max.z).toBeLessThan(WINDOW.curtain.rodZ - 0.12);
  });
});

describe('창빛 가림 그림 (GPU)', () => {
  it('늘어진 커튼 그늘은 덮어 칠할 삼각형이고 비치는 몫만큼 어둡다', () => {
    const layer = shadowTriangles(null, null);
    expect(layer.count).toBeGreaterThan(0);
    expect(layer.count % 3).toBe(0);
    // 커튼 뒤에는 움직이는 오른쪽 짝 막대 테만 곱해 칠한다 (검게)
    expect(layer.count - layer.curtain).toBe(SASH_VERTICES);
    for (let i = layer.curtain; i < layer.count; i++) expect(layer.shades[i]).toBe(0);
    for (let i = 0; i < layer.curtain; i++) {
      expect(layer.shades[i]).toBeGreaterThan(0);
      expect(layer.shades[i]).toBeLessThanOrEqual(WINDOW.curtain.transmit + 1 / 255);
      expect(Number.isFinite(layer.positions[i * 2])).toBe(true);
      expect(Number.isFinite(layer.positions[i * 2 + 1])).toBe(true);
    }
  });

  it('잎은 가운데에서 부채꼴로, 가지는 사각형 둘로 곱해 칠한다', () => {
    const z = (WINDOW.z[0] + WINDOW.z[1]) / 2;
    const y = (WINDOW.y[0] + WINDOW.y[1]) / 2;
    const x = WINDOW.wallX - 5;
    const leaves = [x, y, z, x, y + 0.5, z, x, y + 0.5, z + 0.5, x, y, z + 0.5];
    const layer = shadowTriangles(null, { leaves, leafPoints: 4, twigs: [x, y, z, x, y + 1, z], twigWidth: [0.1], opacity: 0.6 });
    expect(layer.count - layer.curtain - SASH_VERTICES).toBe(2 * 3 + 4 * 3);
    for (let i = layer.curtain; i < layer.count - SASH_VERTICES; i++) expect(layer.shades[i]).toBeCloseTo(0.4, 2);
  });

  it('흐림 무게는 양쪽을 합쳐 1이다', () => {
    const weights = gaussianWeights(2);
    expect(weights.length).toBe(7);
    expect(weights[0] + 2 * weights.slice(1).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(weights[1]).toBeLessThan(weights[0]);
  });
});

describe('끌어 여닫는 창', () => {
  const settle = (state: SashState, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) stepSash(state, 1 / 60);
  };

  it('끄는 동안 손을 따라가고, 놓으면 조금 미끄러지다 서며, 양 끝을 넘지 않는다', () => {
    const state: SashState = { open: 1, speed: 0, target: 0.4 };
    settle(state, 0.5);
    expect(state.open).toBeCloseTo(0.4, 3);
    // 빠르게 끌다 놓으면 놓은 자리보다 조금 더 간다
    state.target = 0.2;
    stepSash(state, 1 / 60);
    stepSash(state, 1 / 60);
    const at = state.open;
    state.target = null;
    const still = stepSash(state, 1 / 60);
    expect(still).toBe(true);
    settle(state, 2);
    expect(state.open).toBeLessThan(at);
    expect(state.speed).toBe(0);
    expect(stepSash(state, 1 / 60)).toBe(false);
    // 끝 너머로 끌어도 0 ~ 1
    state.target = -3;
    settle(state, 0.5);
    expect(state.open).toBe(0);
    state.target = null;
    state.speed = 5;
    settle(state, 2);
    expect(state.open).toBeLessThanOrEqual(1);
    expect(state.open).toBeGreaterThan(0);
  });

  it('창을 여닫으면 오른쪽 짝·트인 자리·창짝 그늘이 따라가고, 다 닫으면 바람이 들지 않는다', () => {
    const before = windowOpenAmount();
    expect(before).toBe(WINDOW.sash.open);
    setWindowOpenAmount(-1);
    expect(windowOpenAmount()).toBe(0);
    expect(sashSlide()).toBeCloseTo(0, 6);
    // 닫힌 창은 트인 자리가 없고 바람도 없다
    const open = windowOpening();
    expect(open.y[1]).toBeLessThanOrEqual(open.y[0]);
    const out: [number, number, number] = [0, 0, 0];
    windAt(0, 8, 3, 1, 1, out);
    expect(out[0]).toBe(0);
    // 움직이는 짝 막대 그늘은 닫힌 자리에 있다
    const closedSash = shadowTriangles(null, null).positions.slice();
    setWindowOpenAmount(1);
    expect(sashSlide()).toBeLessThan(-4);
    expect(sashSlide()).toBeCloseTo(windowSashes(1)[0].y[0] - windowSashes(0)[0].y[0], 6);
    windAt(0, 8, 3, 1, 1, out);
    expect(out[0]).toBeGreaterThan(0);
    const layer = shadowTriangles(null, null);
    // 그늘 층 x(클립)는 창 면 y를 따른다: 열면 오른쪽 짝 막대가 앞으로 (클립 -x) 옮겨 간다
    expect(layer.positions[(layer.count - 1) * 2]).toBeLessThan(closedSash[(layer.count - 1) * 2]);
    setWindowOpenAmount(before);
  });

  it('움직이는 오른쪽 짝 모양은 닫힌 자리에 지어 두고 창틀 칠 메시에서 뺀다', () => {
    const shapes = windowGeometries();
    const [closed] = windowSashes(0);
    expect(shapes.sashPaint.boundingBox.min.y).toBeCloseTo(closed.y[0], 3);
    expect(shapes.sashPaint.boundingBox.max.y).toBeCloseTo(closed.y[1], 3);
  });
});
