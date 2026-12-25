import { afterAll, describe, expect, it, vi } from 'vitest';

// 시험 환경에는 캔버스가 없다: 그림은 빈 캔버스로, 그림 텍스처는 빈 값으로 둔다 (모양만 본다)
vi.mock('../canvasArt', async (orig) => ({ ...(await orig<typeof import('../canvasArt')>()), newCanvas: (width: number, height = width) => ({ width, height, getContext: () => null }) }));
vi.mock('./look/studentDesk', async (orig) => ({ ...(await orig<typeof import('./look/studentDesk')>()), textureOf: () => undefined }));
import type { Geometry } from '../../../lib/geometry';
import { Material } from '../../../lib/scene';
import { CURTAIN, curtainPanel } from './look/curtain';
import { hangingPlantGeometry } from './look/hangingPlant';
import { ROOM, WINDOW } from './look/room';
import { setWindowOpenAmount, windowOpenAmount } from './look/sash';
import { DECOR, bulbSpots, photoCorners, photoZ } from './look/stringLights';
import { DESK_EDGES } from './look/studentDesk';
import { BOOK_SHELF, RECORD_SHELF, WALL_FRAMES, WALL_PAPERS, WALL_RECORDS, WINDOW_WALL, bookShelfGeometry, bookShelfItems, bookShelfNodes, pieceHeight, recordShelfGeometry, recordShelfItems, shelfClockHands, wallCollageGeometry, wallFrameSize } from './look/windowWall';
import { WALL_ART, WALL_ART_CELLS } from './look/windowWallArt';
import { wallHeadphonesGeometry, PEGBOARD } from './look/pegboard';

/**
 * 2026-12-25에 놓은 자리 [x, y, 돌림, 크기]. 배치 파일은 사용자가 편집기로 고쳐 바로 반영하므로(M22) 지금 값 대신 이 자리로 본다
 */
const SPOTS = { stringLights: [-7.95, -2.2, 0.015, 0.9], recordShelf: [-9.97, -2.35], bookShelf: [-12.5, -4.8], wallHeadphones: [-12.42, -1.95] } as const;

/** 창 벽 위 네모 (기운 만큼 넓힌 상자) */
interface Rect {
  readonly name: string;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}
const rect = (name: string, x: number, y: number, width: number, height: number, turn = 0): Rect => {
  const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const [w, h] = [(width * c + height * s) / 2, (width * s + height * c) / 2];
  return { name, left: x - w, right: x + w, bottom: y - h, top: y + h };
};
/** 겹친 폭과 높이 가운데 작은 쪽 (안 겹치면 0) */
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom)));

const frames = WALL_FRAMES.map((f) => rect(f.cell, f.x, f.y, wallFrameSize(f).width, wallFrameSize(f).height, f.turn));
const papers = WALL_PAPERS.map((p) => rect(p.cell, p.x, p.y, p.width, pieceHeight(p), p.turn));
const records = WALL_RECORDS.map((r) => rect(r.cell, r.x, r.y, r.radius * 2, r.radius * 2));
const pairs = <T,>(list: readonly T[]) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));

describe('창문 아래 벽 꾸밈 (2026-12-25)', () => {
  it('그림 칸은 아틀라스 안에 있고 서로 겹치지 않는다', () => {
    const cells = Object.entries(WALL_ART_CELLS);
    for (const [name, c] of cells) {
      expect(c.x + c.w, name).toBeLessThanOrEqual(WALL_ART.width);
      expect(c.y + c.h, name).toBeLessThanOrEqual(WALL_ART.height);
    }
    for (const [[an, a], [bn, b]] of pairs(cells)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${an} / ${bn}`).toBe(true);
  });

  it('액자·종이·레코드판은 바닥 위, 책상 앞쪽 벽에 있고 커튼이 걸린 폭에서는 끝단 아래다', () => {
    for (const r of [...frames, ...papers, ...records]) {
      expect(r.bottom, r.name).toBeGreaterThan(ROOM.floor);
      expect(r.left, r.name).toBeGreaterThan(ROOM.front);
      expect(r.right, r.name).toBeLessThan(DESK_EDGES.front + 0.1);
      const [curtain] = WINDOW.curtain.panels;
      if (r.right > curtain.y[0] - 0.1) expect(r.top, r.name).toBeLessThan(WINDOW.curtain.hemZ - 0.2);
      // 창턱과 몰딩에 닿지 않는다
      if (r.top > WINDOW.z[0] - 0.5) expect(r.right, r.name).toBeLessThan(WINDOW.y[0] - WINDOW.sill.overhang);
    }
  });

  it('액자끼리는 겹치지 않고, 종이는 액자 밑에 숨지 않으며, 종이끼리는 모서리만 스친다', () => {
    for (const [a, b] of pairs(frames)) expect(overlap(a, b), `${a.name} / ${b.name}`).toBe(0);
    for (const p of papers) for (const f of frames) expect(overlap(p, f), `${p.name} / ${f.name}`).toBeLessThan(0.05);
    for (const [a, b] of pairs(papers)) expect(overlap(a, b), `${a.name} / ${b.name}`).toBeLessThan(0.09);
    for (const p of papers) for (const r of records) expect(overlap(p, r), `${p.name} / ${r.name}`).toBeLessThan(0.09);
  });

  it('겹친 장이 깜박이지 않게 깊이가 갈린다: 종이 < 액자 그림 < 액자 테, 레코드판은 액자 테 뒤', () => {
    const { paper, frame, recordGap } = WINDOW_WALL;
    const last = paper.gap + (WALL_PAPERS.length - 1) * paper.layer;
    expect(paper.layer).toBeGreaterThan(0.001);
    expect(last).toBeLessThan(frame.depth);
    expect(frame.sheet).toBeLessThan(frame.art);
    expect(frame.art).toBeLessThan(frame.depth);
    expect(recordGap).toBeLessThan(frame.sheet);
    const box = wallCollageGeometry().boundingBox;
    expect(box.min.z).toBeGreaterThanOrEqual(0);
    expect(box.max.z).toBeLessThanOrEqual(frame.depth + 1e-6);
  });

  it('꼬마전구 줄에 건 사진은 액자 위에 걸치면 테보다 앞에 있고, 전구는 액자에 닿지 않는다', () => {
    const [x, y, turn, scale] = SPOTS.stringLights;
    const onWall = (px: number, py: number) => [x + (px * Math.cos(turn) - py * Math.sin(turn)) * scale, y + (px * Math.sin(turn) + py * Math.cos(turn)) * scale] as const;
    DECOR.photos.forEach((_, i) => {
      const corners = photoCorners(i).map(([px, py]) => onWall(px, py));
      const r: Rect = { name: `사진 ${i}`, left: Math.min(...corners.map((c) => c[0])), right: Math.max(...corners.map((c) => c[0])), bottom: Math.min(...corners.map((c) => c[1])), top: Math.max(...corners.map((c) => c[1])) };
      if (frames.some((f) => overlap(r, f) > 0)) expect(photoZ(i) * scale).toBeGreaterThan(WINDOW_WALL.frame.depth);
      for (const p of papers) expect(overlap(r, p), `${r.name} / ${p.name}`).toBe(0);
    });
    for (const bulb of bulbSpots()) {
      const [bx, by] = onWall(bulb.x, bulb.y);
      const r = rect('전구', bx, by, 0.12, 0.2);
      for (const f of frames) expect(overlap(r, f), f.name).toBe(0);
    }
    const [tx, ty] = onWall(...DECOR.ticket.at);
    const ticket = rect('비행기표', tx, ty, DECOR.ticket.width * scale, DECOR.ticket.height * scale, DECOR.ticket.turn);
    for (const r of [...frames, ...papers]) expect(overlap(ticket, r), r.name).toBe(0);
  });

  it('선반 물건은 판 위에 서 있고 벽을 뚫지 않으며, 판은 액자와 겹치지 않는다', () => {
    const solid: [string, Geometry, number, readonly [number, number]][] = [
      ['레코드 선반', recordShelfGeometry(), RECORD_SHELF.length, SPOTS.recordShelf],
      ['책 선반', bookShelfGeometry(), BOOK_SHELF.length, SPOTS.bookShelf],
    ];
    for (const [name, geometry, length, [sx, sy]] of solid) {
      const box = geometry.boundingBox;
      expect(box.min.y, name).toBeCloseTo(-WINDOW_WALL.board, 5);
      expect(box.min.z, name).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.z, name).toBeLessThanOrEqual(WINDOW_WALL.depth + 1e-6);
      expect(box.max.x, name).toBeLessThanOrEqual(length / 2 + 1e-6);
      const board = rect(name, sx, sy - WINDOW_WALL.board / 2, length, WINDOW_WALL.board);
      for (const f of frames) expect(overlap(board, f), `${name} / ${f.name}`).toBe(0);
    }
    for (const items of [recordShelfItems(), bookShelfItems()]) {
      expect(items.boundingBox.min.y).toBeGreaterThan(-0.01);
      expect(items.boundingBox.max.z).toBeLessThan(WINDOW_WALL.depth);
    }
    const headphones = wallHeadphonesGeometry(PEGBOARD.wallHeadphones).boundingBox;
    expect(headphones.min.z).toBeGreaterThan(0);
  });

  it('선반 화분의 덩굴은 선반 판을 뚫지 않는다', () => {
    for (const [shape, x, length] of [[RECORD_SHELF.plant, RECORD_SHELF.plantX, RECORD_SHELF.length], [BOOK_SHELF.plant, BOOK_SHELF.plantX, BOOK_SHELF.length]] as const) {
      const geometry = hangingPlantGeometry(shape);
      const p = geometry.attribute('position');
      let inside = 0;
      for (let i = 0; i < p.count; i++) {
        const [px, py, pz] = [p.get(i, 0) + x, p.get(i, 1), p.get(i, 2)];
        expect(pz).toBeGreaterThan(-1e-6);
        if (Math.abs(px) < length / 2 && py < -0.005 && py > -WINDOW_WALL.board && pz < WINDOW_WALL.depth - 0.02) inside++;
      }
      expect(inside / p.count).toBeLessThan(0.01);
      expect(geometry.boundingBox.min.y).toBeLessThan(-0.5);
      expect(p.count / 3).toBeLessThan(4500);
    }
  });

  it('돌린 의자에 걸친 옷(기둥에서 약 41cm)이 선반에 닿지 않는다', () => {
    // 의자 기둥 자리 (방 좌표 x, y)와 옷이 도는 반지름 (월드, 옷 모델의 가장 먼 점)
    const [chairX, chairY, sweep] = [-3.2, -6, 4.55];
    for (const [[x], length] of [[SPOTS.recordShelf, RECORD_SHELF.length], [SPOTS.bookShelf, BOOK_SHELF.length]] as const) {
      const far = Math.hypot(WINDOW.wallX + WINDOW_WALL.depth - chairX, x + length / 2 - chairY);
      expect(far).toBeGreaterThan(sweep);
    }
  });

  it('탁상시계 바늘은 시각을 가리키고 분이 바뀔 때만 움직인다', () => {
    const { update, group } = bookShelfNodes();
    expect(group.name).toBe('bookShelf');
    update(new Date(2026, 11, 25, 3, 0));
    expect(update(new Date(2026, 11, 25, 3, 0, 40))).toBe(false);
    expect(update(new Date(2026, 11, 25, 3, 1))).toBe(true);
    // 여섯 시: 시침은 아래, 분침은 위
    const box = shelfClockHands(new Date(2026, 11, 25, 6, 0)).boundingBox;
    expect(box.max.y).toBeCloseTo(BOOK_SHELF.clock.minute, 5);
    expect(box.min.y).toBeCloseTo(-BOOK_SHELF.clock.hour, 5);
    expect(BOOK_SHELF.clock.minute).toBeLessThan(BOOK_SHELF.clock.size / 2);
  });
});

describe('바람에 날리는 커튼과 창문 아래 벽', () => {
  const before = windowOpenAmount();
  afterAll(() => setWindowOpenAmount(before));

  it('창을 끝까지 열어 휘날려도 앞 자락이 액자 테를 스치지 않는다', () => {
    setWindowOpenAmount(1);
    const [spec] = WINDOW.curtain.panels;
    const panel = curtainPanel(spec.y[0], spec.y[1], spec.fold, spec.depth, 3, 1, new Material('pbr'));
    const front = WINDOW.wallX + WINDOW_WALL.frame.depth;
    expect(CURTAIN.sim.wallGap).toBeGreaterThan(WINDOW_WALL.frame.depth);
    for (let t = 0, i = 0; t < 14; t += 1 / 60, i++) {
      panel.update(t);
      if (i % 30) continue;
      const p = panel.mesh.geometry.attribute('position');
      for (let k = 0; k < p.count; k++) {
        const [x, y, z] = [p.get(k, 0) + WINDOW.curtain.x, p.get(k, 1), p.get(k, 2)];
        if (frames.some((f) => y > f.left && y < f.right && z < f.top)) expect(x).toBeGreaterThan(front);
      }
    }
  });
});
