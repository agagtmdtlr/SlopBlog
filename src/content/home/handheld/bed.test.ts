import { describe, expect, it } from 'vitest';
import { MAIN_CAMERA } from './cameraLayout';
import { CAMERA_LOOK } from './cameraLook';
import { DESK_LAYOUT } from './deskLayout';
import { lookCamera } from './graphics/gpu/homeCamera';
import { POSE } from './layout';
import { BED } from './look/bed';
import { heightField } from './look/beddingModel';
import { BED_ITEMS } from './look/bedItems';
import { DESK_FLOOR_Z } from './look/deskNodes';
import { ROOM } from './look/room';
import { DESK_EDGES } from './look/studentDesk';

type V = [number, number, number];

/** 눕힌 판 좌표 → 월드 (`deskNodes.ts`의 `root`는 x축으로 −tiltX 돌린 판) */
const toWorld = ([x, y, z]: V): V => {
  const t = -POSE.tiltX;
  return [x, y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
};
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** 메인 카메라를 둘러보기 각만큼 돌렸을 때 판 좌표 점의 화면 자리 (NDC, 4:3, 손떨림 없이) */
function screenOf(point: V, yaw: number, pitch: number): [number, number] {
  const position = MAIN_CAMERA.position as V;
  const up = toWorld([0, 0, 1]);
  const forward = unit(sub([...lookCamera(position, MAIN_CAMERA.target as V, up, yaw, pitch)] as V, position));
  const right = unit(cross(forward, up));
  const top = cross(right, forward);
  const d = sub(toWorld(point), position);
  const halfY = Math.tan((MAIN_CAMERA.fovY * Math.PI) / 360);
  const depth = dot(d, forward);
  return [dot(d, right) / depth / (halfY * (4 / 3)), dot(d, top) / depth / halfY];
}

describe('책상 오른쪽 침대 (look/bed.ts)', () => {
  const bed = DESK_LAYOUT.objects.find((o) => o.kind === 'bed');
  const [x, y, turn, scale] = bed!.spot;
  const floor = DESK_FLOOR_Z + ROOM.floor;

  it('책상 오른쪽 끝과 오른쪽 벽 사이, 뒤 벽 앞에 들어간다', () => {
    expect(bed?.space).toBe('room');
    expect(turn).toBe(0);
    const half = { x: (BED.width * scale) / 2, y: (BED.length * scale) / 2 };
    expect(x - half.x).toBeGreaterThan(DESK_EDGES.right);
    expect(x + half.x).toBeLessThan(ROOM.right);
    expect(y + half.y).toBeLessThanOrEqual(ROOM.back);
    expect(y - half.y).toBeGreaterThan(ROOM.front);
  });

  it('처음 구도에는 보이지 않고 (미리 보기 그대로), 오른쪽 아래 끝까지 돌리면 머리판과 매트리스 가운데가 보인다', () => {
    const head: V = [x, y + BED.length / 2 - 2, floor + BED.duvet.top];
    const middle: V = [x, y, floor + BED.duvet.top];
    const [hx] = screenOf(head, 0, 0);
    expect(hx).toBeGreaterThan(1);
    for (const point of [head, middle]) {
      const [px, py] = screenOf(point, CAMERA_LOOK.yaw[0], CAMERA_LOOK.pitch[0]);
      expect(Math.abs(px)).toBeLessThan(1);
      expect(Math.abs(py)).toBeLessThan(1);
    }
  });

  it('높이 지도는 삼각형을 위에서 내려다본 가장 높은 면을 잰다', () => {
    // 낮은 판 (z 1) 위에 비스듬한 판 (x 0 → 2에서 z 2 → 4)을 겹친다
    const low = { positions: [-1, -1, 1, 3, -1, 1, -1, 3, 1, 3, -1, 1, 3, 3, 1, -1, 3, 1], index: null };
    const ramp = { positions: [0, 0, 2, 2, 0, 4, 0, 2, 2, 2, 2, 4], index: [0, 1, 2, 1, 3, 2] };
    const field = heightField([low, ramp], { x: [-1, 3], y: [-1, 3] }, 0.1, 0);
    expect(field.at(-0.5, -0.5)).toBeCloseTo(1, 5);
    expect(field.at(1, 1)).toBeCloseTo(3, 1);
    expect(field.at(0.5, 0.5)).toBeCloseTo(2.5, 1);
    expect(field.at(2.8, 2.8)).toBeCloseTo(1, 5);
    // 면이 없는 곳은 바닥 값
    expect(heightField([ramp], { x: [-1, 3], y: [-1, 3] }, 0.1, 0.7).at(-0.9, -0.9)).toBeCloseTo(0.7, 5);
  });

  it('이불 위 가방·태블릿·게임기는 매트리스 윗면 안에 놓이고, 담요 끝줄 쪽 발치 반쪽에 있다', () => {
    const { backpack, tablet, console: handheld } = BED_ITEMS;
    const halves: Record<string, [number, number]> = {
      backpack: [backpack.length / 2, backpack.width / 2],
      tablet: [tablet.length / 2, tablet.width / 2],
      console: [handheld.panel / 2 + handheld.grip, handheld.width / 2],
    };
    for (const [name, rest] of Object.entries(BED.items)) {
      const [hx, hy] = halves[name];
      for (const [u, v] of [
        [-hx, -hy],
        [hx, -hy],
        [-hx, hy],
        [hx, hy],
      ]) {
        const x = rest.x + u * Math.cos(rest.turn) - v * Math.sin(rest.turn);
        const y = rest.y + u * Math.sin(rest.turn) + v * Math.cos(rest.turn);
        expect(Math.abs(x), name).toBeLessThan(BED.width / 2 - 0.3);
        // 머리 쪽 접어 넘긴 자락과 베개 앞, 발치 끝 안쪽
        expect(y, name).toBeGreaterThan(-BED.length / 2 + 0.5);
        expect(y, name).toBeLessThan(BED.length / 2 - 5);
      }
    }
  });
});

describe('침대 옆 바닥 소품 보기', () => {
  it('아래 끝까지 숙이고 좌우로 돌리면 TV 화면과 잡지 더미 윗면이 화면에 들어온다', () => {
    for (const [kind, height] of [['tvCrate', 5.4], ['magazinePile', 1.6]] as const) {
      const [x, y] = DESK_LAYOUT.objects.find((o) => o.kind === kind)!.spot;
      const point: V = [x, y, ROOM.floor + height];
      let seen = false;
      for (let k = 0; k <= 10; k++) {
        const yaw = CAMERA_LOOK.yaw[0] + ((CAMERA_LOOK.yaw[1] - CAMERA_LOOK.yaw[0]) * k) / 10;
        const [px, py] = screenOf(point, yaw, CAMERA_LOOK.pitch[0]);
        if (Math.abs(px) < 0.95 && Math.abs(py) < 0.95) seen = true;
      }
      expect(seen, kind).toBe(true);
    }
  });
});
