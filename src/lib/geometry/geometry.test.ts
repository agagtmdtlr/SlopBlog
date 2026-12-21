import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as threeMerge, mergeVertices as threeMergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import type { VertexBufferDesc, VertexSemantic } from '../gpu';
import { VertexLayout } from '../gpu';
import { Matrix4 } from '../math/matrix4';
import { Ray } from '../math/ray';
import { Vector3 } from '../math/vector';
import {
  boxGeometry,
  buildGeometry,
  capsuleGeometry,
  CatmullRomCurve3,
  circleGeometry,
  coneGeometry,
  CubicBezierCurve3,
  cylinderGeometry,
  dodecahedronGeometry,
  extrudeGeometry,
  Geometry,
  GeometryAttribute,
  GeometryCache,
  geometryKinds,
  icosahedronGeometry,
  attributeAt,
  intersectGeometry,
  latheGeometry,
  mergeGeometries,
  mergeVertices,
  octahedronGeometry,
  Path,
  planeGeometry,
  ringGeometry,
  roundedBoxGeometry,
  Shape,
  shapeGeometry,
  sphereGeometry,
  tetrahedronGeometry,
  torusGeometry,
  torusKnotGeometry,
  tubeGeometry,
  edgesGeometry,
  type GeometrySemantic,
} from '.';
import { fromThreeGeometry, toThreeGeometry } from './graphics/three';

/** 같은 입력에서 three판과 속성·색인·재질 칸이 같다 (계획 단계 2의 확인 방법). 값은 Float32 반올림 차이만 허용한다 */
function expectSame(ours: Geometry, theirs: THREE.BufferGeometry, tolerance = 1e-5): void {
  expect([...ours.attributes.keys()].sort()).toEqual(Object.keys(theirs.attributes).sort());
  for (const [name, attribute] of Object.entries(theirs.attributes)) {
    const mine = ours.attribute(name);
    expect(mine.itemSize, name).toBe(attribute.itemSize);
    expect(mine.count, name).toBe(attribute.count);
    const a = mine.array;
    const b = (attribute as THREE.BufferAttribute).array;
    let worst = 0;
    for (let i = 0; i < b.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]) / Math.max(1, Math.abs(b[i])));
    expect(worst, `${name} 최대 차이`).toBeLessThan(tolerance);
  }
  if (theirs.index) {
    expect(ours.index, '색인').not.toBeNull();
    expect(Array.from(ours.index!)).toEqual(Array.from(theirs.index.array));
    expect(ours.index!.constructor).toBe(theirs.index.array.constructor);
  } else expect(ours.index).toBeNull();
  expect(ours.groups.map((g) => [g.start, g.count, g.material])).toEqual(theirs.groups.map((g) => [g.start, g.count, g.materialIndex]));
}

const v3 = (points: readonly [number, number, number][]) => points.map(([x, y, z]) => new Vector3(x, y, z));
const t3 = (points: readonly [number, number, number][]) => points.map(([x, y, z]) => new THREE.Vector3(x, y, z));

describe('빌더가 three판과 같다', () => {
  it('상자', () => {
    expectSame(boxGeometry(), new THREE.BoxGeometry());
    expectSame(boxGeometry({ width: 2, height: 0.5, depth: 3, widthSegments: 3, heightSegments: 2, depthSegments: 4 }), new THREE.BoxGeometry(2, 0.5, 3, 3, 2, 4));
  });

  it('판·원판·고리', () => {
    expectSame(planeGeometry({ width: 4, height: 2, widthSegments: 5, heightSegments: 3 }), new THREE.PlaneGeometry(4, 2, 5, 3));
    expectSame(circleGeometry(), new THREE.CircleGeometry());
    expectSame(circleGeometry({ radius: 2, segments: 7, thetaStart: 0.3, thetaLength: 2 }), new THREE.CircleGeometry(2, 7, 0.3, 2));
    expectSame(ringGeometry({ innerRadius: 0.2, outerRadius: 1.5, thetaSegments: 12, phiSegments: 3 }), new THREE.RingGeometry(0.2, 1.5, 12, 3));
  });

  it('구', () => {
    expectSame(sphereGeometry(), new THREE.SphereGeometry());
    expectSame(sphereGeometry({ radius: 1, widthSegments: 24, heightSegments: 16 }), new THREE.SphereGeometry(1, 24, 16));
    expectSame(sphereGeometry({ radius: 2, widthSegments: 10, heightSegments: 6, phiStart: 0.5, phiLength: 3, thetaStart: 0.4, thetaLength: 1.5 }), new THREE.SphereGeometry(2, 10, 6, 0.5, 3, 0.4, 1.5));
  });

  it('원기둥·원뿔', () => {
    expectSame(cylinderGeometry(), new THREE.CylinderGeometry());
    expectSame(cylinderGeometry({ radiusTop: 0.5, radiusBottom: 1, height: 2, radialSegments: 9, heightSegments: 3, thetaStart: 0.2, thetaLength: 4 }), new THREE.CylinderGeometry(0.5, 1, 2, 9, 3, false, 0.2, 4));
    expectSame(cylinderGeometry({ radialSegments: 6, openEnded: true }), new THREE.CylinderGeometry(1, 1, 1, 6, 1, true));
    expectSame(coneGeometry({ radius: 0.7, height: 1.4, radialSegments: 10, heightSegments: 2 }), new THREE.ConeGeometry(0.7, 1.4, 10, 2));
  });

  it('도넛·매듭·캡슐·돌림 모양', () => {
    expectSame(torusGeometry(), new THREE.TorusGeometry());
    expectSame(torusGeometry({ radius: 2, tube: 0.3, radialSegments: 8, tubularSegments: 20, arc: 4 }), new THREE.TorusGeometry(2, 0.3, 8, 20, 4));
    expectSame(torusKnotGeometry({ tubularSegments: 40, radialSegments: 6, p: 3, q: 5 }), new THREE.TorusKnotGeometry(1, 0.4, 40, 6, 3, 5));
    expectSame(capsuleGeometry({ radius: 0.5, height: 1.2, capSegments: 5, radialSegments: 10, heightSegments: 2 }), new THREE.CapsuleGeometry(0.5, 1.2, 5, 10, 2));
    const profile: [number, number][] = [[0, -1], [0.6, -0.8], [0.8, 0], [0.4, 0.7], [0.1, 1]];
    expectSame(latheGeometry({ points: profile, segments: 16, phiLength: 5 }), new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 16, 0, 5));
  });

  it('다면체', () => {
    expectSame(tetrahedronGeometry(), new THREE.TetrahedronGeometry());
    expectSame(octahedronGeometry({ radius: 2, detail: 1 }), new THREE.OctahedronGeometry(2, 1));
    expectSame(icosahedronGeometry({ detail: 0 }), new THREE.IcosahedronGeometry(1, 0));
    expectSame(icosahedronGeometry({ radius: 1.5, detail: 3 }), new THREE.IcosahedronGeometry(1.5, 3));
    expectSame(dodecahedronGeometry({ detail: 1 }), new THREE.DodecahedronGeometry(1, 1));
  });

  it('둥근 상자', () => {
    expectSame(roundedBoxGeometry(), new RoundedBoxGeometry());
    expectSame(roundedBoxGeometry({ width: 2, height: 1, depth: 0.6, segments: 4, radius: 0.15 }), new RoundedBoxGeometry(2, 1, 0.6, 4, 0.15));
    expectSame(roundedBoxGeometry({ segments: 0 }), new RoundedBoxGeometry(1, 1, 1, 0));
  });

  it('관 (캣멀-롬 구심·닫힌 고리·베지어)', () => {
    const cable: [number, number, number][] = [[0, 0, 0], [0.3, 0.2, 0.1], [0.8, 0.1, -0.2], [1.2, 0.5, 0], [1.5, 0.4, 0.6]];
    expectSame(
      tubeGeometry(new CatmullRomCurve3(v3(cable), false, 'centripetal'), { tubularSegments: 60, radius: 0.05, radialSegments: 6 }),
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(t3(cable), false, 'centripetal'), 60, 0.05, 6),
    );
    const loop: [number, number, number][] = [[1, 0, 0], [0, 0.2, 1], [-1, 0, 0], [0, -0.2, -1]];
    expectSame(
      tubeGeometry(new CatmullRomCurve3(v3(loop), true, 'centripetal'), { tubularSegments: 40, radius: 0.1, radialSegments: 5, closed: true }),
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(t3(loop), true, 'centripetal'), 40, 0.1, 5, true),
    );
    expectSame(
      tubeGeometry(new CatmullRomCurve3(v3(cable), false, 'catmullrom', 0.3), { tubularSegments: 20, radius: 0.2 }),
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(t3(cable), false, 'catmullrom', 0.3), 20, 0.2),
    );
    const [a, b, c, d] = [[0, 0, 0], [1, 2, 0], [2, -1, 1], [3, 0, 0]] as [number, number, number][];
    expectSame(
      tubeGeometry(new CubicBezierCurve3(...(v3([a, b, c, d]) as [Vector3, Vector3, Vector3, Vector3])), { tubularSegments: 16, radius: 0.3, radialSegments: 4 }),
      new THREE.TubeGeometry(new THREE.CubicBezierCurve3(...(t3([a, b, c, d]) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3])), 16, 0.3, 4),
    );
  });

  /** 같은 그리기 명령을 우리 `Shape`와 three `Shape`에 함께 내린다 */
  function bothShapes(draw: (s: { moveTo(x: number, y: number): unknown; lineTo(x: number, y: number): unknown; quadraticCurveTo(a: number, b: number, x: number, y: number): unknown; bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): unknown; absarc(x: number, y: number, r: number, s: number, e: number, cw?: boolean): unknown; absellipse(x: number, y: number, rx: number, ry: number, s: number, e: number, cw?: boolean, rot?: number): unknown }) => void, hole?: typeof draw): [Shape, THREE.Shape] {
    const ours = new Shape();
    const theirs = new THREE.Shape();
    draw(ours);
    draw(theirs);
    if (hole) {
      const oursHole = new Path();
      const theirsHole = new THREE.Path();
      hole(oursHole);
      hole(theirsHole);
      ours.holes.push(oursHole);
      theirs.holes.push(theirsHole);
    }
    return [ours, theirs];
  }

  const roundedRect = (s: Parameters<Parameters<typeof bothShapes>[0]>[0]) => {
    s.moveTo(-1, -0.5);
    s.lineTo(0.8, -0.5);
    s.quadraticCurveTo(1, -0.5, 1, -0.3);
    s.lineTo(1, 0.3);
    s.bezierCurveTo(1, 0.5, 0.9, 0.5, 0.8, 0.5);
    s.lineTo(-1, 0.5);
    s.lineTo(-1, -0.5);
  };
  const circleHole = (s: Parameters<Parameters<typeof bothShapes>[0]>[0]) => s.absarc(0, 0, 0.25, 0, Math.PI * 2, true);

  it('모서리 선 (색인 있는 상자·색인 없는 면·꺾임 각)', () => {
    expectSame(edgesGeometry(boxGeometry()), new THREE.EdgesGeometry(new THREE.BoxGeometry()));
    expectSame(edgesGeometry(sphereGeometry({ widthSegments: 8, heightSegments: 6 }), 30), new THREE.EdgesGeometry(new THREE.SphereGeometry(1, 8, 6), 30));
    expectSame(edgesGeometry(planeGeometry({ widthSegments: 2 }).toNonIndexed()), new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1, 2).toNonIndexed()));
    expect(edgesGeometry(boxGeometry()).topology).toBe('line-list');
  });

  it('판 모양 (구멍·곡선·여러 모양)', () => {
    const [ours, theirs] = bothShapes(roundedRect, circleHole);
    expectSame(shapeGeometry(ours, { curveSegments: 6 }), new THREE.ShapeGeometry(theirs, 6));
    const [o2, t2] = bothShapes((s) => s.absellipse(3, 0, 0.5, 0.3, 0, Math.PI * 2, false, 0.4));
    const [o1, t1] = bothShapes(roundedRect, circleHole);
    expectSame(shapeGeometry([o1, o2]), new THREE.ShapeGeometry([t1, t2]));
  });

  it('돌출 (모서리 깎기 켬·끔·칸·길 따라)', () => {
    const [ours, theirs] = bothShapes(roundedRect, circleHole);
    expectSame(extrudeGeometry(ours), new THREE.ExtrudeGeometry(theirs));
    expectSame(
      extrudeGeometry(ours, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 4, curveSegments: 8, steps: 3 }),
      new THREE.ExtrudeGeometry(theirs, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 4, curveSegments: 8, steps: 3 }),
    );
    expectSame(extrudeGeometry(ours, { depth: 2, bevelEnabled: false }), new THREE.ExtrudeGeometry(theirs, { depth: 2, bevelEnabled: false }));
    const path: [number, number, number][] = [[0, 0, 0], [0, 1, 1], [1, 2, 1.5], [2, 2, 3]];
    const [square, threeSquare] = bothShapes((s) => {
      s.moveTo(-0.1, -0.1);
      s.lineTo(0.1, -0.1);
      s.lineTo(0.1, 0.1);
      s.lineTo(-0.1, 0.1);
    });
    expectSame(
      extrudeGeometry(square, { steps: 12, extrudePath: new CatmullRomCurve3(v3(path)) }),
      new THREE.ExtrudeGeometry(threeSquare, { steps: 12, extrudePath: new THREE.CatmullRomCurve3(t3(path)) }),
    );
  });
});

/** 삼각형마다 (b-a)×(c-a)가 꼭짓점 법선 쪽을 보면 앞면이 바깥이다 (반시계, gpu 길의 `cullMode: 'back'`) */
function facesOutward(geometry: Geometry): boolean {
  const p = geometry.attribute('position');
  const n = geometry.attribute('normal');
  const index = geometry.index!;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const e1 = [0, 1, 2].map((k) => p.get(b, k) - p.get(a, k));
    const e2 = [0, 1, 2].map((k) => p.get(c, k) - p.get(a, k));
    const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const normal = [0, 1, 2].map((k) => n.get(a, k) + n.get(b, k) + n.get(c, k));
    if (cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] <= 0) return false;
  }
  return true;
}

describe('Geometry', () => {
  it('box-stack gpu 길의 모양(상자·구·눕힌 판)은 앞면이 바깥을 본다', () => {
    expect(facesOutward(boxGeometry({ width: 2, height: 2, depth: 2 }))).toBe(true);
    expect(facesOutward(sphereGeometry({ radius: 1.5, widthSegments: 24, heightSegments: 16 }))).toBe(true);
    const ground = planeGeometry({ width: 80, height: 80 }).rotateX(-Math.PI / 2);
    expect(facesOutward(ground)).toBe(true);
    expect(ground.attribute('normal').get(0, 1)).toBeCloseTo(1, 6);
  });

  it('합치기·같은 꼭짓점 묶기가 three판과 같다', () => {
    const parts = [boxGeometry({ width: 2 }), sphereGeometry({ widthSegments: 8, heightSegments: 4 }).translate(0, 2, 0), cylinderGeometry({ radialSegments: 5 })];
    const threeParts = [new THREE.BoxGeometry(2), new THREE.SphereGeometry(1, 8, 4).translate(0, 2, 0), new THREE.CylinderGeometry(1, 1, 1, 5)];
    // three는 useGroups가 거짓이어도 합친 뒤 groups를 비운다
    expectSame(mergeGeometries(parts.map((p) => p.clone().clearGroups()), true), threeMerge(threeParts.map((p) => (p.clearGroups(), p)), true)!);
    expectSame(mergeVertices(boxGeometry().deleteAttribute('normal').deleteAttribute('uv')), threeMergeVertices(new THREE.BoxGeometry().deleteAttribute('normal').deleteAttribute('uv')));
    expect(() => mergeGeometries([boxGeometry(), boxGeometry().toNonIndexed()])).toThrow(/색인/);
    expect(() => mergeGeometries([boxGeometry(), boxGeometry().deleteAttribute('uv')])).toThrow(/속성/);
  });

  it('고치는 도우미가 three판과 같다 (옮기기·돌리기·키우기·법선 다시 계산·색인 풀기)', () => {
    const ours = torusGeometry({ radialSegments: 6, tubularSegments: 10 }).rotateX(-Math.PI / 2).scale(1, 2, 0.5).translate(1, 2, 3).rotateY(0.7);
    const theirs = new THREE.TorusGeometry(1, 0.4, 6, 10).rotateX(-Math.PI / 2).scale(1, 2, 0.5).translate(1, 2, 3).rotateY(0.7);
    expectSame(ours, theirs);
    const recomputed = theirs.clone();
    recomputed.computeVertexNormals();
    expectSame(ours.clone().computeVertexNormals(), recomputed);
    expectSame(ours.toNonIndexed(), theirs.toNonIndexed());
  });

  it('경계 상자·구가 three판과 같고, 고치면 다시 계산한다', () => {
    const ours = icosahedronGeometry({ radius: 2, detail: 1 }).translate(1, 0, 0);
    const theirs = new THREE.IcosahedronGeometry(2, 1).translate(1, 0, 0);
    theirs.computeBoundingBox();
    theirs.computeBoundingSphere();
    expect(ours.boundingBox.min.x).toBeCloseTo(theirs.boundingBox!.min.x, 5);
    expect(ours.boundingBox.max.y).toBeCloseTo(theirs.boundingBox!.max.y, 5);
    expect(ours.boundingSphere.radius).toBeCloseTo(theirs.boundingSphere!.radius, 5);
    const before = ours.version;
    ours.translate(0, 5, 0);
    expect(ours.version).toBeGreaterThan(before);
    expect(ours.boundingBox.min.y).toBeCloseTo(theirs.boundingBox!.min.y + 5, 5);
  });

  it('three 짝 맞추기가 값을 그대로 옮긴다 (끼워 넣은 속성 포함)', () => {
    const three = new THREE.CylinderGeometry(1, 0.5, 2, 7);
    expectSame(fromThreeGeometry(three), three);
    expectSame(cylinderGeometry({ radiusTop: 1, radiusBottom: 0.5, height: 2, radialSegments: 7 }), toThreeGeometry(fromThreeGeometry(three)));
    const interleaved = new THREE.InterleavedBuffer(new Float32Array([0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1]), 5);
    const source = new THREE.BufferGeometry();
    source.setAttribute('position', new THREE.InterleavedBufferAttribute(interleaved, 3, 0));
    source.setAttribute('uv', new THREE.InterleavedBufferAttribute(interleaved, 2, 3));
    const ours = fromThreeGeometry(source);
    expect(ours.vertexCount).toBe(3);
    expect(ours.attribute('uv').get(1, 0)).toBe(1);
    expect(Array.from(toThreeGeometry(ours).attributes.position.array)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  });

  it('색인은 65,535를 넘게 가리키면 32비트', () => {
    expect(sphereGeometry().indexFormat).toBe('uint16');
    expect(planeGeometry({ widthSegments: 300, heightSegments: 300 }).indexFormat).toBe('uint32');
  });

  it('꼭짓점 흐름이 gpu 층 VertexLayout에 그대로 들어간다', () => {
    const geometry = sphereGeometry({ widthSegments: 6, heightSegments: 4 });
    geometry.setAttribute('color', new GeometryAttribute(new Uint8Array(geometry.vertexCount * 4).fill(255), 4, true));
    const streams = geometry.vertexStreams([['position', 'normal', 'uv'], ['color']] as const);
    expect(streams[0].stride).toBe(32);
    expect(streams[0].attributes.map((a) => [a.semantic, a.format, a.offset])).toEqual([['position', 'float32x3', 0], ['normal', 'float32x3', 12], ['uv', 'float32x2', 24]]);
    expect(streams[1].attributes[0].format).toBe('unorm8x4');
    expect(streams[0].data.byteLength).toBe(geometry.vertexCount * 32);
    // 셋째 꼭짓점의 법선 y가 제자리에 있다
    expect((streams[0].data as Float32Array)[2 * 8 + 4]).toBe(geometry.attribute('normal').get(2, 1));
    const layout = new VertexLayout(streams as readonly VertexBufferDesc[]);
    expect(layout.slots.get('color')).toBe(1);
    // 표준 의미는 gpu 층의 의미에 모두 있다 (타입 검사)
    const semantic: VertexSemantic = 'position' satisfies GeometrySemantic;
    expect(semantic).toBe('position');
  });

  it('광선 닿기: 월드 행렬로 옮긴 상자의 가까운 면', () => {
    const box = boxGeometry({ width: 2, height: 2, depth: 2 });
    const world = new Matrix4().makeTranslation(0, 0, -5);
    const hit = intersectGeometry(new Ray([0, 0, 0], [0, 0, -1]), box, world);
    expect(hit?.distance).toBeCloseTo(4, 6);
    expect(hit?.point[2]).toBeCloseTo(-4, 6);
    expect(intersectGeometry(new Ray([0, 3, 0], [0, 0, -1]), box, world)).toBeNull();
  });

  it('광선 닿기: 닿은 곳의 uv를 세 꼭짓점 무게로 읽는다', () => {
    const quad = new Geometry('quad')
      .setAttribute('position', new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0]), 3)
      .setAttribute('uv', new Float32Array([0, 0, 1, 0, 0, 1]), 2);
    const hit = intersectGeometry(new Ray([0.5, 1, 1], [0, 0, -1]), quad);
    expect(hit?.barycentric.reduce((a, b) => a + b)).toBeCloseTo(1, 9);
    const uv = hit && attributeAt(quad, hit, 'uv');
    expect(uv?.[0]).toBeCloseTo(0.25, 9);
    expect(uv?.[1]).toBeCloseTo(0.5, 9);
    expect(hit && attributeAt(quad, hit, 'color')).toBeNull();
  });
});

describe('지오메트리 종류 등록부', () => {
  it('이름과 값으로 만들고, 빠진 값은 three 기본값이다', () => {
    expectSame(buildGeometry({ kind: 'box', options: { width: 2 } }), new THREE.BoxGeometry(2));
    expectSame(buildGeometry({ kind: 'sphere' }), new THREE.SphereGeometry());
    expectSame(buildGeometry({ kind: 'roundedBox', options: { radius: 0.2, segments: 3 } }), new RoundedBoxGeometry(1, 1, 1, 3, 0.2));
    expect(() => buildGeometry({ kind: 'teapot' })).toThrow(/teapot/);
  });

  it('같은 값이면 한 벌을 나눠 쓴다 (기본값을 적었든 뺐든)', () => {
    const cache = new GeometryCache();
    const a = cache.get({ kind: 'cylinder', options: { radialSegments: 8 } });
    const b = cache.get({ kind: 'cylinder', options: { radialSegments: 8, height: 1 } });
    const c = cache.get({ kind: 'cylinder', options: { radialSegments: 9 } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(cache.size).toBe(2);
  });

  it('기본 종류가 모두 기본값으로 만들어진다', () => {
    for (const kind of geometryKinds()) {
      const geometry = buildGeometry({ kind: kind.name });
      expect(geometry.vertexCount, kind.name).toBeGreaterThan(0);
    }
  });
});
