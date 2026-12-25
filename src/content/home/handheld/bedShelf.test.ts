import { describe, expect, it, vi } from 'vitest';

// 시험 환경에는 캔버스가 없다: 그림은 빈 캔버스로, 그림 텍스처는 빈 값으로 둔다 (모양만 본다)
vi.mock('../canvasArt', async (orig) => ({ ...(await orig<typeof import('../canvasArt')>()), newCanvas: (width: number, height = width) => ({ width, height, getContext: () => null }) }));
vi.mock('./look/studentDesk', async (orig) => ({ ...(await orig<typeof import('./look/studentDesk')>()), textureOf: () => undefined }));
import type { Geometry } from '../../../lib/geometry';
import { Mesh } from '../../../lib/scene';
import { MAIN_CAMERA } from './cameraLayout';
import { CAMERA_LOOK } from './cameraLook';
import { DESK_LAYOUT } from './deskLayout';
import { lookCamera } from './graphics/gpu/homeCamera';
import { POSE } from './layout';
import { BED, headboardGeometry } from './look/bed';
import { BED_SHELF, FIGURE_HEIGHT, bedShelfNode, figureGeometry, shelfCassettesGeometry, shelfPlantGeometry } from './look/bedShelf';
import { DESK_FLOOR_Z } from './look/deskNodes';
import { FRAME, PRINTS, frameSize } from './look/frames';
import { POSTER_WALLS } from './look/posterWall';
import { ROOM } from './look/room';
import { DESK_EDGES } from './look/studentDesk';

type V = readonly [number, number, number];

function bounds(geometry: Geometry) {
  const p = geometry.attribute('position');
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.count; i++)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p.get(i, k));
      hi[k] = Math.max(hi[k], p.get(i, k));
    }
  return { lo, hi };
}

const spot = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
const [bedX, bedY] = spot('bed');
const [shelfX, shelfY, , , shelfLift = 0] = spot('bedShelf');
const { board } = BED_SHELF;
/** 바닥에서 잰 높이 → 뒤 벽 자리의 y (책상 윗면에서 잰 높이) */
const wallHeight = (z: number) => ROOM.floor + z;

describe('침대 머리판 (look/bed.ts)', () => {
  const { lo, hi } = bounds(headboardGeometry());

  it('치수대로이고, 매트리스 끝과 뒤 벽 사이에 들어가 구운 베개·이불(뒤 끝 y 10.16)에 닿지 않는다', () => {
    const { width, y, z } = BED.headboard;
    [-width / 2, y[0], z[0]].forEach((v, k) => expect(lo[k]).toBeCloseTo(v, 4));
    [width / 2, y[1], z[1]].forEach((v, k) => expect(hi[k]).toBeCloseTo(v, 4));
    expect(lo[1]).toBeGreaterThan(BED.length / 2 - 0.2);
    expect(bedY + hi[1]).toBeLessThan(ROOM.back);
  });

  it('책상과 오른쪽 벽에 닿지 않고, 매트리스보다 높고 벽의 포스터 아래 끝보다 낮다', () => {
    expect(bedX + lo[0]).toBeGreaterThan(DESK_EDGES.right);
    expect(bedX + hi[0]).toBeLessThan(ROOM.right - 0.15);
    expect(hi[2]).toBeGreaterThan(BED.duvet.top + 1);
    expect(wallHeight(hi[2])).toBeLessThan(spot('posterWallBackLow')[1] - POSTER_WALLS.posterWallBackLow.height / 2);
  });
});

describe('침대 머리맡 선반 (look/bedShelf.ts)', () => {
  const cassettes = bounds(shelfCassettesGeometry());
  const plant = bounds(shelfPlantGeometry());

  it('머리판 바로 위에 있고 액자·포스터 아래 끝, 책상, 오른쪽 벽과 겹치지 않는다', () => {
    expect(shelfY - BED_SHELF.cleat.height).toBeGreaterThan(wallHeight(BED.headboard.z[1]));
    expect(shelfY - wallHeight(BED.headboard.z[1])).toBeLessThan(1);
    const top = shelfY + board.thickness;
    expect(top).toBeLessThan(spot('posterWallBackLow')[1] - POSTER_WALLS.posterWallBackLow.height / 2);
    for (const { y, width, height } of PRINTS) expect(top).toBeLessThan(spot('framedPrints')[1] + y - frameSize(width, height).height / 2);
    expect(shelfX - board.length / 2).toBeGreaterThan(DESK_EDGES.right);
    expect(shelfX + board.length / 2).toBeLessThan(ROOM.right - 0.15);
  });

  it('물건은 판 위에 서고, 판 폭 안에서 서로 겹치지 않으며, 벽의 액자보다 앞이다', () => {
    const figure = bounds(figureGeometry());
    expect(figure.lo[1]).toBeCloseTo(0, 3);
    expect(figure.hi[1]).toBeCloseTo(FIGURE_HEIGHT, 2);
    expect(cassettes.lo[1]).toBeCloseTo(board.thickness, 4);
    expect(cassettes.lo[0]).toBeGreaterThan(-board.length / 2);
    // 돌려 놓은 피규어의 반지름
    const reach = Math.max(...[figure.lo[0], figure.hi[0], figure.lo[2], figure.hi[2]].map(Math.abs));
    expect(cassettes.hi[0]).toBeLessThan(BED_SHELF.figure.x - reach);
    expect(BED_SHELF.figure.x + reach).toBeLessThan(plant.lo[0] + 0.1);
    expect(plant.hi[0]).toBeLessThan(board.length / 2 + 0.2);
    for (const z of [cassettes.lo[2], BED_SHELF.figure.z - reach, plant.lo[2]]) expect(z + shelfLift).toBeGreaterThan(FRAME.depth);
    for (const z of [cassettes.hi[2], BED_SHELF.figure.z + reach]) expect(z).toBeLessThan(board.depth);
  });

  it('덩굴은 선반 밑으로 늘어지되 베개에 닿지 않고, 물건은 벽 조명과 위 선반보다 낮다', () => {
    expect(plant.lo[1]).toBeLessThan(-1);
    expect(shelfY + plant.lo[1]).toBeGreaterThan(wallHeight(BED.duvet.top + 0.4));
    expect(shelfY + Math.max(cassettes.hi[1], plant.hi[1], board.thickness + FIGURE_HEIGHT)).toBeLessThan(spot('wallLamp')[1] - 0.4);
    expect(spot('wallLamp')[1]).toBeLessThan(spot('wallShelf')[1]);
  });

  it('메시 넷으로 그린다', () => {
    let meshes = 0;
    bedShelfNode().traverse((node) => {
      if (node instanceof Mesh) meshes++;
    });
    expect(meshes).toBe(4);
  });

  it('카메라를 오른쪽 끝으로 돌리면 (위아래는 가운데부터 아래 끝까지) 선반 양 끝과 머리판이 화면에 들어온다', () => {
    const tilt = -POSE.tiltX;
    const toWorld = ([x, y, z]: V): V => [x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
    const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a: V): V => [a[0] / Math.hypot(...a), a[1] / Math.hypot(...a), a[2] / Math.hypot(...a)];
    const position = MAIN_CAMERA.position as V;
    const y = ROOM.back - 0.8;
    const points: V[] = [
      [shelfX - board.length / 2, y, DESK_FLOOR_Z + shelfY + 0.5],
      [shelfX + board.length / 2, y, DESK_FLOOR_Z + shelfY + 0.5],
      [bedX, bedY + BED.headboard.y[0], DESK_FLOOR_Z + wallHeight(BED.headboard.z[1] - 0.5)],
    ];
    for (const pitch of [0, CAMERA_LOOK.pitch[0]]) {
      const up = toWorld([0, 0, 1]);
      const forward = unit(sub([...lookCamera(position, MAIN_CAMERA.target as V, up, CAMERA_LOOK.yaw[0], pitch)] as unknown as V, position));
      const right = unit(cross(forward, up));
      const top = cross(right, forward);
      const halfY = Math.tan((MAIN_CAMERA.fovY * Math.PI) / 360);
      for (const point of points) {
        const d = sub(toWorld(point), position);
        const depth = dot(d, forward);
        expect(depth).toBeGreaterThan(0);
        expect(Math.abs(dot(d, right) / depth / (halfY * (4 / 3)))).toBeLessThan(1);
        expect(Math.abs(dot(d, top) / depth / halfY)).toBeLessThan(1);
      }
    }
  });
});
