import { describe, expect, it } from 'vitest';
import { MAIN_CAMERA } from './cameraLayout';
import { CAMERA_LOOK } from './cameraLook';
import { DESK_LAYOUT } from './deskLayout';
import { lookCamera } from './graphics/gpu/homeCamera';
import { POSE } from './layout';
import { DESK_FLOOR_Z } from './look/deskNodes';
import { spotPose } from './look/deskSpaces';
import { POSTER_WALL, POSTER_WALLS, posterWallGeometry, posterWallLayout } from './look/posterWall';
import { ROOM } from './look/room';

type V = [number, number, number];

describe('침대 쪽 벽 포스터 무더기 (look/posterWall.ts)', () => {
  const walls = DESK_LAYOUT.objects.filter((o) => o.kind === 'posterWall');

  it('세 무더기(오른쪽 벽, 뒤 벽 선반 아래·위)를 합쳐 수십 장이고, 장마다 무더기 넓이 안에 있다', () => {
    expect(walls.map((o) => o.id).sort()).toEqual(['posterWallBackHigh', 'posterWallBackLow', 'posterWallSide']);
    let total = 0;
    for (const { id } of walls) {
      const area = POSTER_WALLS[id];
      const slots = posterWallLayout(area.width, area.height, area.seed);
      total += slots.length;
      for (const s of slots) {
        const c = Math.abs(Math.cos(s.turn));
        const sn = Math.abs(Math.sin(s.turn));
        const rx = (s.width * c + s.height * sn) / 2;
        const ry = (s.width * sn + s.height * c) / 2;
        expect(Math.abs(s.x) + rx).toBeLessThanOrEqual(area.width / 2 + 1e-9);
        expect(Math.abs(s.y) + ry).toBeLessThanOrEqual(area.height / 2 + 1e-9);
        expect(Math.abs(s.turn)).toBeLessThan(POSTER_WALL.tilt * 1.6 + 1e-9);
      }
      // 한 메시: 장마다 삼각형 여덟
      expect(posterWallGeometry(slots).attribute('position').count).toBe(slots.length * 8 * 3);
    }
    expect(total).toBeGreaterThanOrEqual(30);
  });

  it('무더기는 벽 안(모서리·천장 넘지 않음)이고 베개·이불보다 높으며, 뒤 벽 둘은 선반을 피한다', () => {
    const shelf = DESK_LAYOUT.objects.find((o) => o.kind === 'wallShelf')!.spot;
    const floorZ = DESK_FLOOR_Z;
    for (const { id, space, spot } of walls) {
      const area = POSTER_WALLS[id];
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const [x, y] = [spot[0] + (dx * area.width) / 2, spot[1] + (dy * area.height) / 2];
        const p = spotPose(space as 'wall' | 'rightWall', [x, y, 0, 1, 0], floorZ).position;
        expect(p[0]).toBeLessThanOrEqual(ROOM.right + 1e-9);
        expect(p[1]).toBeLessThanOrEqual(ROOM.back + 1e-9);
        expect(p[2] - floorZ).toBeLessThan(ROOM.ceiling);
        // 바닥에서 잰 높이가 베개·이불 윗면(약 7.2)보다 높다
        expect(p[2] - floorZ - ROOM.floor).toBeGreaterThan(7.6);
      }
      // 뒤 벽 무더기는 선반 판 밑(선반 y)보다 아래이거나 선반 위 테이프(약 2.4)보다 위
      if (space === 'wall') {
        const bottom = spot[1] - area.height / 2;
        const top = spot[1] + area.height / 2;
        expect(top <= shelf[1] || bottom >= shelf[1] + 2.4, id).toBe(true);
      }
    }
  });

  it('오른쪽 끝까지 위로 돌리면 선반 위 무더기 가운데와 오른쪽 벽 무더기의 모서리 쪽이 화면에 들어온다', () => {
    const t = -POSE.tiltX;
    const toWorld = ([x, y, z]: V): V => [x, y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
    const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a: V): V => {
      const l = Math.hypot(...a);
      return [a[0] / l, a[1] / l, a[2] / l];
    };
    const position = MAIN_CAMERA.position as V;
    const up = toWorld([0, 0, 1]);
    const forward = unit(sub([...lookCamera(position, MAIN_CAMERA.target as V, up, CAMERA_LOOK.yaw[0], CAMERA_LOOK.pitch[1])] as V, position));
    const right = unit(cross(forward, up));
    const top = cross(right, forward);
    const halfY = Math.tan((MAIN_CAMERA.fovY * Math.PI) / 360);
    for (const { id, space, spot } of walls) {
      if (id === 'posterWallBackLow') continue;
      // 오른쪽 벽은 뒤 벽 모서리 쪽 끝, 뒤 벽은 가운데
      const x = space === 'rightWall' ? spot[0] - POSTER_WALLS.posterWallSide.width / 4 : spot[0];
      const d = sub(toWorld(spotPose(space as 'wall' | 'rightWall', [x, spot[1], 0, 1, 0], DESK_FLOOR_Z).position as V), position);
      const depth = dot(d, forward);
      expect(Math.abs(dot(d, right) / depth / (halfY * (4 / 3)))).toBeLessThan(1);
      expect(Math.abs(dot(d, top) / depth / halfY)).toBeLessThan(1);
    }
  });
});
