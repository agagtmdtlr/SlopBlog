/**
 * 2차원 모양 빌더: 판(`shapeGeometry`)과 돌출(`extrudeGeometry`). three.js `ShapeGeometry`·`ExtrudeGeometry`와 같은 식이다 (MIT, 결정 N5).
 * 윤곽은 반시계로 맞춰 앞면이 +Z를 본다. GPU와 DOM에 의존하지 않는다.
 */
import { GeometryAttribute } from '../attribute';
import { Geometry } from '../geometry';
import { GeometryWriter } from '../writer';
import type { Curve3 } from '../curves/curve';
import type { Shape } from '../curves/path';
import { isClockWise, triangulateShape } from '../curves/shapeUtils';
import { Vector2, Vector3 } from '../../math/vector';

/** 모양을 XY 평면의 판으로. 모양이 여럿이면 모양마다 재질 칸 하나. UV는 XY 좌표 그대로 */
export function shapeGeometry(shapes: Shape | readonly Shape[], { curveSegments = 12 } = {}): Geometry {
  const w = new GeometryWriter();
  const add = (shape: Shape) => {
    const offset = w.vertexCount;
    const points = shape.extractPoints(curveSegments);
    let outline = points.shape;
    const holes = points.holes;
    if (!isClockWise(outline)) outline = outline.reverse();
    for (let i = 0; i < holes.length; i++) if (isClockWise(holes[i])) holes[i] = holes[i].reverse();
    const faces = triangulateShape(outline, holes);
    for (const hole of holes) outline = outline.concat(hole);
    for (const p of outline) w.vertex(p.x, p.y, 0, 0, 0, 1, p.x, p.y);
    for (const [a, b, c] of faces) w.triangle(a + offset, b + offset, c + offset);
  };
  if (Array.isArray(shapes)) {
    shapes.forEach((shape, i) => {
      add(shape);
      w.closeGroup(i);
    });
  } else add(shapes as Shape);
  return w.finish('shape');
}

export interface ExtrudeOptions {
  /** 곡선 조각을 나누는 수 */
  curveSegments?: number;
  /** 깊이 방향 칸 수 */
  steps?: number;
  depth?: number;
  bevelEnabled?: boolean;
  bevelThickness?: number;
  bevelSize?: number;
  bevelOffset?: number;
  bevelSegments?: number;
  /** 이 3차원 곡선을 따라 돌출한다 (그러면 모서리 깎기는 꺼진다) */
  extrudePath?: Curve3;
}

/** 모양을 Z로 돌출한다 (모서리 깎기 기본 켬). 재질 칸: 앞뒤 뚜껑 0, 옆 1. 색인 없음, 법선은 면에서 계산 */
export function extrudeGeometry(shapes: Shape | readonly Shape[], options: ExtrudeOptions = {}): Geometry {
  const list = Array.isArray(shapes) ? (shapes as readonly Shape[]) : [shapes as Shape];
  const verticesArray: number[] = [];
  const uvArray: number[] = [];
  const groups: [number, number, number][] = [];
  for (const shape of list) addShape(shape, options, verticesArray, uvArray, groups);
  const geometry = new Geometry('extrude');
  geometry.setAttribute('position', GeometryAttribute.float(verticesArray, 3));
  geometry.setAttribute('uv', GeometryAttribute.float(uvArray, 2));
  for (const [start, count, material] of groups) geometry.addGroup(start, count, material);
  geometry.computeVertexNormals();
  return geometry;
}

function addShape(shape: Shape, options: ExtrudeOptions, verticesArray: number[], uvArray: number[], groups: [number, number, number][]): void {
  const placeholder: number[] = [];
  const curveSegments = options.curveSegments ?? 12;
  const steps = options.steps ?? 1;
  const depth = options.depth ?? 1;
  let bevelEnabled = options.bevelEnabled ?? true;
  let bevelThickness = options.bevelThickness ?? 0.2;
  let bevelSize = options.bevelSize ?? bevelThickness - 0.1;
  let bevelOffset = options.bevelOffset ?? 0;
  let bevelSegments = options.bevelSegments ?? 3;
  const extrudePath = options.extrudePath;
  let extrudePoints: Vector3[] = [];
  let frames: ReturnType<Curve3['computeFrenetFrames']> | null = null;
  const binormal = new Vector3(), normal = new Vector3(), position2 = new Vector3();
  if (extrudePath) {
    extrudePoints = extrudePath.getSpacedPoints(steps);
    bevelEnabled = false;
    const closed = 'closed' in extrudePath ? Boolean((extrudePath as { closed?: boolean }).closed) : false;
    frames = extrudePath.computeFrenetFrames(steps, closed);
  }
  if (!bevelEnabled) {
    bevelSegments = 0;
    bevelThickness = 0;
    bevelSize = 0;
    bevelOffset = 0;
  }

  const shapePoints = shape.extractPoints(curveSegments);
  let vertices = shapePoints.shape;
  const holes = shapePoints.holes;
  if (!isClockWise(vertices)) {
    vertices = vertices.reverse();
    for (let h = 0; h < holes.length; h++) if (isClockWise(holes[h])) holes[h] = holes[h].reverse();
  }

  const mergeOverlapping = (points: Vector2[]) => {
    const thresholdSq = 1e-10 * 1e-10;
    let prev = points[0];
    for (let i = 1; i <= points.length; i++) {
      const current = i % points.length;
      const pos = points[current];
      const dx = pos.x - prev.x, dy = pos.y - prev.y;
      const scale = Math.max(Math.abs(pos.x), Math.abs(pos.y), Math.abs(prev.x), Math.abs(prev.y));
      if (dx * dx + dy * dy <= thresholdSq * scale * scale) {
        points.splice(current, 1);
        i--;
        continue;
      }
      prev = pos;
    }
  };
  mergeOverlapping(vertices);
  holes.forEach(mergeOverlapping);

  const numHoles = holes.length;
  const contour = vertices;
  for (const hole of holes) vertices = vertices.concat(hole);

  const scalePt2 = (pt: Vector2, vec: Vector2, size: number) => pt.clone().addScaledVector(vec, size);
  const vlen = vertices.length;

  const bevelVec = (inPt: Vector2, inPrev: Vector2, inNext: Vector2): Vector2 => {
    let tx: number, ty: number, shrink: number;
    const pvx = inPt.x - inPrev.x, pvy = inPt.y - inPrev.y;
    const nvx = inNext.x - inPt.x, nvy = inNext.y - inPt.y;
    const prevLenSq = pvx * pvx + pvy * pvy;
    const collinear = pvx * nvy - pvy * nvx;
    if (Math.abs(collinear) > Number.EPSILON) {
      const prevLen = Math.sqrt(prevLenSq);
      const nextLen = Math.sqrt(nvx * nvx + nvy * nvy);
      const psx = inPrev.x - pvy / prevLen, psy = inPrev.y + pvx / prevLen;
      const nsx = inNext.x - nvy / nextLen, nsy = inNext.y + nvx / nextLen;
      const sf = ((nsx - psx) * nvy - (nsy - psy) * nvx) / (pvx * nvy - pvy * nvx);
      tx = psx + pvx * sf - inPt.x;
      ty = psy + pvy * sf - inPt.y;
      const lenSq = tx * tx + ty * ty;
      if (lenSq <= 2) return new Vector2(tx, ty);
      shrink = Math.sqrt(lenSq / 2);
    } else {
      let same = false;
      if (pvx > Number.EPSILON) same = nvx > Number.EPSILON;
      else if (pvx < -Number.EPSILON) same = nvx < -Number.EPSILON;
      else same = Math.sign(pvy) === Math.sign(nvy);
      if (same) {
        tx = -pvy;
        ty = pvx;
        shrink = Math.sqrt(prevLenSq);
      } else {
        tx = pvx;
        ty = pvy;
        shrink = Math.sqrt(prevLenSq / 2);
      }
    }
    return new Vector2(tx / shrink, ty / shrink);
  };

  const movements = (points: Vector2[]) => {
    const out: Vector2[] = [];
    for (let i = 0, il = points.length, j = il - 1, k = i + 1; i < il; i++, j++, k++) {
      if (j === il) j = 0;
      if (k === il) k = 0;
      out[i] = bevelVec(points[i], points[j], points[k]);
    }
    return out;
  };
  const contourMovements = movements(contour);
  const holesMovements: Vector2[][] = [];
  let verticesMovements = contourMovements.concat();
  for (let h = 0; h < numHoles; h++) {
    const m = movements(holes[h]);
    holesMovements.push(m);
    verticesMovements = verticesMovements.concat(m);
  }

  const v = (x: number, y: number, z: number) => placeholder.push(x, y, z);

  let faces: [number, number, number][];
  if (bevelSegments === 0) faces = triangulateShape(contour, holes);
  else {
    const contracted: Vector2[] = [];
    const expandedHoles: Vector2[][] = [];
    for (let b = 0; b < bevelSegments; b++) {
      const t = b / bevelSegments;
      const z = bevelThickness * Math.cos((t * Math.PI) / 2);
      const bs = bevelSize * Math.sin((t * Math.PI) / 2) + bevelOffset;
      for (let i = 0; i < contour.length; i++) {
        const vert = scalePt2(contour[i], contourMovements[i], bs);
        v(vert.x, vert.y, -z);
        if (t === 0) contracted.push(vert);
      }
      for (let h = 0; h < numHoles; h++) {
        const holeVertices: Vector2[] = [];
        for (let i = 0; i < holes[h].length; i++) {
          const vert = scalePt2(holes[h][i], holesMovements[h][i], bs);
          v(vert.x, vert.y, -z);
          if (t === 0) holeVertices.push(vert);
        }
        if (t === 0) expandedHoles.push(holeVertices);
      }
    }
    faces = triangulateShape(contracted, expandedHoles);
  }
  const flen = faces.length;
  const bs = bevelSize + bevelOffset;

  const layer = (s: number, z: number) => {
    for (let i = 0; i < vlen; i++) {
      const vert = bevelEnabled ? scalePt2(vertices[i], verticesMovements[i], bs) : vertices[i];
      if (!frames) v(vert.x, vert.y, z);
      else {
        normal.copy(frames.normals[s]).multiplyScalar(vert.x);
        binormal.copy(frames.binormals[s]).multiplyScalar(vert.y);
        position2.copy(extrudePoints[s]).add(normal).add(binormal);
        v(position2.x, position2.y, position2.z);
      }
    }
  };
  layer(0, 0);
  for (let s = 1; s <= steps; s++) layer(s, (depth / steps) * s);

  for (let b = bevelSegments - 1; b >= 0; b--) {
    const t = b / bevelSegments;
    const z = bevelThickness * Math.cos((t * Math.PI) / 2);
    const bsb = bevelSize * Math.sin((t * Math.PI) / 2) + bevelOffset;
    for (let i = 0; i < contour.length; i++) {
      const vert = scalePt2(contour[i], contourMovements[i], bsb);
      v(vert.x, vert.y, depth + z);
    }
    for (let h = 0; h < holes.length; h++) {
      for (let i = 0; i < holes[h].length; i++) {
        const vert = scalePt2(holes[h][i], holesMovements[h][i], bsb);
        v(vert.x, vert.y, depth + z);
      }
    }
  }

  const addVertex = (index: number) => verticesArray.push(placeholder[index * 3], placeholder[index * 3 + 1], placeholder[index * 3 + 2]);
  const vtx = (i: number) => [verticesArray[i * 3], verticesArray[i * 3 + 1], verticesArray[i * 3 + 2]];
  // 세계 좌표 UV (three `WorldUVGenerator`)
  const f3 = (a: number, b: number, c: number) => {
    addVertex(a);
    addVertex(b);
    addVertex(c);
    const next = verticesArray.length / 3;
    for (let k = 3; k >= 1; k--) {
      const p = vtx(next - k);
      uvArray.push(p[0], p[1]);
    }
  };
  const f4 = (a: number, b: number, c: number, d: number) => {
    addVertex(a);
    addVertex(b);
    addVertex(d);
    addVertex(b);
    addVertex(c);
    addVertex(d);
    const next = verticesArray.length / 3;
    const [pa, pb, pc, pd] = [vtx(next - 6), vtx(next - 3), vtx(next - 2), vtx(next - 1)];
    const useX = Math.abs(pa[1] - pb[1]) < Math.abs(pa[0] - pb[0]);
    const uv = (p: number[]) => [useX ? p[0] : p[1], 1 - p[2]];
    for (const p of [pa, pb, pd, pb, pc, pd]) uvArray.push(...uv(p));
  };

  // 뚜껑
  let start = verticesArray.length / 3;
  if (bevelEnabled) {
    let offset = 0;
    for (let i = 0; i < flen; i++) f3(faces[i][2] + offset, faces[i][1] + offset, faces[i][0] + offset);
    offset = vlen * (steps + bevelSegments * 2);
    for (let i = 0; i < flen; i++) f3(faces[i][0] + offset, faces[i][1] + offset, faces[i][2] + offset);
  } else {
    for (let i = 0; i < flen; i++) f3(faces[i][2], faces[i][1], faces[i][0]);
    for (let i = 0; i < flen; i++) f3(faces[i][0] + vlen * steps, faces[i][1] + vlen * steps, faces[i][2] + vlen * steps);
  }
  groups.push([start, verticesArray.length / 3 - start, 0]);

  // 옆
  start = verticesArray.length / 3;
  const sidewalls = (points: Vector2[], layerOffset: number) => {
    let i = points.length;
    while (--i >= 0) {
      const j = i;
      let k = i - 1;
      if (k < 0) k = points.length - 1;
      for (let s = 0, sl = steps + bevelSegments * 2; s < sl; s++) {
        const slen1 = vlen * s, slen2 = vlen * (s + 1);
        f4(layerOffset + j + slen1, layerOffset + k + slen1, layerOffset + k + slen2, layerOffset + j + slen2);
      }
    }
  };
  let layerOffset = 0;
  sidewalls(contour, layerOffset);
  layerOffset += contour.length;
  for (const hole of holes) {
    sidewalls(hole, layerOffset);
    layerOffset += hole.length;
  }
  groups.push([start, verticesArray.length / 3 - start, 1]);
}
