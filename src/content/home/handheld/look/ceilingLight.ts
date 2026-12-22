import { latheGeometry } from '../../../../lib/geometry';
import { Vector3 } from '../../../../lib/math';
import { Mesh, Node } from '../../../../lib/scene';
import { ROOM } from './room';
import { finishMaterial } from './studentDesk';

/**
 * 천장 등 (2026-12-13 사용자 요청: 천장에서 비추는 조명). 방 천장 가운데에 붙은 둥근 우윳빛 유리 등이고, 따뜻한 전구색으로 낮게 켜 둔다.
 * 노을 창빛과 모니터 화면 빛이 주인공이라 천장 등은 그늘을 조금 덮는 정도다. 메인 카메라에서 천장은 보이지 않아 등 모양은 편집기 자유 카메라에서만 보인다.
 * 빛은 공용 PBR 화면 빛의 남는 자리 하나로 넣는다 (아래를 보는 판 광원, `graphics/gpu/homeGpuScene.ts`의 판 광원). 그림자는 없다.
 * 세기·색은 튜닝 `ceilingLight`(편집기 "천장 등")이고, `handheldView`가 매 프레임 빛과 갓의 밝기에 넣는다. 판 좌표(x 오른쪽, y 안쪽, z 위), 월드 1 = 9cm.
 */
export const CEILING_LIGHT = {
  /** 갓 가운데 (판 좌표 x·y): 방 바닥 가운데 위 */
  x: (ROOM.left + ROOM.right) / 2,
  y: (ROOM.front + ROOM.back) / 2,
  /** 유리 갓 반지름과 천장에서 내려온 깊이 (약 36cm 지름, 9cm 깊이) */
  radius: 2,
  depth: 1,
  /** 천장에 붙는 쇠 받침 테두리 (갓보다 조금 넓다) */
  rim: 0.15,
} as const;

/** 빛이 나오는 자리 (판 좌표): 갓 가운데쯤 */
export const CEILING_LIGHT_CENTER = new Vector3(CEILING_LIGHT.x, CEILING_LIGHT.y, ROOM.ceiling - CEILING_LIGHT.depth * 0.5);

/** 갓이 아래로 보이는 넓이 (월드²). 빛 세기를 이 넓이로 나누면 갓 겉면 밝기다 (고른 면 광원) */
export const CEILING_LIGHT_AREA = Math.PI * CEILING_LIGHT.radius * CEILING_LIGHT.radius;

/** 천장 등 scene 노드 */
export interface CeilingLightNodes {
  readonly root: Node;
  /** 유리 갓이 스스로 내는 빛 (선형 RGB, `value`에 적는다). 갓 재질이 이 객체를 함께 참조하므로 값을 고치면 바로 따른다 */
  readonly glow: { readonly value: number[] };
}

/** 천장 등 모양: 천장에 붙은 얇은 받침과 그 아래 납작한 우윳빛 유리 갓. 그리기 둘이고 그림자를 드리우지 않는다 */
export function ceilingLightNodes(): CeilingLightNodes {
  const { x, y, radius, depth, rim } = CEILING_LIGHT;
  const root = new Node('ceiling-light');
  root.setPosition(x, y, ROOM.ceiling);

  // 받침: 천장 면에서 조금 내려온 흰 칠 쇠 원판 (선반 단면을 z축으로 돌린다. Lathe는 y축이 돌림축이라 x축으로 세운다)
  const plate = latheGeometry({
    points: [
      [0, 0],
      [radius + rim, 0],
      [radius + rim, -0.12],
      [radius, -0.18],
      [0, -0.18],
    ],
    segments: 32,
  });
  plate.rotateX(Math.PI / 2);
  const metal = finishMaterial({ color: 0xe9e4d8, roughness: 0.45, metallic: 0.2, boost: 1, fill: 1.6, wear: 'painted', doubleSided: true });
  const base = new Mesh(plate, metal);

  // 유리 갓: 받침 아래로 볼록한 낮은 돔 (단면 차례에 따라 법선이 안팎으로 바뀌므로 양면으로 그린다)
  const profile: [number, number][] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    profile.push([radius * Math.cos(a), -0.18 - depth * 0.82 * Math.sin(a)]);
  }
  const dome = latheGeometry({ points: profile, segments: 32 });
  dome.rotateX(Math.PI / 2);
  const glow = { value: [0, 0, 0] };
  const glass = finishMaterial({ color: 0xf4eee2, roughness: 0.7, boost: 1, fill: 1.6, doubleSided: true, emissive: glow });
  const shade = new Mesh(dome, glass);

  for (const mesh of [base, shade]) {
    mesh.castShadow = false;
    mesh.userData.pickable = false;
  }
  root.add(base);
  root.add(shade);
  return { root, glow };
}
