import { cylinderGeometry, planeGeometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { drawSunsetSky } from '../../sunsetSky';
import { PANELING, SPECKLES } from '../deskPaint';
import { canvasImage } from './canvasImage';
import { curtainNodes, type CurtainNodes } from './curtain';
import { homeUnlitMaterial } from './homeUnlit';
import { ROOM, WINDOW } from './room';
import { floorPlanks } from './floorPlanks';
import { SceneParts, drawPaneling, drawSpeckle, finishMaterial, textureOf } from './studentDesk';
import { cornerLightNodes } from './wallGlow';
import { muralMesh } from './wallMural';
import { windowNodes, type WindowNodes } from './window';

/**
 * 책상을 둘러싼 방 (2026-12-13 사용자 요청: 벽으로 감싼 방, 책상 왼쪽 벽에 창, 반쯤 친 커튼, 해 질 녘 노을).
 * 뒤 벽·왼쪽 창 벽·오른쪽 벽·앞 벽·천장·바닥과 미닫이 창(`window.ts`)·커튼·커튼 봉, 창밖 풍경(`outside.ts`)과 노을 하늘 판을 만든다. 판 좌표(x 오른쪽, y 안쪽, z 위)이고
 * 상판 윗면이 z = 0이다. 치수는 `look/room.ts`의 `ROOM`·`WINDOW`이고, 창빛 무늬도 같은 값으로 그린다.
 * 방은 고르지 않고, 그림자를 드리우지 않는다 (창 구멍·커튼이 가리는 빛은 창빛 가림 그림이 맡는다). 커튼 자락은 `curtain.ts`다.
 */
export const DESK_ROOM = {
  /** 벽 두께 (왼쪽 벽은 `WINDOW.thickness`) */
  wall: 0.2,
  /** 창빛을 받는 배율: 벽·천장·바닥, 창 */
  sunBoost: 1,
  /** 방 빛(환경 맵) 배율: 창빛이 닿지 않는 벽이 검게 묻히지 않게 */
  fill: 1.6,
  /** 뒤 벽 나무 널: 홈이 파인 깊이 (미터) */
  panelingBump: 0.0012,
  /** 바닥 널판 노멀 맵 세기 */
  floorNormal: 0.8,
  /**
   * 창밖 하늘 판: 바깥 벽에서 떨어진 거리, 크기, 가운데 y·z, 밝기 (선형, 그림에 곱한다).
   * 2026-12-13 창밖 풍경을 넣으며 바깥 벽 6 앞에 있던 판(70 × 46, 가운데 y −4.25·z 11.5)을 메인 카메라 자리를 중심으로
   * 약 8.2배 늘려 200 밖으로 밀었다. 카메라에서 보이는 그림은 그대로이고, 판 앞에 이웃집·전깃줄이 들어설 자리가 생긴다.
   * 판은 카메라 먼 면(`graphics/gpu/homeCamera.ts`의 `FAR`) 안에 있어야 한다.
   */
  sky: { distance: 200, width: 575, height: 378, centerY: 109.3, centerZ: 18.7, brightness: 1.15 },
  /** 커튼 봉 (짙은 나무). 창틀·창턱 칠은 `window.ts` */
  rod: 0x4a2e1e,
} as const;

/** 방 scene 노드: 벽·천장·바닥, 미닫이 창, 커튼 봉과 자락, 창밖 하늘 판. 창밖 풍경은 그리는 길이 붙인다 (창밖 셰이더) */
export interface RoomNodes {
  readonly root: Node;
  readonly window: WindowNodes;
  /** 커튼 자락 두 장과 바람 (`curtain.ts`) */
  readonly curtain: CurtainNodes;
  /** 앞을 가리는 벽·천장 (편집기 추상화 보기가 숨긴다) */
  readonly near: readonly Mesh[];
  /** 창밖 노을 하늘 판 (빛 받지 않는 그림 판)과 그 재질 */
  readonly sky: Mesh;
  readonly skyMaterial: Material;
}

export function roomNodes(): RoomNodes {
  const { left, right, back, front, floor, ceiling } = ROOM;
  const w = DESK_ROOM.wall;
  const room = new SceneParts();
  room.group.name = 'room';
  const wall = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.wallpaper)), roughness: 0.85, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const planks = floorPlanks();
  const flooring = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.floor)), normalMap: planks.normalMap, metalRoughMap: planks.metalRoughMap, normalScale: DESK_ROOM.floorNormal, roughness: 0.45, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const top = finishMaterial({ map: textureOf(drawSpeckle(SPECKLES.ceiling)), roughness: 0.9, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  const wood = finishMaterial({ color: DESK_ROOM.rod, roughness: 0.4, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill, wear: 'painted' });

  const outside = left - WINDOW.thickness;
  // 뒤 벽(책상이 붙은 벽)은 세로 나무 널이다 (2026-12-25 사용자 요청: 밋밋한 모니터 뒤 벽). 나머지 벽은 벽지
  const paneling = finishMaterial({ map: textureOf(drawPaneling()), roughness: 0.62, bump: DESK_ROOM.panelingBump, boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill, wear: 'laminate' });
  room.box([outside, right + w], [back, back + w], [floor, ceiling], paneling, 0, PANELING.tile);
  // 오른쪽 벽, 앞 벽, 천장, 바닥
  const near = [
    room.box([right, right + w], [front, back], [floor, ceiling], wall, 0, 8),
    room.box([outside, right + w], [front - w, front], [floor, ceiling], wall, 0, 8),
    room.box([outside, right + w], [front - w, back + w], [ceiling, ceiling + w], top, 0, 8),
  ];
  room.box([outside, right + w], [front - w, back + w], [floor - 0.1, floor], flooring, 0, 6);

  // 왼쪽 벽: 창 구멍을 둘러싼 네 조각
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  room.box([outside, left], [front, back], [floor, z0], wall, 0, 8);
  room.box([outside, left], [front, back], [z1, ceiling], wall, 0, 8);
  room.box([outside, left], [front, y0], [z0, z1], wall, 0, 8);
  room.box([outside, left], [y1, back], [z0, z1], wall, 0, 8);

  // 미닫이 창: 홈 있는 창틀, 창짝 두 개와 유리, 잠금쇠, 몰딩, 창턱 (`look/window.ts`)
  const window = windowNodes({ boost: DESK_ROOM.sunBoost, fill: DESK_ROOM.fill });
  room.group.add(window.root);

  // 커튼 봉
  const hang = WINDOW.curtain;
  const rod = new Mesh(cylinderGeometry({ radiusTop: 0.12, radiusBottom: 0.12, height: back - y0 + 1.2, radialSegments: 12 }), wood);
  rod.setPosition(hang.x, (y0 - 1.6 + back) / 2, hang.rodZ);
  room.group.add(rod);

  // 뒤 벽 위 모서리의 간접 조명 띠 (`wallGlow.ts`)
  room.group.add(cornerLightNodes());

  // 벽 아래쪽을 두르는 파노라마 벽화 (`wallMural.ts`)
  room.group.add(muralMesh());

  // 창밖 노을 하늘 (빛을 받지 않는 그림 판). 지붕은 3D 집이 그 앞에 서므로 그림 지붕 실루엣은 뺀다
  const { sky } = DESK_ROOM;
  const skyMaterial = homeUnlitMaterial({
    map: canvasImage(drawSunsetSky(1024, 680, 0.3, 0.32, false)),
    toneMapped: false,
    color: [sky.brightness, sky.brightness, sky.brightness],
    label: 'sky',
  });
  const skyPanel = new Mesh(planeGeometry({ width: sky.width, height: sky.height }), skyMaterial, 'sky');
  skyPanel.setPosition(outside - sky.distance, sky.centerY, sky.centerZ);
  skyPanel.setRotation(Math.PI / 2, Math.PI / 2, 0);
  // 커튼 자락 (`curtain.ts`): 그리는 차례(묶기·반투명 차례)가 전과 같게 하늘 판 앞에 둔다
  const curtain = curtainNodes();
  room.group.add(curtain.root);
  room.group.add(skyPanel);

  // 방은 그림자를 드리우지 않는다 (창 구멍·커튼이 가리는 빛은 창빛 가림 그림이 맡는다)
  room.group.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = false;
  });
  // 편집기의 추상화 보기(`objects.ts`)는 평면도·자유 카메라로 밖에서도 보므로 앞을 가리는 벽·천장과 창밖 그림을 숨긴다
  for (const mesh of near) mesh.userData.layoutHidden = true;
  skyPanel.userData.layoutHidden = true;
  return { root: room.group, window, curtain, near, sky: skyPanel, skyMaterial };
}
