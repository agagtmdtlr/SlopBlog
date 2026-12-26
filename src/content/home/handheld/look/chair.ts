import { cylinderGeometry, mergeGeometries, roundedBoxGeometry, type Geometry } from '../../../../lib/geometry';
import { Matrix4 } from '../../../../lib/math';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { SPECKLES } from '../deskPaint';
import { DESK, DESK_COLORS, SceneParts, drawSpeckle, finishMaterial, knitColorMap, knitNormalMap, textureOf, type FinishOptions } from './studentDesk';

/**
 * 책상과 한 벌인 90년대 학생 회전의자 (2026-12-13 사용자 요청: 메인 페이지에 의자). 책상(`studentDesk.ts`)과 같은 아이보리 플라스틱 등판·좌판 받침,
 * 갈색 PVC 등받이 대, 빛바랜 남청색 천 쿠션, 짙은 플라스틱 다섯 발 바퀴 받침과 가스 기둥. 팔걸이는 없다. 의자는 코드로 짓고 걸친 옷만 리소스다. 상표 없음.
 * 바닥에 놓이는 첫 소품이라 배치 파일의 놓이는 곳은 방 바닥(`room`)이다 (`deskLayout.ts`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 기둥 아래 바닥, x 오른쪽, y 앞(앉은 사람이 보는 쪽, 돌림 0이면 책상 쪽), z 위.
 * 좌판 위는 끌어서 돌린다 (`swivel`, docs/content/home/chair.md "돌리기").
 */
export const CHAIR = {
  /** 의자 전체 배율 (2026-12-26 사용자 요청: 앉은 로봇을 줄이고 의자도 몸에 맞춘다). 바닥 원점 기준으로 받침·윗부분·로봇이 함께 줄어든다. 아래 치수는 배율 1일 때 값이다 */
  size: 0.85,
  /** 앉은 로봇이 팔을 책상에 올리도록 윗부분(`swivel`)을 올린 높이. 늘어난 만큼 가스 기둥이 드러난다 (2026-12-26 사용자 요청: 팔을 책상 위에) */
  lift: 1.6,
  /** 좌판 윗면 높이 (약 47cm), 너비·깊이 (약 42 × 41cm), 좌판 가운데가 기둥보다 앞으로 나온 만큼 */
  seat: { top: 5.25, width: 4.7, depth: 4.5, forward: 0.2 },
  /** 등받이: 아래 끝 높이, 높이·너비 (윗끝 약 85cm), 기둥에서 뒤로 떨어진 거리, 뒤로 젖힌 각(rad) */
  back: { bottom: 6.0, height: 3.4, width: 4.3, offset: 2.55, lean: 0.12 },
  /** 다섯 발 받침: 발 끝 반지름 (약 28cm), 바퀴 반지름 */
  base: { radius: 3.1, wheel: 0.3 },
  /** 짙은 플라스틱 받침·기둥 덮개, 가스 기둥 쇠 (sRGB) */
  dark: 0x2d2a28,
  steel: 0x9a9ca0,
  /**
   * 등받이에 입혀 둔 아가일 니트 가디건 (2026-12-13 사용자 요청: 의자에 옷가지를 걸쳐 놓기, `loadGarment`). 모델 단위(미터) → 월드, 보풀 광택,
   * 고무단 색 (2026-12-17 사용자 요청: 넥은 다른 색. 목둘레·앞섶은 버건디, 밑단·소맷부리는 겨자. 무늬 색은 `../knitPaint.ts`), 코 요철 세기,
   * 의자의 다른 부분보다 더 받는 방 빛 배율 (메인 카메라가 보는 뒤판은 창을 등져, 방 빛만으로는 무늬가 어둠에 묻힌다).
   * 위 `seat`·`back` 치수를 바꾸면 `tools/blender/chairCardigan.py`도 고쳐 옷을 다시 굽는다 (`chairCardigan.test.mjs`가 본다).
   */
  garment: { scale: 1 / 0.09, sheen: 0.06, neck: 0x8c2c38, rib: 0xc79238, relief: 1, fill: 1.6 },
} as const;

/** 의자 scene 노드: 받침(`group`)과 그 안에서 z축으로 도는 윗부분(`swivel`). 걸친 옷은 `graphics/gpu/homeModels.ts`가 불러와 단다 */
export interface ChairNodes {
  readonly group: Node;
  readonly swivel: Node;
  /** 윗부분의 PVC 재질 (가디건 단추가 함께 쓴다) */
  readonly pvc: Material;
}

/** 학생 회전의자 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskNodes.ts`) */
export function chairNodes(): ChairNodes {
  const { seat, back, base } = CHAIR;
  // 앞을 보는 면이 창빛을 받지 않아 책상 몸통과 같은 배율로 방 빛을 받는다
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const ivory = finishMaterial({ color: DESK_COLORS.ivory, roughness: 0.4, surface: SURFACE_KINDS.plastic, wear: 'painted', ...lit });
  const pvc = finishMaterial({ color: DESK_COLORS.pvc, roughness: 0.32, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const fabric = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.chairFabric)), roughness: 0.95, surface: SURFACE_KINDS.fabric, ...lit });
  const dark = finishMaterial({ color: CHAIR.dark, roughness: 0.45, surface: SURFACE_KINDS.glossyPlastic, ...lit });
  const steel = finishMaterial({ color: CHAIR.steel, roughness: 0.3, wear: 'metal', ...lit });

  // 받침(`parts`)과 돌아가는 윗부분(`top`)을 따로 모은다
  const parts = new SceneParts();
  const group = parts.group;
  group.name = 'chair';
  const top = new SceneParts();
  const turning = top.group;

  // 다섯 발 받침: 가운데 통에서 발이 바깥으로 조금 내려가며 뻗고, 끝마다 두 겹 바퀴
  const hubTop = 1.35;
  const tipZ = 0.85;
  const inner = 0.35;
  const length = base.radius - inner;
  const pitch = Math.atan((hubTop - 0.15 - tipZ) / length);
  for (let i = 0; i < 5; i++) {
    const arm = new Node().setRotation(0, 0, Math.PI / 2 + (i * Math.PI * 2) / 5);
    const leg = new Mesh(roundedBoxGeometry({ width: length, height: 0.44, depth: 0.32, segments: 2, radius: 0.08 }), dark);
    leg.setPosition(inner + length / 2, 0, (hubTop - 0.15 + tipZ) / 2).setRotation(0, pitch, 0);
    arm.add(leg);
    const housing = cylinder(0.2, 0.3, dark);
    housing.setPosition(base.radius, 0, tipZ - 0.15);
    arm.add(housing);
    for (const side of [-1, 1]) {
      // 바퀴 축은 발에 직각 (그룹 y)
      const wheel = new Mesh(cylinderGeometry({ radiusTop: base.wheel, radiusBottom: base.wheel, height: 0.17, radialSegments: 18 }), dark);
      wheel.setPosition(base.radius + 0.12, side * 0.11, base.wheel);
      arm.add(wheel);
    }
    group.add(arm);
  }
  const hub = cylinder(0.5, hubTop - 0.7, dark);
  hub.setPosition(0, 0, (hubTop + 0.7) / 2);
  group.add(hub);

  // 가스 기둥: 짙은 덮개 위로 쇠 기둥, 그 위 좌판 기계 판
  const shroudTop = 3.2;
  const shroud = cylinder(0.32, shroudTop - hubTop + 0.05, dark);
  shroud.setPosition(0, 0, (shroudTop + hubTop) / 2);
  group.add(shroud);
  const mechanism = seat.top - 0.8 - 0.3;
  // 윗부분을 `CHAIR.lift`만큼 올려 단다: 기둥은 그만큼 아래로 길게 지어 받침 덮개에 닿게 한다
  const pistonBottom = shroudTop - CHAIR.lift;
  const piston = cylinder(0.2, mechanism - pistonBottom + 0.05, steel);
  piston.setPosition(0, 0, (mechanism + pistonBottom) / 2);
  turning.add(piston);
  top.box([-0.9, 0.9], [-0.9, 0.9], [mechanism, mechanism + 0.3], dark, 0.06);

  // 좌판: 아이보리 받침 위에 천 쿠션
  const sx: [number, number] = [-seat.width / 2, seat.width / 2];
  const sy: [number, number] = [seat.forward - seat.depth / 2, seat.forward + seat.depth / 2];
  top.box([sx[0] - 0.05, sx[1] + 0.05], [sy[0] - 0.05, sy[1] + 0.05], [seat.top - 0.8, seat.top - 0.5], ivory, 0.12);
  top.box(sx, sy, [seat.top - 0.75, seat.top], fabric, 0.32);

  // 등받이 대: 좌판 밑 기계 판에서 뒤로 나와 위로 꺾인 갈색 PVC 띠
  const barY = -back.offset - 0.42;
  top.box([-0.45, 0.45], [barY, -0.7], [mechanism - 0.05, mechanism + 0.22], pvc, 0.06);
  top.box([-0.45, 0.45], [barY, barY + 0.26], [mechanism - 0.05, back.bottom + 0.9], pvc, 0.06);

  // 등받이: 뒤로 조금 젖힌 아이보리 등판(뒤에서 보이는 면)과 앞쪽 천 쿠션, 등판 위쪽 손잡이 홈
  const rest = new SceneParts();
  const bx = back.width / 2;
  rest.box([-bx, bx], [-0.35, 0], [0, back.height], ivory, 0.22);
  rest.box([-bx + 0.1, bx - 0.1], [-0.05, 0.5], [0.1, back.height - 0.1], fabric, 0.24);
  rest.box([-0.7, 0.7], [-0.4, -0.3], [back.height - 0.65, back.height - 0.4], dark, 0.05);
  rest.group.setPosition(0, -back.offset, back.bottom).setRotation(back.lean, 0, 0);
  turning.add(rest.group);

  // 재질마다 합친다: 받침 하나(짙은 플라스틱), 윗부분 여섯. 윗부분은 받침 그룹의 자식이라 배치 파일의 자리·돌림을 함께 받는다
  const chair = mergeByMaterial(group);
  const swivel = mergeByMaterial(turning);
  swivel.name = 'chairSwivel';
  swivel.setPosition(0, 0, CHAIR.lift);
  chair.add(swivel);
  // 배치 파일이 바깥 노드의 자리·돌림을 정하고, 안쪽 노드가 배율을 받는다 (`CHAIR.size`)
  chair.name = 'chairBody';
  chair.setScale(CHAIR.size);
  const outer = new Node('chair').add(chair);
  return { group: outer, swivel, pvc };
}

/**
 * 부품을 재질마다 한 메시로 합친다 (scene 판): 그리기 호출이 재질 수만큼만 든다 (의자는 받침 1 + 돌아가는 윗부분 5). 부품 자리는 정점에 굽는다.
 * 모두 그림자를 드리운다. 선풍기(`fan.ts`)도 쓴다.
 */
export function mergeByMaterial(parts: Node): Node {
  parts.updateWorld(true);
  const toGroup = new Matrix4().copy(parts.worldMatrix).invert();
  const byMaterial = new Map<Material, Geometry[]>();
  parts.traverse((node) => {
    if (node.kind !== 'mesh') return;
    const mesh = node as Mesh;
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(toGroup, mesh.worldMatrix));
    byMaterial.set(mesh.material, [...(byMaterial.get(mesh.material) ?? []), geometry]);
  });
  const merged = new Node(parts.name);
  for (const [material, geometries] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = true;
    merged.add(mesh);
  }
  return merged;
}

/** z축으로 세운 원기둥 (가운데가 원점) */
function cylinder(radius: number, height: number, material: Material): Mesh {
  return new Mesh(cylinderGeometry({ radiusTop: radius, radiusBottom: radius, height, radialSegments: 24 }), material).setRotation(Math.PI / 2, 0, 0);
}

/** 의자에 걸친 가디건 모델 (리소스 `handheld/chair-cardigan`): 단추 메시 이름 (의자 PVC 재질을 같이 쓴다) */
export const GARMENT_MODEL = { asset: 'handheld/chair-cardigan', buttons: 'cardigan_buttons' } as const;

/**
 * 가디건 메시 이름 → 재질 값 (니트 그림·노멀 맵, 보풀 광택, 방 빛 배율).
 * 몸판은 아가일, 고무단·목둘레는 립 니트에 색을 곱한다. 이름이 없는 메시는 몸판(`cardigan`)을 쓴다
 */
export function garmentFinishes(): Record<'cardigan' | 'cardigan_rib' | 'cardigan_neck', FinishOptions> {
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const { sheen, relief, fill } = CHAIR.garment;
  const ribMaps = { map: knitColorMap('rib'), normalMap: knitNormalMap('rib') };
  const knit = (maps: { map: FinishOptions['map']; normalMap: FinishOptions['normalMap'] }, color?: number): FinishOptions => ({
    ...maps,
    color,
    normalScale: relief,
    roughness: 0.97,
    wear: 'fabric',
    doubleSided: true,
    sheen,
    sheenRoughness: 0.6,
    ...lit,
    fill: lit.fill * fill,
  });
  return {
    cardigan: knit({ map: knitColorMap('argyle'), normalMap: knitNormalMap('argyle') }),
    cardigan_rib: knit(ribMaps, CHAIR.garment.rib),
    cardigan_neck: knit(ribMaps, CHAIR.garment.neck),
  };
}
