import { circleGeometry, coneGeometry, cylinderGeometry, planeGeometry, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { add, QUAT_IDENTITY, quatFromAxisAngle, quatMultiply, quatRotateVec3, type Quat, type Vec3 } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { ballColor, BALL_COUNT, type BallField } from '../../balls';
import { keyboardWidth, type KeyInfo } from '../../keys';
import type { PianoState } from '../../piano';
import { TUNED } from '../../tuning';

/** 버섯·땅·풀·공 툰 값 (공용 툰 재질 타입 `toon`) */
const CAP_TOON = { shadeEdges: [0.5, 0.05], shadeLevels: [1, 0.82, 0.64], rim: 0.3 } as const;
const STEM_TOON = { shadeEdges: [0.45, 0], shadeLevels: [1, 0.86, 0.7], rim: 0.2 } as const;
const GROUND_TOON = { shadeEdges: [0.35, -0.15], shadeLevels: [1, 0.9, 0.8], rim: 0 } as const;
const BALL_TOON = { shadeEdges: [0.45, -0.1], shadeLevels: [1, 0.8, 0.62], rim: 0.45 } as const;

/** 초원 땅의 크기 (화면 밖까지 덮는다) */
const GROUND = { width: 300, depth: 300 } as const;
/** 풀 포기 수와 흩뿌리는 넓이 */
const GRASS = { count: 900, width: 40, front: 10, back: -22 } as const;
/** 숲의 나무 수와 자리: 버섯 줄 뒤와 양옆 */
const TREES = { count: 46, width: 46, front: 3, back: -26, clearX: 10.5, clearBack: -3.5 } as const;

type Rgb = readonly [number, number, number];

/**
 * 버섯 초원을 순수 WebGPU 길의 scene 데이터로 둔다 (docs/content/keyboard.md):
 * 건반마다 버섯 하나(대·갓·갓 아래 인스턴스 묶음, 버섯마다 조금 기운다), 초원 땅 메시, 풀 포기와 숲의 나무(줄기·잎 원뿔 두 겹) 인스턴스 묶음,
 * 날아오는 공 인스턴스 묶음, 공용 툰 재질 타입 `toon`. 풀과 나무 자리는 정해진 씨앗의 난수다.
 * 프레임마다 공에 맞은 버섯을 눌렀다 펴고 갓을 그 음의 공 색으로 물들인다.
 */
export class KeyboardGpuScene {
  readonly scene = new Scene('keyboard');
  private readonly stems: InstanceSet;
  private readonly caps: InstanceSet;
  private readonly gills: InstanceSet;
  private readonly grass: InstanceSet;
  private readonly trunks: InstanceSet;
  private readonly leaves: InstanceSet;
  private readonly trees: readonly { foot: Vec3; height: number; radius: number; shade: number }[];
  private readonly leans: readonly Quat[];
  private readonly balls: InstanceSet;
  private readonly ground: Material;
  private readonly tufts: readonly { position: Vec3; size: Vec3; shade: number }[];

  constructor(render: RenderContext, private readonly keys: readonly KeyInfo[]) {
    installShading(render);
    const sets = ['instanceMatrix', 'instanceColor'] as const;
    // 대: 밑이 땅에 닿고 위로 조금 가늘어지는 단위 원기둥
    const stemShape = labeled(cylinderGeometry({ radiusTop: 0.8, radiusBottom: 1, height: 1, radialSegments: 16 }).translate(0, 0.5, 0), 'mushroom stem');
    // 갓: 단위 반구, 갓 아래: 아래를 보는 원판
    const capShape = labeled(sphereGeometry({ widthSegments: 24, heightSegments: 10, thetaLength: Math.PI / 2 }), 'mushroom cap');
    const gillShape = labeled(circleGeometry({ radius: 1, segments: 24 }).rotateX(Math.PI / 2), 'mushroom gill');
    this.stems = new InstanceSet(stemShape, new Material(TOON_MATERIAL.name, STEM_TOON, 'mushroom stems'), [...sets], keys.length, 'stems');
    this.caps = new InstanceSet(capShape, new Material(TOON_MATERIAL.name, CAP_TOON, 'mushroom caps'), [...sets], keys.length, 'caps');
    this.gills = new InstanceSet(gillShape, new Material(TOON_MATERIAL.name, STEM_TOON, 'mushroom gills'), [...sets], keys.length, 'gills');

    this.ground = new Material(TOON_MATERIAL.name, GROUND_TOON, 'meadow ground');
    const groundShape = labeled(planeGeometry({ width: GROUND.width, height: GROUND.depth }).rotateX(-Math.PI / 2), 'meadow ground');

    // 풀 포기: 정해진 씨앗으로 흩뿌린다. 버섯 줄 바로 위는 비워 둔다
    const random = seeded(7);
    const row = keyboardWidth(keys) / 2 + 1;
    const tufts: { position: Vec3; size: Vec3; shade: number }[] = [];
    while (tufts.length < GRASS.count) {
      const x = (random() - 0.5) * GRASS.width;
      const z = GRASS.back + random() * (GRASS.front - GRASS.back);
      if (Math.abs(x) < row && z > -1.4 && z < 1.4) continue;
      const h = 0.25 + random() * 0.35;
      const r = 0.05 + random() * 0.05;
      tufts.push({ position: [x, 0, z], size: [r, h, r], shade: 0.85 + random() * 0.3 });
    }
    this.tufts = tufts;
    const grassShape = labeled(coneGeometry({ radius: 1, height: 1, radialSegments: 5 }).translate(0, 0.5, 0), 'meadow grass');
    this.grass = new InstanceSet(grassShape, new Material(TOON_MATERIAL.name, GROUND_TOON, 'meadow grass'), [...sets], tufts.length, 'grass');

    // 숲: 버섯 줄 뒤와 양옆에 원뿔 나무를 세운다 (앞과 가운데는 비운다)
    const trees: { foot: Vec3; height: number; radius: number; shade: number }[] = [];
    while (trees.length < TREES.count) {
      const x = (random() - 0.5) * TREES.width;
      const z = TREES.back + random() * (TREES.front - TREES.back);
      if (Math.abs(x) < TREES.clearX && z > TREES.clearBack) continue;
      trees.push({ foot: [x, 0, z], height: 3 + random() * 3.5, radius: 0.9 + random() * 0.8, shade: 0.8 + random() * 0.35 });
    }
    this.trees = trees;
    const trunkShape = labeled(cylinderGeometry({ radiusTop: 0.7, radiusBottom: 1, height: 1, radialSegments: 8 }).translate(0, 0.5, 0), 'forest trunk');
    const leafShape = labeled(coneGeometry({ radius: 1, height: 1, radialSegments: 10 }).translate(0, 0.5, 0), 'forest leaves');
    this.trunks = new InstanceSet(trunkShape, new Material(TOON_MATERIAL.name, STEM_TOON, 'forest trunks'), [...sets], trees.length, 'trunks');
    this.leaves = new InstanceSet(leafShape, new Material(TOON_MATERIAL.name, CAP_TOON, 'forest leaves'), [...sets], trees.length * 2, 'leaves');
    this.leans = keys.map((k) => quatMultiply(quatFromAxisAngle([0, 0, 1], k.lean[1]), quatFromAxisAngle([1, 0, 0], k.lean[0])));

    const ballShape = labeled(sphereGeometry({ widthSegments: 20, heightSegments: 14 }), 'keyboard ball');
    this.balls = new InstanceSet(ballShape, new Material(TOON_MATERIAL.name, BALL_TOON, 'keyboard balls'), [...sets], BALL_COUNT, 'balls');
    this.scene.add(new Mesh(groundShape, this.ground, 'ground'), this.grass, this.trunks, this.leaves, this.stems, this.gills, this.caps, this.balls);
    render.addScene(this.scene);
  }

  /** 이번 프레임의 버섯 자세·색, 풀, 공을 쓴다 */
  sync(piano: PianoState, field: BallField): void {
    const look = TUNED.look;
    const ball = TUNED.ball;
    this.ground.set('color', look.ground);
    const grass = this.grass.setCount(this.tufts.length);
    this.tufts.forEach((t, i) => grass.setMatrix(i, t.position, QUAT_IDENTITY, t.size).setColor(i, scaleColor(look.grass, t.shade)));
    const trunks = this.trunks.setCount(this.trees.length);
    const leaves = this.leaves.setCount(this.trees.length * 2);
    this.trees.forEach((t, i) => {
      const trunk = t.height * 0.3;
      trunks.setMatrix(i, t.foot, QUAT_IDENTITY, [t.radius * 0.18, trunk, t.radius * 0.18]).setColor(i, scaleColor(look.trunk, t.shade));
      // 원뿔 두 겹: 아래가 넓고 위가 좁다
      leaves.setMatrix(i * 2, [t.foot[0], trunk * 0.8, t.foot[2]], QUAT_IDENTITY, [t.radius, t.height * 0.55, t.radius]).setColor(i * 2, scaleColor(look.leaves, t.shade));
      leaves.setMatrix(i * 2 + 1, [t.foot[0], trunk * 0.8 + t.height * 0.35, t.foot[2]], QUAT_IDENTITY, [t.radius * 0.7, t.height * 0.5, t.radius * 0.7])
        .setColor(i * 2 + 1, scaleColor(look.leaves, t.shade * 1.08));
    });

    const stems = this.stems.setCount(this.keys.length);
    const caps = this.caps.setCount(this.keys.length);
    const gills = this.gills.setCount(this.keys.length);
    this.keys.forEach((key, i) => {
      const depth = piano.depth[key.index];
      // 맞으면 대가 줄고 갓이 납작하게 퍼진다
      const squash = look.squash * depth;
      const stemHeight = key.stemHeight * (1 - squash);
      const spread = 1 + squash * 0.5;
      const lean = this.leans[i];
      const capTop = add(key.foot, quatRotateVec3(lean, [0, stemHeight, 0]));
      const capBase = (key.black ? look.capBlack : look.capWhite) as Rgb;
      const tint = ballColor(key.index, this.keys.length, ball.color, ball.rainbow);
      stems.setMatrix(i, key.foot, lean, [key.stemRadius, stemHeight, key.stemRadius]).setColor(i, look.stem);
      caps.setMatrix(i, capTop, lean, [key.capRadius * spread, key.capHeight * (1 - squash * 0.6), key.capRadius * spread])
        .setColor(i, mix(capBase, tint, depth * look.pressedMix));
      gills.setMatrix(i, add(capTop, quatRotateVec3(lean, [0, 0.005, 0])), lean, [key.capRadius * spread * 0.96, 1, key.capRadius * spread * 0.96])
        .setColor(i, look.gill);
    });

    let count = 0;
    for (const b of field.balls) if (b.active) count++;
    const balls = this.balls.setCount(count);
    let at = 0;
    for (const b of field.balls) {
      if (!b.active) continue;
      const { position, size } = field.pose(b);
      balls.setMatrix(at, position, QUAT_IDENTITY, ball.radius * size).setColor(at, b.color);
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

/** 늘 같은 순서의 0~1 난수 (풀 포기 자리) */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
