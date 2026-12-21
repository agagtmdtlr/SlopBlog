/**
 * 소품마다 방 빛(환경 맵)을 더 받는 배율 (재질의 `roomBoost`). 노을 그늘에 묻히는 소품을 띄우는 꾀라 한곳에 모아 비교해 본다.
 * 2026-12-17 사용자 요청(그늘이 밝다): 방 빛은 그림자가 없어 그늘을 채우므로 배율을 모두 0.7배쯤으로 낮췄다 (1.6 → 1.1, 1.8·1.9 → 1.3,
 * 2.2 → 1.5, 2.4 → 1.7). 그늘 속 소품은 그림자를 드리우는 모니터 화면 빛(`screenShadow.ts`)이 밝힌다.
 * 케이스(`caseMaterial.ts`)는 모니터와 같은 배율이다.
 */
export const ROOM_BOOST = {
  businessCard: 1.1,
  calendar: 1.5,
  cassettes: 1.1,
  clock: 1.1,
  diary: 1.1,
  earphones: 1.1,
  gamepad: 1.1,
  keyboard: 1.3,
  mat: 1.7,
  monitor: 1.7,
  mouse: 1.3,
  mug: 1.3,
  phone: 1.3,
  plant: 1.1,
  powerStrip: 1.1,
  robot: 1.3,
  stationery: 1.1,
  stickyPads: 1.1,
  webcam: 1.3,
} as const;
