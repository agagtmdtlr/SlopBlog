import { describe, expect, it } from 'vitest';
import { Node } from '../../../../lib/scene';
import { ARMS, SEATED, SITTER, armPose, robotJoints, sitRobot, sitterFinish, sitterHeadPose } from './chairSitter';

describe('chairSitter (로봇)', () => {
  it('고개는 초당 SITTER.fps장씩 끊어 움직이고 범위 안에 있다', () => {
    expect(sitterHeadPose(1.0)).toEqual(sitterHeadPose(1.0 + 0.5 / SITTER.fps));
    for (let s = 0; s < 60; s += 0.37) {
      const { yaw, pitch } = sitterHeadPose(s);
      expect(Math.abs(yaw)).toBeLessThan(0.2);
      expect(pitch).toBeGreaterThanOrEqual(0);
      expect(pitch).toBeLessThan(0.1);
    }
  });
  it('모르는 재질 이름은 겉판(크림)이다', () => {
    expect(sitterFinish('whatever').color).toBe(sitterFinish('robot_cream').color);
  });
  it('앉히면 골반이 좌판 위에 놓이고 허벅지·정강이가 꺾인다', () => {
    const root = new Node('robot_root');
    const pelvis = new Node('robot_pelvis');
    const hip = new Node('robot_hip_r');
    const knee = new Node('robot_knee_r');
    root.add(pelvis);
    pelvis.add(hip);
    hip.add(knee);
    sitRobot(robotJoints(root));
    expect(pelvis.position[1]).toBeCloseTo(SEATED.pelvis.y);
    expect(SEATED.hip + SEATED.knee).toBeCloseTo(0);
  });
  it('의자를 돌리면 팔을 접어 책상에서 뺀다', () => {
    expect(armPose(0).shoulder).toBeCloseTo(ARMS.desk.shoulder);
    expect(armPose(-ARMS.foldAt)).toEqual(armPose(ARMS.foldAt));
    expect(armPose(ARMS.foldAt).shoulder).toBeCloseTo(ARMS.folded.shoulder);
    expect(armPose(ARMS.elbowAt).elbow).toBeCloseTo(ARMS.folded.elbow);
  });
});
