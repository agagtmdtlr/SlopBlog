import { describe, expect, it, vi } from 'vitest';

// 시험 환경에는 캔버스가 없다: 그림은 빈 캔버스로, 그림 텍스처는 빈 값으로 둔다 (모양만 본다)
vi.mock('../canvasArt', async (orig) => ({ ...(await orig<typeof import('../canvasArt')>()), newCanvas: (width: number, height = width) => ({ width, height, getContext: () => null }) }));
vi.mock('./look/studentDesk', async (orig) => ({ ...(await orig<typeof import('./look/studentDesk')>()), textureOf: () => undefined }));
import type { Geometry } from '../../../lib/geometry';
import { panelingPixels } from './deskPaint';
import { AIRCON, hosePath, hoseX } from './look/aircon';
import { FRAME, PRINTS, frameGeometry, frameSize, printGeometry } from './look/frames';
import { HANGING_PLANT, hangingPlantGeometry } from './look/hangingPlant';
import { MEDIA } from './look/mediaProps';
import { PEGBOARD, pegboardFront, pegboardItems } from './look/pegboard';
import { POSTER } from './look/poster';
import { POSTER_WALL, POSTER_WALLS, posterCellUv, posterWallLayout } from './look/posterWall';
import { ROOM, WINDOW } from './look/room';
import { WALL_CLOCK, clockHands } from './look/wallClock';
import { WALL_GLOW } from './look/wallGlow';

/** 벽면의 사각형 (x 좌우, y 책상 윗면에서 잰 높이) */
interface Rect {
  readonly name: string;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/**
 * 2026-12-25에 놓은 자리 [x, y, 돌림, 크기]. 배치 파일은 사용자가 편집기로 고쳐 바로 반영하므로(M22) 지금 값 대신 이 자리로 본다
 * (모양 치수를 바꿀 때 서로 겹치게 되지 않는지)
 */
const SPOTS: Readonly<Record<string, readonly [number, number, number, number]>> = {
  aircon: [-1.95, 13.0, 0, 1],
  pegboard: [-3.86, 6.4, 0, 1],
  ringsPoster: [0.76, 7.7, 0, 1],
  heroPoster: [5.67, 7.55, 0, 1.05],
  hangingPlant: [8.95, 8.2, 0, 1],
  smallPoster: [4.6, 13.0, 0, 1],
  wallClock: [7.35, 13.0, 0, 1],
  framedPrints: [10.85, 4.05, 0, 1],
  wallShelf: [14.7, 8.0, 0, 1],
  posterWallBackLow: [16.8, 3.9, 0, 1],
  posterWallBackHigh: [14.2, 12.9, 0, 1],
};
const spot = (id: string) => SPOTS[id];
/** 배치 자리에 놓은 가로 `w` × 세로 `h` 상자 (가운데 `cx`, `cy`는 소품 좌표) */
const rect = (name: string, id: string, w: number, h: number, cx = 0, cy = 0): Rect => {
  const [x, y, , scale] = spot(id);
  return { name, left: x + (cx - w / 2) * scale, right: x + (cx + w / 2) * scale, bottom: y + (cy - h / 2) * scale, top: y + (cy + h / 2) * scale };
};
const apart = (a: Rect, b: Rect) => a.right <= b.left || b.right <= a.left || a.top <= b.bottom || b.top <= a.bottom;

const poster = frameSize(POSTER.width, POSTER.height);
const small = frameSize(POSTER.small.width, POSTER.small.height);
const clock = frameSize(WALL_CLOCK.face, WALL_CLOCK.face);
const mounted: Rect[] = [
  rect('에어컨', 'aircon', AIRCON.width, AIRCON.height),
  rect('배관 덮개', 'aircon', AIRCON.hose.cover * 2, AIRCON.hose.drop + AIRCON.hose.cover, hoseX(), -AIRCON.height / 2 - (AIRCON.hose.drop + AIRCON.hose.cover) / 2),
  rect('타공판', 'pegboard', PEGBOARD.width, PEGBOARD.height),
  rect('고리 포스터', 'ringsPoster', poster.width, poster.height),
  rect('로켓 포스터', 'heroPoster', poster.width, poster.height),
  rect('작은 포스터', 'smallPoster', small.width, small.height),
  rect('벽시계', 'wallClock', clock.width, clock.height),
  rect('화분', 'hangingPlant', HANGING_PLANT.pot.top * 2, HANGING_PLANT.pot.height, 0, HANGING_PLANT.pot.height / 2),
  rect('선반', 'wallShelf', MEDIA.shelf.length, MEDIA.shelf.board, 0, MEDIA.shelf.board / 2),
  ...PRINTS.map((p, i) => {
    const { width, height } = frameSize(p.width, p.height);
    return rect(`작은 액자 ${i}`, 'framedPrints', width, height, p.x, p.y);
  }),
];

const boundsOf = (geometry: Geometry) => geometry.boundingBox;

describe('모니터 뒤 벽 구성 (2026-12-25)', () => {
  it('벽에 단 것은 벽 안에 있고 서로 겹치지 않는다', () => {
    for (const r of mounted) {
      expect(r.left, r.name).toBeGreaterThan(ROOM.left);
      expect(r.right, r.name).toBeLessThan(ROOM.right);
      expect(r.bottom, r.name).toBeGreaterThan(0);
      expect(r.top, r.name).toBeLessThan(ROOM.ceiling);
    }
    mounted.forEach((a, i) => mounted.slice(i + 1).forEach((b) => expect(apart(a, b), `${a.name} / ${b.name}`).toBe(true)));
  });

  it('포스터 무더기는 액자·화분·선반을 덮지 않는다', () => {
    for (const id of ['posterWallBackLow', 'posterWallBackHigh']) {
      const pile = rect(id, id, POSTER_WALLS[id].width, POSTER_WALLS[id].height);
      for (const r of mounted) expect(apart(pile, r), `${id} / ${r.name}`).toBe(true);
    }
  });

  it('에어컨 배관은 창 쪽 끝에서 내려가고, 몸통과 덮개는 걷어 둔 커튼에 닿지 않는다', () => {
    const [x, , , scale] = spot('aircon');
    expect(hoseX()).toBeLessThan(0);
    for (const p of hosePath().getPoints(20)) expect(p.x).toBeLessThan(0);
    const curtain = WINDOW.curtain.x + Math.max(...WINDOW.curtain.panels.map((p) => p.depth));
    expect(x - (AIRCON.width / 2) * scale).toBeGreaterThan(curtain);
    expect(x + (hoseX() - AIRCON.hose.cover) * scale).toBeGreaterThan(curtain);
  });

  it('액자는 그림 둘레에 테를 두르고, 그림은 대지보다 앞·테보다 뒤에 있다', () => {
    const outer = frameSize(3, 2);
    const box = boundsOf(frameGeometry(3, 2));
    expect(box.max.x - box.min.x).toBeCloseTo(outer.width);
    expect(box.max.y - box.min.y).toBeCloseTo(outer.height);
    expect(box.min.z).toBeCloseTo(0);
    expect(FRAME.sheet).toBeLessThan(FRAME.art);
    expect(FRAME.art).toBeLessThan(FRAME.depth);
  });

  it('작은 액자 그림은 고른 아틀라스 칸 안의 uv만 쓴다', () => {
    const uv = printGeometry(PRINTS).attribute('uv');
    const per = uv.count / PRINTS.length;
    PRINTS.forEach(({ cell }, k) => {
      expect(cell).toBeLessThan(POSTER_WALL.grid[0] * POSTER_WALL.grid[1]);
      const [u0, v0, u1, v1] = posterCellUv(cell);
      for (let i = k * per; i < (k + 1) * per; i++) {
        expect(uv.get(i, 0)).toBeGreaterThan(u0);
        expect(uv.get(i, 0)).toBeLessThan(u1);
        expect(uv.get(i, 1)).toBeGreaterThan(v0);
        expect(uv.get(i, 1)).toBeLessThan(v1);
      }
    });
  });

  it('타공판 물건은 판 앞에 있고 판 밖으로 나가지 않는다', () => {
    const box = boundsOf(pegboardItems());
    expect(box.min.z).toBeGreaterThan(PEGBOARD.gap);
    expect(box.max.z).toBeLessThan(pegboardFront() + 1);
    expect(box.min.x).toBeGreaterThan(-PEGBOARD.width / 2);
    expect(box.max.x).toBeLessThan(PEGBOARD.width / 2);
    expect(box.min.y).toBeGreaterThan(-PEGBOARD.height / 2);
    expect(box.max.y).toBeLessThan(PEGBOARD.height / 2);
  });

  it('벽시계 바늘은 시각을 가리키고 숫자판 안에 있다', () => {
    const three = clockHands(new Date(2026, 11, 25, 15, 0));
    expect(three.hour).toBeCloseTo(Math.PI / 2);
    expect(three.minute).toBeCloseTo(0);
    const half = clockHands(new Date(2026, 11, 25, 6, 30));
    expect(half.hour).toBeCloseTo((6.5 / 12) * Math.PI * 2);
    expect(half.minute).toBeCloseTo(Math.PI);
    expect(WALL_CLOCK.minute[0]).toBeLessThan(WALL_CLOCK.face / 2);
  });

  it('덩굴은 벽 속으로 들어가지 않고 화분 아래로 늘어진다', () => {
    const geometry = hangingPlantGeometry();
    const box = boundsOf(geometry);
    expect(box.min.z).toBeGreaterThan(-1e-6);
    expect(box.min.y).toBeLessThan(-2);
    expect(geometry.attribute('position').count / 3).toBeLessThan(6000);
  });

  it('번지는 빛 판은 포스터 무더기의 가장 앞 장보다 앞이고 액자 테보다 뒤다', () => {
    for (const area of Object.values(POSTER_WALLS)) {
      const front = POSTER_WALL.gap + posterWallLayout(area.width, area.height, area.seed).length * POSTER_WALL.layer;
      expect(WALL_GLOW.gap).toBeGreaterThan(front);
    }
    expect(WALL_GLOW.gap).toBeLessThan(FRAME.depth);
  });

  it('나무 널 그림은 불투명하고, 널 사이 홈이 널 가운데보다 어둡다', () => {
    const size = 128;
    const pixels = panelingPixels(size);
    const mean = (x: number) => {
      let sum = 0;
      for (let y = 0; y < size; y++) sum += pixels[(y * size + x) * 4];
      return sum / size;
    };
    expect(pixels[3]).toBe(255);
    expect(mean(0)).toBeLessThan(mean(6) * 0.6);
  });
});
