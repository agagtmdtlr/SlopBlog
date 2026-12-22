import { describe, expect, it, vi } from 'vitest';
import { Box3, Euler, Matrix4, Vector3 } from '../math';
import {
  boxCorners,
  boxSize,
  defineEditScene,
  dragInSpace,
  dragPlacement,
  readPlacement,
  findEditScene,
  isContentCovered,
  isRenderMode,
  renderModePages,
  placementFrameIn,
  placementSpace,
  spaceHit,
  spacePointToWorld,
  sphereHit,
  surfaceAxes,
  surfaceDirection,
  surfaceFrame,
  surfaceLatLon,
  wrapLongitude,
  framePoints,
  placementFrame,
  planeHit,
  roundPlacement,
  wrapAngle,
  clientToNdc,
  decodePickCode,
  encodePickCode,
  invert4,
  MAX_PICK_CODE,
  multiply4,
  nextPick,
  pickWindow,
  onEditScenesChanged,
  projectBoxEdges,
  rayFromScreen,
  type Aabb,
  type EditScene,
  type Vec3,
} from '.';

/**
 * 원점을 +z에서 보는 카메라의 투영 × 뷰 행렬 (three.js `PerspectiveCamera(40, 1.5, 0.1, 100)`과 같은 꼴: 위쪽 +y, 깊이 −1~1).
 * `lib/math` `Matrix4`는 three판과 같은 값이다 (`lib/math/classes.test.ts`).
 */
function viewProjectionOf(position: [number, number, number], target: [number, number, number] = [0, 0, 0]) {
  const camera = { near: 0.1, projection: new Matrix4().makePerspective((40 * Math.PI) / 180, 1.5, 0.1, 100, 'webgl'), view: new Matrix4().makeView(position, target, [0, 1, 0]) };
  return { camera, elements: Array.from(new Matrix4().multiplyMatrices(camera.projection, camera.view).elements) };
}

/** 점을 행렬로 옮긴다 (w로 나눈다, three `Vector3.applyMatrix4`) */
const apply = (m: Matrix4, p: Vector3): Vector3 => new Vector3().fromArray(m.transformPoint(p.toTuple()));

const box = (min: [number, number, number], max: [number, number, number]): Aabb => ({ min, max });

describe('고르기 계산', () => {
  it('역행렬은 three.js와 같다 (three판과 같은 값인 lib/math로 본다)', () => {
    const { elements } = viewProjectionOf([1, 2, 5]);
    const ours = invert4(elements)!;
    const theirs = Matrix4.from(elements).invert().elements;
    ours.forEach((v, i) => expect(v).toBeCloseTo(theirs[i], 6));
    expect(invert4(new Array(16).fill(0))).toBeNull();
  });

  it('화면 가운데 광선은 카메라에서 바라보는 곳으로 간다', () => {
    const { camera, elements } = viewProjectionOf([0, 0, 5]);
    const ray = rayFromScreen(elements, 0, 0)!;
    expect(ray.direction[2]).toBeCloseTo(-1, 6);
    expect(ray.origin[2]).toBeCloseTo(5 - camera.near, 4);
  });

  it('화면의 한 점에서 나간 광선은 그 점에 투영되는 물체를 지난다', () => {
    const { elements } = viewProjectionOf([2, 3, 6], [0, 0.5, 0]);
    const point = new Vector3(0.7, -0.4, 1.1);
    const ndc = apply(Matrix4.from(elements), point);
    const ray = rayFromScreen(elements, ndc.x, ndc.y)!;
    const toPoint = point.clone().sub(new Vector3(...ray.origin));
    const along = toPoint.dot(new Vector3(...ray.direction));
    expect(toPoint.length() - along).toBeLessThan(1e-6);
  });

  it('같은 자리를 다시 누르면 앞에서 뒤로 겹친 것을 차례로 고른다', () => {
    const hits = ['magazine', 'desk'];
    expect(nextPick(hits, null)).toBe('magazine');
    expect(nextPick(hits, 'magazine')).toBe('desk');
    expect(nextPick(hits, 'desk')).toBe('magazine');
    expect(nextPick(hits, 'far')).toBe('magazine');
    expect(nextPick([], 'desk')).toBeNull();
  });

  it('고르기 번호는 8비트 RGB 색으로 오가고, 알파 0은 아무것도 없음이다', () => {
    for (const code of [1, 2, 255, 256, 65_535, 70_000, MAX_PICK_CODE]) {
      const bytes = encodePickCode(code).map((v) => Math.round(v * 255));
      expect(bytes[3]).toBe(255);
      expect(decodePickCode(bytes)).toBe(code);
    }
    expect(decodePickCode([0, 0, 0, 0])).toBe(0);
    expect(decodePickCode([12, 34, 56, 0])).toBe(0);
    // 가리기만 하는 것은 검정·알파 1로 그린다
    expect(decodePickCode([0, 0, 0, 255])).toBe(0);
    expect(() => encodePickCode(0)).toThrow();
    expect(() => encodePickCode(MAX_PICK_CODE + 1)).toThrow();
    expect(() => encodePickCode(1.5)).toThrow();
  });

  it('고르기 창: 누른 점이 가운데로, 한 픽셀 밖은 화면 밖으로 간다 (원근·직교)', () => {
    const width = 800;
    const height = 500;
    const { camera } = viewProjectionOf([2, 3, 6], [0, 0.5, 0]);
    // 직교: three.js `OrthographicCamera(-3, 3, 2, -2, 0.1, 50)`을 (1, 2, 8)에서 원점으로 돌린 것과 같다
    const ortho = { projection: new Matrix4().makeOrthographic(-3, 3, 2, -2, 0.1, 50, 'webgl'), view: new Matrix4().makeView([1, 2, 8], [0, 0, 0], [0, 1, 0]) };
    for (const view of [camera, ortho]) {
      const projection = new Matrix4().multiplyMatrices(view.projection, view.view);
      const point = new Vector3(0.7, -0.4, 1.1);
      const ndc = apply(projection, point);
      const windowed = Matrix4.from(pickWindow(ndc.x, ndc.y, width, height)).multiply(projection);
      const centered = apply(windowed, point);
      expect(centered.x).toBeCloseTo(0, 6);
      expect(centered.y).toBeCloseTo(0, 6);
      // 깊이는 그대로다 (앞뒤 가리기가 같다)
      expect(centered.z).toBeCloseTo(ndc.z, 9);
      // 반 픽셀 안은 창 안, 한 픽셀 옆은 창 밖
      const inside = apply(projection.clone().invert(), new Vector3(ndc.x + 0.9 / width, ndc.y - 0.9 / height, ndc.z));
      const beside = apply(projection.clone().invert(), new Vector3(ndc.x + 2.5 / width, ndc.y, ndc.z));
      const a = apply(windowed, inside);
      const b = apply(windowed, beside);
      expect(Math.abs(a.x) <= 1 && Math.abs(a.y) <= 1).toBe(true);
      expect(Math.abs(b.x)).toBeGreaterThan(1);
    }
  });

  it('화면 좌표를 캔버스 NDC로, 캔버스 밖은 null', () => {
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    expect(clientToNdc(rect, 300, 150)).toEqual([0, -0]);
    expect(clientToNdc(rect, 100, 50)).toEqual([-1, 1]);
    expect(clientToNdc(rect, 500, 250)).toEqual([1, -1]);
    expect(clientToNdc(rect, 99, 150)).toBeNull();
    expect(clientToNdc({ ...rect, width: 0 }, 300, 150)).toBeNull();
  });

  it('상자 모서리를 화면 픽셀로 옮기고, 카메라 뒤 모서리는 뺀다', () => {
    const { elements } = viewProjectionOf([0, 0, 5]);
    const lines = projectBoxEdges(box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]), elements, 300, 200);
    expect(lines).toHaveLength(12);
    for (const [x0, y0, x1, y1] of lines) {
      for (const x of [x0, x1]) expect(x > 0 && x < 300).toBe(true);
      for (const y of [y0, y1]) expect(y > 0 && y < 200).toBe(true);
    }
    // 카메라(z=5)를 가로지르는 상자: 뒤쪽 꼭짓점이 든 모서리는 빠진다
    expect(projectBoxEdges(box([-0.5, -0.5, 4], [0.5, 0.5, 6]), elements, 300, 200).length).toBeLessThan(12);
  });

  it('제 좌표 상자 + 행렬: 기운 판 위의 얇은 상자는 가운데가 월드, 크기가 판 좌표다', () => {
    // x축으로 60도 기운 판 위, 판 좌표 z 0~0.05의 얇은 판
    const tilt = new Matrix4().makeRotationX(-Math.PI / 3).setPosition(0, 0, -1);
    const thin = { min: [-1, -1, 0] as const, max: [1, 1, 0.05] as const, matrix: Array.from(tilt.elements) };
    const center = apply(tilt, new Vector3(0, 0, 0.025));
    // 같은 판을 월드 축 상자로 감싸면 훨씬 두껍다 (그래서 표시 상자는 제 좌표로 준다): 꼭짓점 여덟을 옮겨 감싼다 (three `Box3.applyMatrix4`)
    const world = new Box3();
    for (const corner of boxCorners(box([-1, -1, 0], [1, 1, 0.05]))) world.expandByPoint(...tilt.transformPoint(corner));
    expect(world.getSize()[2]).toBeGreaterThan(1.5);
    const { size, center: c } = boxSize(thin);
    expect(size[2]).toBeCloseTo(0.05);
    expect(c[1]).toBeCloseTo(center.y, 6);
    expect(c[2]).toBeCloseTo(center.z, 6);
  });

  it('행렬 곱은 three.js와 같고 (three판과 같은 값인 lib/math로 본다), 행렬 있는 상자도 화면에 옮긴다', () => {
    const a = new Matrix4().makeRotationY(0.4).setPosition(1, 2, 3);
    const b = new Matrix4().makeScale(2, 3, 4).setPosition(-1, 0, 1);
    const ours = multiply4(Array.from(a.elements), Array.from(b.elements));
    const theirs = a.clone().multiply(b).elements;
    ours.forEach((v, i) => expect(v).toBeCloseTo(theirs[i], 9));
    const { elements } = viewProjectionOf([0, 0, 5]);
    const moved = { min: [-0.2, -0.2, -0.2] as const, max: [0.2, 0.2, 0.2] as const, matrix: Array.from(new Matrix4().makeTranslation(0.5, 0, 0).elements) };
    const lines = projectBoxEdges(moved, elements, 300, 200);
    expect(Math.min(...lines.flatMap(([x0, , x1]) => [x0, x1]))).toBeGreaterThan(150);
  });

  it('three.js Box3와 같은 꼭짓점·크기를 쓴다 (three판과 같은 값인 lib/math Box3로 본다)', () => {
    const b = box([0, 1, 2], [3, 5, 7]);
    expect(boxCorners(b)).toHaveLength(8);
    const three = new Box3().set([...b.min], [...b.max]);
    const { size, center } = boxSize(b);
    expect(size).toEqual(three.getSize());
    expect(center).toEqual(three.getCenter());
  });
});

describe('편집 장면 등록부', () => {
  const scene = (content: string): EditScene => ({ content, canvas: () => null, viewProjection: () => null, pick: () => [], objects: () => [] });

  it('덮는 장면(추상화 보기)이 있는 동안 그것을 쓰고, 내리면 콘텐츠 장면이 돌아온다', () => {
    const scene = (cover?: boolean): EditScene => ({ content: 'cover-test', cover, canvas: () => null, viewProjection: () => null, pick: () => [], objects: () => [] });
    const own = scene();
    const cover = scene(true);
    const stopOwn = defineEditScene(own);
    const stopCover = defineEditScene(cover);
    expect(findEditScene('cover-test')).toBe(cover);
    expect(isContentCovered('cover-test')).toBe(true);
    // 덮은 동안 콘텐츠가 장면을 다시 올려도 덮은 것이 먼저다
    const next = scene();
    const stopNext = defineEditScene(next);
    stopOwn();
    expect(findEditScene('cover-test')).toBe(cover);
    stopCover();
    expect(findEditScene('cover-test')).toBe(next);
    expect(isContentCovered('cover-test')).toBe(false);
    stopNext();
    expect(findEditScene('cover-test')).toBeUndefined();
  });

  it('올리고 찾고 내리며, 바뀌면 알린다', () => {
    const listener = vi.fn();
    const stopListening = onEditScenesChanged(listener);
    const a = scene('t-editable');
    const stopA = defineEditScene(a);
    expect(findEditScene('t-editable')).toBe(a);
    // 같은 콘텐츠로 다시 올리면 바뀌고, 앞 것을 내리는 함수는 아무것도 안 한다.
    const b = scene('t-editable');
    const stopB = defineEditScene(b);
    stopA();
    expect(findEditScene('t-editable')).toBe(b);
    stopB();
    expect(findEditScene('t-editable')).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(3);
    stopListening();
  });
});

describe('기준 자리 옮기기', () => {
  // 눕힌 책상 판처럼 x축으로 기울고 위로 0.5 올라간 판
  const frame = Array.from(new Matrix4().makeRotationFromEuler(new Euler(-1.1, 0, 0)).setPosition(0, 0.5, 0).elements);

  it('광선이 기운 판에 닿는 판 좌표를 구한다', () => {
    const [target] = framePoints(frame, [[1.2, -0.7]]);
    const origin: [number, number, number] = [3, 4, 6];
    const d = [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]];
    const length = Math.hypot(d[0], d[1], d[2]);
    const hit = planeHit({ origin, direction: [d[0] / length, d[1] / length, d[2] / length] }, frame);
    expect(hit?.[0]).toBeCloseTo(1.2, 6);
    expect(hit?.[1]).toBeCloseTo(-0.7, 6);
    // 판과 나란하거나 판에서 멀어지는 광선은 닿지 않는다
    const away = framePoints(frame, [[0, 0]])[0];
    expect(planeHit({ origin: [away[0], away[1] + 1, away[2] + 1], direction: [0, Math.sin(1.1), Math.cos(1.1)] }, frame)).toBeNull();
  });

  it('옮기기는 끈 만큼, 돌리기는 자리 둘레 각만큼, 크기는 거리 비만큼 바꾼다', () => {
    const start = [1, 2, 0.3, 1, 0] as const;
    expect(dragPlacement('move', start, [1.5, 2.5], [2, 2])).toEqual([1.5, 1.5, 0.3, 1, 0]);
    const turned = dragPlacement('turn', start, [2, 2], [1, 3]);
    expect(turned[2]).toBeCloseTo(0.3 + Math.PI / 2, 9);
    expect(dragPlacement('scale', start, [2, 2], [3, 2])[3]).toBeCloseTo(2, 9);
    // 자리 위를 누르면 크기는 그대로
    expect(dragPlacement('scale', start, [1, 2], [3, 2])).toEqual(start);
  });

  it('높이(다섯째 값)는 끌기에서 그대로 두고, 기준 자리 좌표계를 판 법선 쪽으로 들어 올린다', () => {
    const start = [1, 2, 0.3, 1, 0.4] as const;
    expect(dragPlacement('move', start, [1, 2], [2, 2])[4]).toBe(0.4);
    expect(dragPlacement('turn', start, [2, 2], [1, 3])[4]).toBe(0.4);
    expect(dragPlacement('scale', start, [2, 2], [3, 2])[4]).toBe(0.4);
    expect(placementFrame(frame, start).slice(12, 15)).toEqual(placementFrame(frame, [1, 2, 0.3, 1, 0]).slice(12, 15).map((v, i) => v + frame[8 + i] * 0.4));
    expect(readPlacement([1, 2, 0, 1])).toEqual([1, 2, 0, 1, 0]);
  });

  it('Shift 맞춤은 0.05, 15°, 0.05 칸이다', () => {
    const start = [0, 0, 0, 1, 0] as const;
    const moved = dragPlacement('move', start, [0, 0], [0.123, -0.071], true);
    expect(moved[0]).toBeCloseTo(0.1, 9);
    expect(moved[1]).toBeCloseTo(-0.05, 9);
    const turned = dragPlacement('turn', start, [1, 0], [Math.cos(0.3), Math.sin(0.3)], true);
    expect(turned[2]).toBeCloseTo(Math.PI / 12, 9);
    expect(dragPlacement('scale', start, [1, 0], [1.33, 0], true)[3]).toBeCloseTo(1.35, 9);
  });

  it('각은 (-π, π]로 감고, 값은 0.0001 칸으로 줄인다', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-0.5)).toBe(-0.5);
    expect(roundPlacement([1.234567, -0.00001, 0.1, 1, 0])).toEqual([1.2346, 0, 0.1, 1, 0]);
  });

  it('기준 자리 좌표계는 판 위 자리로 옮기고 돌린 것이다', () => {
    const local = new Matrix4().makeRotationZ(0.7).setPosition(1, -2, 0);
    const expected = Matrix4.from(frame).multiply(local).elements;
    placementFrame(frame, [1, -2, 0.7, 3, 0]).forEach((v, i) => expect(v).toBeCloseTo(expected[i], 9));
  });
});

describe('구 표면 기준 자리', () => {
  const sphere = { center: [0, 0, 0] as const, radius: 18 };
  const space = { kind: 'sphere', sphere } as const;
  const close = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

  it('위도·경도와 방향이 오간다 (위도 90 = +Y, 경도 180 = -Z, 경도 90 = +X)', () => {
    close(surfaceDirection(90, 0), [0, 1, 0]);
    close(surfaceDirection(0, 180), [0, 0, -1]);
    close(surfaceDirection(0, 90), [1, 0, 0]);
    close(surfaceLatLon(surfaceDirection(66, 180)), [66, 180]);
    close(surfaceLatLon(surfaceDirection(-31.5, -152.25)), [-31.5, -152.25]);
    expect(wrapLongitude(190)).toBeCloseTo(-170);
    expect(wrapLongitude(-180)).toBe(180);
  });

  it('표면 축: 방향 0이면 앞이 위도 90 쪽이고, 방향은 위 둘레 오른손 돌림이다', () => {
    const { up, front, side } = surfaceAxes(66, 180, 0);
    expect(front[1]).toBeGreaterThan(0);
    expect(Math.abs(up[0] * front[0] + up[1] * front[1] + up[2] * front[2])).toBeLessThan(1e-9);
    const turned = surfaceAxes(66, 180, Math.PI / 2).front;
    // 위 둘레 오른손 90°: 앞 → 위 × 앞 = -옆
    close(turned, [-side[0], -side[1], -side[2]]);
    const frame = surfaceFrame(sphere, [66, 180, 0, 1, 0]);
    close(frame.slice(12, 15), up.map((c) => c * 18));
  });

  it('광선이 구에 닿는 점, 비껴가면 가장 가까운 표면 점', () => {
    close(sphereHit({ origin: [0, 0, 50], direction: [0, 0, -1] }, sphere), [0, 0, 18]);
    close(sphereHit({ origin: [30, 0, 50], direction: [0, 0, -1] }, sphere), [18, 0, 0]);
  });

  it('옮기기: 누른 점을 끈 만큼 표면을 따라 돌려 위도·경도를 바꾼다', () => {
    const start = [10, 20, 0.3, 1, 0] as const;
    const grab = surfaceFrame(sphere, start).slice(12, 15) as unknown as Vec3;
    const target = surfaceDirection(-5, 60).map((c) => c * 18) as unknown as Vec3;
    const moved = dragInSpace(space, 'move', start, grab, target);
    close(moved.slice(0, 2), [-5, 60], 4);
    expect(moved[2]).toBe(0.3);
    const snapped = dragInSpace(space, 'move', start, grab, surfaceDirection(-5.3, 60.4).map((c) => c * 18) as unknown as Vec3, true);
    close(snapped.slice(0, 2), [-5, 60], 9);
  });

  it('돌리기: 기준 자리 접평면에서 돈 각만큼 방향을 더하고 자리는 그대로다', () => {
    const start = [40, -30, 0, 1, 0] as const;
    const frame = surfaceFrame(sphere, start);
    const at = (x: number, y: number) => framePoints(frame, [[x, y]])[0];
    const turned = dragInSpace(space, 'turn', start, at(2, 0), at(0, 2));
    close(turned, [40, -30, Math.PI / 2, 1, 0]);
  });

  it('공간 묶음: 판은 판 좌표, 구는 월드 점이고 기준 자리 좌표계가 같은 꼴이다', () => {
    const plane = { kind: 'plane', frame: Array.from(new Matrix4().makeTranslation(1, 2, 3).elements) } as const;
    close(spaceHit(plane, { origin: [1.5, 2.5, 10], direction: [0, 0, -1] }) ?? [], [0.5, 0.5, 0]);
    close(spacePointToWorld(plane, [0.5, 0.5, 0]), [1.5, 2.5, 3]);
    close(placementFrameIn(plane, [0.5, 0.5, 0, 1, 0]), placementFrame(plane.frame, [0.5, 0.5, 0, 1, 0]));
    close(placementFrameIn(space, [10, 20, 0, 1, 0]), surfaceFrame(sphere, [10, 20, 0, 1, 0]));
    expect(placementSpace({ page: 'objects', key: 'tv', sphere: () => sphere })).toEqual(space);
  });
});

describe('끌기 시작 자리 읽기', () => {
  it('튜닝 배열을 복사해 읽어, 끄는 동안 제자리에서 고쳐 써도 시작 자리가 그대로다 (이동량이 쌓이지 않는다)', () => {
    // 튜닝은 transform 값을 같은 배열에 제자리로 고쳐 쓴다 (Tuning.assign의 splice)
    const stored = [1, 2, 0, 1, 0];
    const start = readPlacement(stored)!;
    const grab: [number, number] = [0, 0];
    for (const step of [0.1, 0.2, 0.3]) {
      const next = dragPlacement('move', start, grab, [step, 0]);
      stored.splice(0, stored.length, ...next);
    }
    // 포인터가 0.3 움직였으면 자리도 0.3 (쌓였으면 0.6)
    expect(stored[0]).toBeCloseTo(1.3, 9);
    expect(start).toEqual([1, 2, 0, 1, 0]);
  });

  it('네 수가 아니면 null', () => {
    expect(readPlacement([1, 2, 3])).toBeNull();
    expect(readPlacement('x')).toBeNull();
    expect(readPlacement([1, 2, 3, '4'])).toBeNull();
  });
});

describe('렌더 모드', () => {
  it('광원 보기면 광원 페이지만 원래 차례로 넘긴다', () => {
    const ids = ['camera', 'screenLight', 'post', 'sunLight'];
    expect(renderModePages(ids, 'lighting', ['sunLight', 'screenLight'])).toEqual(['screenLight', 'sunLight']);
    expect(renderModePages(ids, 'normals', ['sunLight'])).toEqual(ids);
    expect(renderModePages(ids, 'lighting', undefined)).toEqual(ids);
    expect(renderModePages(ids, 'lighting', ['nope'])).toEqual(ids);
  });

  it('모르는 이름은 렌더 모드가 아니다', () => {
    expect(isRenderMode('wireframe')).toBe(true);
    expect(isRenderMode('xray')).toBe(false);
    expect(isRenderMode(null)).toBe(false);
  });
});
