import { describe, expect, it } from 'vitest';
import { Euler } from '../math';
import { eulerQuat, moveObjectPose, poseAxes, poseMatrix, quatEuler, rotateObjectPose, roundObjectPose, scaleObjectPose } from './pose';

const DEG = Math.PI / 180;
const close = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((v, i) => expect(v, `${i}`).toBeCloseTo(b[i], digits));
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

/**
 * 예전 three.js(r0.187)의 `Quaternion().setFromEuler(Euler(rx°, ry°, rz°, 'XYZ'))`와
 * `Matrix4().compose(Vector3(1, 2, 3), 그 사원수, Vector3(2, 0.5, 1.5))` (WebGPU 포팅 8e에 three를 지우기 전 기록)
 */
const THREE_POSES = [
  { angles: [10, 20, 30], quaternion: [0.12767944069578063, 0.14487812541736914, 0.2685358227515692, 0.943714364147489], matrix: [1.6275953626987474, 1.087676284964651, -0.4097482574057242, 0, -0.23492315519647708, 0.4115864723227505, 0.1593978887985839, 0, 0.5130302149885029, -0.2447638667498022, 1.388124867597485, 0, 1, 2, 3, 1] },
  { angles: [-75, 40, 160], quaternion: [0.16788531510504145, 0.6104761054578696, 0.6980272773047406, 0.33450166782185686], matrix: [-1.439692620785908, 1.3439250470899138, -0.34806698415531445, 0, -0.13100131511469254, -0.015427558889388182, 0.4822868916577927, 0, 0.9641814145298089, 1.109913167540772, 0.29740033691121914, 0, 1, 2, 3, 1] },
  { angles: [0, 89, 0], quaternion: [0, 0.7009092642998509, 0, 0.7132504491541816], matrix: [0.03490481287456704, 0, -1.9996953903127825, 0, 0, 0.5, 0, 0, 1.499771542734587, 0, 0.026178609655925278, 0, 1, 2, 3, 1] },
  { angles: [120, -30, -45], quaternion: [0.8223631719059992, 0.200562121146575, -0.39190383732911993, 0.3604234056503561], matrix: [1.224744871391589, 0.09473434549075255, -1.5782982619848627, 0, 0.30618621784789724, -0.3298698042205852, 0.21779787019957886, 0, -0.7499999999999998, -1.125, -0.6495190528383281, 0, 1, 2, 3, 1] },
];

describe('3D 자세 (lib/editable/pose)', () => {
  it('돌린 각·사원수·행렬이 three.js의 XYZ 차례와 같다', () => {
    for (const { angles: [rx, ry, rz], quaternion: q, matrix } of THREE_POSES) {
      close(eulerQuat(rx, ry, rz), q);
      // 되찾은 각을 다시 돌리면 같은 돌림이다 (three판과 같은 값인 lib/math `Euler`로 사원수를 만든다)
      const back = quatEuler(eulerQuat(rx, ry, rz));
      const again = new Euler(back[0] * DEG, back[1] * DEG, back[2] * DEG, 'XYZ').toQuaternion();
      expect(Math.abs(dot(again, q))).toBeCloseTo(1, 6);
      const pose = [1, 2, 3, rx, ry, rz, 2, 0.5, 1.5];
      close(poseMatrix(pose), matrix);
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
