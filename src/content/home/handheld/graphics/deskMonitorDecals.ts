import { Group, Mesh, type Material } from 'three';
import { MONITOR } from './deskMonitor';
import { drawMonitorDecalAtlas } from './monitorDecalArt';
import { MONITOR_DECALS, buildDecalGeometry } from './monitorDecals';
import { finish } from './studentDesk';
import { canvasImage } from './canvasTexture';

/**
 * 모니터 겉면 스티커·포스트잇 (docs/content/home/crtMonitor.md "스티커·포스트잇").
 * 모니터마다 메시 하나(그리기 하나)이고, 그림 한 장·재질 하나를 모든 모니터가 함께 쓴다. 그림자는 드리우지 않는다 (붙은 종이라 거의 안 보인다).
 * 꼭짓점은 미터(블렌더 좌표 = 모니터 그룹 좌표)라 모델과 같은 배율 `MONITOR.scale`로 키운다.
 */
export const DECAL_MATERIAL = { roughness: 0.55, boost: 1.5, fill: 2.2, alphaTest: 0.5 } as const;

let shared: Material | null = null;

function decalMaterial(): Material | null {
  if (shared) return shared;
  const canvas = drawMonitorDecalAtlas();
  if (!canvas) return null;
  // 모니터 겉면 바로 위에 붙어 있어 깊이 싸움이 나지 않게 앞으로 조금 당긴다 (`depthOffset`)
  const material = finish({ ...DECAL_MATERIAL, map: canvasImage(canvas, { anisotropy: 4 }), wear: 'paper', depthOffset: -2 });
  shared = material;
  return material;
}

/** 배치 이름(`monitor`, `monitor2`)의 스티커 묶음. 붙일 것이 없거나 그릴 문서가 없으면(테스트) null */
export function createMonitorDecals(id: string): Group | null {
  const set = MONITOR_DECALS[id];
  if (!set) return null;
  const material = decalMaterial();
  if (!material) return null;
  const mesh = new Mesh(buildDecalGeometry(set), material);
  mesh.name = `monitor_decals_${id}`;
  mesh.receiveShadow = true;
  const group = new Group();
  group.name = `monitorDecals:${id}`;
  group.scale.setScalar(MONITOR.scale);
  group.add(mesh);
  return group;
}
