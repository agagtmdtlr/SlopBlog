import { Vector3, Vector4, WebGLCoordinateSystem } from 'three';
import { describe, expect, it } from 'vitest';
import { PBR_SCREEN_SHADOWS } from '../../../lib/shading';
import { Matrix4 } from '../../../lib/math';
import { drawScreenShadows, placeScreenShadow, SCREEN_SHADOW, setScreenShadowCount } from './graphics/screenShadow';
import { SCREEN_SHADOW_LOOK, screenShadowPose } from './look/screenShadow';

/** 실제로 그리지 않고 부른 횟수만 세는 가짜 렌더러 */
let renders = 0;
const renderer = {
  coordinateSystem: WebGLCoordinateSystem,
  autoClear: true,
  getRenderTarget: () => null,
  setRenderTarget: () => undefined,
  clear: () => undefined,
  render: () => void renders++,
} as unknown as Parameters<typeof drawScreenShadows>[0];
const scene = { traverseVisible: () => undefined } as unknown as Parameters<typeof drawScreenShadows>[1];

/** 책상 면 법선 */
const UP = new Vector3(0, 1, 0);

/** 월드 자리를 칸 `i`의 그림 자리(x, y 0~1, 깊이)로 옮긴다 */
const project = (i: number, point: Vector3) => {
  const clip = new Vector4(point.x, point.y, point.z, 1).applyMatrix4(SCREEN_SHADOW.matrices[i]);
  return new Vector3(clip.x / clip.w, clip.y / clip.w, clip.z / clip.w);
};

describe('모니터 화면 빛 그림자', () => {
  it('모니터마다 그림 한 장의 가로 칸 하나를 쓴다', () => {
    expect(SCREEN_SHADOW.matrices).toHaveLength(PBR_SCREEN_SHADOWS);
    expect(SCREEN_SHADOW.texel).toBeGreaterThan(0);
  });

  it('화면에서 45° 아래 앞의 점은 그 모니터 칸 가운데에 맺힌다', () => {
    placeScreenShadow(0, new Vector3(0, 0, 0), new Vector3(0, 0, 1), UP);
    placeScreenShadow(1, new Vector3(5, 0, 0), new Vector3(0, 0, 1), UP);
    setScreenShadowCount(2);
    expect(SCREEN_SHADOW.count).toEqual({ value: 2 });
    drawScreenShadows(renderer, scene); // 좌표계를 정하고 행렬을 채운다
    for (const [i, x] of [
      [0, 0],
      [1, 5],
    ] as const) {
      // 카메라는 화면 앞 0.25에서 아래로 45° 기울어 본다
      const p = project(i, new Vector3(x, -3, 3.25));
      expect(p.x).toBeCloseTo((i + 0.5) / PBR_SCREEN_SHADOWS, 5);
      expect(p.y).toBeCloseTo(0.5, 5);
      expect(p.z).toBeGreaterThan(0);
      expect(p.z).toBeLessThan(1);
    }
  });

  it('책상 밑처럼 가파른 아래쪽과 화면 앞 수평까지 그림 안에 든다', () => {
    for (const point of [new Vector3(0, -8, 0.5), new Vector3(0, -8, 2), new Vector3(0, 0, 8), new Vector3(-7, -8, 2)]) {
      const p = project(0, point);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1 / PBR_SCREEN_SHADOWS);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(1);
    }
  });

  it('바뀐 것이 없으면 다시 그리지 않는다', () => {
    const before = renders;
    drawScreenShadows(renderer, scene);
    drawScreenShadows(renderer, scene);
    expect(renders).toBe(before);
    placeScreenShadow(0, new Vector3(0, 1, 0), new Vector3(0, 0, 1), UP); // 모니터가 옮기면 두 칸을 다시 그린다
    drawScreenShadows(renderer, scene);
    expect(renders).toBe(before + 2);
  });

  it('먼 점일수록 깊이가 크다', () => {
    const near = project(0, new Vector3(0, 0, 1));
    const far = project(0, new Vector3(0, 0, 10));
    expect(far.z).toBeGreaterThan(near.z);
  });

  it('모니터 수는 칸 수를 넘지 않는다', () => {
    setScreenShadowCount(PBR_SCREEN_SHADOWS + 3);
    expect(SCREEN_SHADOW.count).toEqual({ value: PBR_SCREEN_SHADOWS });
    setScreenShadowCount(0);
  });

  it('gpu 길(판 광원 그림자 층)은 같은 카메라라 같은 점이 같은 그림 자리에 맺힌다', () => {
    expect(SCREEN_SHADOW_LOOK.monitors).toBe(PBR_SCREEN_SHADOWS);
    const position = new Vector3(0.3, 1.2, -0.4);
    const normal = new Vector3(0.1, -0.2, 0.9);
    const up = new Vector3(0, 0.96, 0.28).normalize();
    placeScreenShadow(1, position, normal, up);
    setScreenShadowCount(2);
    drawScreenShadows(renderer, scene);
    const pose = screenShadowPose(position.toArray(), normal.toArray(), up.toArray());
    const look = SCREEN_SHADOW_LOOK;
    const gpu = new Matrix4().makePerspective((look.fov * Math.PI) / 180, 1, look.near, look.far).multiply(new Matrix4().makeView(pose.eye, pose.target, pose.up));
    for (const point of [new Vector3(0.3, -2, 2), new Vector3(-1.5, -0.5, 4), new Vector3(2, -3, 1)]) {
      const three = project(1, point);
      const e = gpu.elements;
      const [x, y, z] = point.toArray();
      const w = e[3] * x + e[7] * y + e[11] * z + e[15];
      const u = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 + 0.5;
      const v = ((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * -0.5 + 0.5;
      // three는 칸 1의 가로 자리 (칸 너비 1 / 칸 수, 1칸 민 자리)
      expect((three.x - 1 / PBR_SCREEN_SHADOWS) * PBR_SCREEN_SHADOWS).toBeCloseTo(u, 5);
      expect(three.y).toBeCloseTo(v, 5);
    }
    setScreenShadowCount(0);
  });
});
