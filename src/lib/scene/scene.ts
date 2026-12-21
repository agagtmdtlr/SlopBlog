import { Node, type NodeKind } from './node';

/**
 * 장면 뿌리 (docs/lib/scene.md). 콘텐츠가 render 층 창구(`RenderContext.addScene`)에 더하고, 더한 차례대로 같은 메인 패스에 그린다
 * (three 길의 층 `addLayer`와 같은 자리). render 층이 프레임마다 `updateWorld`를 부른다.
 */
export class Scene extends Node {
  override readonly kind: NodeKind = 'scene';
}
