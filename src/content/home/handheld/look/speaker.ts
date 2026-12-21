import { cylinderGeometry, roundedBoxGeometry, sphereGeometry } from '../../../../lib/geometry';
import { linearHex } from '../../../../lib/math';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { stepSpring } from '../cameraShake';
import { caseSceneMaterial as material } from './caseMaterial';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';
import { MONITOR } from './monitor';

/**
 * 모니터 곁에 세운 컴퓨터 스피커 (2026-12-11 사용자 요청). 90년대 멀티미디어 스피커 꼴로, CRT 모니터와 같은 회백색 플라스틱 상자 앞면
 * 위쪽에 짙은 타공 그릴(뒤에 비치는 울림판 둘레)이 있고, 아래 띠에 음량 손잡이와 초록 전원 표시등이 있다. 배치 파일 `layout.json`의
 * `speakerLeft`(스탠드 달력 뒤)·`speakerRight` 두 개가 같은 종류(`speaker`)이고 편집기 오브젝트 모드에서 옮긴다. 상표·로고는 넣지 않는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 스피커 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤, z는 위다 (앞면이 −y).
 */
export const SPEAKER = {
  /** 몸체 크기: 너비 10cm, 깊이 12cm, 높이 20cm */
  width: 1.1,
  depth: 1.35,
  height: 2.2,
  /** 몸체 모서리 반지름 */
  radius: 0.07,
  /** 그릴: 앞면 위쪽에서 차지하는 높이 몫, 가장자리 여백 */
  grille: { height: 0.68, margin: 0.09 },
  /** sRGB 색: 그릴, 음량 손잡이, 아래 받침 고무 */
  colors: { grille: 0x1c1b1e, knob: 0x2a2826, foot: 0x141313 },
  /** 전원 표시등 색 (sRGB) */
  led: 0x5dff6a,
  /** 그릴 구멍 결의 세기 (공용 PBR `mapBump`) */
  grilleBump: 0.6,
  /** 음악을 켰을 때 음량 손잡이가 도는 각(라디안, 앞에서 보아 시계 방향)과 돌아가는 스프링 */
  knobTurn: { on: 1.3, frequency: 1.6, damping: 0.8 },
} as const;

/**
 * 그릴 그림: 흰 바탕에 엇갈린 줄의 둥근 구멍(어둡게)을 촘촘히 뚫고, 가운데 울림판 둘레가 구멍 너머로 옅게 비친다.
 * 바탕색에 곱하고 밝기 차로 결(`mapBump`)도 만든다.
 */
function drawGrille(width: number, height: number): HTMLCanvasElement {
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  const pitch = width / 22;
  const hole = pitch * 0.3;
  ctx.fillStyle = '#3a3a3a';
  for (let row = 0, y = pitch / 2; y < height; row++, y += pitch * 0.87) {
    for (let x = pitch / 2 + (row % 2) * (pitch / 2); x < width; x += pitch) {
      ctx.beginPath();
      ctx.arc(x, y, hole, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 울림판 둘레: 구멍 너머로 고리 두 개가 옅게 비친다 (위에 큰 우퍼, 아래 작은 트위터).
  ctx.globalCompositeOperation = 'multiply';
  const ring = (cx: number, cy: number, r: number) => {
    const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.75, 'rgba(150,150,150,1)');
    g.addColorStop(0.9, 'rgba(110,110,110,1)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ring(width / 2, height * 0.6, width * 0.38);
  ring(width / 2, height * 0.16, width * 0.13);
  return canvas;
}

/** 스피커 scene 노드: 몸체·그릴·손잡이(`pickables`), 도는 손잡이 축(`knobPivot`)과 켜고 끄기·움직이기 */
export interface SpeakerNodes {
  readonly group: Node;
  /** 누르면 음악을 켜고 끄는 메시 (몸체·그릴·손잡이) */
  readonly pickables: readonly Mesh[];
  readonly knobPivot: Node;
  /** 음악이 켜졌는지: 음량 손잡이가 그쪽으로 돈다 */
  setOn(on: boolean): void;
  /** 손잡이를 `dt`초 돌린다. 아직 도는 중이면 `true` */
  update(dt: number): boolean;
}

/** 컴퓨터 스피커 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (`placeOnDesk`). */
export function speakerNodes(): SpeakerNodes {
  const { width, depth, height, radius, grille, colors } = SPEAKER;
  const group = new Node('speaker');

  // 몸체: 모니터 케이스와 같은 회백색 플라스틱
  const caseMaterial = material({ color: MONITOR.caseColor, emissive: MONITOR.caseFill, surface: SURFACE_KINDS.plastic, roughness: MONITOR.roughness });
  const foot = 0.03;
  const body = new Mesh(roundedBoxGeometry({ width, height: depth, depth: height - foot, segments: 4, radius }), caseMaterial).setPosition(
    0,
    depth / 2,
    foot + (height - foot) / 2,
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 바닥 고무 받침: 몸체가 책상에서 조금 떠 있다
  const feet = new Mesh(
    roundedBoxGeometry({ width: width * 0.86, height: depth * 0.86, depth: foot + 0.01, segments: 2, radius: 0.008 }),
    material({ srgb: colors.foot, surface: -1, roughness: 0.9, wear: 'rubber' }),
  ).setPosition(0, depth / 2, (foot + 0.01) / 2);
  group.add(feet);

  // 그릴: 앞면 위쪽에 조금 튀어나온 짙은 타공 판
  const grilleWidth = width - grille.margin * 2;
  const grilleHeight = (height - foot) * grille.height;
  const texture = canvasImage(drawGrille(512, Math.round((512 * grilleHeight) / grilleWidth)), { anisotropy: 8 });
  const grilleMesh = new Mesh(
    roundedBoxGeometry({ width: grilleWidth, height: 0.04, depth: grilleHeight, segments: 3, radius: 0.015 }),
    material({ srgb: colors.grille, surface: -1, roughness: 0.8, map: texture, bump: SPEAKER.grilleBump, wear: 'fabric' }),
  );
  const grilleTop = height - grille.margin;
  grilleMesh.setPosition(0, -0.005, grilleTop - grilleHeight / 2);
  group.add(grilleMesh);

  // 아래 띠: 음량 손잡이(오른쪽)와 초록 전원 표시등(왼쪽). 손잡이는 눈금째 돌 수 있게 가운데를 축으로 묶는다.
  const bandZ = foot + (grilleTop - grilleHeight - foot) / 2;
  const knobPivot = new Node().setPosition(width * 0.22, -0.03, bandZ);
  group.add(knobPivot);
  const knob = new Mesh(
    cylinderGeometry({ radiusTop: 0.11, radiusBottom: 0.12, height: 0.07, radialSegments: 24 }),
    material({ srgb: colors.knob, surface: SURFACE_KINDS.plastic, roughness: 0.55 }),
  );
  knob.castShadow = true;
  knobPivot.add(knob);
  const knobMark = new Mesh(
    roundedBoxGeometry({ width: 0.018, height: 0.01, depth: 0.08, segments: 1, radius: 0.004 }),
    homeUnlitMaterial({ color: linearHex(0xd8d2c4), label: 'speaker-knob-mark' }),
  )
    .setPosition(-0.03, -0.037, 0.04)
    .setRotation(0, 0.6, 0);
  knobPivot.add(knobMark);
  const led = new Mesh(
    sphereGeometry({ radius: 0.025, widthSegments: 12, heightSegments: 8 }),
    homeUnlitMaterial({ color: linearHex(SPEAKER.led), toneMapped: false, label: 'speaker-led' }),
  ).setPosition(-width * 0.25, -0.005, bandZ);
  group.add(led);

  // 음악을 켜면 손잡이가 오른쪽(시계 방향)으로 돌아가고, 끄면 제자리로 돌아온다 (2026-12-13 사용자 결정: 표시등은 늘 켜 둔다).
  let on = false;
  const turn = { x: 0, v: 0 };
  return {
    group,
    pickables: [body, grilleMesh, knob],
    knobPivot,
    setOn(value) {
      on = value;
    },
    update(dt) {
      const goal = on ? SPEAKER.knobTurn.on : 0;
      if (turn.x === goal && turn.v === 0) return false;
      stepSpring(turn, goal, dt, SPEAKER.knobTurn.frequency, SPEAKER.knobTurn.damping);
      if (Math.abs(goal - turn.x) < 1e-3 && Math.abs(turn.v) < 1e-3) {
        turn.x = goal;
        turn.v = 0;
      }
      knobPivot.setRotation(0, turn.x, 0);
      return true;
    },
  };
}
