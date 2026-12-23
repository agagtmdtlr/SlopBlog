import { circleGeometry, cylinderGeometry, planeGeometry, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { add, QUAT_IDENTITY, quatFromAxisAngle, quatMultiply, quatRotateVec3, type Quat, type Vec3 } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, OUTLINE_MATERIAL, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { ballColor, BALL_COUNT, type BallField } from '../../balls';
import type { KeyInfo } from '../../keys';
import type { PianoState } from '../../piano';
import { TUNED } from '../../tuning';

/**
 * 단순한 면 색 그림체 (2026-12-23 사용자가 보낸 그림: 연두 바탕, 둥근 덤불, 어두운 테두리 선): 툰 두 단계에 둘레 빛 없이, 공용 외곽선 재질로 테두리를 두른다.
 */
const FLAT_TOON = { shadeEdges: [0.3, 0.3], shadeLevels: [1, 0.82, 0.82], rim: 0 } as const;
const GROUND_TOON = { shadeEdges: [-1, -1], shadeLevels: [1, 1, 1], rim: 0 } as const;

/** 땅 판의 크기 (화면 밖까지 덮는다) */
const GROUND = { width: 300, depth: 300 } as const;
/** 땅의 이끼 자국 수 */
const MOSS_COUNT = 34;
/** 덤불 수와 덤불 하나의 공 수 */
const BUSHES = { count: 14, balls: 3 } as const;
/** 큰 나무: 버섯 뒤 오른쪽에 하나 */
const TREE = { foot: [3.4, 0, -7.2] as Vec3, radius: 1.15, height: 40 } as const;
/** 덤불이 비켜 서는 버섯 자리: 이보다 뒤이거나 옆이다 (가로 한 줄과 세로 여러 줄을 함께 덮는다) */
const CLEAR = { back: -5.8, side: 6.8 } as const;

type Rgb = readonly [number, number, number];
interface Blob {
  readonly position: Vec3;
  readonly size: Vec3;
  readonly shade: number;
}

/**
 * 버섯 숲을 순수 WebGPU 길의 scene 데이터로 둔다 (docs/content/keyboard.md):
 * 건반마다 버섯 하나(대·갓·갓 아래 인스턴스 묶음, 버섯마다 조금 기운다), 땅 메시와 이끼 자국, 둥근 덤불, 큰 나무 한 그루, 날아오는 공.
 * 모두 공용 툰 재질 타입 `toon`이고, 버섯·덤불·나무·공은 같은 모양의 외곽선(`outline`) 인스턴스 묶음을 하나씩 더 둔다.
 * 프레임마다 공에 맞은 버섯을 눌렀다 펴고 갓을 공 색으로 물들인다. 이끼·덤불 자리는 정해진 씨앗의 난수다.
 */
export class KeyboardGpuScene {
  readonly scene = new Scene('keyboard');
  private readonly ground: Material;
  private readonly trunk: Material;
  private readonly ink: Material;
  private readonly sets: Record<'stems' | 'caps' | 'gills' | 'moss' | 'bushes' | 'balls', InstanceSet>;
  private readonly lines: Record<'stems' | 'caps' | 'bushes' | 'balls', InstanceSet>;
  private readonly moss: readonly Blob[];
  private readonly bushes: readonly Blob[];
  private keys: readonly KeyInfo[] = [];
  private leans: readonly Quat[] = [];

  constructor(render: RenderContext, keys: readonly KeyInfo[]) {
    installShading(render);
    const color = ['instanceMatrix', 'instanceColor'] as const;
    const ink = (this.ink = new Material(OUTLINE_MATERIAL.name, { thickness: TUNED.look.inkThickness, ink: TUNED.look.ink }, 'keyboard ink'));
    const toon = (label: string) => new Material(TOON_MATERIAL.name, FLAT_TOON, label);
    const pair = (shape: Geometry, label: string, capacity: number): [InstanceSet, InstanceSet] => [
      new InstanceSet(shape, toon(label), [...color], capacity, label),
      new InstanceSet(shape, ink, ['instanceMatrix'], capacity, `${label} ink`),
    ];

    // 대: 밑이 땅에 닿고 위로 조금 가늘어지는 단위 원기둥. 갓: 단위 반구. 갓 아래: 아래를 보는 원판
    const stemShape = labeled(cylinderGeometry({ radiusTop: 0.85, radiusBottom: 1, height: 1, radialSegments: 20 }).translate(0, 0.5, 0), 'mushroom stem');
    const capShape = labeled(sphereGeometry({ widthSegments: 28, heightSegments: 12, thetaLength: Math.PI / 2 }), 'mushroom cap');
    const gillShape = labeled(circleGeometry({ radius: 1, segments: 28 }).rotateX(Math.PI / 2), 'mushroom gill');
    const ballShape = labeled(sphereGeometry({ widthSegments: 24, heightSegments: 16 }), 'round blob');
    const [stems, stemLines] = pair(stemShape, 'mushroom stems', keys.length);
    const [caps, capLines] = pair(capShape, 'mushroom caps', keys.length);
    const gills = new InstanceSet(gillShape, toon('mushroom gills'), [...color], keys.length, 'mushroom gills');

    // 땅과 이끼 자국 (위를 보는 원판), 둥근 덤불, 큰 나무. 덤불은 버섯 자리(가로·세로 두 꼴 모두)를 비켜 선다
    const random = seeded(11);
    this.ground = new Material(TOON_MATERIAL.name, GROUND_TOON, 'keyboard ground');
    const groundShape = labeled(planeGeometry({ width: GROUND.width, height: GROUND.depth }).rotateX(-Math.PI / 2), 'keyboard ground');
    const moss: Blob[] = [];
    while (moss.length < MOSS_COUNT) {
      const x = (random() - 0.5) * 26;
      const z = -9 + random() * 16;
      const r = 0.4 + random() * 1.2;
      moss.push({ position: [x, 0.01 + random() * 0.01, z], size: [r * (1 + random() * 0.6), 1, r], shade: 0.9 + random() * 0.2 });
    }
    this.moss = moss;
    const mossShape = labeled(circleGeometry({ radius: 1, segments: 24 }).rotateX(-Math.PI / 2), 'keyboard moss');
    const mossSet = new InstanceSet(mossShape, new Material(TOON_MATERIAL.name, GROUND_TOON, 'keyboard moss'), [...color], moss.length, 'moss');

    const bushes: Blob[] = [];
    while (bushes.length < BUSHES.count * BUSHES.balls) {
      const x = (random() - 0.5) * 24;
      const z = -13 + random() * 14;
      // 버섯 자리 뒤(z < CLEAR.back)나 양옆(|x| > CLEAR.side)에만
      if (!(z < CLEAR.back || Math.abs(x) > CLEAR.side)) continue;
      const r = 0.7 + random() * 0.8;
      for (let k = 0; k < BUSHES.balls; k++) {
        const a = random() * Math.PI * 2;
        const rr = r * (0.6 + random() * 0.5);
        bushes.push({ position: [x + Math.cos(a) * r * 0.6, rr * 0.75, z + Math.sin(a) * r * 0.5], size: [rr, rr * 0.9, rr], shade: 0.9 + random() * 0.18 });
      }
    }
    this.bushes = bushes;
    const [bushSet, bushLines] = pair(ballShape, 'keyboard bushes', bushes.length);
    this.trunk = toon('keyboard trunk');
    const trunkShape = labeled(
      cylinderGeometry({ radiusTop: TREE.radius * 0.8, radiusBottom: TREE.radius * 1.15, height: TREE.height, radialSegments: 24 })
        .translate(TREE.foot[0], TREE.height / 2, TREE.foot[2]),
      'keyboard trunk',
    );

    const [balls, ballLines] = pair(ballShape, 'keyboard balls', BALL_COUNT);
    this.sets = { stems, caps, gills, moss: mossSet, bushes: bushSet, balls };
    this.lines = { stems: stemLines, caps: capLines, bushes: bushLines, balls: ballLines };
    this.setKeys(keys);
    this.scene.add(
      new Mesh(groundShape, this.ground, 'ground'), mossSet,
      new Mesh(trunkShape, this.trunk, 'trunk'), new Mesh(trunkShape, ink, 'trunk ink'),
      bushSet, bushLines, stems, stemLines, gills, caps, capLines, balls, ballLines,
    );
    render.addScene(this.scene);
  }

  /** 버섯 배치를 바꾼다 (화면을 돌려 가로·세로가 바뀔 때). 버섯 수는 같다 */
  setKeys(keys: readonly KeyInfo[]): void {
    this.keys = keys;
    this.leans = keys.map((k) => quatMultiply(quatFromAxisAngle([0, 0, 1], k.lean[1]), quatFromAxisAngle([1, 0, 0], k.lean[0])));
  }

  /** 이번 프레임의 버섯 자세·색, 땅·덤불, 공을 쓴다 */
  sync(piano: PianoState, field: BallField): void {
    const look = TUNED.look;
    const ball = TUNED.ball;
    const { sets, lines } = this;
    this.ground.set('color', look.ground);
    this.trunk.set('color', look.trunk);
    this.ink.set('ink', look.ink).set('thickness', look.inkThickness);
    const moss = sets.moss.setCount(this.moss.length);
    this.moss.forEach((m, i) => moss.setMatrix(i, m.position, QUAT_IDENTITY, m.size).setColor(i, scaleColor(look.moss, m.shade)));
    sets.bushes.setCount(this.bushes.length);
    lines.bushes.setCount(this.bushes.length);
    this.bushes.forEach((b, i) => {
      sets.bushes.setMatrix(i, b.position, QUAT_IDENTITY, b.size).setColor(i, scaleColor(look.bush, b.shade));
      lines.bushes.setMatrix(i, b.position, QUAT_IDENTITY, b.size);
    });

    for (const set of [sets.stems, sets.caps, sets.gills, lines.stems, lines.caps]) set.setCount(this.keys.length);
    this.keys.forEach((key, i) => {
      const depth = piano.depth[key.index];
      // 맞으면 대가 줄고 갓이 납작하게 퍼진다
      const squash = look.squash * depth;
      const stemHeight = key.stemHeight * (1 - squash);
      const spread = 1 + squash * 0.5;
      const lean = this.leans[i];
      const capTop = add(key.foot, quatRotateVec3(lean, [0, stemHeight, 0]));
      const tint = ballColor(key.index, this.keys.length, ball.color, ball.rainbow);
      const stemSize: Vec3 = [key.stemRadius, stemHeight, key.stemRadius];
      const capSize: Vec3 = [key.capRadius * spread, key.capHeight * (1 - squash * 0.6), key.capRadius * spread];
      sets.stems.setMatrix(i, key.foot, lean, stemSize).setColor(i, look.stem);
      lines.stems.setMatrix(i, key.foot, lean, stemSize);
      sets.caps.setMatrix(i, capTop, lean, capSize).setColor(i, mix(look.cap as Rgb, tint, depth * look.pressedMix));
      lines.caps.setMatrix(i, capTop, lean, capSize);
      sets.gills.setMatrix(i, add(capTop, quatRotateVec3(lean, [0, 0.005, 0])), lean, [key.capRadius * spread * 0.97, 1, key.capRadius * spread * 0.97])
        .setColor(i, look.gill);
    });

    let count = 0;
    for (const b of field.balls) if (b.active) count++;
    sets.balls.setCount(count);
    lines.balls.setCount(count);
    let at = 0;
    for (const b of field.balls) {
      if (!b.active) continue;
      const { position, size } = field.pose(b);
      sets.balls.setMatrix(at, position, QUAT_IDENTITY, ball.radius * size).setColor(at, b.color);
      lines.balls.setMatrix(at, position, QUAT_IDENTITY, ball.radius * size);
      at++;
    }
  }
}

function labeled(geometry: Geometry, label: string): Geometry {
  geometry.label = label;
  return geometry;
}

function mix(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function scaleColor(c: readonly number[], s: number): [number, number, number] {
  return [Math.min(1, c[0] * s), Math.min(1, c[1] * s), Math.min(1, c[2] * s)];
}

/** 늘 같은 순서의 0~1 난수 (이끼·덤불 자리) */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
