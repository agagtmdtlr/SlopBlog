/**
 * 곡선을 이은 길과 2차원 모양 (three.js `CurvePath`·`Path`·`Shape`와 같은 식, MIT, 결정 N5).
 * `Shape`는 바깥 윤곽과 구멍(`holes`)을 갖고, 모양·돌출 빌더가 받는다. 그리는 낱말(`moveTo`·`lineTo`·`absarc`…)은 캔버스 2D와 같다.
 * GPU와 DOM에 의존하지 않는다.
 */
import { Vector2 } from '../../math/vector';
import { Curve, type CurveVector } from './curve';
import { CubicBezierCurve, EllipseCurve, LineCurve, LineCurve3, QuadraticBezierCurve, SplineCurve } from './curves';

/** 곡선 여러 개를 이은 하나의 곡선 */
export class CurvePath<V extends CurveVector> extends Curve<V> {
  readonly curves: Curve<V>[] = [];
  /** 점을 낼 때 끝을 처음에 잇는다 */
  autoClose = false;
  private cachedCurveLengths: number[] | null = null;

  constructor(private readonly makeVector: () => V) {
    super();
  }

  protected vector(): V {
    return this.makeVector();
  }

  add(curve: Curve<V>): void {
    this.curves.push(curve);
    this.cachedCurveLengths = null;
  }

  getPoint(t: number, target?: V): V {
    const d = t * this.getLength();
    const lengths = this.getCurveLengths();
    for (let i = 0; i < lengths.length; i++) {
      if (lengths[i] >= d) {
        const diff = lengths[i] - d;
        const curve = this.curves[i];
        const segment = curve.getLength();
        return curve.getPointAt(segment === 0 ? 0 : 1 - diff / segment, target);
      }
    }
    // t가 1을 조금 넘으면 끝점
    return this.curves[this.curves.length - 1].getPoint(1, target);
  }

  override getLength(): number {
    const lengths = this.getCurveLengths();
    return lengths[lengths.length - 1];
  }

  override updateArcLengths(): void {
    super.updateArcLengths();
    this.cachedCurveLengths = null;
  }

  getCurveLengths(): number[] {
    if (this.cachedCurveLengths && this.cachedCurveLengths.length === this.curves.length) return this.cachedCurveLengths;
    const lengths: number[] = [];
    let sum = 0;
    for (const curve of this.curves) {
      sum += curve.getLength();
      lengths.push(sum);
    }
    this.cachedCurveLengths = lengths;
    return lengths;
  }

  override getSpacedPoints(divisions = 40): V[] {
    const points: V[] = [];
    for (let i = 0; i <= divisions; i++) points.push(this.getPoint(i / divisions));
    if (this.autoClose) points.push(points[0]);
    return points;
  }

  /** 조각마다 알맞은 수로 나눈 점 (직선은 끝점만, 타원은 두 배). 이어진 같은 점은 하나로 */
  override getPoints(divisions = 12): V[] {
    const points: V[] = [];
    let last: V | undefined;
    for (const curve of this.curves) {
      const resolution =
        curve instanceof EllipseCurve ? divisions * 2 : curve instanceof LineCurve || curve instanceof LineCurve3 ? 1 : curve instanceof SplineCurve ? divisions * curve.points.length : divisions;
      for (const point of curve.getPoints(resolution)) {
        if (last && (last as Vector2).equals(point as Vector2)) continue;
        points.push(point);
        last = point;
      }
    }
    if (this.autoClose && points.length > 1 && !(points[points.length - 1] as Vector2).equals(points[0] as Vector2)) points.push(points[0]);
    return points;
  }
}

/** 2차원 길: 지금 점에서 그리는 낱말을 이어 붙인다 */
export class Path extends CurvePath<Vector2> {
  readonly currentPoint = new Vector2();

  constructor(points?: readonly (readonly [number, number])[]) {
    super(() => new Vector2());
    if (points) this.setFromPoints(points);
  }

  setFromPoints(points: readonly (readonly [number, number])[]): this {
    this.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) this.lineTo(points[i][0], points[i][1]);
    return this;
  }

  moveTo(x: number, y: number): this {
    this.currentPoint.set(x, y);
    return this;
  }

  lineTo(x: number, y: number): this {
    this.add(new LineCurve(this.currentPoint.clone(), new Vector2(x, y)));
    this.currentPoint.set(x, y);
    return this;
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): this {
    this.add(new QuadraticBezierCurve(this.currentPoint.clone(), new Vector2(cpx, cpy), new Vector2(x, y)));
    this.currentPoint.set(x, y);
    return this;
  }

  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): this {
    this.add(new CubicBezierCurve(this.currentPoint.clone(), new Vector2(cp1x, cp1y), new Vector2(cp2x, cp2y), new Vector2(x, y)));
    this.currentPoint.set(x, y);
    return this;
  }

  splineThru(points: readonly Vector2[]): this {
    this.add(new SplineCurve([this.currentPoint.clone(), ...points]));
    this.currentPoint.copy(points[points.length - 1]);
    return this;
  }

  /** 지금 점에서 (x, y)만큼 떨어진 중심의 원호 */
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, clockwise = false): this {
    return this.absarc(x + this.currentPoint.x, y + this.currentPoint.y, radius, startAngle, endAngle, clockwise);
  }

  absarc(x: number, y: number, radius: number, startAngle: number, endAngle: number, clockwise = false): this {
    return this.absellipse(x, y, radius, radius, startAngle, endAngle, clockwise);
  }

  ellipse(x: number, y: number, xRadius: number, yRadius: number, startAngle: number, endAngle: number, clockwise = false, rotation = 0): this {
    return this.absellipse(x + this.currentPoint.x, y + this.currentPoint.y, xRadius, yRadius, startAngle, endAngle, clockwise, rotation);
  }

  /** 앞 조각 끝과 호의 시작이 다르면 직선으로 잇는다 */
  absellipse(x: number, y: number, xRadius: number, yRadius: number, startAngle: number, endAngle: number, clockwise = false, rotation = 0): this {
    const curve = new EllipseCurve(x, y, xRadius, yRadius, startAngle, endAngle, clockwise, rotation);
    if (this.curves.length > 0) {
      const first = curve.getPoint(0);
      if (!first.equals(this.currentPoint)) this.lineTo(first.x, first.y);
    }
    this.add(curve);
    this.currentPoint.copy(curve.getPoint(1));
    return this;
  }

  /** 끝을 처음과 직선으로 닫는다 */
  closePath(): this {
    const start = this.curves[0].getPoint(0);
    const end = this.curves[this.curves.length - 1].getPoint(1);
    if (!start.equals(end)) this.add(new LineCurve(end, start));
    return this;
  }
}

/** 구멍이 있을 수 있는 2차원 모양 */
export class Shape extends Path {
  readonly holes: Path[] = [];

  /** 바깥 윤곽과 구멍의 점 (곡선 조각은 `divisions`로 나눈다) */
  extractPoints(divisions: number): { shape: Vector2[]; holes: Vector2[][] } {
    return { shape: this.getPoints(divisions), holes: this.holes.map((hole) => hole.getPoints(divisions)) };
  }
}

