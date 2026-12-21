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
  /**
   * 인스턴스 버퍼 없이 같은 모양을 이만큼 그린다 (셰이더가 `v.instanceIndex`로 갈라 자리를 만든다: 해시로 짓는 풀·비).
   * 0이면 그리지 않는다. 인스턴스마다 값이 있으면 `InstanceSet`을 쓴다
   */
  instanceCount = 1;

  constructor(
    public geometry: Geometry,
    public material: Material,
    name = '',
  ) {
    super(name);
  }
}
