import { describe, expect, it } from 'vitest';
import { MAIN_CAMERA } from './cameraLayout';
import { CAMERA_LOOK } from './cameraLook';
import { DESK_LAYOUT } from './deskLayout';
import { lookCamera } from './graphics/gpu/homeCamera';
import { POSE } from './layout';
import { Node } from '../../../lib/scene';
import { BED, bedDuvetSpec, bedPillowPose } from './look/bed';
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
    for (let i = 0; i < fold.count; i++) expect(fold.get(i, 1)).toBeLessThan(BED.length / 2 - BED.board);
  });

  it('베개는 비스듬히 매트리스 위에 놓이고 머리판에 박히지 않는다', () => {
    const pose = bedPillowPose();
    expect(Math.abs(pose.turn)).toBeGreaterThan(0.05);
    const node = new Node().setPosition(...pose.position).setRotation(pose.tilt, 0, pose.turn);
    node.updateWorld();
    const [a, b, c] = BED.pillowShape.half;
    const p = pillowGeometry({ halfWidth: a, halfDepth: b, halfHeight: c, seed: 1 }).attribute('position');
    for (let i = 0; i < p.count; i++) {
      const [vx, vy, vz] = node.worldMatrix.transformPoint([p.get(i, 0), p.get(i, 1), p.get(i, 2)]);
      expect(Math.abs(vx)).toBeLessThan(BED.width / 2 - 0.3);
      expect(vy).toBeLessThan(BED.length / 2 - BED.board);
      expect(vz).toBeGreaterThan(BED.mattress[1] - 0.25);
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
