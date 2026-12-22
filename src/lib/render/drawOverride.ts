import type { Material, Node } from '../scene';
import type { MaterialState } from './materialType';

/**
 * 메인 패스의 그리기를 바꿔 그린다 (편집기 렌더 모드, docs/tools/editor/renderModes.md, WebGPU 포팅 단계 7). `RenderContext.override`에 둔다.
 * 깊이만 그리는 보기(그림자 지도)는 늘 원래대로 그린다: 광원 보기에서도 그림자가 그대로다.
 */
export interface DrawOverride {
  /** 참이면 공용 PBR이 같은 회색 흙으로 칠한다 (프레임 uniform `clay`, three 길 `PBR_CLAY`) */
  readonly clay?: boolean;
  /**
   * 이 그리기 대신 그릴 재질. `null`이면 그리지 않고, 받은 재질을 그대로 돌려주면 원래대로 그린다.
   * `state`는 원래 재질의 파이프라인 상태다 (더하는 빛판·반투명을 가리는 데).
   */
  material?(node: Node, material: Material, state: MaterialState): Material | null;
  /** 참이면 바꾼 재질의 그리기를 삼각형 대신 그 변(`line-list`)으로 그린다 */
  readonly lines?: boolean;
}
