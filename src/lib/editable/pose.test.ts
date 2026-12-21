import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { eulerQuat, moveObjectPose, poseAxes, poseMatrix, quatEuler, rotateObjectPose, roundObjectPose, scaleObjectPose } from './pose';

const DEG = Math.PI / 180;
const close = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((v, i) => expect(v, `${i}`).toBeCloseTo(b[i], digits));

describe('3D 자세 (lib/editable/pose)', () => {
  it('돌린 각·사원수·행렬이 three.js의 XYZ 차례와 같다', () => {
    for (const [rx, ry, rz] of [[10, 20, 30], [-75, 40, 160], [0, 89, 0], [120, -30, -45]]) {
      const q = new Quaternion().setFromEuler(new Euler(rx * DEG, ry * DEG, rz * DEG, 'XYZ'));
      close(eulerQuat(rx, ry, rz), [q.x, q.y, q.z, q.w]);
      const back = quatEuler(eulerQuat(rx, ry, rz));
      const again = new Quaternion().setFromEuler(new Euler(back[0] * DEG, back[1] * DEG, back[2] * DEG, 'XYZ'));
      expect(Math.abs(again.dot(q))).toBeCloseTo(1, 6);
      const pose = [1, 2, 3, rx, ry, rz, 2, 0.5, 1.5];
      const m = new Matrix4().compose(new Vector3(1, 2, 3), q, new Vector3(2, 0.5, 1.5));
      close(poseMatrix(pose), m.elements);
    }
  });

  it('월드 축 둘레로 더 돌린다', () => {
    const turned = rotateObjectPose([0, 0, 0, 0, 0, 0, 1, 1, 1], [0, 1, 0], Math.PI / 2);
    close(turned.slice(3, 6), [0, 90, 0]);
    // 제 x축이 월드 -z를 본다
    close(poseAxes(turned)[0], [0, 0, -1]);
    // 맞춤: 20°는 15°로
    close(rotateObjectPose([0, 0, 0, 0, 0, 0, 1, 1, 1], [1, 0, 0], 20 * DEG, true).slice(3, 6), [15, 0, 0]);
  });

  it('옮기기와 크기는 고른 성분만 바꾸고 맞춤은 0.05 격자', () => {
    expect(moveObjectPose([1, 1, 1, 0, 0, 0, 1, 1, 1], [0.12, 0, 0], true)).toEqual([1.1, 1, 1, 0, 0, 0, 1, 1, 1]);
    expect(scaleObjectPose([0, 0, 0, 0, 0, 0, 1, 2, 3], 1, 1.5)).toEqual([0, 0, 0, 0, 0, 0, 1, 3, 3]);
    expect(scaleObjectPose([0, 0, 0, 0, 0, 0, 1, 2, 3], 'all', 2)).toEqual([0, 0, 0, 0, 0, 0, 2, 4, 6]);
    expect(scaleObjectPose([0, 0, 0, 0, 0, 0, 1, 1, 1], 0, 0.01, true)[6]).toBe(0.05);
    expect(roundObjectPose([0.123456, 0, -0, 10.12345, 0, 0, 1, 1, 1])).toEqual([0.1235, 0, 0, 10.12, 0, 0, 1, 1, 1]);
  });
});
