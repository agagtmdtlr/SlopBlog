/**
 * 기본 모양 빌더 (docs/lib/geometry.md "빌더"). 같은 값이면 three.js의 같은 이름 지오메트리와 꼭짓점·색인·재질 칸이 같다
 * (식은 three.js r187에서 옮겼다, MIT, 결정 N5). 값은 객체 하나로 받고, 빠진 값은 three의 기본값이다.
 * 모두 Y가 위, 앞면은 바깥에서 보아 반시계, 법선·UV를 갖는다. GPU와 DOM에 의존하지 않는다.
 */
import type { Geometry } from '../geometry';
import { GeometryWriter } from '../writer';
import { Vector3 } from '../../math/vector';

const TAU = Math.PI * 2;

export interface BoxOptions {
  width?: number;
  height?: number;
  depth?: number;
  widthSegments?: number;
  heightSegments?: number;
  depthSegments?: number;
}

/** 상자. 재질 칸 여섯(+x, -x, +y, -y, +z, -z) */
export function boxGeometry({ width = 1, height = 1, depth = 1, widthSegments = 1, heightSegments = 1, depthSegments = 1 }: BoxOptions = {}): Geometry {
  const w = new GeometryWriter();
  const ws = Math.floor(widthSegments), hs = Math.floor(heightSegments), ds = Math.floor(depthSegments);
  type Axis = 0 | 1 | 2;
  const face = (u: Axis, v: Axis, wAxis: Axis, udir: number, vdir: number, fw: number, fh: number, fd: number, gridX: number, gridY: number, material: number) => {
    const base = w.vertexCount;
    const segW = fw / gridX, segH = fh / gridY;
    const vec = [0, 0, 0];
    for (let iy = 0; iy <= gridY; iy++) {
      const y = iy * segH - fh / 2;
      for (let ix = 0; ix <= gridX; ix++) {
        const x = ix * segW - fw / 2;
        vec[u] = x * udir;
        vec[v] = y * vdir;
        vec[wAxis] = fd / 2;
        const n = [0, 0, 0];
        n[wAxis] = fd > 0 ? 1 : -1;
        w.vertex(vec[0], vec[1], vec[2], n[0], n[1], n[2], ix / gridX, 1 - iy / gridY);
      }
    }
    const row = gridX + 1;
    for (let iy = 0; iy < gridY; iy++) {
      for (let ix = 0; ix < gridX; ix++) {
        const a = base + ix + row * iy;
        const b = base + ix + row * (iy + 1);
        const c = base + ix + 1 + row * (iy + 1);
        const d = base + ix + 1 + row * iy;
        w.triangle(a, b, d);
        w.triangle(b, c, d);
      }
    }
    w.closeGroup(material);
  };
  face(2, 1, 0, -1, -1, depth, height, width, ds, hs, 0);
  face(2, 1, 0, 1, -1, depth, height, -width, ds, hs, 1);
  face(0, 2, 1, 1, 1, width, depth, height, ws, ds, 2);
  face(0, 2, 1, 1, -1, width, depth, -height, ws, ds, 3);
  face(0, 1, 2, 1, -1, width, height, depth, ws, hs, 4);
  face(0, 1, 2, -1, -1, width, height, -depth, ws, hs, 5);
  return w.finish('box');
}

export interface PlaneOptions {
  width?: number;
  height?: number;
  widthSegments?: number;
  heightSegments?: number;
}

/** XY 평면의 판, 법선 +Z (바닥으로 쓰려면 `.rotateX(-Math.PI / 2)`) */
export function planeGeometry({ width = 1, height = 1, widthSegments = 1, heightSegments = 1 }: PlaneOptions = {}): Geometry {
  const w = new GeometryWriter();
  const gx = Math.floor(widthSegments), gy = Math.floor(heightSegments);
  for (let iy = 0; iy <= gy; iy++) {
    const y = iy * (height / gy) - height / 2;
    for (let ix = 0; ix <= gx; ix++) w.vertex(ix * (width / gx) - width / 2, -y, 0, 0, 0, 1, ix / gx, 1 - iy / gy);
  }
  const row = gx + 1;
  for (let iy = 0; iy < gy; iy++) {
    for (let ix = 0; ix < gx; ix++) {
      const a = ix + row * iy, b = ix + row * (iy + 1), c = ix + 1 + row * (iy + 1), d = ix + 1 + row * iy;
      w.triangle(a, b, d);
      w.triangle(b, c, d);
    }
  }
  return w.finish('plane');
}

export interface CircleOptions {
  radius?: number;
  segments?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** XY 평면의 원판(부채꼴), 법선 +Z */
export function circleGeometry({ radius = 1, segments = 32, thetaStart = 0, thetaLength = TAU }: CircleOptions = {}): Geometry {
  const w = new GeometryWriter();
  segments = Math.max(3, segments);
  w.vertex(0, 0, 0, 0, 0, 1, 0.5, 0.5);
  for (let s = 0; s <= segments; s++) {
    const angle = thetaStart + (s / segments) * thetaLength;
    const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
    w.vertex(x, y, 0, 0, 0, 1, (x / radius + 1) / 2, (y / radius + 1) / 2);
  }
  for (let i = 1; i <= segments; i++) w.triangle(i, i + 1, 0);
  return w.finish('circle');
}

export interface RingOptions {
  innerRadius?: number;
  outerRadius?: number;
  thetaSegments?: number;
  phiSegments?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** XY 평면의 고리, 법선 +Z */
export function ringGeometry({ innerRadius = 0.5, outerRadius = 1, thetaSegments = 32, phiSegments = 1, thetaStart = 0, thetaLength = TAU }: RingOptions = {}): Geometry {
  const w = new GeometryWriter();
  thetaSegments = Math.max(3, thetaSegments);
  phiSegments = Math.max(1, phiSegments);
  let radius = innerRadius;
  const step = (outerRadius - innerRadius) / phiSegments;
  for (let j = 0; j <= phiSegments; j++) {
    for (let i = 0; i <= thetaSegments; i++) {
      const angle = thetaStart + (i / thetaSegments) * thetaLength;
      const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
      w.vertex(x, y, 0, 0, 0, 1, (x / outerRadius + 1) / 2, (y / outerRadius + 1) / 2);
    }
    radius += step;
  }
  for (let j = 0; j < phiSegments; j++) {
    const level = j * (thetaSegments + 1);
    for (let i = 0; i < thetaSegments; i++) {
      const a = i + level, b = a + thetaSegments + 1, c = a + thetaSegments + 2, d = a + 1;
      w.triangle(a, b, d);
      w.triangle(b, c, d);
    }
  }
  return w.finish('ring');
}

export interface SphereOptions {
  radius?: number;
  widthSegments?: number;
  heightSegments?: number;
  phiStart?: number;
  phiLength?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** 구 (경도 `widthSegments`, 위도 `heightSegments`) */
export function sphereGeometry({ radius = 1, widthSegments = 32, heightSegments = 16, phiStart = 0, phiLength = TAU, thetaStart = 0, thetaLength = Math.PI }: SphereOptions = {}): Geometry {
  const w = new GeometryWriter();
  widthSegments = Math.max(3, Math.floor(widthSegments));
  heightSegments = Math.max(2, Math.floor(heightSegments));
  const thetaEnd = Math.min(thetaStart + thetaLength, Math.PI);
  const normal = new Vector3();
  const grid: number[][] = [];
  for (let iy = 0; iy <= heightSegments; iy++) {
    const row: number[] = [];
    const v = iy / heightSegments;
    const theta = thetaStart + v * thetaLength;
    const y = radius * Math.cos(theta);
    const ringRadius = Math.sqrt(radius * radius - y * y);
    let uOffset = 0;
    if (iy === 0 && thetaStart === 0) uOffset = 0.5 / widthSegments;
    else if (iy === heightSegments && thetaEnd === Math.PI) uOffset = -0.5 / widthSegments;
    for (let ix = 0; ix <= widthSegments; ix++) {
      const u = ix / widthSegments;
      const phi = phiStart + u * phiLength;
      const x = -ringRadius * Math.cos(phi), z = ringRadius * Math.sin(phi);
      normal.set(x, y, z).normalize();
      row.push(w.vertex(x, y, z, normal.x, normal.y, normal.z, u + uOffset, 1 - v));
    }
    grid.push(row);
  }
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < widthSegments; ix++) {
      const a = grid[iy][ix + 1], b = grid[iy][ix], c = grid[iy + 1][ix], d = grid[iy + 1][ix + 1];
      if (iy !== 0 || thetaStart > 0) w.triangle(a, b, d);
      if (iy !== heightSegments - 1 || thetaEnd < Math.PI) w.triangle(b, c, d);
    }
  }
  return w.finish('sphere');
}

export interface CylinderOptions {
  radiusTop?: number;
  radiusBottom?: number;
  height?: number;
  radialSegments?: number;
  heightSegments?: number;
  openEnded?: boolean;
  thetaStart?: number;
  thetaLength?: number;
}

/** 원기둥(위·아래 반지름이 다르면 원뿔대). 재질 칸: 옆 0, 위 뚜껑 1, 아래 뚜껑 2 */
export function cylinderGeometry({
  radiusTop = 1,
  radiusBottom = 1,
  height = 1,
  radialSegments = 32,
  heightSegments = 1,
  openEnded = false,
  thetaStart = 0,
  thetaLength = TAU,
}: CylinderOptions = {}): Geometry {
  const w = new GeometryWriter();
  radialSegments = Math.floor(radialSegments);
  heightSegments = Math.floor(heightSegments);
  const half = height / 2;
  const grid: number[][] = [];
  const normal = new Vector3();
  const slope = (radiusBottom - radiusTop) / height;
  for (let y = 0; y <= heightSegments; y++) {
    const row: number[] = [];
    const v = y / heightSegments;
    const radius = v * (radiusBottom - radiusTop) + radiusTop;
    for (let x = 0; x <= radialSegments; x++) {
      const u = x / radialSegments;
      const theta = u * thetaLength + thetaStart;
      const sin = Math.sin(theta), cos = Math.cos(theta);
      normal.set(sin, slope, cos).normalize();
      row.push(w.vertex(radius * sin, -v * height + half, radius * cos, normal.x, normal.y, normal.z, u, 1 - v));
    }
    grid.push(row);
  }
  for (let x = 0; x < radialSegments; x++) {
    for (let y = 0; y < heightSegments; y++) {
      const a = grid[y][x], b = grid[y + 1][x], c = grid[y + 1][x + 1], d = grid[y][x + 1];
      if (radiusTop > 0 || y !== 0) w.triangle(a, b, d);
      if (radiusBottom > 0 || y !== heightSegments - 1) w.triangle(b, c, d);
    }
  }
  w.closeGroup(0);
  const cap = (top: boolean) => {
    const radius = top ? radiusTop : radiusBottom;
    const sign = top ? 1 : -1;
    const centerStart = w.vertexCount;
    for (let x = 1; x <= radialSegments; x++) w.vertex(0, half * sign, 0, 0, sign, 0, 0.5, 0.5);
    const centerEnd = w.vertexCount;
    for (let x = 0; x <= radialSegments; x++) {
      const theta = (x / radialSegments) * thetaLength + thetaStart;
      const cos = Math.cos(theta), sin = Math.sin(theta);
      w.vertex(radius * sin, half * sign, radius * cos, 0, sign, 0, cos * 0.5 + 0.5, sin * 0.5 * sign + 0.5);
    }
    for (let x = 0; x < radialSegments; x++) {
      const c = centerStart + x, i = centerEnd + x;
      if (top) w.triangle(i, i + 1, c);
      else w.triangle(i + 1, i, c);
    }
    w.closeGroup(top ? 1 : 2);
  };
  if (!openEnded) {
    if (radiusTop > 0) cap(true);
    if (radiusBottom > 0) cap(false);
  }
  return w.finish('cylinder');
}

export interface ConeOptions {
  radius?: number;
  height?: number;
  radialSegments?: number;
  heightSegments?: number;
  openEnded?: boolean;
  thetaStart?: number;
  thetaLength?: number;
}

/** 원뿔 (위 반지름 0인 원기둥) */
export function coneGeometry({ radius = 1, ...rest }: ConeOptions = {}): Geometry {
  const geometry = cylinderGeometry({ ...rest, radiusTop: 0, radiusBottom: radius });
  geometry.label = 'cone';
  return geometry;
}

export interface TorusOptions {
  radius?: number;
  tube?: number;
  radialSegments?: number;
  tubularSegments?: number;
  arc?: number;
  thetaStart?: number;
  thetaLength?: number;
}

/** 도넛 (XY 평면에 누운 고리, Z가 두께) */
export function torusGeometry({ radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 48, arc = TAU, thetaStart = 0, thetaLength = TAU }: TorusOptions = {}): Geometry {
  const w = new GeometryWriter();
  radialSegments = Math.floor(radialSegments);
  tubularSegments = Math.floor(tubularSegments);
  const normal = new Vector3();
  for (let j = 0; j <= radialSegments; j++) {
    const v = thetaStart + (j / radialSegments) * thetaLength;
    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * arc;
      const x = (radius + tube * Math.cos(v)) * Math.cos(u);
      const y = (radius + tube * Math.cos(v)) * Math.sin(u);
      const z = tube * Math.sin(v);
      normal.set(x - radius * Math.cos(u), y - radius * Math.sin(u), z).normalize();
      w.vertex(x, y, z, normal.x, normal.y, normal.z, i / tubularSegments, j / radialSegments);
    }
  }
  for (let j = 1; j <= radialSegments; j++) {
    for (let i = 1; i <= tubularSegments; i++) {
      const a = (tubularSegments + 1) * j + i - 1;
      const b = (tubularSegments + 1) * (j - 1) + i - 1;
      const c = (tubularSegments + 1) * (j - 1) + i;
      const d = (tubularSegments + 1) * j + i;
      w.triangle(a, b, d);
      w.triangle(b, c, d);
    }
  }
  return w.finish('torus');
}

export interface TorusKnotOptions {
  radius?: number;
  tube?: number;
  tubularSegments?: number;
  radialSegments?: number;
  p?: number;
  q?: number;
}

/** 매듭 도넛 (p번 감고 q번 돈다) */
export function torusKnotGeometry({ radius = 1, tube = 0.4, tubularSegments = 64, radialSegments = 8, p = 2, q = 3 }: TorusKnotOptions = {}): Geometry {
  const w = new GeometryWriter();
  tubularSegments = Math.floor(tubularSegments);
  radialSegments = Math.floor(radialSegments);
  const P1 = new Vector3(), P2 = new Vector3(), B = new Vector3(), T = new Vector3(), N = new Vector3(), normal = new Vector3();
  const onCurve = (u: number, out: Vector3) => {
    const cs = Math.cos((q / p) * u);
    out.set(radius * (2 + cs) * 0.5 * Math.cos(u), radius * (2 + cs) * Math.sin(u) * 0.5, radius * Math.sin((q / p) * u) * 0.5);
  };
  for (let i = 0; i <= tubularSegments; i++) {
    const u = (i / tubularSegments) * p * Math.PI * 2;
    onCurve(u, P1);
    onCurve(u + 0.01, P2);
    T.subVectors(P2, P1);
    N.addVectors(P2, P1);
    B.crossVectors(T, N);
    N.crossVectors(B, T);
    B.normalize();
    N.normalize();
    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const cx = -tube * Math.cos(v), cy = tube * Math.sin(v);
      const x = P1.x + (cx * N.x + cy * B.x), y = P1.y + (cx * N.y + cy * B.y), z = P1.z + (cx * N.z + cy * B.z);
      normal.set(x - P1.x, y - P1.y, z - P1.z).normalize();
      w.vertex(x, y, z, normal.x, normal.y, normal.z, i / tubularSegments, j / radialSegments);
    }
  }
  for (let j = 1; j <= tubularSegments; j++) {
    for (let i = 1; i <= radialSegments; i++) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1);
      const b = (radialSegments + 1) * j + (i - 1);
      const c = (radialSegments + 1) * j + i;
      const d = (radialSegments + 1) * (j - 1) + i;
      w.triangle(a, b, d);
      w.triangle(b, c, d);
    }
  }
  return w.finish('torusKnot');
}

export interface CapsuleOptions {
  radius?: number;
  /** 가운데 원기둥 높이 (전체 높이는 + 2 × radius) */
  height?: number;
  capSegments?: number;
  radialSegments?: number;
  heightSegments?: number;
}

/** 캡슐 (Y 방향) */
export function capsuleGeometry({ radius = 1, height = 1, capSegments = 4, radialSegments = 8, heightSegments = 1 }: CapsuleOptions = {}): Geometry {
  const w = new GeometryWriter();
  height = Math.max(0, height);
  capSegments = Math.max(1, Math.floor(capSegments));
  radialSegments = Math.max(3, Math.floor(radialSegments));
  heightSegments = Math.max(1, Math.floor(heightSegments));
  const half = height / 2;
  const capArc = (Math.PI / 2) * radius;
  const totalArc = 2 * capArc + height;
  const rows = capSegments * 2 + heightSegments;
  const perRow = radialSegments + 1;
  const normal = new Vector3();
  for (let iy = 0; iy <= rows; iy++) {
    let arc: number, py: number, pr: number, ny: number;
    if (iy <= capSegments) {
      const t = iy / capSegments, angle = (t * Math.PI) / 2;
      py = -half - radius * Math.cos(angle);
      pr = radius * Math.sin(angle);
      ny = -radius * Math.cos(angle);
      arc = t * capArc;
    } else if (iy <= capSegments + heightSegments) {
      const t = (iy - capSegments) / heightSegments;
      py = -half + t * height;
      pr = radius;
      ny = 0;
      arc = capArc + t * height;
    } else {
      const t = (iy - capSegments - heightSegments) / capSegments, angle = (t * Math.PI) / 2;
      py = half + radius * Math.sin(angle);
      pr = radius * Math.cos(angle);
      ny = radius * Math.sin(angle);
      arc = capArc + height + t * capArc;
    }
    const v = Math.max(0, Math.min(1, arc / totalArc));
    const uOffset = iy === 0 ? 0.5 / radialSegments : iy === rows ? -0.5 / radialSegments : 0;
    for (let ix = 0; ix <= radialSegments; ix++) {
      const u = ix / radialSegments;
      const theta = u * Math.PI * 2;
      const sin = Math.sin(theta), cos = Math.cos(theta);
      normal.set(-pr * cos, ny, pr * sin).normalize();
      w.vertex(-pr * cos, py, pr * sin, normal.x, normal.y, normal.z, u + uOffset, v);
    }
    if (iy > 0) {
      const prev = (iy - 1) * perRow;
      for (let ix = 0; ix < radialSegments; ix++) {
        const i1 = prev + ix, i2 = prev + ix + 1, i3 = iy * perRow + ix, i4 = iy * perRow + ix + 1;
        w.triangle(i1, i2, i3);
        w.triangle(i2, i4, i3);
      }
    }
  }
  return w.finish('capsule');
}

export interface LatheOptions {
  /** 옆모습 점 `[x(반지름), y]`, 아래에서 위로 */
  points?: readonly (readonly [number, number])[];
  segments?: number;
  phiStart?: number;
  phiLength?: number;
}

/** 옆모습을 Y축 둘레로 돌린 모양 (병·그릇) */
export function latheGeometry({ points = [[0, -0.5], [0.5, 0], [0, 0.5]], segments = 12, phiStart = 0, phiLength = TAU }: LatheOptions = {}): Geometry {
  const w = new GeometryWriter();
  segments = Math.floor(segments);
  phiLength = Math.min(TAU, Math.max(0, phiLength));
  const init: number[] = [];
  const normal = new Vector3(), cur = new Vector3(), prev = new Vector3();
  const last = points.length - 1;
  for (let j = 0; j <= last; j++) {
    if (j === 0) {
      const dx = points[1][0] - points[0][0], dy = points[1][1] - points[0][1];
      normal.set(dy, -dx, 0);
      prev.copy(normal);
      normal.normalize();
      init.push(normal.x, normal.y, normal.z);
    } else if (j === last) {
      prev.normalize();
      init.push(prev.x, prev.y, prev.z);
    } else {
      const dx = points[j + 1][0] - points[j][0], dy = points[j + 1][1] - points[j][1];
      normal.set(dy, -dx, 0);
      cur.copy(normal);
      normal.add(prev).normalize();
      init.push(normal.x, normal.y, normal.z);
      prev.copy(cur);
    }
  }
  const inverse = 1 / segments;
  for (let i = 0; i <= segments; i++) {
    const phi = phiStart + i * inverse * phiLength;
    const sin = Math.sin(phi), cos = Math.cos(phi);
    for (let j = 0; j <= last; j++) {
      w.vertex(points[j][0] * sin, points[j][1], points[j][0] * cos, init[3 * j] * sin, init[3 * j + 1], init[3 * j] * cos, i / segments, j / last);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < last; j++) {
      const base = j + i * points.length;
      const a = base, b = base + points.length, c = base + points.length + 1, d = base + 1;
      w.triangle(a, b, d);
      w.triangle(c, d, b);
    }
  }
  return w.finish('lathe');
}
