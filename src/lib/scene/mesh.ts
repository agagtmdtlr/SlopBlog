import type { Geometry } from '../geometry';
import type { Material } from './material';
import { Node, type NodeKind } from './node';

/**
 * 모양 하나를 재질 하나로 그리는 노드 (docs/lib/scene.md). render 층이 그리기 하나(`DrawItem`)로 바꾼다.
 * 지오메트리·재질은 바꿔 끼워도 된다 (render 층은 프레임마다 읽고, GPU 짝은 그 객체와 `version`으로 찾는다).
 */
export class Mesh extends Node {
  override readonly kind: NodeKind = 'mesh';
  /** 경계 구가 화면 밖이면 그리지 않는다 */
  frustumCulled = true;
  /** 그림자 기능(`ShadowFeature`)의 깊이 그림에 그린다 */
  castShadow = false;
  /** 재질이 해 그림자를 받는다 (객체 uniform `object.flags.x`) */
  receiveShadow = false;

  constructor(
    public geometry: Geometry,
    public material: Material,
    name = '',
  ) {
    super(name);
  }
}
