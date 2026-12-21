import { type BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PbrMaterial } from './pbr';
import { ROOM_BOOST } from './materials';
import { wear } from './wear';
import { paletteAtlas, paletteMaterial } from './paletteAtlas';
import { prefersReducedMotion } from '../../canvasArt';

/**
 * 왼쪽 모니터 위 공 모양 웹캠 (2026-12-13 사용자 결정: 왼쪽 모니터 위에 올릴 기계 장치 후보 다섯 가지 중 "공 모양 웹캠").
 * 90년대 말 PC 웹캠처럼 아이보리 플라스틱 공(지름 약 6cm)이 둥근 받침 위 짧은 목에 얹혀 조금 아래를 보고, 앞면 짙은 판 가운데에
 * 은색 테를 두른 검은 렌즈가 있다. 렌즈 오른쪽 위 빨간 표시등이 가끔 두 번 깜빡인다. 줄은 받침 뒤에서 모니터 윗면을 따라 뒤로 간다.
 * 리소스 없음, 상표·글자 없음.
 *
 * 몸통은 화분(`deskPlant.ts`)과 같은 꾀로 팔레트 그림 한 장(`PALETTE`)을 색·거칠기·금속성 그림으로 쓰는 메시 하나이고,
 * 표시등만 따로 빛나는 작은 공이다 (스피커 표시등과 같은 `MeshBasicMaterial`).
 *
 * 단위: 미터로 만들고 그룹이 월드로 줄인다 (월드 1 = 9cm). 그룹 원점은 받침 바닥 가운데, x 오른쪽, y 뒤, z 위. 렌즈는 −y(앞)를 본다.
 */
export const WEBCAM = {
  /** 미터 → 월드 */
  scale: 1 / 0.09,
  /** 받침: 바닥 반지름, 윗면 반지름, 높이 */
  base: { bottom: 0.03, top: 0.026, height: 0.008 },
  /** 목: 반지름, 높이 (받침 윗면 → 공 아래) */
  neck: { radius: 0.007, height: 0.014 },
  /** 공 반지름 */
  ball: 0.03,
  /** 공이 아래로 숙인 각 (라디안) */
  nod: 0.12,
  /** 앞면 짙은 판: 반지름 (공 겉면 위 원의 반지름), 공 겉면에서 띄운 두께 */
  face: { radius: 0.019, lift: 0.0012 },
  /** 렌즈: 은색 테 바깥 반지름, 테가 공 겉면에서 솟은 길이, 유리 반지름, 유리 가장자리가 테 앞면에서 들어간 깊이 */
  lens: { ring: 0.0115, ringOut: 0.003, glass: 0.0085, recess: 0.0025 },
  /** 표시등: 렌즈 가운데에서 오른쪽·위 거리, 반지름 */
  led: { x: 0.0125, z: 0.0105, radius: 0.0016 },
  /** 줄: 반지름, 받침 가운데에서 모니터 윗면을 따라 뒤로 눕는 길이, 그 뒤 몸통 너머로 처지는 깊이 */
  cable: { radius: 0.0018, length: 0.22, drop: 0.06 },
  /** 표시등 깜빡임: 주기(초), 한 번 꺼지는 길이(초), 두 깜빡임 사이(초). 꺼진 색은 켜진 색에 `dim`을 곱한다 */
  blink: { period: 5.5, off: 0.14, gap: 0.32, dim: 0.18 },
  /** 표시등 색 (sRGB) */
  ledColor: 0xff3a2a,
  /** 방 빛(환경 맵)을 더 받는 배율 (화분과 같은 꾀) */
  roomBoost: ROOM_BOOST.webcam,
} as const;

/** 팔레트 칸: sRGB 색, 거칠기, 금속성. 3 × 3 칸, 왼쪽 위부터 채운다 */
const PALETTE = {
  shell: { color: 0xe4dccb, roughness: 0.42, metal: 0 },
  base: { color: 0xc9c1af, roughness: 0.5, metal: 0 },
  face: { color: 0x2c2b2f, roughness: 0.35, metal: 0 },
  ring: { color: 0xc4c6c8, roughness: 0.28, metal: 1 },
  glass: { color: 0x07090d, roughness: 0.04, metal: 0 },
  cable: { color: 0x3b3936, roughness: 0.6, metal: 0 },
  rubber: { color: 0x2a2826, roughness: 0.9, metal: 0 },
} as const;

export type WebcamSwatch = keyof typeof PALETTE;
const ATLAS = paletteAtlas(PALETTE, 3);

/** 팔레트 칸 가운데의 uv (그림은 위 줄이 v 1 쪽이다: `CanvasTexture.flipY`) */
export function webcamSwatchUv(swatch: WebcamSwatch): [number, number] {
  return ATLAS.uv(swatch);
}

function paint<G extends BufferGeometry>(geometry: G, swatch: WebcamSwatch): G {
  const [u, v] = webcamSwatchUv(swatch);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return geometry;
}

/** 공 가운데 높이 (받침 바닥에서) */
export const ballCenterZ = (): number => WEBCAM.base.height + WEBCAM.neck.height + WEBCAM.ball * 0.9;

/** 맨 위 높이 (공 꼭대기) */
export const webcamHeight = (): number => ballCenterZ() + WEBCAM.ball;

/** 공 좌표 (가운데 원점, −y 앞)의 점을 숙인 뒤 그룹 좌표로 */
function fromBall(p: Vector3): Vector3 {
  return p.applyAxisAngle(new Vector3(1, 0, 0), WEBCAM.nod).add(new Vector3(0, 0, ballCenterZ()));
}

/** 웹캠 몸통 (받침, 목, 공, 앞면, 렌즈, 줄). 원점은 받침 바닥 가운데. 표시등은 따로 (`ledPosition`) */
export function webcamGeometry(): BufferGeometry {
  const { base, neck, ball, face, lens, cable } = WEBCAM;
  const parts: BufferGeometry[] = [];

  // 받침: 고무 밑판 위 둥근 판 (옆 윤곽을 돌린다)
  const profile = [
    new Vector2(0, 0),
    new Vector2(base.bottom - 0.002, 0),
    new Vector2(base.bottom, 0.0015),
    new Vector2(base.bottom, base.height * 0.45),
    new Vector2(base.top + 0.002, base.height),
    new Vector2(0, base.height),
  ];
  const stand = new LatheGeometry(profile, 28);
  stand.rotateX(Math.PI / 2);
  parts.push(paint(stand.toNonIndexed(), 'base'));
  stand.dispose();
  const foot = new CylinderGeometry(base.bottom - 0.002, base.bottom - 0.002, 0.0012, 28, 1, true);
  foot.rotateX(Math.PI / 2);
  foot.translate(0, 0, 0.0006);
  parts.push(paint(foot.toNonIndexed(), 'rubber'));
  foot.dispose();

  // 목: 받침 윗면에서 공 아래까지
  const neckGeometry = new CylinderGeometry(neck.radius, neck.radius * 1.2, neck.height + ball * 0.2, 12);
  neckGeometry.rotateX(Math.PI / 2);
  neckGeometry.translate(0, 0, base.height + (neck.height + ball * 0.2) / 2);
  parts.push(paint(neckGeometry.toNonIndexed(), 'base'));
  neckGeometry.dispose();

  // 공과 앞면 (공 좌표에서 만들어 숙인다)
  const ballParts: BufferGeometry[] = [];
  const sphere = new SphereGeometry(ball, 28, 18);
  ballParts.push(paint(sphere.toNonIndexed(), 'shell'));
  sphere.dispose();
  // 앞면 판: 공 겉면을 조금 띄워 덮는 둥근 조각 (위 극 둘레 조각을 앞(−y)으로 뒤집는다)
  const faceCap = new SphereGeometry(ball + face.lift, 28, 6, 0, Math.PI * 2, 0, Math.asin(face.radius / ball));
  faceCap.rotateX(Math.PI);
  ballParts.push(paint(faceCap.toNonIndexed(), 'face'));
  faceCap.dispose();
  // 렌즈 테: 공 속에서 나와 앞으로 `ringOut`만큼 솟은 은색 통과 그 앞 고리
  const front = ball + lens.ringOut;
  const tubeLength = lens.ringOut + 0.004;
  const ringTube = new CylinderGeometry(lens.ring, lens.ring, tubeLength, 24, 1, true);
  ringTube.translate(0, -(front - tubeLength / 2), 0);
  ballParts.push(paint(ringTube.toNonIndexed(), 'ring'));
  ringTube.dispose();
  const ringFront = new RingGeometry(lens.glass, lens.ring, 24);
  ringFront.rotateX(Math.PI / 2); // +z → −y
  ringFront.translate(0, -front, 0);
  ballParts.push(paint(ringFront.toNonIndexed(), 'ring'));
  ringFront.dispose();
  // 유리: 테 안쪽으로 들어가 앉은 볼록한 조각. 꼭대기가 테 앞면과 거의 같다
  const capAngle = 0.5;
  const glassRadius = lens.glass / Math.sin(capAngle);
  const glass = new SphereGeometry(glassRadius, 20, 6, 0, Math.PI * 2, 0, capAngle);
  glass.rotateX(Math.PI); // 위(+y 극) → 앞(−y)
  glass.translate(0, -(front - lens.recess) + glassRadius * Math.cos(capAngle), 0);
  ballParts.push(paint(glass.toNonIndexed(), 'glass'));
  glass.dispose();
  const ballMerged = mergeGeometries(ballParts);
  for (const p of ballParts) p.dispose();
  ballMerged.rotateX(WEBCAM.nod); // 앞(−y)이 아래로 숙는다
  ballMerged.translate(0, 0, ballCenterZ());
  parts.push(ballMerged);

  // 줄: 받침 뒤에서 나와 모니터 윗면에 눕고 뒤로 가서, 몸통 뒤 끝을 넘어 아래로 처진다
  const r = cable.radius;
  const lie = r * 1.3;
  const path = new CatmullRomCurve3([
    new Vector3(0, base.bottom - 0.004, base.height * 0.5),
    new Vector3(0.004, base.bottom + 0.012, lie),
    new Vector3(0.014, base.bottom + 0.07, lie),
    new Vector3(0.006, base.bottom + 0.14, lie),
    new Vector3(-0.006, cable.length, lie),
    new Vector3(-0.008, cable.length + 0.03, -0.008),
    new Vector3(-0.009, cable.length + 0.036, -cable.drop),
  ]);
  const tube = new TubeGeometry(path, 32, r, 6, false);
  parts.push(paint(tube.toNonIndexed(), 'cable'));
  tube.dispose();

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** 표시등 자리 (그룹 좌표): 렌즈 오른쪽 위, 앞면 판 위 */
export function ledPosition(): Vector3 {
  const { ball, led, face } = WEBCAM;
  const r = ball + face.lift + led.radius * 0.4;
  const direction = new Vector3(led.x, -Math.sqrt(ball * ball - led.x * led.x - led.z * led.z), led.z).normalize();
  return fromBall(direction.multiplyScalar(r));
}

/**
 * 표시등 밝기 (0~1, 1이 켜짐): 늘 켜 있다가 주기마다 한 번 두 번 짧게 꺼진다. 시각 `t`(초)만으로 정해진다.
 */
export function ledLevel(t: number): number {
  const { period, off, gap, dim } = WEBCAM.blink;
  const phase = ((t % period) + period) % period;
  const dark = phase < off || (phase >= gap && phase < gap + off);
  return dark ? dim : 1;
}

// ---- 재질 ----

function webcamMaterial(): PbrMaterial {
  return paletteMaterial(ATLAS.maps(), wear('plasticGlossy'), WEBCAM.roomBoost);
}

const reduceMotion = prefersReducedMotion;

export interface DeskWebcam {
  readonly group: Group;
}

/** 공 모양 웹캠 하나. 자리는 부르는 쪽이 정한다 (책상 판 위, 왼쪽 모니터 몸통 윗면 높이로 들어 올린다. `deskObjects.ts`) */
export function createDeskWebcam(): DeskWebcam {
  const group = new Group();
  group.name = 'webcam';
  const body = new Group();
  body.scale.setScalar(WEBCAM.scale);
  group.add(body);

  const mesh = new Mesh(webcamGeometry(), webcamMaterial());
  mesh.castShadow = true;
  body.add(mesh);

  const on = new Color(WEBCAM.ledColor);
  const ledMaterial = new MeshBasicMaterial({ color: on.clone(), toneMapped: false });
  const led = new Mesh(new SphereGeometry(WEBCAM.led.radius, 10, 6), ledMaterial);
  led.position.copy(ledPosition());
  body.add(led);

  // 그리기 직전에 시각으로 밝기를 정한다 (선풍기 날개처럼 장면 갱신 고리 없이). 움직임을 줄이면 늘 켜 둔다.
  const still = reduceMotion();
  led.onBeforeRender = () => {
    ledMaterial.color.copy(on).multiplyScalar(still ? 1 : ledLevel(performance.now() / 1000));
  };

  return { group };
}
