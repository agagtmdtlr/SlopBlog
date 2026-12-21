import { PostProgram, type ScreenPass } from '../../../render';
import type { DepthOfFieldValues } from '../passes/depthOfField/params';
import shader from './depthOfField.wgsl?raw';

const PROGRAM = new PostProgram({
  label: 'depthOfField',
  textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }],
  params: [
    /** 카메라 near, far */
    { name: 'camera', type: 'vec2f' },
    /** 초점 구간의 디옵터(1/거리): x는 먼 쪽, y는 가까운 쪽 */
    { name: 'focus', type: 'vec2f' },
    /** 디옵터 차이 1당 흐림 반지름 (픽셀) */
    { name: 'scale', type: 'f32' },
    { name: 'maxRadius', type: 'f32' },
  ],
  defines: { SAMPLES: 72 },
  shader,
});

/** 피사계 심도 모듈 (gpu판). 콘텐츠가 매 프레임 초점 구간을 넣는다 */
export interface DepthOfFieldGpuPass extends ScreenPass {
  /** 선명한 구간: 카메라 시선 방향으로 잰 가장 가까운·먼 거리 (월드 단위) */
  setFocus(near: number, far: number): void;
  /** 흐림 반지름에 곱한다. 기본 1 */
  setBlurScale(scale: number): void;
}

/**
 * 피사계 심도 모듈의 gpu판 (식은 TSL판 `node/passes/depthOfField.ts`와 같다). 표본 수는 만들 때 한 번 읽는다 (`apply: 'reload'`).
 * 메인 패스 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에 둔다.
 */
export function createDepthOfFieldGpu(values: DepthOfFieldValues): DepthOfFieldGpuPass {
  const samples = Math.max(1, Math.round(values.samples));
  let near = 1;
  let far = 1;
  let blurScale = 1;
  return {
    gpuPass: true,
    name: 'depthOfField',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    setFocus(nearDistance, farDistance) {
      near = nearDistance;
      far = farDistance;
    },
    setBlurScale(s) {
      blurScale = s;
    },
    record(ctx, io) {
      if (!ctx.depth) throw new Error('depthOfField: 체인이 깊이를 주지 않았습니다');
      ctx.post.draw(ctx.graph, {
        program: PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input, depth: ctx.depth },
        defines: { SAMPLES: samples },
        values: {
          camera: [ctx.camera.near, ctx.camera.far],
          focus: [1 / far, 1 / near],
          scale: values.aperture * ctx.size[1] * blurScale,
          maxRadius: values.maxRadius * ctx.size[1] * blurScale,
        },
      });
    },
    dispose() {},
  };
}
