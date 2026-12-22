import { describe, expect, it } from 'vitest';
import { PBR_SCREEN_SHADOWS } from '../../../lib/shading';
import { Matrix4, type Vec3 } from '../../../lib/math';
import { SCREEN_SHADOW_LOOK, screenShadowPose } from './look/screenShadow';

/** 책상 면 법선 */
const UP: Vec3 = [0, 1, 0];

/**
 * 모니터 하나의 그림자 카메라 (gpu 길 `PanelShadowFeature`가 짓는 것과 같은 원근·시선 행렬)로
 * 월드 자리를 그 모니터 그림의 자리(u, v 0~1, 위가 v 0)와 깊이(0~1)로 옮긴다
 */
function projector(position: Vec3, normal: Vec3, up: Vec3) {
  const look = SCREEN_SHADOW_LOOK;
  const pose = screenShadowPose(position, normal, up);
  const e = new Matrix4().makePerspective((look.fov * Math.PI) / 180, 1, look.near, look.far).multiply(new Matrix4().makeView(pose.eye, pose.target, pose.up)).elements;
  return ([x, y, z]: Vec3) => {
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    return {
      u: ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 + 0.5,
      v: ((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * -0.5 + 0.5,
      depth: (e[2] * x + e[6] * y + e[10] * z + e[14]) / w,
    };
  };
}

describe('모니터 화면 빛 그림자 (카메라 값, three 없는 몫)', () => {
  it('그림자를 쓰는 모니터 수는 공용 PBR의 화면 빛 그림자 수와 같다', () => {
    expect(SCREEN_SHADOW_LOOK.monitors).toBe(PBR_SCREEN_SHADOWS);
    expect(SCREEN_SHADOW_LOOK.tile).toBeGreaterThan(0);
  });

  it('화면에서 45° 아래 앞의 점은 그 모니터 그림 가운데에 맺힌다', () => {
    for (const x of [0, 5]) {
      // 카메라는 화면 앞 0.25에서 아래로 45° 기울어 본다
      const p = projector([x, 0, 0], [0, 0, 1], UP)([x, -3, 3.25]);
      expect(p.u).toBeCloseTo(0.5, 5);
      expect(p.v).toBeCloseTo(0.5, 5);
      expect(p.depth).toBeGreaterThan(0);
      expect(p.depth).toBeLessThan(1);
    }
  });

  it('책상 밑처럼 가파른 아래쪽과 화면 앞 수평까지 그림 안에 든다', () => {
    const project = projector([0, 0, 0], [0, 0, 1], UP);
    for (const point of [
      [0, -8, 0.5],
      [0, -8, 2],
      [0, 0, 8],
      [-7, -8, 2],
    ] as Vec3[]) {
      const p = project(point);
      expect(p.u).toBeGreaterThan(0);
      expect(p.u).toBeLessThan(1);
      expect(p.v).toBeGreaterThan(0);
      expect(p.v).toBeLessThan(1);
    }
  });

  it('먼 점일수록 깊이가 크다', () => {
    const project = projector([0, 0, 0], [0, 0, 1], UP);
    expect(project([0, 0, 10]).depth).toBeGreaterThan(project([0, 0, 1]).depth);
  });
});
