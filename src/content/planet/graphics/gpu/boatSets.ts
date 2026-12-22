import { boxGeometry, cylinderGeometry, mergeGeometries, planeGeometry, type Geometry } from '../../../../lib/geometry';
import type { Vec3 } from '../../../../lib/math/math';
import { PROP_LINEAR_COLORS } from '../../../../lib/props/shapes';
import { InstanceSet, Material, Node } from '../../../../lib/scene';
import type { Boat, Ripple } from '../../boats';

/** 돛 색 (선형): 흰 돛이 많고, 집 지붕 색이 섞인다 */
const SAILS: readonly Vec3[] = [PROP_LINEAR_COLORS.towerWhite, PROP_LINEAR_COLORS.towerWhite, ...PROP_LINEAR_COLORS.roofs];
/** 밝은 나무 선체 (선형) */
const HULL: Vec3 = [0.6, 0.33, 0.17];
/** 출렁임: 좌우 기울기·앞뒤 끄덕임 (라디안), 오르내림 (칸) */
const ROLL = 0.09;
const PITCH = 0.05;
const HEAVE = 0.06;
/** 물결: 막 생겼을 때와 다 퍼졌을 때의 반폭, 앞뒤 반폭 (칸), 물 위로 띄우는 높이 (칸) */
const RIPPLE_WIDTH = [0.8, 2.3] as const;
const RIPPLE_LENGTH = [0.7, 1.3] as const;
const RIPPLE_LIFT = 0.03;

/** 꼭짓점을 옮긴 상자 (면마다 법선을 따로 둔다) */
function shapedBox(size: { width: number; height: number; depth: number; heightSegments?: number }, move: (x: number, y: number, z: number) => Vec3): Geometry {
  const box = boxGeometry(size).toNonIndexed();
  const position = box.attribute('position');
  for (let i = 0; i < position.count; i++) position.setXYZ(i, ...move(position.get(i, 0), position.get(i, 1), position.get(i, 2)));
  return box.markChanged().computeVertexNormals();
}

/**
 * 돛단배의 조각 (칸 단위, 물 높이가 원점, -z가 뱃머리): 나무 선체와 돛대, 돛 둘
 */
export function boatShapes(): { hull: Geometry; sails: Geometry } {
  // 앞 토막은 뱃머리로 모으고, 바닥은 좁힌다
  const bow = shapedBox({ width: 1.1, height: 0.6, depth: 1.3 }, (x, y, z) => {
    const tip = z < 0;
    return [x * (tip ? 0.08 : y < 0 ? 0.6 : 1), y + 0.15 + (tip ? (y < 0 ? 0.2 : 0.18) : 0), z - 0.95];
  });
  const stern = shapedBox({ width: 1.1, height: 0.6, depth: 1.6 }, (x, y, z) => [x * (y < 0 ? 0.6 : 1) * (z > 0 ? 0.8 : 1), y + 0.15 + (z > 0 && y > 0 ? 0.08 : 0), z + 0.5]);
  const mast = cylinderGeometry({ radiusTop: 0.05, radiusBottom: 0.08, height: 3.1, radialSegments: 5 }).toNonIndexed().translate(0, 1.9, -0.2).computeVertexNormals();
  // 세모 돛: 위로 갈수록 돛대로 모으고, 가운데를 바람 받은 듯 옆으로 부풀린다 (위에서 내려다봐도 돛이 보인다)
  const sail = (height: number, depth: number, front: number, swing: number): Geometry =>
    shapedBox({ width: 0.1, height, depth, heightSegments: 4 }, (x, y, z) => {
      const up = y / height + 0.5;
      const back = z / depth + 0.5;
      const belly = Math.sin(Math.PI * up) * 0.75 * (0.35 + 0.65 * back);
      return [x + back * (1 - up) * swing + belly, y + height / 2 + 0.8, (front + back * depth) * (1 - up) + (back - 0.5) * 0.08 - 0.2];
    });
  const main = sail(2.4, 1.5, 0.05, 0.9);
  const jib = sail(2.0, 1.1, -1.25, 0.7);
  return { hull: mergeGeometries([bow, stern, mast]), sails: mergeGeometries([main, jib]) };
}

/**
 * 배의 자리: 열 우선 4 × 4. 모양의 위(y)가 표면 바깥, -z가 뱃머리다. `radius`는 물 높이까지의 반지름, `scale`은 한 칸의 월드 크기
 */
export function boatMatrix({ direction: up, front, phase }: Boat, radius: number, scale: number, seconds: number): number[] {
  const roll = Math.sin(seconds * 1.3 + phase) * ROLL;
  const pitch = Math.sin(seconds * 0.9 + phase * 1.7) * PITCH;
  const r = radius + Math.sin(seconds * 1.1 + phase) * HEAVE * scale;
  const side: Vec3 = [front[1] * up[2] - front[2] * up[1], front[2] * up[0] - front[0] * up[2], front[0] * up[1] - front[1] * up[0]];
  const mix = (a: Vec3, b: Vec3, angle: number): Vec3 => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
  };
  const nose = mix(front, up, pitch);
  const lifted = mix(up, front, -pitch);
  const x = mix(side, lifted, roll);
  const y = mix(lifted, side, -roll);
  const k = scale;
  return [x[0] * k, x[1] * k, x[2] * k, 0, y[0] * k, y[1] * k, y[2] * k, 0, -nose[0] * k, -nose[1] * k, -nose[2] * k, 0, up[0] * r, up[1] * r, up[2] * r, 1];
}

/** 물결 네모의 자리. `t`는 나이 0~1: 갈수록 퍼진다 */
export function rippleMatrix({ direction: up, front }: Ripple, t: number, radius: number, scale: number): number[] {
  const side: Vec3 = [front[1] * up[2] - front[2] * up[1], front[2] * up[0] - front[0] * up[2], front[0] * up[1] - front[1] * up[0]];
  // 처음에 빨리 퍼지고 차츰 느려진다
  const spread = Math.sqrt(t);
  const w = scale * (RIPPLE_WIDTH[0] + (RIPPLE_WIDTH[1] - RIPPLE_WIDTH[0]) * spread);
  const l = scale * (RIPPLE_LENGTH[0] + (RIPPLE_LENGTH[1] - RIPPLE_LENGTH[0]) * spread);
  const r = radius + RIPPLE_LIFT * scale;
  return [side[0] * w, side[1] * w, side[2] * w, 0, up[0] * scale, up[1] * scale, up[2] * scale, 0, -front[0] * l, -front[1] * l, -front[2] * l, 0, up[0] * r, up[1] * r, up[2] * r, 1];
}

/** 배 그리기: 조각마다 인스턴스 묶음 하나라 몇 척이든 그리기 세 번이다 */
export class BoatSets {
  readonly node = new Node('planet-boats');
  private readonly hull: InstanceSet;
  private readonly sails: InstanceSet;
  private readonly ripples: InstanceSet;
  private readonly rippleMaterial = new Material('planet.ripple', {}, 'boat ripples');

  constructor(material: (color: Vec3, roughness: number) => Material) {
    const { hull, sails } = boatShapes();
    this.hull = new InstanceSet(hull, material(HULL, 0.7), ['instanceMatrix'], 16, 'boat-hull');
    this.sails = new InstanceSet(sails, material([1, 1, 1], 0.8), ['instanceMatrix', 'instanceColor'], 16, 'boat-sails');
    this.ripples = new InstanceSet(planeGeometry({ width: 2, height: 2 }).rotateX(-Math.PI / 2), this.rippleMaterial, ['instanceMatrix', 'instanceData'], 64, 'boat-ripples');
    // 반투명한 바다 다음에 덧그린다
    this.ripples.renderOrder = 1;
    for (const set of [this.hull, this.sails]) set.castShadow = set.receiveShadow = true;
    this.ripples.receiveShadow = true;
    this.node.add(this.hull, this.sails, this.ripples);
  }

  /** `foam`은 물결 색 (바다 거품과 같다), `life`는 물결이 남는 초 */
  update(boats: readonly Boat[], radius: number, scale: number, seconds: number, foam: readonly number[], life: number): void {
    for (const set of [this.hull, this.sails]) set.setCount(boats.length);
    this.ripples.setCount(boats.reduce((n, boat) => n + boat.ripples.length, 0));
    this.rippleMaterial.set('foam', foam);
    let index = 0;
    boats.forEach((boat, i) => {
      const matrix = boatMatrix(boat, radius, scale, seconds);
      for (const set of [this.hull, this.sails]) write(set, i, matrix);
      this.sails.setColor(i, SAILS[Math.floor(boat.sail * SAILS.length)]);
      for (const ripple of boat.ripples) {
        const t = Math.min(1, ripple.age / life);
        write(this.ripples, index, rippleMatrix(ripple, t, radius, scale));
        this.ripples.setData(index++, [t, ripple.seed, 0, 0]);
      }
    });
    for (const set of [this.hull, this.sails, this.ripples]) set.markChanged();
  }
}

function write(set: InstanceSet, index: number, matrix: readonly number[]): void {
  set.data.set(matrix, index * set.stride + set.offsetOf('instanceMatrix'));
}
