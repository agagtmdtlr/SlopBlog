import { roundedBoxGeometry, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { QUAT_IDENTITY, type Vec3 } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { ballColor, BALL_COUNT, type BallField } from '../../balls';
import { FLOOR_Y, WHITE, keyboardWidth, type KeyInfo } from '../../keys';
import type { PianoState } from '../../piano';
import { TUNED } from '../../tuning';

/** 건반·받침·공 툰 값 (공용 툰 재질 타입 `toon`) */
const KEY_TOON = { shadeEdges: [0.5, 0.05], shadeLevels: [1, 0.84, 0.66], rim: 0.25 } as const;
const BODY_TOON = { shadeEdges: [0.45, 0], shadeLevels: [1, 0.8, 0.6], rim: 0.15 } as const;
const BALL_TOON = { shadeEdges: [0.45, -0.1], shadeLevels: [1, 0.8, 0.62], rim: 0.45 } as const;

/** 받침 치수 (흰 건반 폭 1 기준) */
const BASE = { margin: 0.6, height: 0.6, front: 0.5, back: 0.5 } as const;

type Rgb = readonly [number, number, number];

/**
 * 계단 건반과 날아오는 공을 순수 WebGPU 길의 scene 데이터로 둔다 (docs/content/keyboard.md):
 * 흰 건반·검은 건반 기둥 인스턴스 묶음 둘(단위 둥근 상자를 건반 크기로 늘린다), 받침 메시, 공 인스턴스 묶음, 공용 툰 재질 타입 `toon`.
 * 프레임마다 공에 맞은 건반을 내려 그 건반의 공 색으로 물들이고, 날고 있는 공을 그린다.
 */
export class KeyboardGpuScene {
  readonly scene = new Scene('keyboard');
  private readonly whites: InstanceSet;
  private readonly blacks: InstanceSet;
  private readonly balls: InstanceSet;
  private readonly body: Material;
  private readonly whiteKeys: readonly KeyInfo[];
  private readonly blackKeys: readonly KeyInfo[];
  private readonly keyCount: number;

  constructor(render: RenderContext, keys: readonly KeyInfo[]) {
    installShading(render);
    this.keyCount = keys.length;
    this.whiteKeys = keys.filter((k) => !k.black);
    this.blackKeys = keys.filter((k) => k.black);
    const keyShape = labeled(roundedBoxGeometry({ width: 1, height: 1, depth: 1, radius: 0.04, segments: 2 }), 'keyboard key');
    const keyMaterial = new Material(TOON_MATERIAL.name, KEY_TOON, 'keyboard keys');
    this.whites = new InstanceSet(keyShape, keyMaterial, ['instanceMatrix', 'instanceColor'], this.whiteKeys.length, 'white keys');
    this.blacks = new InstanceSet(keyShape, keyMaterial, ['instanceMatrix', 'instanceColor'], this.blackKeys.length, 'black keys');
    const ballShape = labeled(sphereGeometry({ widthSegments: 20, heightSegments: 14 }), 'keyboard ball');
    this.balls = new InstanceSet(ballShape, new Material(TOON_MATERIAL.name, BALL_TOON, 'keyboard balls'), ['instanceMatrix', 'instanceColor'], BALL_COUNT, 'balls');

    // 받침: 계단 밑에 깔린 판
    const width = keyboardWidth(keys) + BASE.margin * 2;
    const front = WHITE.length / 2 + BASE.front;
    const back = -WHITE.length / 2 - BASE.back;
    this.body = new Material(TOON_MATERIAL.name, BODY_TOON, 'keyboard base');
    const baseShape = roundedBoxGeometry({ width, height: BASE.height, depth: front - back, radius: 0.2, segments: 3 })
      .translate(0, FLOOR_Y - BASE.height / 2 + 0.05, (front + back) / 2);
    this.scene.add(new Mesh(labeled(baseShape, 'keyboard base'), this.body, 'base'), this.whites, this.blacks, this.balls);
    render.addScene(this.scene);
  }

  /** 이번 프레임의 건반 자세·색과 공을 쓴다 */
  sync(piano: PianoState, field: BallField): void {
    const look = TUNED.look;
    const ball = TUNED.ball;
    this.body.set('color', look.body);
    const place = (set: InstanceSet, keys: readonly KeyInfo[], base: Rgb) => {
      set.setCount(keys.length);
      keys.forEach((key, i) => {
        const depth = piano.depth[key.index];
        const position: Vec3 = [key.center[0], key.center[1] - depth * look.pressDepth, key.center[2]];
        const tint = ballColor(key.index, this.keyCount, ball.color, ball.rainbow);
        set.setMatrix(i, position, QUAT_IDENTITY, key.size).setColor(i, mix(base, tint, depth * look.pressedMix));
      });
    };
    place(this.whites, this.whiteKeys, look.white as Rgb);
    place(this.blacks, this.blackKeys, look.black as Rgb);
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
