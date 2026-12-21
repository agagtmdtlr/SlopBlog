import { BufferGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, Vector2 } from 'three';
import { homeMaterial } from './homeMaterial';
import { homeMaterialSpec } from '../look/homeMaterial';
import type { ImageTexture } from '../../../../lib/texture';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { PbrMaterial } from './pbr';
import { canvasImage, canvasTexture } from './canvasTexture';
import { newCanvas, prefersReducedMotion } from '../../canvasArt';

/**
 * 탁상 시계 곁에 놓인 투명한 물컵 (2026-12-03 사용자 요청). 자리는 배치 파일 `layout.json`의 `glass`이고 편집기에서 옮긴다 (2026-12-10 사용자 요청, 전에는 시계 그룹 안에 고정).
 * 위가 조금 넓은 원통 유리컵에 물이 반쯤 차 있다. 두께 있는 유리(바깥 벽·입술·안 벽·두꺼운 바닥)를 옆 윤곽 하나로 돌려 만들어,
 * 앞 벽 바깥면과 너머 벽 안쪽면이 함께 비친다. 유리·물은 공용 PBR의 유리 무늬(`glass`)로 반사는 그대로, 퍼지는 빛만 옅게 덮고
 * 비스듬히 볼수록(가장자리) 짙어져 윤곽이 보인다. 그림자는 드리우지 않고, 바닥에 옅은 접지 그늘을 깐다.
 * 물낯에는 모서리가 둥근 얼음 세 조각이 조금씩 기울어 떠 있다 (2026-12-13 사용자 요청). 아래 `ICE`.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 원점은 컵 바닥 가운데, z가 위다.
 */
export const GLASS = {
  /** 바깥 반지름: 바닥, 입 (지름 4.0cm → 4.7cm) */
  bottomRadius: 0.22,
  topRadius: 0.26,
  /** 높이 6.3cm */
  height: 0.7,
  /** 벽 두께, 바닥 두께 */
  wall: 0.016,
  base: 0.07,
  /** 물 높이 (컵 높이에 대한 몫) */
  fill: 0.58,
  /** 유리: 바탕색(sRGB), 불투명도, 거칠기 */
  glass: { color: 0xeef6f4, opacity: 0.07, roughness: 0.04 },
  /** 물: 바탕색(sRGB), 불투명도 */
  water: { color: 0x8fc0c8, opacity: 0.05 },
  /** 바닥 접지 그늘의 짙기 */
  contactShadow: 0.32,
} as const;

/**
 * 물낯에 뜬 얼음 (2026-12-13 사용자 요청: 물 위에 얼음도 담겨 있으면). 모서리가 둥근 각얼음 세 조각이 서로 닿지 않게 컵 안에 떠 있다.
 * 조각마다 [x, y, 한 변, 돌림(z), x 기울기, y 기울기] (컵 좌표, 라디안). 한 변 0.12~0.14 = 1.1~1.3cm.
 */
export const ICE = {
  cubes: [
    [-0.02, 0.112, 0.14, 0.3, 0.09, -0.05],
    [-0.1, -0.06, 0.13, 1.05, -0.06, 0.11],
    [0.105, -0.05, 0.12, -0.42, 0.12, 0.07],
  ] as readonly (readonly [number, number, number, number, number, number])[],
  /** 물낯 위로 나온 몫 (한 변에 대한). 실제 얼음(약 0.1)보다 조금 높여 위에서도 얼음인 줄 보이게 한다 */
  above: 0.26,
  /** 둥근 모서리 반지름 (한 변에 대한 몫) */
  round: 0.18,
  /** 얼음: 바탕색(sRGB), 불투명도, 거칠기, 서리 요철 높이(미터) */
  color: 0xf4fafc,
  opacity: 0.2,
  roughness: 0.16,
  frostBump: 0.00012,
  /** 출렁임: 위아래 높이, 컵 축을 도는 각(라디안), 한 번 오르내리는 초 */
  bob: { height: 0.003, turn: 0.04, period: 5.5 },
} as const;

function material(color: number, opacity: number, roughness: number, frost?: { map: ImageTexture; bump: number }): PbrMaterial {
  return homeMaterial(
    homeMaterialSpec({
      srgb: color,
      roughness,
      // 얼음은 유리 무늬 대신 서리 그림의 요철과 제 거칠기를 쓰고, 해진 느낌도 넣지 않는다 (매끈하게 녹는 면)
      surface: frost ? SURFACE_KINDS.plain : SURFACE_KINDS.glass,
      map: frost?.map,
      mapBump: frost?.bump,
      wear: frost ? undefined : 'glass',
      opacity,
      // 얼음만 깊이를 써서 물낯 위로 나온 얼음 뒤의 물낯은 가려지고, 물에 잠긴 얼음은 그 위로 물낯·유리가 덮인다
      depthWrite: frost ? true : undefined,
    }),
  );
}

/** 바깥 반지름 (바닥에서 `z` 높이) */
function outerRadius(z: number): number {
  return GLASS.bottomRadius + ((GLASS.topRadius - GLASS.bottomRadius) * z) / GLASS.height;
}

/**
 * 두께 있는 컵의 옆 윤곽 (반지름, 높이). 바깥 바닥 가운데에서 바깥 벽을 올라 둥근 입술을 넘어 안 벽을 내려와 안 바닥 가운데까지.
 * 이 차례로 돌리면 면이 몸 바깥(유리 밖)을 본다.
 */
export function glassProfile(): Vector2[] {
  const { height, wall, base } = GLASS;
  const points: Vector2[] = [];
  points.push(new Vector2(0, 0));
  // 바닥 가장자리는 살짝 둥글다.
  points.push(new Vector2(GLASS.bottomRadius - 0.012, 0));
  points.push(new Vector2(GLASS.bottomRadius - 0.002, 0.004));
  points.push(new Vector2(GLASS.bottomRadius, 0.014));
  for (let i = 1; i <= 8; i++) {
    const z = 0.014 + ((height - wall / 2 - 0.014) * i) / 8;
    points.push(new Vector2(outerRadius(z), z));
  }
  // 둥근 입술: 바깥에서 안으로 반원
  const top = height - wall / 2;
  const rim = outerRadius(top) - wall / 2;
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    points.push(new Vector2(rim + (Math.cos(a) * wall) / 2, top + (Math.sin(a) * wall) / 2));
  }
  // 안 벽을 내려와 두꺼운 바닥 위까지
  for (let i = 0; i <= 8; i++) {
    const z = top - ((top - base - 0.01) * i) / 8;
    points.push(new Vector2(outerRadius(z) - wall, z));
  }
  points.push(new Vector2(outerRadius(base) - wall - 0.01, base));
  points.push(new Vector2(0, base));
  return points;
}

/** 물: 안 벽보다 조금 작은 기둥, 위는 판판한 물낯 */
function waterProfile(): Vector2[] {
  const { base, wall, height, fill } = GLASS;
  const level = height * fill;
  const inner = (z: number) => outerRadius(z) - wall - 0.003;
  return [
    new Vector2(0, base + 0.002),
    new Vector2(inner(base) - 0.01, base + 0.002),
    new Vector2(inner(base + 0.01), base + 0.012),
    new Vector2(inner(level - 0.01), level - 0.01),
    // 벽에 붙어 살짝 오르는 물낯 가장자리
    new Vector2(inner(level), level + 0.004),
    new Vector2(inner(level) - 0.012, level),
    new Vector2(0, level),
  ];
}

/** 물낯 높이 (컵 바닥에서) */
export function waterLevel(): number {
  return GLASS.height * GLASS.fill;
}

/** 얼음 조각들을 한 메시로 묶은 모양 (컵 좌표). 조각 가운데는 물낯에서 `ICE.above`만큼 나오는 높이다 */
export function iceGeometry(): BufferGeometry {
  const level = waterLevel();
  const pieces = ICE.cubes.map(([x, y, size, turn, tiltX, tiltY]) => {
    const cube = new RoundedBoxGeometry(size, size, size, 2, size * ICE.round);
    cube.rotateZ(turn);
    cube.rotateX(tiltX);
    cube.rotateY(tiltY);
    cube.translate(x, y, level + size * (ICE.above - 0.5));
    return cube;
  });
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return merged;
}

/** 얼음 속 그림: 가운데가 뿌옇고(얼 때 갇힌 공기) 가장자리는 맑으며, 잔 기포 점과 서리 결이 있다 (밝기가 요철로도 쓰인다) */
function drawIceFrost(): HTMLCanvasElement {
  const canvas = newCanvas(64);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = 'rgb(150, 160, 166)';
  ctx.fillRect(0, 0, 64, 64);
  const core = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  core.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  core.addColorStop(0.55, 'rgba(240, 246, 248, 0.45)');
  core.addColorStop(1, 'rgba(240, 246, 248, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 64, 64);
  // 정해진 씨앗의 잔 기포와 서리 결 (그릴 때마다 같다)
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 160; i++) {
    const shade = 200 + Math.floor(random() * 55);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.25 + random() * 0.4})`;
    ctx.fillRect(Math.floor(random() * 64), Math.floor(random() * 64), 1, 1);
  }
  return canvas;
}

/** 움직임 줄이기면 얼음은 멈춘 한 자세다 */
const reduceMotion = prefersReducedMotion;

/** 시각 `t`(초)의 얼음 출렁임: 위아래 높이와 컵 축을 도는 각. 0초에 0이고 `ICE.bob` 안에 있다 */
export function iceBob(t: number): { lift: number; turn: number } {
  const { height, turn, period } = ICE.bob;
  return {
    lift: height * Math.sin((t / period) * Math.PI * 2),
    turn: turn * Math.sin((t / (period * 1.7)) * Math.PI * 2),
  };
}

/** 바닥 접지 그늘 (가운데가 짙고 둘레로 옅어지는 고리) */
function drawContactShadow(): HTMLCanvasElement {
  const canvas = newCanvas(128);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const shade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, 'rgba(20, 8, 4, 0.55)');
  shade.addColorStop(0.62, 'rgba(20, 8, 4, 0.75)');
  shade.addColorStop(0.72, 'rgba(20, 8, 4, 0.3)');
  shade.addColorStop(1, 'rgba(20, 8, 4, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}

/** 물컵. 원점은 컵 바닥 가운데, z 위다. 부르는 쪽이 책상 위 자리에 놓는다. */
export function createDeskGlass(): Group {
  const group = new Group();
  group.name = 'glass';

  // 돌림 축(y)을 z로 세운다.
  const upright = <T extends LatheGeometry>(geometry: T): T => geometry.rotateX(Math.PI / 2) as T;

  // 얼음 → 물 → 유리 차례로 그린다. 물·유리는 깊이를 쓰지 않는 반투명이고, 얼음만 깊이를 써서
  // 물낯 위로 나온 얼음 뒤의 물낯은 가려지고 물에 잠긴 얼음은 그 위로 물낯·유리가 덮인다.
  const iceMaterial = material(ICE.color, ICE.opacity, ICE.roughness, { map: canvasImage(drawIceFrost(), { repeat: true }), bump: ICE.frostBump });
  const ice = new Mesh(iceGeometry(), iceMaterial);
  ice.name = 'glass-ice';
  ice.renderOrder = 0.5;
  // 추상화 보기에서는 유리가 단색으로 덮어 보이지 않으니 숨긴다 (`objects.ts`)
  ice.userData.layoutHidden = true;
  // 컵 축을 따라 아주 느리게 오르내리고 돈다 (머그 김·선풍기처럼 그리기 직전에 시각으로 자세를 정한다)
  const still = reduceMotion();
  const pose = () => {
    const { lift, turn } = iceBob(still ? 0 : performance.now() / 1000);
    ice.position.z = lift;
    ice.rotation.z = turn;
    ice.updateMatrixWorld();
  };
  ice.onBeforeRender = pose;
  group.add(ice);

  const water = new Mesh(upright(new LatheGeometry(waterProfile(), 48)), material(GLASS.water.color, GLASS.water.opacity, 0.02));
  water.renderOrder = 1;
  group.add(water);

  const glass = new Mesh(
    upright(new LatheGeometry(glassProfile(), 64)),
    material(GLASS.glass.color, GLASS.glass.opacity, GLASS.glass.roughness),
  );
  glass.renderOrder = 2;
  group.add(glass);

  const shadowTexture = canvasTexture(drawContactShadow());
  const size = GLASS.bottomRadius * 2.6;
  const shadow = new Mesh(
    new PlaneGeometry(size, size),
    new MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: GLASS.contactShadow, depthWrite: false, toneMapped: false }),
  );
  shadow.position.z = 0.002;
  shadow.userData.layoutHidden = true;
  group.add(shadow);
  return group;
}
