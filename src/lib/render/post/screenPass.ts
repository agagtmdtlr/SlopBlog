import type { GpuContext } from '../../gpu';
import type { Camera } from '../../scene';
import type { RenderGraph, TextureHandle } from '../renderGraph';
import type { PlanPass } from './passPlan';
import type { PostRunner } from './postRunner';

/**
 * gpu 길의 후처리 모듈이 그릴 때 받는 것 (docs/lib/render.md "후처리", 계획 "핵심 객체"의 `ScreenPass`).
 * three 길 `NodePassContext`와 같은 자리다: 크기·깊이·카메라. 장치는 `post`(그리기)와 `gpu`(모듈이 지키는 텍스처를 만들 때)로만 만진다.
 */
export interface ScreenPassContext {
  readonly gpu: GpuContext;
  readonly graph: RenderGraph;
  /** 후처리 셰이더를 그래프에 그리는 쪽 */
  readonly post: PostRunner;
  /** 이 모듈이 그리는 픽셀 크기 (내부 해상도면 그리기 버퍼보다 작을 수 있다) */
  readonly size: readonly [number, number];
  /**
   * 메인 패스 깊이를 푼 `r32float` 그림 (NDC 깊이 0~1, 메인 패스 크기). 켜진 모듈 중 `needsDepth`가 있을 때만 있다.
   * 셰이더에서는 `unfilterable` 자리로 읽는다 (`<이름>At(uv)`가 가장 가까운 텍셀).
   */
  readonly depth: TextureHandle | null;
  /** 메인 카메라 (깊이 0~1 투영, `near`·`far`·`fovY`) */
  readonly camera: Camera;
}

/** 모듈 하나의 입출력 */
export interface ScreenPassIO {
  /** 앞 모듈의 결과(또는 메인 패스). Half-float 선형. 다음 모듈이 밉맵을 읽지 않으면 밉이 없다 */
  readonly input: TextureHandle;
  /** 쓸 곳. 캔버스면 `PostRunner`가 sRGB로 바꿔 쓴다 */
  readonly output: TextureHandle;
}

/**
 * gpu 길의 후처리 모듈 하나 (docs/lib/render.md "후처리"). 성질·순서 규칙(`PlanPass`, `passPlan.ts`)과 `post.chain` 튜닝은 three 길과 같고,
 * 그리기만 다르다: `record`가 이번 프레임 그릴 셰이더를 그래프에 더한다. 체인은 모듈을 빌려 쓰기만 한다.
 * 새 효과 = 이것 하나 (셰이더는 `PostProgram`으로).
 */
export interface ScreenPass extends PlanPass {
  /** 표지 (three 길 `NodeScreenPass.tsl`와 헷갈리지 않게) */
  readonly gpuPass: true;
  /** `io.input`을 읽어 `io.output`에 쓰는 그리기들을 그래프에 더한다 */
  record(ctx: ScreenPassContext, io: ScreenPassIO): void;
  /** 모듈이 지키는 텍스처를 놓는다 */
  dispose(): void;
}
