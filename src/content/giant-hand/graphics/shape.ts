/**
 * 두 길(three `BlockoutLayer`, gpu `BlockoutGpuScene`)이 함께 쓰는 모양 계산: 지형·연못 삼각형 점, 큐브 자세, 툰 값.
 * three.js와 GPU를 가져오지 않는다.
 */
import { add, cross, dot, length, normalize, scale, sub, type Vec3 as Point } from '../../../lib/math/math';
import { POND, type Block, type Kind } from '../objects/composition';
import { COLUMNS, groundHeight, MOUNTAIN_Z, ROWS } from '../objects/terrain';
import { CAMERA, type Vec3 } from '../objects/view';

export type Surface = Kind | 'grass' | 'mountain' | 'water';

/** 블록아웃 툰 음영 (모든 면이 같다. 앞뒤를 모두 그린다) */
export const BLOCKOUT_TOON = { shadeLevels: [1, 0.78, 0.58], rim: 0 } as const;

/** 지형 격자 칸을 나누는 수 (높이표 한 칸마다) */
const SUBDIVIDE = 4;

/** 높이표를 잘게 나눈 격자 좌표 */
function steps(values: readonly number[]): number[] {
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    for (let j = 1; j <= SUBDIVIDE; j++) out.push(values[i - 1] + ((values[i] - values[i - 1]) * j) / SUBDIVIDE);
  }
  return out;
}

/** 지형: 산비탈이 시작하는 깊이를 경계로 풀밭과 바위, 삼각형마다 점 셋 (색인 없음) */
export function terrainPoints(): { grass: number[]; mountain: number[] } {
  const xs = steps(COLUMNS);
  const zs = steps(ROWS.map(([z]) => z));
  const grass: number[] = [];
  const mountain: number[] = [];
  const point = (x: number, z: number): Vec3 => [x, groundHeight(x, z), z];
  for (let r = 0; r + 1 < zs.length; r++) {
    const near = zs[r];
    const far = zs[r + 1];
    const out = near > MOUNTAIN_Z ? grass : mountain;
    for (let c = 0; c + 1 < xs.length; c++) {
      const a = point(xs[c], near);
      const b = point(xs[c + 1], near);
      const d = point(xs[c], far);
      const e = point(xs[c + 1], far);
      out.push(...a, ...b, ...e, ...a, ...e, ...d);
    }
  }
  return { grass, mountain };
}

/** 연못 면: 둘레를 가운데에서 부채꼴로 나눈 삼각형 점 */
export function pondPoints(): number[] {
  const center = POND.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]] as Vec3, [0, 0, 0] as Vec3).map((v) => v / POND.length);
  const points: number[] = [];
  POND.forEach((p, i) => points.push(...center, ...POND[(i + 1) % POND.length], ...p));
  return points;
}

/** 큐브 하나의 자세: 가운데, 정규 직교 축 셋(x·y·z), 축마다 크기 */
export interface BlockFrame {
  center: Point;
  axes: [Point, Point, Point];
  size: Point;
}

/** 단위 큐브를 `from`→`to`로 눕히고, 옆면 하나는 카메라를 보게 돌린다 */
export function blockFrame(block: Block): BlockFrame {
  const center = scale(add(block.from, block.to), 0.5);
  const along = sub(block.to, block.from);
  const y = normalize(along);
  const toCamera = normalize(sub(CAMERA.position, center));
  // 긴 축이 땅에 수직인 것(소녀, 바위)은 세상의 앞을 그대로 본다.
  const facing: Point = Math.abs(y[0]) < 1e-6 && Math.abs(y[2]) < 1e-6 ? [0, 0, 1] : toCamera;
  const z = normalize(sub(facing, scale(y, dot(facing, y))));
  const x = cross(y, z);
  return { center, axes: [x, y, z], size: [block.width, length(along), block.thickness] };
}
