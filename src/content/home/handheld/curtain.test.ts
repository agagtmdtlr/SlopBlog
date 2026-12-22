import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Material } from '../../../lib/scene';
import { CURTAIN, type CurtainPanel, curtainPanel, gust, windAt } from './look/curtain';
import { WINDOW } from './look/room';
import { setWindowOpenAmount, windowOpenAmount } from './look/sash';
import { drawWeaveNormals, repeatTile, weaveField } from './look/curtainWeave';
import { DESK } from './look/studentDesk';
import { HOME_TUNING } from './tuning';

const make = () => WINDOW.curtain.panels.map((p, i) => curtainPanel(p.y[0], p.y[1], p.fold, p.depth, i * 7 + 3, i ? CURTAIN.gatheredSway : 1, new Material('pbr')));
const panels = make();
/** 천 시뮬레이션은 앞 모양을 이어 가므로 화면처럼 초당 60번씩 시각을 넘긴다 */
const clock = new Map<CurtainPanel, number>();
function run(panel: CurtainPanel, until: number): void {
  let t = clock.get(panel) ?? 0;
  for (; t <= until; t += 1 / 60) panel.update(t);
  clock.set(panel, t);
}
const normals = (i: number) => panels[i].mesh.geometry.attribute('normal').array as Float32Array;

/** 판 좌표로 옮긴 자리 (자락은 `WINDOW.curtain.x`에 걸린다) */
function points(i: number, panel: CurtainPanel = panels[i]): [number, number, number][] {
  const p = panel.mesh.geometry.attribute('position').array as Float32Array;
  const out: [number, number, number][] = [];
  for (let k = 0; k < p.length; k += 3) out.push([p[k] + WINDOW.curtain.x, p[k + 1], p[k + 2]]);
  return out;
}

describe('창가 커튼', () => {
  // 바람은 창이 열려야 든다 (처음엔 닫혀 있다): 휘날리는 모습은 끝까지 연 창으로 본다
  const before = windowOpenAmount();
  beforeAll(() => setWindowOpenAmount(1));
  afterAll(() => setWindowOpenAmount(before));

  it('바람의 세기는 0 ~ 1이다', () => {
    for (let s = 0; s < 120; s += 0.37) {
      expect(gust(s)).toBeGreaterThanOrEqual(0);
      expect(gust(s)).toBeLessThanOrEqual(1);
    }
  });

  for (const time of [null, 3, 7.5, 12]) {
    it(`벽·창턱을 뚫지 않고 봉과 아랫단 사이에 걸린다 (${time === null ? '바람 없음' : `${time}초`})`, () => {
      panels.forEach((panel, i) => {
        if (time !== null) run(panel, time);
        for (const [x, y, z] of points(i)) {
          expect(x).toBeGreaterThan(WINDOW.wallX + 0.05);
          // 방 쪽으로는 걸린 자리에서 `reach`와 주름 깊이만큼까지만 나간다 (옆 의자 등받이에 닿지 않게)
          expect(x).toBeLessThan(WINDOW.curtain.x + CURTAIN.sim.reach + 0.7);
          expect(z).toBeLessThanOrEqual(WINDOW.curtain.rodZ + 1e-6);
          expect(z).toBeGreaterThanOrEqual(WINDOW.curtain.hemZ - 1e-6);
          // 창턱 높이 아래, 창턱 앞뒤 범위 안이면 창턱 앞 끝보다 방 쪽이다
          const sillY = y > WINDOW.y[0] - WINDOW.sill.overhang && y < WINDOW.y[1] + WINDOW.sill.overhang;
          if (sillY && z <= WINDOW.z[0] + WINDOW.sill.rise) expect(x).toBeGreaterThan(WINDOW.wallX + WINDOW.sill.reach);
        }
      });
    });
  }

  it('법선은 단위 길이이고 대체로 방 쪽을 본다', () => {
    panels.forEach((panel, i) => {
      run(panel, 15);
      const n = normals(i);
      let toRoom = 0;
      for (let k = 0; k < n.length; k += 3) {
        expect(Math.hypot(n[k], n[k + 1], n[k + 2])).toBeCloseTo(1, 4);
        toRoom += n[k];
      }
      expect(toRoom / (n.length / 3)).toBeGreaterThan(0.3);
    });
  });

  it('바람은 아랫단을 방 쪽으로 밀었다 놓고, 봉에 걸린 줄은 그대로다', () => {
    const [panel] = make();
    const rest = Float32Array.from(panel.mesh.geometry.attribute('position').array);
    const { cloth } = panel;
    const columns = cloth.columns + 1;
    let most = 0;
    let least = Number.POSITIVE_INFINITY;
    for (let t = 0; t < 40; t += 1 / 60) {
      panel.update(t);
      if (t < 2) continue;
      let hem = 0;
      for (let i = 0; i < columns; i++) hem += cloth.x[i] - cloth.restX[i];
      most = Math.max(most, hem / columns);
      least = Math.min(least, hem / columns);
    }
    // 세찰 때는 아랫단이 눈에 띄게(5cm 넘게) 밀리고, 잦아들면 거의 제자리로 돌아온다
    expect(most).toBeGreaterThan(0.6);
    expect(least).toBeLessThan(0.4);
    // 봉 줄은 움직이지 않는다
    const moved = panel.mesh.geometry.attribute('position').array;
    const fine = Math.round((6.2 / 1.4) * CURTAIN.foldSegments) + 1;
    const top = CURTAIN.rows * fine;
    for (let i = 0; i < fine; i++) expect(Math.abs(moved[(top + i) * 3] - rest[(top + i) * 3])).toBeLessThan(0.02);
  });

  it('제 무게에 늘어나지 않고, 오래 멈췄다 돌아와도 튀지 않는다', () => {
    const [panel] = make();
    for (let t = 0; t < 5; t += 1 / 60) panel.update(t);
    // 탭을 닫았다 한참 뒤에 다시 연 때
    panel.update(500);
    panel.update(500 + 1 / 60);
    for (const [x, , z] of points(0, panel)) {
      expect(Number.isFinite(x)).toBe(true);
      expect(z).toBeGreaterThanOrEqual(WINDOW.curtain.hemZ - 0.02);
    }
  });
});

describe('커튼 갱신 나누기 (프로파일러 구간)', () => {
  it('simulate 뒤 drape는 update와 같은 모양을 짓는다', () => {
    const [a] = make();
    const [b] = make();
    for (let t = 0; t <= 2; t += 1 / 60) {
      a.update(t);
      b.simulate(t);
      b.drape();
    }
    expect(points(0, b)).toEqual(points(0, a));
  });
});

describe('커튼 면 결 노멀 맵', () => {
  const field = weaveField();
  const tile = CURTAIN.weaveTile * DESK.metersPerUnit;

  it('되풀이 이음매에서도 높이가 안쪽만큼만 바뀐다', () => {
    const { size, height } = field;
    let inner = 0;
    let seam = 0;
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size - 1; i++) inner = Math.max(inner, Math.abs(height[j * size + i + 1] - height[j * size + i]));
      seam = Math.max(seam, Math.abs(height[j * size] - height[j * size + size - 1]));
    }
    for (let i = 0; i < size; i++) seam = Math.max(seam, Math.abs(height[i] - height[(size - 1) * size + i]));
    expect(seam).toBeLessThanOrEqual(inner);
  });

  it('법선은 앞을 보고, 올이 실제로 빛을 기울인다', () => {
    const bytes = drawWeaveNormals(tile, field);
    let tilted = 0;
    for (let k = 0; k < bytes.length; k += 4) {
      expect(bytes[k + 2]).toBeGreaterThan(200);
      if (Math.abs(bytes[k] - 128) > 20 || Math.abs(bytes[k + 1] - 128) > 20) tilted++;
    }
    expect(tilted / (bytes.length / 4)).toBeGreaterThan(0.2);
  });

  it('날염 무늬 넓이에 맞춰 이어 붙여도 칸마다 같은 결이다', () => {
    const tile = Uint8Array.from({ length: 2 * 2 * 4 }, (_, i) => i);
    const out = repeatTile(tile, 2, 2);
    expect(out.length).toBe(4 * 4 * 4);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) for (let c = 0; c < 4; c++) expect(out[(j * 4 + i) * 4 + c]).toBe(tile[((j % 2) * 2 + (i % 2)) * 4 + c]);
  });

  it('세기를 편집기에서 바꾼다', () => {
    expect(HOME_TUNING.get('curtain', 'weave')).toBe(1);
  });
});

describe('열린 정도에 따른 바람', () => {
  it('활짝 열수록 같은 자리의 바람이 세다', () => {
    const before = windowOpenAmount();
    const out: [number, number, number] = [0, 0, 0];
    const at = (open: number) => {
      setWindowOpenAmount(open);
      let sum = 0;
      for (let s = 0; s < 60; s += 0.5) {
        windAt(-4, 8, s, 1, 1, out);
        sum += Math.abs(out[0]);
      }
      return sum;
    };
    const half = at(0.5);
    const full = at(1);
    expect(full).toBeGreaterThan(half * 1.2);
    setWindowOpenAmount(before);
  });
});

describe('닫힌 창 앞 커튼', () => {
  it('창이 닫혀 있으면 바람이 들지 않아 커튼이 늘어진 채 가만히 있다', () => {
    const before = windowOpenAmount();
    setWindowOpenAmount(0);
    const out: [number, number, number] = [1, 1, 1];
    for (const y of [-10, -6, -2, 1, 3]) {
      windAt(y, 8, 3.3, 1, 1, out);
      expect(out[0]).toBe(0);
      expect(out[1]).toBe(0);
    }
    const [panel] = make();
    const rest = Float32Array.from(panel.mesh.geometry.attribute('position').array);
    for (let t = 0; t < 6; t += 1 / 60) panel.update(t);
    const moved = panel.mesh.geometry.attribute('position').array;
    let most = 0;
    for (let k = 0; k < rest.length; k++) most = Math.max(most, Math.abs(moved[k] - rest[k]));
    expect(most).toBeLessThan(0.02);
    setWindowOpenAmount(before);
  });
});
