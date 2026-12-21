import { CatmullRomCurve3, Shape, cylinderGeometry, mergeGeometries, shapeGeometry, sphereGeometry, torusGeometry, tubeGeometry, type Geometry } from '../../../../lib/geometry';
import { Matrix4, Vector3, quatFromUnitVectors } from '../../../../lib/math';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { prefersReducedMotion } from '../../canvasArt';
import { FAN_SPIN, fanSpeedStep } from '../fanSpin';
import { mergeByMaterial } from './chair';
import { DESK, finishMaterial } from './studentDesk';

export { fanSpeedStep };

/**
 * 책상 밑 바닥에 둔 낮은 바닥형 선풍기 (2026-12-13 사용자 요청: 책상 아래 왼쪽에 작은 선풍기. 처음엔 키 큰 스탠드형이었는데
 * 머리가 상판에 가려 날개가 안 보여, 사용자가 보낸 사진처럼 둥근 머리가 낮은 U자 받침에 바로 얹힌 모양으로 바꿨다).
 * 짙은 회색 쇠 받침(바닥에 닿는 둥근 사각 고리)과 그 양옆에서 올라와 철망 테 양옆을 잡는 팔, 크롬 철망, 은색 날개 셋. 리소스 없음, 상표 없음.
 * 머리는 위로 살짝 젖혀(카메라가 위에서 내려다본다) 날개가 보이게 했고, 날개만 돈다. 동작 줄이기 설정이면 멈춘 자세로 둔다.
 * 누르면 켜고 끈다 (2026-12-14 사용자 요청, docs/content/home/fan.md "켜고 끄기"): 켜면 날개가 천천히 빨라지고, 끄면 더 천천히 멎는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 받침 가운데 바닥, x 오른쪽, z 위, 바람은 −y로 분다 (돌림 0이면 방 쪽, 책상 앞을 본다).
 */
export const FAN = {
  /** 바닥 고리: 반폭·반깊이(가운데에서 바깥 관 중심까지), 고리 가운데 y(뒤로 조금 밀었다), 모서리 반지름, 관 반지름 */
  base: { halfWidth: 1.8, halfDepth: 1.2, y: 0.15, corner: 0.5, tube: 0.13 },
  /** 머리: 팔이 잡는 축 높이(약 17cm), 위로 젖힌 각(rad), 모터 반지름·뒤 끝 y, 철망 테 양옆 축 단추까지 */
  head: { z: 1.9, tilt: 0.3, motor: 0.62, motorBack: 1.15, pivot: 0.3 },
  /** 철망: 테 반지름 (약 29cm 지름), 앞으로 부푼 깊이, 뒤로 부푼 깊이, 앞·뒤 바큇살 수 */
  guard: { radius: 1.6, front: 0.55, back: 0.5, spokes: 32, backSpokes: 24 },
  /** 날개: 수, 뿌리·끝 반지름, 너비, 비튼 각(rad), 날개 면 y */
  blades: { count: 3, root: 0.3, tip: 1.42, width: 1.2, pitch: 0.28, y: 0.04 },
  /** 날개 초당 바퀴 수와 켜고 끌 때 빠르기가 바뀌는 시간 상수는 `../fanSpin.ts` (바람 소리도 같은 값을 쓴다) */
  spin: FAN_SPIN.turns,
  /** sRGB: 받침·팔·모터(짙은 회색 도장 쇠), 철망(크롬), 날개(알루미늄) */
  frame: 0x3b3e43,
  chrome: 0xd2d4d6,
  blade: 0xc4c9ce,
} as const;

const reduceMotion = prefersReducedMotion;

/** 앞 철망의 y (도는 축에서 반지름 r): 가운데가 가장 앞(−y)으로 나오고 테 가까이까지 깊이를 지킨다 */
export function guardFront(r: number): number {
  const { radius, front } = FAN.guard;
  return -front * (1 - (r / radius) ** 4);
}

/** 뒤 철망의 y: 모터 앞 끝(반지름 `head.motor`)에서 테까지 뒤로 부푼다. 모터 안쪽은 모터 앞면 */
export function guardBack(r: number): number {
  const { radius, back } = FAN.guard;
  const m = FAN.head.motor;
  if (r <= m) return back;
  return back * (1 - ((r - m) / (radius - m)) ** 4);
}

/** 선풍기 scene 노드: 몸(재질마다 합친 메시)과 도는 날개(`rotor`), 날개 돌림 상태 */
export interface FanNodes {
  readonly group: Node;
  readonly rotor: Mesh;
  readonly motion: FanMotion;
}

/** 날개 돌림: 켜고 끄기와 지난 시간만큼 각을 더하기 */
export interface FanMotion {
  /** 켜져 있는지 (처음엔 켜져 있다) */
  readonly on: boolean;
  /** 켜고 끈다. 바뀐 뒤 켜져 있는지를 돌려준다 */
  toggle(): boolean;
  /** 지난 시간만큼 빠르기를 목표로 옮기고 각을 더해 날개 노드에 적는다 (`now`는 밀리초) */
  pose(now: number): void;
}

/**
 * 지난 시간만큼 빠르기를 목표로 옮기고 각을 더한다 (머그 김처럼 장면 갱신 고리 없이 스스로 돈다).
 * 한 프레임에 여러 번(그림자·웹캠·장면) 불려도 지난 시간만큼만 더하니 거의 같은 자세다. 탭을 숨겼다 돌아오면 한 번에 0.1초까지만 간다.
 * 끄고 멎으면 각이 그대로라 그림자 깊이 그림이 날개를 정적 그림에 다시 넣는다 (`shadowCasters.ts`).
 */
function fanMotion(rotor: Mesh): FanMotion {
  const still = reduceMotion();
  let on = true;
  let speed = still ? 0 : FAN.spin;
  let turns = 0.07 * FAN.spin;
  let last = performance.now();
  const pose = (now: number) => {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1);
    last = now;
    if (!still && (speed > 0 || on)) {
      const next = fanSpeedStep(speed, on, dt);
      turns = (turns + ((speed + next) / 2) * dt) % 1;
      speed = next;
    }
    rotor.setRotation(0, -turns * Math.PI * 2, 0);
  };
  pose(performance.now());
  return {
    get on() {
      return on;
    },
    toggle() {
      on = !on;
      return on;
    },
    pose,
  };
}

/** 작은 바닥 선풍기 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskObjects.ts`). */
export function fanNodes(): FanNodes {
  const { head, guard } = FAN;
  // 책상 밑 그늘에 있어 의자·책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const frame = finishMaterial({ color: FAN.frame, roughness: 0.45, surface: SURFACE_KINDS.metal, ...lit });
  const chrome = finishMaterial({ color: FAN.chrome, roughness: 0.25, metallic: 1, surface: SURFACE_KINDS.metal, ...lit });
  const blade = finishMaterial({ color: FAN.blade, roughness: 0.32, metallic: 1, surface: SURFACE_KINDS.metal, doubleSided: true, ...lit });

  const group = new Node('fan');

  // ---- 움직이지 않는 몸 (받침, 팔, 젖힌 머리): 재질마다 하나로 합친다 ----
  const body = new Node();
  body.add(new Mesh(baseGeometry(), frame));
  const tilt = new Node().setPosition(0, 0, head.z).setRotation(-head.tilt, 0, 0);
  body.add(tilt);
  // 모터: 뒤 철망 가운데에서 뒤로 원통과 둥근 뒤 뚜껑
  const motor = new Mesh(cylinderGeometry({ radiusTop: head.motor * 0.94, radiusBottom: head.motor, height: head.motorBack - guard.back, radialSegments: 32 }), frame);
  motor.setPosition(0, (head.motorBack + guard.back) / 2, 0);
  tilt.add(motor);
  const cap = new Mesh(
    sphereGeometry({ radius: head.motor * 0.94, widthSegments: 28, heightSegments: 12, phiStart: 0, phiLength: Math.PI * 2, thetaStart: 0, thetaLength: Math.PI / 2 }),
    frame,
  );
  cap.setScale(1, 0.5, 1).setPosition(0, head.motorBack, 0);
  tilt.add(cap);
  // 앞 철망 가운데 동그란 판 (상표 없음)
  const badge = new Mesh(cylinderGeometry({ radiusTop: 0.4, radiusBottom: 0.4, height: 0.06, radialSegments: 28 }), frame);
  badge.setPosition(0, guardFront(0) - 0.03, 0);
  tilt.add(badge);
  // 테 양옆 축: 테에서 팔 끝까지 짧은 쇠 막대와 조임 단추
  for (const side of [-1, 1]) {
    const stub = new Mesh(cylinderGeometry({ radiusTop: 0.07, radiusBottom: 0.07, height: head.pivot, radialSegments: 12 }), frame);
    stub.setRotation(0, 0, Math.PI / 2).setPosition(side * (guard.radius + head.pivot / 2), 0, 0);
    tilt.add(stub);
    const knob = new Mesh(cylinderGeometry({ radiusTop: 0.2, radiusBottom: 0.2, height: 0.16, radialSegments: 20 }), frame);
    knob.setRotation(0, 0, Math.PI / 2).setPosition(side * (guard.radius + head.pivot + 0.08), 0, 0);
    tilt.add(knob);
  }
  tilt.add(new Mesh(guardGeometry(), chrome));
  group.add(mergeByMaterial(body));

  // ---- 날개 (돈다): 머리와 같이 젖힌 틀에서 도는 축(y)으로 ----
  const rotorTilt = new Node().setPosition(0, 0, head.z).setRotation(-head.tilt, 0, 0);
  const rotor = new Mesh(rotorGeometry(), blade);
  rotor.setPosition(0, FAN.blades.y, 0);
  rotor.castShadow = true;
  rotorTilt.add(rotor);
  group.add(rotorTilt);

  // 날개 돌림은 `FanMotion.pose`가 노드에 적는다 (three 길은 그리기 직전에 부른다, `graphics/deskFan.ts`)
  const motion = fanMotion(rotor);
  return { group, rotor, motion };
}

/** 바닥에 닿는 둥근 사각 고리, 네 귀의 고무발, 고리 양옆에서 올라와 머리 축을 잡는 팔 (그룹 좌표) */
export function baseGeometry(): Geometry {
  const { halfWidth: hw, halfDepth: hd, y: cy, corner: cr, tube } = FAN.base;
  const { head, guard } = FAN;
  const z0 = tube + 0.05;
  const parts: Geometry[] = [];
  // 고리: 네 모서리 호와 곧은 변 가운데 점을 이은 닫힌 곡선
  const loop: Vector3[] = [];
  const corners: [number, number, number][] = [
    [hw - cr, hd - cr, 0],
    [-(hw - cr), hd - cr, Math.PI / 2],
    [-(hw - cr), -(hd - cr), Math.PI],
    [hw - cr, -(hd - cr), (Math.PI * 3) / 2],
  ];
  corners.forEach(([x, y, start], i) => {
    for (let k = 0; k <= 6; k++) {
      const a = start + (k / 6) * (Math.PI / 2);
      loop.push(new Vector3(x + cr * Math.cos(a), cy + y + cr * Math.sin(a), z0));
    }
    // 다음 모서리까지 곧은 변 가운데
    const [nx, ny, nStart] = corners[(i + 1) % 4];
    const from = new Vector3(x + cr * Math.cos(start + Math.PI / 2), cy + y + cr * Math.sin(start + Math.PI / 2), z0);
    const to = new Vector3(nx + cr * Math.cos(nStart), cy + ny + cr * Math.sin(nStart), z0);
    loop.push(from.clone().lerp(to, 1 / 3), from.clone().lerp(to, 2 / 3));
  });
  parts.push(tubeGeometry(new CatmullRomCurve3(loop, true, 'centripetal'), { tubularSegments: 120, radius: tube, radialSegments: 10, closed: true }));
  // 고무발
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const foot = cylinderGeometry({ radiusTop: 0.17, radiusBottom: 0.19, height: 0.06, radialSegments: 16 });
      foot.rotateX(Math.PI / 2);
      foot.translate(sx * (hw - cr * 0.4), cy + sy * (hd - cr * 0.4), 0.03);
      parts.push(foot);
    }
  }
  // 팔: 고리 옆 변 뒤쪽에서 위로 굽어 올라 머리 축 단추 바깥에 닿는다
  const reach = guard.radius + head.pivot + 0.16;
  for (const side of [-1, 1]) {
    const arm = new CatmullRomCurve3([
      new Vector3(side * hw, cy + 0.35, z0),
      new Vector3(side * (hw + 0.03), cy + 0.42, z0 + 0.45),
      new Vector3(side * hw, cy + 0.28, 1.05),
      new Vector3(side * reach, 0.08, head.z - 0.35),
      new Vector3(side * reach, 0, head.z),
    ]);
    parts.push(tubeGeometry(arm, { tubularSegments: 28, radius: tube * 0.85, radialSegments: 10, closed: false }));
  }
  return mergeGeometries(parts.map(withoutIndexUv));
}

/** 날개 셋과 가운데 덮개를 한 지오메트리로 (날개 면 원점, 도는 축 y) */
export function rotorGeometry(): Geometry {
  const { count, root, tip, width, pitch } = FAN.blades;
  const parts: Geometry[] = [];
  for (let i = 0; i < count; i++) {
    // 날개 꼴 (u 바깥쪽, v 도는 방향): 뿌리는 좁고 끝은 둥글게 넓다
    const half = width / 2;
    const shape = new Shape();
    shape.moveTo(root, -0.18);
    shape.bezierCurveTo(root + 0.35, -half * 0.9, tip - 0.45, -half * 1.05, tip - 0.08, -half * 0.55);
    shape.bezierCurveTo(tip + 0.04, -half * 0.25, tip + 0.02, half * 0.35, tip - 0.2, half * 0.65);
    shape.bezierCurveTo(tip - 0.6, half * 0.95, root + 0.3, half * 0.6, root, 0.18);
    shape.lineTo(root, -0.18);
    const geometry = shapeGeometry(shape, { curveSegments: 10 });
    // 판(xy)을 도는 축(y)에 맞게 눕히고(v → z), 바깥쪽(x) 축으로 비튼 뒤 제자리로 돌린다
    geometry.rotateX(Math.PI / 2);
    geometry.rotateX(pitch);
    geometry.rotateY((i * Math.PI * 2) / count);
    parts.push(geometry);
  }
  const hub = cylinderGeometry({ radiusTop: 0.32, radiusBottom: 0.32, height: 0.3, radialSegments: 24 });
  parts.push(hub);
  const dome = sphereGeometry({ radius: 0.32, widthSegments: 24, heightSegments: 8, phiStart: 0, phiLength: Math.PI * 2, thetaStart: 0, thetaLength: Math.PI / 2 });
  dome.scale(1, 0.55, 1);
  dome.rotateX(Math.PI);
  dome.translate(0, -0.15, 0);
  parts.push(dome);
  return mergeGeometries(parts.map(withoutIndexUv));
}

/** 철망: 둥근 테, 앞으로 부푼 동심 고리와 촘촘한 바큇살, 뒤로 모터까지 이어지는 고리와 바큇살 (도는 축 y, 테는 y = 0) */
export function guardGeometry(): Geometry {
  const { radius, spokes, backSpokes } = FAN.guard;
  const m = FAN.head.motor;
  const parts: Geometry[] = [];
  const ring = (r: number, y: number, thick: number) => {
    const torus = torusGeometry({ radius: r, tube: thick, radialSegments: 6, tubularSegments: 72 });
    torus.rotateX(Math.PI / 2);
    torus.translate(0, y, 0);
    parts.push(torus);
  };
  ring(radius, 0, 0.07);
  for (const r of [0.5, 0.85, 1.15, 1.42]) ring(r, guardFront(r), 0.024);
  for (const r of [1.0, 1.35]) ring(r, guardBack(r), 0.024);
  const spokesAlong = (n: number, radii: readonly number[], y: (r: number) => number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const path = radii.map((r) => new Vector3(Math.cos(a) * r, y(r), Math.sin(a) * r));
      for (let k = 0; k < path.length - 1; k++) parts.push(wireBetween(path[k], path[k + 1], 0.02));
    }
  };
  spokesAlong(spokes, [0.4, 0.7, 0.95, 1.2, 1.42, radius], guardFront);
  spokesAlong(backSpokes, [m, 0.9, 1.2, 1.45, radius], guardBack);
  return mergeGeometries(parts.map(withoutIndexUv));
}

/** 바닥에서 본 선풍기 윤곽 점 (그룹 좌표 x, y): 바닥 고리 바깥 귀와 젖힌 머리의 가장 먼 점. 자리 검사(`handheld.test.ts`)에 쓴다 */
export function fanOutline(): { base: [number, number][]; head: [number, number][] } {
  const { halfWidth: hw, halfDepth: hd, y: cy, tube } = FAN.base;
  const { head, guard } = FAN;
  const base: [number, number][] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) base.push([sx * (hw + tube), cy + sy * (hd + tube)]);
  // 머리 틀 점 (x, y, z)을 젖힌 뒤 바닥에 내린다
  const c = Math.cos(-head.tilt);
  const s = Math.sin(-head.tilt);
  const flat = ([x, y, z]: [number, number, number]): [number, number] => [x, y * c - z * s];
  const capBack = head.motorBack + head.motor * 0.94 * 0.5;
  const arm = guard.radius + head.pivot + 0.16 + tube;
  const headPoints: [number, number, number][] = [
    [-arm, 0, 0],
    [arm, 0, 0],
    [0, capBack, 0],
    [0, head.motorBack, head.motor],
    [0, head.motorBack, -head.motor],
    [0, 0, guard.radius + 0.07],
    [0, 0, -(guard.radius + 0.07)],
    [0, guardFront(0) - 0.06, 0],
  ];
  return { base, head: headPoints.map(flat) };
}

/** 두 점을 잇는 가는 철사 (육각 원통) */
function wireBetween(a: Vector3, b: Vector3, radius: number): Geometry {
  const geometry = cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height: a.distanceTo(b) + radius, radialSegments: 6, heightSegments: 1, openEnded: true });
  const direction = new Vector3().subVectors(b, a).normalize();
  geometry.applyMatrix4(new Matrix4().makeRotationFromQuaternion(quatFromUnitVectors([0, 1, 0], direction.toTuple())));
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.translate(mid.x, mid.y, mid.z);
  return geometry;
}

/** 합치기 전에 속성 꼴을 맞춘다 (색인 없이 위치·노멀·uv) */
function withoutIndexUv(geometry: Geometry): Geometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of [...plain.attributes.keys()]) if (name !== 'position' && name !== 'normal' && name !== 'uv') plain.deleteAttribute(name);
  return plain;
}
