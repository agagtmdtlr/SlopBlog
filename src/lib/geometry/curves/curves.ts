/**
 * 곡선 종류: 2차원 선분·베지어·타원·스플라인, 3차원 선분·베지어·캣멀-롬 (three.js의 같은 이름 곡선과 같은 식, MIT, 결정 N5).
 * GPU와 DOM에 의존하지 않는다.
 */
import { Vector2, Vector3 } from '../../math/vector';
import { Curve2, Curve3 } from './curve';

const catmullRom = (t: number, p0: number, p1: number, p2: number, p3: number) => {
  const v0 = (p2 - p0) * 0.5, v1 = (p3 - p1) * 0.5, t2 = t * t, t3 = t * t2;
  return (2 * p1 - 2 * p2 + v0 + v1) * t3 + (-3 * p1 + 3 * p2 - 2 * v0 - v1) * t2 + v0 * t + p1;
};
const quadratic = (t: number, p0: number, p1: number, p2: number) => {
  const k = 1 - t;
  return k * k * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
};
const cubic = (t: number, p0: number, p1: number, p2: number, p3: number) => {
  const k = 1 - t;
  return k * k * k * p0 + 3 * k * k * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t * p3;
};

export class LineCurve extends Curve2 {
  constructor(
    public v1 = new Vector2(),
    public v2 = new Vector2(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector2()): Vector2 {
    if (t === 1) return target.copy(this.v2);
    return target.copy(this.v2).sub(this.v1).multiplyScalar(t).add(this.v1);
  }

  override getPointAt(u: number, target?: Vector2): Vector2 {
    return this.getPoint(u, target);
  }

  override getTangent(_t: number, target = new Vector2()): Vector2 {
    return target.subVectors(this.v2, this.v1).normalize();
  }

  override getTangentAt(u: number, target?: Vector2): Vector2 {
    return this.getTangent(u, target);
  }
}

export class QuadraticBezierCurve extends Curve2 {
  constructor(
    public v0 = new Vector2(),
    public v1 = new Vector2(),
    public v2 = new Vector2(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector2()): Vector2 {
    return target.set(quadratic(t, this.v0.x, this.v1.x, this.v2.x), quadratic(t, this.v0.y, this.v1.y, this.v2.y));
  }
}

export class CubicBezierCurve extends Curve2 {
  constructor(
    public v0 = new Vector2(),
    public v1 = new Vector2(),
    public v2 = new Vector2(),
    public v3 = new Vector2(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector2()): Vector2 {
    return target.set(cubic(t, this.v0.x, this.v1.x, this.v2.x, this.v3.x), cubic(t, this.v0.y, this.v1.y, this.v2.y, this.v3.y));
  }
}

/** 타원 호. 각은 라디안, `clockwise`면 시계 방향으로 돈다. `rotation`은 중심 둘레 돌림 */
export class EllipseCurve extends Curve2 {
  constructor(
    public x = 0,
    public y = 0,
    public xRadius = 1,
    public yRadius = 1,
    public startAngle = 0,
    public endAngle = Math.PI * 2,
    public clockwise = false,
    public rotation = 0,
  ) {
    super();
  }

  getPoint(t: number, target = new Vector2()): Vector2 {
    const twoPi = Math.PI * 2;
    let delta = this.endAngle - this.startAngle;
    const samePoints = Math.abs(delta) < Number.EPSILON;
    while (delta < 0) delta += twoPi;
    while (delta > twoPi) delta -= twoPi;
    if (delta < Number.EPSILON) delta = samePoints ? 0 : twoPi;
    if (this.clockwise && !samePoints) delta = delta === twoPi ? -twoPi : delta - twoPi;
    const angle = this.startAngle + t * delta;
    let x = this.x + this.xRadius * Math.cos(angle);
    let y = this.y + this.yRadius * Math.sin(angle);
    if (this.rotation !== 0) {
      const cos = Math.cos(this.rotation), sin = Math.sin(this.rotation);
      const tx = x - this.x, ty = y - this.y;
      x = tx * cos - ty * sin + this.x;
      y = tx * sin + ty * cos + this.y;
    }
    return target.set(x, y);
  }
}

/** 점들을 지나는 매끈한 2차원 곡선 (균일 캣멀-롬) */
export class SplineCurve extends Curve2 {
  constructor(public points: Vector2[] = []) {
    super();
  }

  getPoint(t: number, target = new Vector2()): Vector2 {
    const points = this.points;
    const p = (points.length - 1) * t;
    const i = Math.floor(p);
    const weight = p - i;
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i > points.length - 2 ? points.length - 1 : i + 1];
    const p3 = points[i > points.length - 3 ? points.length - 1 : i + 2];
    return target.set(catmullRom(weight, p0.x, p1.x, p2.x, p3.x), catmullRom(weight, p0.y, p1.y, p2.y, p3.y));
  }
}

export class LineCurve3 extends Curve3 {
  constructor(
    public v1 = new Vector3(),
    public v2 = new Vector3(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    if (t === 1) return target.copy(this.v2);
    return target.copy(this.v2).sub(this.v1).multiplyScalar(t).add(this.v1);
  }

  override getPointAt(u: number, target?: Vector3): Vector3 {
    return this.getPoint(u, target);
  }

  override getTangent(_t: number, target = new Vector3()): Vector3 {
    return target.subVectors(this.v2, this.v1).normalize();
  }

  override getTangentAt(u: number, target?: Vector3): Vector3 {
    return this.getTangent(u, target);
  }
}

export class QuadraticBezierCurve3 extends Curve3 {
  constructor(
    public v0 = new Vector3(),
    public v1 = new Vector3(),
    public v2 = new Vector3(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    const { v0, v1, v2 } = this;
    return target.set(quadratic(t, v0.x, v1.x, v2.x), quadratic(t, v0.y, v1.y, v2.y), quadratic(t, v0.z, v1.z, v2.z));
  }
}

export class CubicBezierCurve3 extends Curve3 {
  constructor(
    public v0 = new Vector3(),
    public v1 = new Vector3(),
    public v2 = new Vector3(),
    public v3 = new Vector3(),
  ) {
    super();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    const { v0, v1, v2, v3 } = this;
    return target.set(cubic(t, v0.x, v1.x, v2.x, v3.x), cubic(t, v0.y, v1.y, v2.y, v3.y), cubic(t, v0.z, v1.z, v2.z, v3.z));
  }
}

export type CatmullRomType = 'centripetal' | 'chordal' | 'catmullrom';

/** 한 축의 3차 다항식 (캣멀-롬 조각) */
class CubicPoly {
  private c0 = 0;
  private c1 = 0;
  private c2 = 0;
  private c3 = 0;

  private init(x0: number, x1: number, t0: number, t1: number): void {
    this.c0 = x0;
    this.c1 = t0;
    this.c2 = -3 * x0 + 3 * x1 - 2 * t0 - t1;
    this.c3 = 2 * x0 - 2 * x1 + t0 + t1;
  }

  uniform(x0: number, x1: number, x2: number, x3: number, tension: number): void {
    this.init(x1, x2, tension * (x2 - x0), tension * (x3 - x1));
  }

  nonuniform(x0: number, x1: number, x2: number, x3: number, dt0: number, dt1: number, dt2: number): void {
    let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
    let t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
    t1 *= dt1;
    t2 *= dt1;
    this.init(x1, x2, t1, t2);
  }

  calc(t: number): number {
    const t2 = t * t;
    return this.c0 + this.c1 * t + this.c2 * t2 + this.c3 * t2 * t;
  }
}

/** 점들을 지나는 3차원 곡선 (전선·케이블·관의 길). 기본은 구심(centripetal)이라 뾰족한 데서 꼬이지 않는다 */
export class CatmullRomCurve3 extends Curve3 {
  private readonly px = new CubicPoly();
  private readonly py = new CubicPoly();
  private readonly pz = new CubicPoly();
  private readonly start = new Vector3();
  private readonly end = new Vector3();

  constructor(
    public points: Vector3[] = [],
    public closed = false,
    public curveType: CatmullRomType = 'centripetal',
    public tension = 0.5,
  ) {
    super();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    const points = this.points;
    const l = points.length;
    const p = (l - (this.closed ? 0 : 1)) * t;
    let i = Math.floor(p);
    let weight = p - i;
    if (this.closed) i += i > 0 ? 0 : (Math.floor(Math.abs(i) / l) + 1) * l;
    else if (weight === 0 && i === l - 1) {
      i = l - 2;
      weight = 1;
    }
    const p0 = this.closed || i > 0 ? points[(i - 1) % l] : this.start.subVectors(points[0], points[1]).add(points[0]);
    const p1 = points[i % l];
    const p2 = points[(i + 1) % l];
    const p3 = this.closed || i + 2 < l ? points[(i + 2) % l] : this.end.subVectors(points[l - 1], points[l - 2]).add(points[l - 1]);
    if (this.curveType === 'centripetal' || this.curveType === 'chordal') {
      const pow = this.curveType === 'chordal' ? 0.5 : 0.25;
      let dt0 = Math.pow(p0.distanceToSquared(p1), pow);
      let dt1 = Math.pow(p1.distanceToSquared(p2), pow);
      let dt2 = Math.pow(p2.distanceToSquared(p3), pow);
      if (dt1 < 1e-4) dt1 = 1.0;
      if (dt0 < 1e-4) dt0 = dt1;
      if (dt2 < 1e-4) dt2 = dt1;
      this.px.nonuniform(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2);
      this.py.nonuniform(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2);
      this.pz.nonuniform(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2);
    } else {
      this.px.uniform(p0.x, p1.x, p2.x, p3.x, this.tension);
      this.py.uniform(p0.y, p1.y, p2.y, p3.y, this.tension);
      this.pz.uniform(p0.z, p1.z, p2.z, p3.z, this.tension);
    }
    return target.set(this.px.calc(weight), this.py.calc(weight), this.pz.calc(weight));
  }
}
