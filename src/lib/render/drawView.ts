import type { Node } from '../scene';
import { UniformBlock, type GpuBuffer } from '../gpu';
import { Frustum } from '../math';
import type { Vec3 } from '../math/math';
import { FRAME_LAYOUT } from './frameUniforms';
import { RenderQueue } from './renderQueue';

/**
 * 메인 카메라 말고 따로 그리는 보기 하나의 모양 (docs/lib/render/shadows.md "보기"). 기능이 `prepare`에서 `FeaturePrepare.addView`로 부탁한다.
 * 지금은 깊이만 그리는 보기(그림자 지도)다: 그림자를 드리우는 노드(`castShadow`)와 재질(`MaterialState.castShadow`)만 정점 단계로 깊이에 그린다.
 * 새 종류의 보기(반사 카메라, 고르기 번호 그림)는 맛(`flavor`)을 더해 같은 길로 그린다.
 */
export interface DrawViewDesc {
  /** 보기 이름 (프레임 사이에 같은 이름이면 GPU 묶음을 다시 쓴다) */
  readonly name: string;
  readonly flavor: 'depth';
  /** 뷰·투영 (열 우선 16, 깊이 0~1) */
  readonly view: ArrayLike<number>;
  readonly projection: ArrayLike<number>;
  /** 보는 자리 (거리 정렬, `frame.cameraPosition`) */
  readonly position: Vec3;
  readonly near: number;
  readonly far: number;
  readonly depthFormat: GPUTextureFormat;
  /** 파이프라인 깊이 치우침 (정수, 기울기 배율). 그림자 여드름을 줄인다 */
  readonly depthBias?: number;
  readonly slopeBias?: number;
  /** 재질의 면 고르기 대신 쓸 것 (`none`이면 앞뒤를 모두 그린다: 한쪽 면 재질도 깊이에는 양면으로, three 길 `side: DoubleSide` 깊이 재질) */
  readonly cull?: GPUCullMode;
  /** 이 노드들만 그린다 (그림자를 드리우지 않아도. 제목 가림처럼 고른 메시의 깊이). 없으면 그림자를 드리우는 노드 모두 */
  readonly only?: ReadonlySet<Node>;
}

/**
 * 보기 하나의 장치 쪽 상태 (SceneRenderer가 지킨다): 제 프레임 uniform 묶음(투영·뷰·자리만 보기의 것)과 그리기 목록, 고르기 절두체.
 * 기능은 이것을 받아 패스에서 `ViewDrawer.drawView`로 그린다.
 */
export class DrawView {
  readonly queue = new RenderQueue();
  readonly frustum = new Frustum();
  readonly block = new UniformBlock(FRAME_LAYOUT);
  group: GPUBindGroup | null = null;
  /** 이번 프레임에 부탁받았나 (안 받은 보기는 프레임 끝에 놓는다) */
  requested = true;
  draws = 0;
  /** 이번 프레임에 파이프라인이 아직 준비되지 않아 빠진 그리기 수. 0이 아니면 그림이 덜 그려졌다 (`redraw: 'changed'`는 다음 프레임에 다시 그린다) */
  pending = 0;

  constructor(
    public desc: DrawViewDesc,
    readonly buffer: GpuBuffer,
  ) {}
}
