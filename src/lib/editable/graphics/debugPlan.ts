import { AdditiveBlending, type Material, type Object3D } from 'three';
import type { RenderMode } from '..';

export { debugLightColor } from '../debugLight';

/** 편집기 렌더 모드에서 무엇을 어떻게 그릴지 (`debugView.ts`). GPU 없이 시험한다 */

/** 메시 하나를 이 모드에서 어떻게 그릴지 */
export type DebugDraw = 'keep' | 'hide' | 'swap';

/** 노드 재질의 정점 노드 (three.js `NodeMaterial`) */
export type DebugMaterial = Material & { positionNode?: unknown; vertexNode?: unknown };

/**
 * 그리는 방식을 고른다 (GPU 없이 시험한다). 추상화에서 숨는 것(`userData.layoutHidden`)은 와이어·노멀에서도 숨기되,
 * 모양을 볼 것(창밖 풍경)은 `userData.debugDrawn`으로 그리게 한다. 노멀은 면을 불투명하게 칠하므로 뒤를 봐야 하는 유리(`userData.debugClear`)는 숨긴다
 */
export function planDebugDraw(object: Object3D, mode: RenderMode): DebugDraw {
  const kind = object as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; material?: Material | Material[] };
  if (mode === 'lit') return 'keep';
  if (mode === 'lighting') return kind.isPoints ? 'hide' : 'keep';
  if (!kind.isMesh || !kind.material) return kind.isPoints || kind.isLine || kind.isSprite ? 'hide' : 'keep';
  if (object.userData.layoutHidden && !object.userData.debugDrawn) return 'hide';
  if (mode === 'normals' && object.userData.debugClear) return 'hide';
  const materials = Array.isArray(kind.material) ? kind.material : [kind.material];
  if (materials.some((m) => m.blending === AdditiveBlending || (m as DebugMaterial).vertexNode)) return 'hide';
  return 'swap';
}
