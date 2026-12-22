import { describe, expect, it } from 'vitest';
import type { Geometry, GeometryAttribute } from '../../../lib/geometry';
import { Vector3 } from '../../../lib/math';
import { OUTSIDE, branchSwayAt, outsideBranchGeometry, outsideSolidGeometry, sagLine, swayBranch } from './look/outside';
import { DESK_ROOM } from './look/deskRoom';
import { WINDOW } from './look/room';
import { toWindowPlane } from './look/windowMask';

/** 메인 카메라 자리 (판 좌표, `layout.json`의 메인 카메라를 판 기울기만큼 되돌린 것) */
const CAMERA = new Vector3(10.5, -20, 10.5);
/** 카메라 먼 면 (`handheldView.ts`의 `FAR`) */
const FAR = 400;
const OUTER = WINDOW.wallX - WINDOW.thickness;
/** 방 안에서 창으로 트인 자리: 커튼 앞 자락 뒤 끝 ~ 뒤 자락 앞 끝 (커튼 면 x), 창 구멍 (벽 안·바깥 면) */
const OPEN = { y: [WINDOW.curtain.panels[0].y[1], WINDOW.curtain.panels[1].y[0]], z: WINDOW.z } as const;

/** 카메라에서 그 점까지의 시선이 커튼 사이 틈과 창 구멍을 지나는지 */
function seenThroughWindow(p: Vector3): boolean {
  const planes: [number, readonly number[]][] = [
    [WINDOW.curtain.x, OPEN.y],
    [WINDOW.wallX, WINDOW.y],
    [OUTER, WINDOW.y],
  ];
  return planes.every(([x, y]) => {
    const t = (x - CAMERA.x) / (p.x - CAMERA.x);
    const hy = CAMERA.y + (p.y - CAMERA.y) * t;
    const hz = CAMERA.z + (p.z - CAMERA.z) * t;
    return t > 0 && t < 1 && hy > y[0] && hy < y[1] && hz > OPEN.z[0] && hz < OPEN.z[1];
  });
}

/** 속성의 i번째 꼭짓점을 `v`에 읽는다 */
function read(v: Vector3, attribute: GeometryAttribute, i: number): Vector3 {
  return v.set(attribute.get(i, 0), attribute.get(i, 1), attribute.get(i, 2));
}

function windingAgrees(geometry: Geometry): boolean {
  const p = geometry.attribute('position');
  const n = geometry.attribute('normal');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const v = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    read(a, p, i);
    read(b, p, i + 1).sub(a);
    read(c, p, i + 2).sub(a);
    const face = b.cross(c);
    if (face.lengthSq() < 1e-12) continue;
    read(v, n, i).add(read(new Vector3(), n, i + 1)).add(read(new Vector3(), n, i + 2));
    if (face.dot(v) <= 0) return false;
  }
  return true;
}

describe('창밖 풍경', () => {
  const solid = outsideSolidGeometry();
  const branch = outsideBranchGeometry();

  it('모두 창 바깥 면 밖, 카메라 먼 면 안에 있다', () => {
    for (const geometry of [solid, branch.geometry]) {
      const p = geometry.attribute('position');
      const v = new Vector3();
      for (let i = 0; i < p.count; i++) {
        read(v, p, i);
        expect(v.x).toBeLessThan(OUTER - 0.5);
        expect(v.distanceTo(CAMERA)).toBeLessThan(FAR);
      }
    }
  });

  it('면과 관의 돌림이 법선과 맞다', () => {
    expect(windingAgrees(solid)).toBe(true);
  });

  it('집마다 카메라 쪽 면이 바깥을 본다 (+x 면 법선이 +x)', () => {
    const p = solid.attribute('position');
    const n = solid.attribute('normal');
    for (const house of OUTSIDE.houses) {
      let found = false;
      for (let i = 0; i < p.count; i += 3) {
        const onFace = [0, 1, 2].every((k) => Math.abs(p.get(i + k, 0) - house.x[1]) < 1e-4 && p.get(i + k, 2) <= house.eave + 1e-4);
        if (!onFace) continue;
        expect(n.get(i, 0)).toBeGreaterThan(0.99);
        found = true;
      }
      expect(found).toBe(true);
    }
  });

  it('창으로 불 켜질 창 여럿과 잎 여럿이 보인다', () => {
    const p = solid.attribute('position');
    const glow = solid.attribute('aGlow');
    const v = new Vector3();
    // 창 하나는 삼각형 둘이다
    let triangles = 0;
    for (let i = 0; i < p.count; i += 3) {
      if (glow.get(i) < 0.5) continue;
      read(v, p, i).add(read(new Vector3(), p, i + 1)).add(read(new Vector3(), p, i + 2)).divideScalar(3);
      if (seenThroughWindow(v)) triangles++;
    }
    expect(triangles / 2).toBeGreaterThanOrEqual(3);
    let seen = 0;
    for (const tip of branch.leafTips) {
      v.fromArray(branch.rest, tip * 3);
      if (seenThroughWindow(v)) seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(15);
  });

  it('잎 여럿이 창빛이 드는 틈에 그늘을 진다', () => {
    let shading = 0;
    const v = new Vector3();
    for (const tip of branch.leafTips) {
      v.fromArray(branch.rest, tip * 3);
      const [y, z] = toWindowPlane(v);
      if (y > OPEN.y[0] && y < OPEN.y[1] && z > WINDOW.z[0] && z < WINDOW.z[1]) shading++;
    }
    expect(shading).toBeGreaterThanOrEqual(15);
  });

  it('하늘 판은 예전 판(바깥 벽 6 앞, 70 × 46)을 카메라 자리 중심으로 늘린 것이라 카메라에서 같은 그림으로 보인다', () => {
    const { sky } = DESK_ROOM;
    const oldX = OUTER - 6;
    const k = (OUTER - sky.distance - CAMERA.x) / (oldX - CAMERA.x);
    const mid = (WINDOW.y[0] + WINDOW.y[1]) / 2;
    expect(sky.width).toBeCloseTo(70 * k, 0);
    expect(sky.height).toBeCloseTo(46 * k, 0);
    expect(sky.centerY).toBeCloseTo(CAMERA.y + (mid - CAMERA.y) * k, 0);
    expect(sky.centerZ).toBeCloseTo(CAMERA.z + (11.5 - CAMERA.z) * k, 0);
    // 창 구멍 네 모서리로 보이는 판 자리는 판 안, 먼 면 안이다
    for (const y of WINDOW.y)
      for (const z of WINDOW.z) {
        const t = sky.distance / (CAMERA.x - OUTER) + 1;
        const hit = new Vector3(OUTER, y, z).sub(CAMERA).multiplyScalar(t).add(CAMERA);
        expect(hit.x).toBeCloseTo(OUTER - sky.distance, 6);
        expect(Math.abs(hit.y - sky.centerY)).toBeLessThan(sky.width / 2);
        expect(Math.abs(hit.z - sky.centerZ)).toBeLessThan(sky.height / 2);
        expect(hit.distanceTo(CAMERA)).toBeLessThan(FAR);
      }
  });

  it('전깃줄은 양 끝이 제자리이고 가운데가 처진다', () => {
    const { points, sway } = sagLine([0, 0, 10], [0, 20, 10], 3, 4);
    expect(points[0]).toEqual([0, 0, 10]);
    expect(points[4]).toEqual([0, 20, 10]);
    expect(points[2][2]).toBeCloseTo(7);
    expect(sway).toEqual([0, 0.75, 1, 0.75, 0]);
  });

  it('흔들림이 0이면 나뭇가지는 쉬는 자리 그대로다', () => {
    const out = new Float32Array(branch.rest.length);
    swayBranch(branch, 12.3, 0, out);
    expect(Array.from(out)).toEqual(Array.from(branch.rest));
  });

  it('잎 그늘용으로 고른 점만 옮겨도 모든 점을 옮긴 자리와 같다', () => {
    const all = new Float32Array(branch.rest.length);
    swayBranch(branch, 7.4, 1, all);
    const some = new Float32Array(branch.rest);
    swayBranch(branch, 7.4, 1, some, branch.leafOutline);
    for (const v of branch.leafOutline) for (let k = 0; k < 3; k++) expect(some[v * 3 + k]).toBe(all[v * 3 + k]);
  });

  it('셰이더가 받는 흔들림 속성은 CPU 식과 같은 값을 담는다', () => {
    const attr = (name: string) => Array.from(branch.geometry.attribute(name).array);
    expect(attr('aBend')).toEqual(Array.from(branch.bend));
    expect(attr('aFlutter')).toEqual(Array.from(branch.flutter));
    expect(attr('aLeafSeed')).toEqual(Array.from(branch.leafSeed));
    // 정점 셰이더의 식 (`outside.ts` BRANCH_SWAY)을 그대로 옮겨 CPU 결과와 맞춘다
    const seconds = 21.7;
    const out = new Float32Array(branch.rest.length);
    swayBranch(branch, seconds, 0.8, out);
    const sway = branchSwayAt(seconds, 0.8);
    for (let i = 0; i < branch.bend.length; i += 97) {
      const f = branch.flutter[i] * sway.wind * 0.12 * Math.sin(seconds * (3 + 2 * branch.leafSeed[i]) + branch.leafSeed[i] * 40);
      expect(out[i * 3]).toBeCloseTo(branch.rest[i * 3] + sway.x * branch.bend[i] + f, 4);
      expect(out[i * 3 + 1]).toBeCloseTo(branch.rest[i * 3 + 1] + sway.y * branch.bend[i] + f * 0.6, 4);
      expect(out[i * 3 + 2]).toBeCloseTo(branch.rest[i * 3 + 2] + sway.z * branch.bend[i] + f, 4);
    }
  });
});
