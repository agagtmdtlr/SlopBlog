/**
 * 곡선 (docs/lib/geometry.md "곡선"). 매개변수 t(0~1)로 점을 내는 `getPoint`만 구현하면, 길이·고른 간격 점·접선·프레네 틀은 이 바탕이 맡는다.
 * 관·돌출·선반 같은 빌더가 곡선을 받는다. 식은 three.js `Curve`와 같다 (MIT, 결정 N5). GPU와 DOM에 의존하지 않는다.
 */
import { Matrix4 } from '../../math/matrix4';
import { Vector2, Vector3 } from '../../math/vector';

/** 곡선이 다루는 벡터: 2차원(`Path`·`Shape`) 또는 3차원(관의 길) */
export type CurveVector = Vector2 | Vector3;

export abstract class Curve<V extends CurveVector> {
  /** 길이를 잴 때 나누는 수 */
  arcLengthDivisions = 200;
  private cachedLengths: number[] | null = null;

  /** t(0~1, 매개변수)의 점. 새 벡터 대신 `target`에 쓸 수 있다 */
  abstract getPoint(t: number, target?: V): V;

  /** 이 곡선의 벡터 하나 (접선 계산용) */
  protected abstract vector(): V;

  /** u(0~1, 길이 비율)의 점 */
  getPointAt(u: number, target?: V): V {
    return this.getPoint(this.getUtoTmapping(u), target);
  }

  /** 매개변수로 고르게 나눈 점 `divisions + 1`개 */
  getPoints(divisions = 5): V[] {
    const points: V[] = [];
    for (let d = 0; d <= divisions; d++) points.push(this.getPoint(d / divisions));
    return points;
  }

  /** 길이로 고르게 나눈 점 `divisions + 1`개 */
  getSpacedPoints(divisions = 5): V[] {
    const points: V[] = [];
    for (let d = 0; d <= divisions; d++) points.push(this.getPointAt(d / divisions));
    return points;
  }

  getLength(): number {
    const lengths = this.getLengths();
    return lengths[lengths.length - 1];
  }

  /** 0부터 나눈 점마다의 누적 길이 */
  getLengths(divisions = this.arcLengthDivisions): number[] {
    if (this.cachedLengths && this.cachedLengths.length === divisions + 1) return this.cachedLengths;
    const cache = [0];
    let last = this.getPoint(0);
    let sum = 0;
    for (let p = 1; p <= divisions; p++) {
      const current = this.getPoint(p / divisions);
      sum += (current as Vector3).distanceTo(last as Vector3);
      cache.push(sum);
      last = current;
    }
    this.cachedLengths = cache;
    return cache;
  }

  /** 점을 고친 뒤 길이 기억을 버린다 */
  updateArcLengths(): void {
    this.cachedLengths = null;
  }

  /** 길이 비율 u(또는 거리 `distance`)를 매개변수 t로 */
  getUtoTmapping(u: number, distance?: number): number {
    const lengths = this.getLengths();
    const il = lengths.length;
    const target = distance ? distance : u * lengths[il - 1];
    let low = 0;
    let high = il - 1;
    let i = 0;
    while (low <= high) {
      i = Math.floor(low + (high - low) / 2);
      const comparison = lengths[i] - target;
      if (comparison < 0) low = i + 1;
      else if (comparison > 0) high = i - 1;
      else {
        high = i;
        break;
      }
    }
    i = high;
    if (lengths[i] === target) return i / (il - 1);
    const before = lengths[i];
    const segment = lengths[i + 1] - before;
    return (i + (target - before) / segment) / (il - 1);
  }

  /** t의 단위 접선 (앞뒤 작은 걸음의 차) */
  getTangent(t: number, target?: V): V {
    const delta = 0.0001;
    const pt1 = this.getPoint(Math.max(0, t - delta));
    const pt2 = this.getPoint(Math.min(1, t + delta));
    const tangent = target ?? this.vector();
    return (tangent as Vector3).copy(pt2 as Vector3).sub(pt1 as Vector3).normalize() as unknown as V;
  }

  getTangentAt(u: number, target?: V): V {
    return this.getTangent(this.getUtoTmapping(u), target);
  }
}

/** 접선·법선·종법선 묶음 (관을 감는 틀) */
export interface FrenetFrames {
  readonly tangents: Vector3[];
  readonly normals: Vector3[];
  readonly binormals: Vector3[];
}

/** 3차원 곡선: 관·길 돌출이 쓰는 비틀림 적은 틀(프레네 틀)을 낸다 */
export abstract class Curve3 extends Curve<Vector3> {
  protected vector(): Vector3 {
    return new Vector3();
  }

  /** 길이로 고르게 `segments`칸 (닫힌 곡선이면 끝과 처음의 비틀림을 고르게 나눈다) */
  computeFrenetFrames(segments: number, closed = false): FrenetFrames {
    const normal = new Vector3();
    const tangents: Vector3[] = [];
    const normals: Vector3[] = [];
    const binormals: Vector3[] = [];
    const vec = new Vector3();
    const mat = new Matrix4();
    for (let i = 0; i <= segments; i++) tangents[i] = this.getTangentAt(i / segments, new Vector3());
    normals[0] = new Vector3();
    binormals[0] = new Vector3();
    let min = Number.MAX_VALUE;
    const tx = Math.abs(tangents[0].x), ty = Math.abs(tangents[0].y), tz = Math.abs(tangents[0].z);
    if (tx <= min) {
      min = tx;
      normal.set(1, 0, 0);
    }
    if (ty <= min) {
      min = ty;
      normal.set(0, 1, 0);
    }
    if (tz <= min) normal.set(0, 0, 1);
    vec.crossVectors(tangents[0], normal).normalize();
    normals[0].crossVectors(tangents[0], vec);
    binormals[0].crossVectors(tangents[0], normals[0]);
    for (let i = 1; i <= segments; i++) {
      normals[i] = normals[i - 1].clone();
      binormals[i] = binormals[i - 1].clone();
      vec.crossVectors(tangents[i - 1], tangents[i]);
      if (vec.length() > Number.EPSILON) {
        vec.normalize();
        const theta = Math.acos(Math.min(1, Math.max(-1, tangents[i - 1].dot(tangents[i]))));
        normals[i].applyMatrix4(mat.makeRotationAxis(vec, theta));
      }
      binormals[i].crossVectors(tangents[i], normals[i]);
    }
    if (closed) {
      let theta = Math.acos(Math.min(1, Math.max(-1, normals[0].dot(normals[segments]))));
      theta /= segments;
      if (tangents[0].dot(vec.crossVectors(normals[0], normals[segments])) > 0) theta = -theta;
      for (let i = 1; i <= segments; i++) {
        normals[i].applyMatrix4(mat.makeRotationAxis(tangents[i], theta * i));
        binormals[i].crossVectors(tangents[i], normals[i]);
      }
    }
    return { tangents, normals, binormals };
  }
}

/** 2차원 곡선 (`Path`·`Shape`의 조각) */
export abstract class Curve2 extends Curve<Vector2> {
  protected vector(): Vector2 {
    return new Vector2();
  }
}
