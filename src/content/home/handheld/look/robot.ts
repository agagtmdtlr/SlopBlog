import { boxGeometry, cylinderGeometry, mergeGeometries, roundedBoxGeometry, sphereGeometry, torusGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { robotSeconds, type RobotValues } from '../../clickSounds';
import { prefersReducedMotion } from '../../canvasArt';
import { TUNED } from '../tuning';
import type { LiveRgb } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';
import { ROOM_BOOST } from './roomBoost';

/**
 * 주인공 CRT 모니터 위 태엽 양철 로봇 (2026-12-13 사용자 결정: 모니터 위 고양이 스탠드 대신 올릴 후보 다섯 가지 중
 * 미니 아케이드 캐비닛을 골랐다가 같은 날 "태엽 양철 로봇"으로 바꿨다). 옛날 양철 장난감 로봇을 4배(키 약 38cm)로 키운 것이다 (`ROBOT.size`).
 * 메인 카메라에서 머리와 몸통이 화면 위 제목 글자 끝 부분을 앞에서 가린다 (`graphics/gpu/titleMaskFeature.ts`).
 * 빨간 네모 몸통·머리, 크림색 얼굴판에 은색 테 동그란 눈과 창살 입, 가슴판에 단추 셋과 계기, 머리 위 노란 구슬 안테나,
 * 청록 다리와 팔, 짙은 발, 등에 놋쇠 태엽 열쇠. 가끔(`ROBOT.walk`) 제자리에서 뒤뚱거리며 걷고 두 팔을 함께 흔들며,
 * 그동안 등의 태엽 열쇠가 풀리며 돈다. 리소스 없음, 상표·글자 없음.
 * 눈동자는 은은하게 빛난다 (`ROBOT.eyes`, 튜닝 `robotEyes`).
 *
 * 몸통(다리·발 포함), 두 팔, 태엽 열쇠는 웹캠(`webcam.ts`)과 같은 팔레트 그림 한 장을 쓰는 메시 셋이다 (그리기 3번 + 그림자 3번).
 * 빛나는 두 눈동자는 따로 한 메시다 (그리기 1번, 그림자 없음).
 *
 * 단위: 실제 장난감 크기의 미터로 만들고 그룹이 `ROBOT.size`배로 키워 월드로 줄인다 (월드 1 = 9cm). 그룹 원점은 두 발 사이 바닥 가운데, x 오른쪽, y 뒤, z 위. 얼굴은 −y(앞)를 본다.
 */
export const ROBOT = {
  /**
   * 실제 장난감(키 약 9.5cm) 크기로 만든 모델을 키우는 배수. 2026-12-13 사용자 요청으로 메인 카메라에서 머리가 제목 글자에 닿게 4배(키 약 38cm)로 키웠다
   * (로봇이 글자를 앞에서 가리는 연출, `graphics/gpu/titleMaskFeature.ts`). 추상화 보기의 크기(0.5~2배)는 이 위에 곱한다
   */
  size: 4,
  /** 모델 미터 → 월드 (월드 1 = 9cm), `size` 포함 */
  get scale(): number {
    return this.size / 0.09;
  },
  /** 발: 너비·깊이·높이, 가운데에서 좌우 거리, 앞으로 내민 거리 */
  foot: { width: 0.015, depth: 0.024, height: 0.007, x: 0.0105, forward: 0.002 },
  /** 다리: 너비·깊이·높이 */
  leg: { width: 0.01, depth: 0.012, height: 0.017 },
  /** 몸통: 너비·깊이·높이 (다리 위에 선다) */
  torso: { width: 0.04, depth: 0.028, height: 0.031 },
  /** 목 높이, 머리: 너비·깊이·높이 */
  neck: 0.004,
  head: { width: 0.034, depth: 0.028, height: 0.023 },
  /** 안테나 대 길이, 구슬 반지름 */
  antenna: { length: 0.008, ball: 0.0025 },
  /** 팔: 어깨 높이(바닥에서), 굵기, 길이, 손 반지름 */
  arm: { z: 0.05, radius: 0.004, length: 0.018, hand: 0.0048 },
  /** 태엽 열쇠: 높이(바닥에서), 축 길이, 날개 고리 반지름 */
  key: { z: 0.04, shaft: 0.007, loop: 0.0045 },
  /**
   * 걷기: 주기(초) 중 처음 `active`초 동안 걷는다. 걸음 빠르기(Hz), 옆으로 뒤뚱이는 각, 고개 돌리듯 흔드는 각(라디안),
   * 한 걸음마다 뜨는 높이(미터), 팔 흔드는 각, 걷는 동안 열쇠가 1초에 도는 각(라디안), 걷기 시작·끝의 부드러운 구간(초)
   */
  walk: { period: 7, active: 2.6, steps: 2.2, roll: 0.09, yaw: 0.06, hop: 0.0012, arms: 0.55, key: 2.5, ease: 0.3 },
  /** 방 빛(환경 맵)을 더 받는 배율 (웹캠과 같은 꾀) */
  roomBoost: ROOM_BOOST.robot,
  /**
   * 눈동자: 반지름, 얼굴 가운데에서 좌우 거리, 얼굴 가운데보다 위 (미터). 짙은 유리알이 스스로 은은하게 빛난다 (2026-12-13 사용자 요청:
   * 얼굴을 비추던 점 광원을 빼고 눈이 약하게 빛나게). 빛 세기·색은 튜닝 `robotEyes`(편집기 "로봇 눈 빛")
   */
  eyes: { radius: 0.0028, x: 0.0065, up: 0.0025 },
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 3 × 3 칸, 왼쪽 위부터 채운다 */
const PALETTE = {
  red: { color: 0xc8473b, roughness: 0.38, metal: 0.3 },
  cream: { color: 0xead9b5, roughness: 0.4, metal: 0.2 },
  teal: { color: 0x4f9a95, roughness: 0.4, metal: 0.3 },
  silver: { color: 0xc8cacc, roughness: 0.25, metal: 1 },
  dark: { color: 0x1f2024, roughness: 0.5, metal: 0.2 },
  yellow: { color: 0xf2c14e, roughness: 0.4, metal: 0.2 },
  brass: { color: 0xc9a23f, roughness: 0.35, metal: 1 },
} as const;

export type RobotSwatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 3);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function robotSwatchUv(swatch: RobotSwatch): [number, number] {
  return ATLAS.uv(swatch);
}

/** 지오메트리의 모든 uv를 한 칸으로 찍는다 */
const paint = ATLAS.paint;

/** 높이들 (바닥에서): 다리 위, 몸통 위, 머리 아래·위, 맨 위 (안테나 구슬 꼭대기) */
export function robotLevels(): { legTop: number; torsoTop: number; headBottom: number; headTop: number; top: number } {
  const { foot, leg, torso, neck, head, antenna } = ROBOT;
  const legTop = foot.height + leg.height;
  const torsoTop = legTop + torso.height;
  const headBottom = torsoTop + neck;
  const headTop = headBottom + head.height;
  return { legTop, torsoTop, headBottom, headTop, top: headTop + antenna.length + antenna.ball * 2 };
}

/** 바닥이 닿는 두 발 전체의 앞·뒤 끝(y)과 좌우 반폭 */
export function robotFootprint(): { front: number; back: number; halfWidth: number } {
  const { foot } = ROBOT;
  return { front: -foot.depth / 2 - foot.forward, back: foot.depth / 2 - foot.forward, halfWidth: foot.x + foot.width / 2 };
}

const box = (w: number, d: number, h: number, x: number, y: number, z: number, swatch: RobotSwatch, round = 0) => {
  const g = (round > 0 ? roundedBoxGeometry({ width: w, height: d, depth: h, segments: 2, radius: round }) : boxGeometry({ width: w, height: d, depth: h })).toNonIndexed();
  g.translate(x, y, z);
  return paint(g, swatch);
};

/** y축(앞뒤)으로 누운 원기둥: 앞면이 −y */
const disc = (radius: number, depth: number, x: number, y: number, z: number, swatch: RobotSwatch) => {
  const g = cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height: depth, radialSegments: 18 }).toNonIndexed();
  g.translate(x, y, z);
  return paint(g, swatch);
};

/** z축(위아래)으로 선 원기둥 */
const post = (radius: number, height: number, x: number, y: number, z: number, swatch: RobotSwatch) => {
  const g = cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height, radialSegments: 14 }).toNonIndexed();
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z + height / 2);
  return paint(g, swatch);
};

const ball = (radius: number, x: number, y: number, z: number, swatch: RobotSwatch) => {
  const g = sphereGeometry({ radius, widthSegments: 14, heightSegments: 10 }).toNonIndexed();
  g.translate(x, y, z);
  return paint(g, swatch);
};

function merge(parts: Geometry[]): Geometry {
  return mergeGeometries(parts);
}

/** 몸통 (발·다리·몸통·가슴판·목·머리·얼굴·귀·안테나). 원점은 두 발 사이 바닥 가운데 */
export function robotBodyGeometry(): Geometry {
  const { foot, leg, torso, head, antenna } = ROBOT;
  const { legTop, torsoTop, headBottom, headTop } = robotLevels();
  const parts: Geometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(box(foot.width, foot.depth, foot.height, side * foot.x, -foot.forward, foot.height / 2, 'dark', 0.0015));
    parts.push(box(leg.width, leg.depth, leg.height + 0.002, side * foot.x, 0, foot.height + leg.height / 2, 'teal'));
  }
  // 몸통과 허리띠
  parts.push(box(torso.width, torso.depth, torso.height, 0, 0, legTop + torso.height / 2, 'red', 0.003));
  parts.push(box(torso.width + 0.0006, torso.depth + 0.0006, 0.003, 0, 0, legTop + 0.0035, 'silver', 0.001));
  // 가슴판: 크림색 판 위 단추 셋(노랑·청록·빨강)과 은색 계기
  const front = -torso.depth / 2;
  const panelZ = legTop + torso.height * 0.55;
  parts.push(box(0.026, 0.0012, 0.017, 0, front - 0.0004, panelZ, 'cream'));
  (['yellow', 'teal', 'red'] as const).forEach((swatch, i) => parts.push(disc(0.0022, 0.0016, (i - 1) * 0.007, front - 0.0012, panelZ + 0.0045, swatch)));
  parts.push(disc(0.0036, 0.0012, 0, front - 0.0012, panelZ - 0.004, 'silver'));
  parts.push(box(0.0006, 0.0006, 0.0028, 0.0008, front - 0.0019, panelZ - 0.0032, 'dark'));
  // 목
  parts.push(post(0.006, headBottom - torsoTop + 0.002, 0, 0, torsoTop - 0.001, 'silver'));
  // 머리와 얼굴판
  const headZ = headBottom + head.height / 2;
  const face = -head.depth / 2;
  parts.push(box(head.width, head.depth, head.height, 0, 0, headZ, 'red', 0.003));
  parts.push(box(0.026, 0.0012, 0.016, 0, face - 0.0004, headZ, 'cream'));
  for (const side of [-1, 1]) {
    // 눈 테: 은색 (빛나는 눈동자는 따로, `robotEyesGeometry`)
    parts.push(disc(0.0052, 0.0012, side * 0.0065, face - 0.0012, headZ + 0.0025, 'silver'));
    // 귀: 옆으로 누운 은색 원기둥
    const ear = cylinderGeometry({ radiusTop: 0.0045, radiusBottom: 0.0045, height: 0.004, radialSegments: 16 }).toNonIndexed();
    ear.rotateZ(Math.PI / 2);
    ear.translate(side * (head.width / 2 + 0.0015), 0, headZ);
    parts.push(paint(ear, 'silver'));
  }
  // 입: 짙은 창살 넷
  for (let i = 0; i < 4; i++) parts.push(box(0.0016, 0.001, 0.0035, (i - 1.5) * 0.003, face - 0.0012, headZ - 0.0045, 'dark'));
  // 안테나
  parts.push(post(0.0008, antenna.length + 0.001, 0, 0, headTop - 0.001, 'silver'));
  parts.push(ball(antenna.ball, 0, 0, headTop + antenna.length + antenna.ball * 0.9, 'yellow'));
  return merge(parts);
}

/** 눈동자 둘: 은색 테 안쪽에 조금 내민 유리알. 스스로 은은하게 빛나서 몸통과 다른 재질의 메시다 (`ROBOT.eyes`) */
export function robotEyesGeometry(): Geometry {
  const { head, eyes } = ROBOT;
  const headZ = robotLevels().headBottom + head.height / 2;
  const face = -head.depth / 2;
  return merge([-1, 1].map((side) => disc(eyes.radius, 0.0014, side * eyes.x, face - 0.0018, headZ + eyes.up, 'dark')));
}

/** 어깨 축 자리 (그룹 좌표): 두 팔이 이 높이의 x축으로 함께 돈다 */
export const shoulderPivot = (): [number, number, number] => [0, 0, ROBOT.arm.z];

/** 두 팔 (어깨 축이 원점, 팔은 아래로 처진다) */
export function robotArmsGeometry(): Geometry {
  const { torso, arm } = ROBOT;
  const x = torso.width / 2 + arm.radius + 0.0008;
  const parts: Geometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(ball(arm.radius + 0.001, side * x, 0, 0, 'silver'));
    parts.push(post(arm.radius, arm.length, side * x, 0, -arm.length - 0.002, 'teal'));
    // 손: 은색 집게 (앞이 트인 고리)
    const claw = torusGeometry({ radius: arm.hand * 0.75, tube: arm.hand * 0.32, radialSegments: 8, tubularSegments: 14, arc: Math.PI * 1.5 }).toNonIndexed();
    claw.rotateY(Math.PI / 2);
    claw.rotateX(Math.PI * 0.75);
    claw.translate(side * x, 0, -arm.length - 0.002 - arm.hand * 0.6);
    parts.push(paint(claw, 'silver'));
  }
  return merge(parts);
}

/** 태엽 열쇠 자리 (그룹 좌표): 몸통 등 가운데. 열쇠는 이 자리의 y축(앞뒤)으로 돈다 */
export const keyPivot = (): [number, number, number] => [0, ROBOT.torso.depth / 2, ROBOT.key.z];

/** 태엽 열쇠 (등에 꽂힌 자리가 원점, 축은 +y로 뒤로 나온다) */
export function robotKeyGeometry(): Geometry {
  const { shaft, loop } = ROBOT.key;
  const parts: Geometry[] = [];
  const axle = cylinderGeometry({ radiusTop: 0.0012, radiusBottom: 0.0012, height: shaft, radialSegments: 10 }).toNonIndexed();
  axle.translate(0, shaft / 2 - 0.001, 0);
  parts.push(paint(axle, 'brass'));
  for (const side of [-1, 1]) {
    const ring = torusGeometry({ radius: loop, tube: 0.0013, radialSegments: 8, tubularSegments: 18 }).toNonIndexed();
    ring.rotateX(Math.PI / 2);
    ring.translate(side * (loop + 0.0006), shaft - 0.0005, 0);
    parts.push(paint(ring, 'brass'));
  }
  return merge(parts);
}

/** 걷기 자세 */
export interface RobotPose {
  /** 옆으로 뒤뚱이는 각 (y축, +면 오른쪽으로 기운다). 기우는 쪽 발 바깥 끝을 축으로 돈다 */
  readonly roll: number;
  /** 몸을 좌우로 트는 각 (z축) */
  readonly yaw: number;
  /** 뜬 높이 (미터) */
  readonly hop: number;
  /** 두 팔 각 (어깨 x축, +면 팔이 앞으로) */
  readonly arms: number;
  /** 태엽 열쇠 각 (y축). 걸을 때만 풀리며 돌고 쉴 때는 멈춘다 */
  readonly key: number;
}

/** 시각 `t`(초)의 자세. 시각만으로 정해진다 */
export function robotPose(t: number): RobotPose {
  const { period, active, steps, roll, yaw, hop, arms, key, ease } = ROBOT.walk;
  const cycle = Math.floor(t / period);
  const s = t - cycle * period;
  const walked = cycle * active + Math.min(s, active);
  const e = s < active ? Math.max(0, Math.min(1, s / ease, (active - s) / ease)) : 0;
  const w = Math.PI * 2 * steps * s;
  return {
    roll: roll * e * Math.sin(w),
    yaw: yaw * e * Math.sin(w / 2),
    hop: hop * e * Math.abs(Math.sin(w)),
    arms: arms * e * Math.sin(w),
    key: -key * walked,
  };
}

/**
 * 누른 뒤 `t`(초)의 눈 빛 몫 (1 켜짐, 0 꺼짐). 소리(튜닝 `soundRobot`)가 나는 동안 "위"에 켜지고 "융"에 꺼지며, 끝나면 켜진 채다.
 */
export function robotBlink(t: number, voice: RobotValues = TUNED.soundRobot): 0 | 1 {
  if (t < 0 || t >= robotSeconds(voice)) return 1;
  return (t * voice.wobble) % 1 < 0.5 ? 1 : 0;
}

// ---- 재질 ----

/** 눈동자 재질: 짙은 유리알에 스스로 내는 빛(`glow`, 선형 RGB)을 더한다. `glow`는 재질의 `emissive`가 함께 참조한다 */
function eyeMaterial(glow: LiveRgb): Material {
  return homeSceneMaterial({ baseColor: [0.02, 0.02, 0.025], emissive: glow, roughness: 0.15, metallic: 0, metersPerUnit: 0.09, roomBoost: ROBOT.roomBoost });
}

const reduceMotion = prefersReducedMotion;

/** 로봇 scene 노드: 뒤뚱이는 틀(`rig`·`inner`), 몸통·두 팔·태엽 열쇠(`meshes`), 빛나는 눈(`eyes`)과 시각으로 자세·눈빛을 정하는 함수 */
export interface RobotNodes {
  readonly group: Node;
  /** 자세가 바뀌는 노드 (그리기 직전에 three 객체에 옮긴다) */
  readonly moving: readonly Node[];
  /** 몸통·두 팔·태엽 열쇠 (제목 가림 그림을 그릴 때 쓴다, `graphics/gpu/titleMaskFeature.ts`) */
  readonly meshes: readonly Mesh[];
  readonly eyes: Mesh;
  /** 시각(초)의 자세를 노드에 적는다. 움직임을 줄이면 쉬는 자세로 멈춘다 */
  pose(seconds: number): void;
  /** 시각(초)의 눈 빛을 눈 재질이 참조하는 색에 적는다 (세기·색은 튜닝 `robotEyes`, 편집기에서 고치면 바로 따른다) */
  glow(seconds: number): void;
  /** 눌렀을 때 눈을 깜빡인다. 깜빡이는 중에 다시 불러도 처음부터 하지 않고, 움직임을 줄이면 하지 않는다 */
  blink(seconds: number): void;
}

/** 태엽 양철 로봇 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (책상 판 위, 주인공 모니터 몸통 윗면 높이로 들어 올린다. `deskNodes.ts`) */
export function robotNodes(): RobotNodes {
  const group = new Node('robot');
  const body = new Node().setScale(ROBOT.scale);
  group.add(body);

  // 뒤뚱이는 틀: `rig`가 기우는 쪽 발 끝으로 옮겨 가 돌고, `inner`가 그만큼 되돌린다
  const rig = new Node();
  const inner = new Node();
  rig.add(inner);
  body.add(rig);

  const material = paletteSceneMaterial(ATLAS.maps(), 'painted', ROBOT.roomBoost);
  const torso = new Mesh(robotBodyGeometry(), material);
  const arms = new Mesh(robotArmsGeometry(), material).setPosition(...shoulderPivot());
  const key = new Mesh(robotKeyGeometry(), material).setPosition(...keyPivot());
  for (const mesh of [torso, arms, key]) {
    mesh.castShadow = true;
    inner.add(mesh);
  }
  const glowColor = { value: [0, 0, 0] };
  const eyes = new Mesh(robotEyesGeometry(), eyeMaterial(glowColor));
  eyes.castShadow = false;
  inner.add(eyes);

  const still = reduceMotion();
  const edge = robotFootprint().halfWidth;
  const pose = (seconds: number) => {
    const p = robotPose(still ? ROBOT.walk.period - 1 : seconds);
    const pivot = Math.sign(p.roll) * edge;
    rig.setPosition(pivot, 0, p.hop).setRotation(0, p.roll, p.yaw);
    inner.setPosition(-pivot, 0, 0);
    arms.setRotation(-p.arms, 0, 0);
    key.setRotation(0, p.key, 0);
  };
  let blinkStart = Number.NEGATIVE_INFINITY;
  const glow = (seconds: number) => {
    const { glow: strength, color } = TUNED.robotEyes;
    const k = strength * robotBlink(seconds - blinkStart);
    glowColor.value[0] = color[0] * k;
    glowColor.value[1] = color[1] * k;
    glowColor.value[2] = color[2] * k;
  };
  const blink = (seconds: number) => {
    if (!still && seconds - blinkStart >= robotSeconds()) blinkStart = seconds;
  };
  pose(performance.now() / 1000);
  return { group, moving: [rig, inner, arms, key], meshes: [torso, arms, key], eyes, pose, glow, blink };
}
