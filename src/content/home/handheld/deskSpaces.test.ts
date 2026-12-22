import { describe, expect, it } from 'vitest';
import { Matrix4 } from '../../../lib/math';
import { ROOM, WINDOW } from './look/room';
import { spaceMatrix, spotPose, type DeskSpaceName } from './look/deskSpaces';

const SPACES: readonly DeskSpaceName[] = ['desk', 'room', 'wall', 'windowWall', 'rightWall'];
const floorZ = -0.5;

describe('공간 표', () => {
  it('소품 자리는 편집기 판 행렬 · 자리 안 이동·돌림·크기와 같다', () => {
    for (const space of SPACES) {
      const spot = [1.5, 2.25, 0.4, 1.3, 0.2] as const;
      const [x, y, turn, scale, lift] = spot;
      const expected = spaceMatrix(space, floorZ)
        .multiply(new Matrix4().makeTranslation(x, y, lift))
        .multiply(new Matrix4().makeRotationZ(turn))
        .multiply(new Matrix4().makeScale(scale, scale, scale));
      const { position, quaternion } = spotPose(space, spot, floorZ);
      const actual = new Matrix4().compose(position, quaternion, [scale, scale, scale]);
      actual.elements.forEach((v, i) => expect(v, `${space} ${i}`).toBeCloseTo(expected.elements[i], 12));
    }
  });

  it('벽 바탕: 뒤 벽은 높이가 방 쪽(−y), 창 벽은 자리 x가 판 +y이고 높이가 방 쪽(+x)이다', () => {
    const wall = spotPose('wall', [2, 7, 0, 1, 0.05], floorZ).position;
    expect(wall[0]).toBeCloseTo(2, 12);
    expect(wall[1]).toBeCloseTo(ROOM.back - 0.05, 12);
    expect(wall[2]).toBeCloseTo(floorZ + 7, 12);
    const side = spotPose('windowWall', [-3, 4, 0, 1, 0.1], floorZ).position;
    expect(side[0]).toBeCloseTo(WINDOW.wallX + 0.1, 12);
    expect(side[1]).toBeCloseTo(-3, 12);
    expect(side[2]).toBeCloseTo(floorZ + 4, 12);
  });

  it('오른쪽 벽 바탕: 자리 x가 판 −y(앞쪽)이고 높이가 방 쪽(−x)이다', () => {
    const side = spotPose('rightWall', [3, 5, 0, 1, 0.1], floorZ).position;
    expect(side[0]).toBeCloseTo(ROOM.right - 0.1, 12);
    expect(side[1]).toBeCloseTo(-3, 12);
    expect(side[2]).toBeCloseTo(floorZ + 5, 12);
  });
});
