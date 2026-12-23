import { describe, expect, it } from 'vitest';
import { MAIN_CAMERA } from './cameraLayout';
import { CAMERA_LOOK } from './cameraLook';
import { DESK_LAYOUT } from './deskLayout';
import { lookCamera } from './graphics/gpu/homeCamera';
import { POSE } from './layout';
import { Node } from '../../../lib/scene';
import { BED, bedDuvetSpec, bedPillowPoses, bedPlaidSpec } from './look/bed';
import { duvetGeometry, duvetSurface, foldGeometry, foldLine, pillowGeometry } from './look/bedding';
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

  it('구겨진 이불은 매트리스·옆 레일에 박히지 않고, 접은 자락은 이불 위에 있다', () => {
    const spec = bedDuvetSpec();
    const p = duvetGeometry(spec).attribute('position');
    const mattressHalf = BED.width / 2 - 0.3;
    let lumpy = 0;
    for (let i = 0; i < p.count; i++) {
      const [vx, vy, vz] = [p.get(i, 0), p.get(i, 1), p.get(i, 2)];
      // 매트리스 윗면 위 (발치 끝 둥근 곳은 끝에서 조금 안쪽부터 본다)
      if (Math.abs(vx) < mattressHalf - 0.45 && vy > spec.foot + 0.3) expect(vz, `top ${i}`).toBeGreaterThan(BED.mattress[1] + 0.05);
      // 옆 레일 높이 아래로 늘어진 자락은 레일 바깥에 있다
      if (vz < BED.rail[1]) expect(Math.abs(vx), `side ${i}`).toBeGreaterThan(BED.width / 2);
      if (vz > spec.top + 0.15) lumpy++;
    }
    // 반듯한 판이 아니라 불룩한 곳이 있다
    expect(lumpy).toBeGreaterThan(50);
    const fold = foldGeometry(spec).attribute('position');
    for (let i = 0; i < fold.count; i++) expect(fold.get(i, 1)).toBeLessThan(BED.length / 2);
  });

  it('체크무늬 담요는 이불 위 발치 쪽을 덮고, 오른쪽 벽을 넘지 않는다', () => {
    const plaid = bedPlaidSpec();
    const duvetTop = duvetSurface(bedDuvetSpec());
    const p = duvetGeometry(plaid).attribute('position');
    const bedX = DESK_LAYOUT.objects.find((o) => o.kind === 'bed')!.spot[0];
    for (let i = 0; i < p.count; i++) {
      const [vx, vy, vz] = [p.get(i, 0), p.get(i, 1), p.get(i, 2)];
      // 윗면 가운데는 이불 윗면보다 위 (발치 끝 둥근 곳은 뺀다)
      if (Math.abs(vx) < BED.width / 2 - 1 && vy > plaid.foot + 0.8) expect(vz, `plaid ${i}`).toBeGreaterThan(duvetTop(vx, vy) - 0.02);
      expect(bedX + vx, `wall ${i}`).toBeLessThan(ROOM.right);
    }
    const d = duvetGeometry(bedDuvetSpec()).attribute('position');
    for (let i = 0; i < d.count; i++) expect(bedX + d.get(i, 0)).toBeLessThan(ROOM.right);
  });

  it('베개 둘은 비스듬히 매트리스 위에 놓이고 뒤 벽을 넘지 않는다', () => {
    const bed = DESK_LAYOUT.objects.find((o) => o.kind === 'bed')!.spot;
    const wallY = ROOM.back - bed[1];
    expect(bedPillowPoses()).toHaveLength(2);
    for (const pose of bedPillowPoses()) {
      expect(Math.abs(pose.turn)).toBeGreaterThan(0.05);
      const node = new Node().setPosition(pose.position[0], pose.position[1], pose.position[2]).setRotation(pose.tilt, 0, pose.turn);
      node.updateWorld();
      const [a, b, c] = pose.half;
      const p = pillowGeometry({ halfWidth: a, halfDepth: b, halfHeight: c, seed: 1 }).attribute('position');
      for (let i = 0; i < p.count; i++) {
        const [vx, vy, vz] = node.worldMatrix.transformPoint([p.get(i, 0), p.get(i, 1), p.get(i, 2)]);
        expect(Math.abs(vx)).toBeLessThan(BED.width / 2);
        expect(vy).toBeLessThan(wallY);
        expect(vz).toBeGreaterThan(BED.mattress[1] - 0.25);
      }
    }
  });

  it('이불 위 가방·태블릿·게임기는 매트리스 윗면 안, 접은 자락 앞에 놓인다', () => {
    const spec = bedDuvetSpec();
    const surface = duvetSurface(spec);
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
        expect(y, name).toBeGreaterThan(spec.foot + 0.5);
        expect(y, name).toBeLessThan(foldLine(spec, x) - Math.max(...spec.foldDepth));
        expect(surface(x, y), name).toBeGreaterThan(BED.mattress[1]);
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
