import { boxGeometry, cylinderGeometry, roundedBoxGeometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { ImageTexture } from '../../../../lib/texture';
import { newCanvas } from '../../canvasArt';
import { stepSpring } from '../cameraShake';
import { caseSceneMaterial } from './caseMaterial';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';

/**
 * 책상 왼쪽 창가, 연필꽂이 앞에 둔 나무 탁상 라디오 (2026-12-13 사용자 요청·결정: 음악을 켜고 끄는 곳, 나무 탁상 라디오).
 * 둥근 모서리의 호두나무 몸통 앞면 왼쪽에 천 그릴, 오른쪽에 가로 주파수 눈금판(빨간 바늘)과 손잡이 둘(음량·선국)이 있다. 상표·로고는 넣지 않는다.
 * 켜면 눈금판 뒤에 주황 불이 서서히 들어오고 바늘이 미끄러져 방송을 맞추며 손잡이가 함께 돈다. 끄면 불이 줄고 바늘이 돌아간다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 몸통 바닥 앞 가장자리 가운데, x는 오른쪽, y는 뒤, z는 위다 (앞면이 −y).
 */
export const RADIO = {
  /** 몸통 크기: 너비 28cm, 깊이 12cm, 높이 16cm (발 포함) */
  width: 3.1,
  depth: 1.35,
  height: 1.8,
  /** 발 높이, 몸통 모서리 반지름 */
  foot: 0.08,
  radius: 0.2,
  /** 천 그릴 (앞면 왼쪽): 가운데 x, 너비, 높이, 가운데 높이 */
  grille: { x: -0.66, width: 1.36, height: 1.2, z: 0.92 },
  /** 눈금판 (앞면 오른쪽 위): 가운데 x, 너비, 높이, 가운데 높이 */
  dial: { x: 0.82, width: 1.18, height: 0.52, z: 1.24 },
  /** 손잡이: 반지름, 두께, 가운데 높이, 두 손잡이 x (음량, 선국) */
  knob: { radius: 0.17, length: 0.14, z: 0.55, x: [0.5, 1.14] },
  /** 바늘이 움직이는 눈금판 안 몫 (꺼짐 → 켠 방송) */
  needle: { off: 0.08, on: 0.63, frequency: 0.9, damping: 0.72 },
  /** 켤 때 손잡이가 도는 각 (라디안, 앞에서 보아 시계 방향): 음량, 선국 */
  knobTurn: { volume: 1.6, tuning: 4.2 },
  /** 눈금판 불이 들어오고 나가는 시간(초, 음악 `FADE_S`와 맞춘다) */
  glowSeconds: 1.2,
  /** 불 켠 눈금판 색 (선형, 더해진다) */
  glow: [0.8, 0.32, 0.06] as const,
  /** sRGB 색: 나무 바탕, 놋쇠 테, 손잡이, 발, 바늘 */
  colors: { wood: 0x5a3320, brass: 0xb08a48, knob: 0x2b1a12, foot: 0x1d130e, needle: 0xd8261a },
  /** 그릴 천·나무 결의 세기 (공용 PBR `mapBump`) */
  grilleBump: 0.12,
  woodBump: 0.02,
  /** 빛줄기 밖 그늘에서 묻히지 않게 더하는 따뜻한 빛 (선형): 나무, 천, 눈금판 */
  fill: { wood: [0.03, 0.017, 0.009] as const, cloth: [0.04, 0.03, 0.02] as const, dial: [0.06, 0.05, 0.035] as const },
} as const;

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = newCanvas(width, height);
  return [canvas, canvas.getContext('2d')];
}

function textureOf(canvas: HTMLCanvasElement, repeat = false): ImageTexture {
  return canvasImage(canvas, { anisotropy: 4, repeat });
}

/** 작은 결정적 난수 (그림이 매번 같게) */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 호두나무 결: 짙은 갈색 바탕에 가로로 흐르는 물결 결과 옹이 둘레 */
function drawWalnut(): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(512, 256);
  if (!ctx) return canvas;
  const rand = random(7);
  ctx.fillStyle = '#9a6038';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    const y0 = rand() * 256;
    const amp = 2 + rand() * 6;
    const freq = 0.01 + rand() * 0.02;
    const phase = rand() * Math.PI * 2;
    const dark = rand() < 0.6;
    ctx.strokeStyle = dark ? `rgba(70, 36, 18, ${0.12 + rand() * 0.25})` : `rgba(190, 128, 78, ${0.1 + rand() * 0.2})`;
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase) * amp * 0.3;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return canvas;
}

/** 그릴 천: 금빛 실이 섞인 베이지 평직 결에 세로 놋쇠 띠 셋 */
function drawCloth(): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(256, 256);
  if (!ctx) return canvas;
  const rand = random(3);
  ctx.fillStyle = '#d2b484';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 2) {
    ctx.fillStyle = `rgba(70, 48, 26, ${0.18 + rand() * 0.14})`;
    ctx.fillRect(0, i, 256, 1);
    ctx.fillStyle = `rgba(60, 40, 22, ${0.12 + rand() * 0.12})`;
    ctx.fillRect(i, 0, 1, 256);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(230, 200, 130, ${0.2 + rand() * 0.2})`;
    ctx.fillRect(0, Math.floor(rand() * 128) * 2, 256, 1);
  }
  return canvas;
}

/** 눈금판: 크림 바탕에 FM·MW 두 줄 눈금과 숫자 */
function drawDial(): HTMLCanvasElement {
  const [canvas, ctx] = canvasOf(512, 224);
  if (!ctx) return canvas;
  ctx.fillStyle = '#efe2bd';
  ctx.fillRect(0, 0, 512, 224);
  const left = 40;
  const right = 472;
  const rows = [
    { label: 'FM', y: 64, marks: ['88', '92', '96', '100', '104', '108'] },
    { label: 'MW', y: 152, marks: ['530', '600', '800', '1000', '1300', '1600'] },
  ];
  ctx.strokeStyle = '#3a2a1c';
  ctx.fillStyle = '#3a2a1c';
  ctx.textAlign = 'center';
  for (const row of rows) {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, row.y);
    ctx.lineTo(right, row.y);
    ctx.stroke();
    const ticks = (row.marks.length - 1) * 4;
    for (let i = 0; i <= ticks; i++) {
      const x = left + ((right - left) * i) / ticks;
      const major = i % 4 === 0;
      ctx.lineWidth = major ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x, row.y);
      ctx.lineTo(x, row.y - (major ? 16 : 8));
      ctx.stroke();
    }
    ctx.font = 'bold 26px Georgia, serif';
    row.marks.forEach((mark, i) => ctx.fillText(mark, left + ((right - left) * i) / (row.marks.length - 1), row.y + 32));
    ctx.font = 'bold 18px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, 6, row.y - 6);
    ctx.textAlign = 'center';
  }
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 218);
  return canvas;
}

/** 라디오 scene 노드: 몸통·그릴·눈금판·손잡이(`pickables`), 바늘·손잡이·눈금판 불(`moving`, `glow`)과 켜고 끄기·움직이기 */
export interface RadioNodes {
  readonly group: Node;
  /** 누르면 음악을 켜고 끄는 메시 (몸통·그릴·눈금판·손잡이) */
  readonly pickables: readonly Mesh[];
  /** 움직이는 노드 (바늘, 손잡이 둘) */
  readonly moving: readonly Node[];
  /** 눈금판 불빛 재질 (색이 켜진 정도를 따른다) */
  readonly glow: Material;
  /** 음악이 켜졌는지: 눈금판 불, 바늘, 손잡이가 그쪽으로 간다 */
  setOn(on: boolean): void;
  /** `dt`초 움직인다. 아직 움직이는 중이면 `true` */
  update(dt: number): boolean;
}

/** 나무 탁상 라디오 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (`placeOnDesk`). */
export function radioNodes(): RadioNodes {
  const { width, depth, height, foot, radius, grille, dial, knob, colors } = RADIO;
  const group = new Node('radio');

  const walnut = textureOf(drawWalnut(), true);
  const wood = caseSceneMaterial({ srgb: 0xffffff, map: walnut, surface: SURFACE_KINDS.wood, roughness: 0.32, bump: RADIO.woodBump, emissive: RADIO.fill.wood });
  const brass = caseSceneMaterial({ srgb: colors.brass, surface: SURFACE_KINDS.metal, roughness: 0.3 });
  const knobMaterial = caseSceneMaterial({ srgb: colors.knob, surface: SURFACE_KINDS.glossyPlastic, roughness: 0.25 });
  const cloth = caseSceneMaterial({
    srgb: 0xffffff,
    map: textureOf(drawCloth()),
    surface: SURFACE_KINDS.fabric,
    roughness: 0.9,
    bump: RADIO.grilleBump,
    emissive: RADIO.fill.cloth,
  });
  const dialTexture = textureOf(drawDial());
  const dialMaterial = caseSceneMaterial({ srgb: 0xffffff, map: dialTexture, surface: SURFACE_KINDS.paper, roughness: 0.5, emissive: RADIO.fill.dial });

  const box = (w: number, d: number, h: number, r: number, material: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(roundedBoxGeometry({ width: w, height: d, depth: h, segments: 3, radius: r }), material).setPosition(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // 몸통: 둥근 나무 상자. 앞면은 y = 0
  const bodyHeight = height - foot;
  const body = box(width, depth, bodyHeight, radius, wood, 0, depth / 2, foot + bodyHeight / 2);
  body.castShadow = true;
  body.receiveShadow = true;

  // 발 넷
  const feet = caseSceneMaterial({ srgb: colors.foot, surface: SURFACE_KINDS.wood, roughness: 0.6 });
  for (const sx of [-1, 1]) for (const y of [0.25, depth - 0.25]) box(0.32, 0.22, foot + 0.02, 0.02, feet, sx * (width / 2 - 0.35), y, (foot + 0.02) / 2);

  // 천 그릴과 놋쇠 테 (앞면에서 조금 나온다)
  box(grille.width + 0.08, 0.04, grille.height + 0.08, 0.03, brass, grille.x, -0.01, grille.z);
  const grilleMesh = box(grille.width, 0.04, grille.height, 0.02, cloth, grille.x, -0.025, grille.z);
  // 그릴 위 세로 나무 띠 둘
  for (const dx of [-0.24, 0.24]) box(0.06, 0.03, grille.height, 0.015, wood, grille.x + dx, -0.05, grille.z);

  // 눈금판: 놋쇠 테, 크림 판, 그 위에 더해지는 불빛 판, 빨간 바늘
  box(dial.width + 0.08, 0.04, dial.height + 0.08, 0.03, brass, dial.x, -0.01, dial.z);
  const dialMesh = box(dial.width, 0.04, dial.height, 0.015, dialMaterial, dial.x, -0.025, dial.z);
  const glowColor = { value: [0, 0, 0] };
  const glowMaterial = homeUnlitMaterial({
    color: glowColor,
    map: dialTexture,
    blending: 'additive',
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    label: 'radio-dial-glow',
  });
  const glow = new Mesh(boxGeometry({ width: dial.width - 0.02, height: 0.002, depth: dial.height - 0.02 }), glowMaterial).setPosition(dial.x, -0.047, dial.z);
  group.add(glow);
  const needle = new Mesh(
    boxGeometry({ width: 0.018, height: 0.01, depth: dial.height - 0.06 }),
    caseSceneMaterial({ srgb: colors.needle, surface: -1, roughness: 0.4 }),
  ).setPosition(0, -0.055, dial.z);
  group.add(needle);
  const needleX = (t: number) => dial.x - dial.width / 2 + dial.width * t;

  // 손잡이 둘 (음량, 선국): 앞으로 나온 원통과 그 앞 놋쇠 표시 점. 축(y)으로 돈다
  const knobs = knob.x.map((x) => {
    const pivot = new Node().setPosition(x, 0, knob.z);
    group.add(pivot);
    const cap = new Mesh(cylinderGeometry({ radiusTop: knob.radius, radiusBottom: knob.radius * 1.08, height: knob.length, radialSegments: 32 }), knobMaterial).setPosition(
      0,
      -knob.length / 2,
      0,
    );
    cap.castShadow = true;
    pivot.add(cap);
    const mark = new Mesh(boxGeometry({ width: 0.03, height: 0.01, depth: knob.radius * 0.7 }), brass).setPosition(0, -knob.length - 0.004, knob.radius * 0.5);
    pivot.add(mark);
    return { pivot, cap };
  });

  let on = false;
  let light = 0;
  const slide = { x: RADIO.needle.off as number, v: 0 };
  const show = () => {
    const [r, g, b] = RADIO.glow;
    glowColor.value[0] = r * light;
    glowColor.value[1] = g * light;
    glowColor.value[2] = b * light;
    needle.setPosition(needleX(slide.x), -0.055, dial.z);
    const travel = (slide.x - RADIO.needle.off) / (RADIO.needle.on - RADIO.needle.off);
    knobs[0].pivot.setRotation(0, light * RADIO.knobTurn.volume, 0);
    knobs[1].pivot.setRotation(0, travel * RADIO.knobTurn.tuning, 0);
  };
  show();

  return {
    group,
    pickables: [body, grilleMesh, dialMesh, ...knobs.map((k) => k.cap)],
    moving: [needle, ...knobs.map((k) => k.pivot)],
    glow: glowMaterial,
    setOn(value) {
      on = value;
    },
    update(dt) {
      const goal = on ? RADIO.needle.on : RADIO.needle.off;
      const lightGoal = on ? 1 : 0;
      if (light === lightGoal && slide.x === goal && slide.v === 0) return false;
      const step = dt / RADIO.glowSeconds;
      light = on ? Math.min(1, light + step) : Math.max(0, light - step);
      stepSpring(slide, goal, dt, RADIO.needle.frequency, RADIO.needle.damping);
      if (Math.abs(goal - slide.x) < 1e-4 && Math.abs(slide.v) < 1e-4) {
        slide.x = goal;
        slide.v = 0;
      }
      show();
      return true;
    },
  };
}
