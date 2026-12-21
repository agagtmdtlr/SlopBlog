import { PostProgram, type ScreenPass } from '../../../render';
import type { LensDistortionValues } from '../passes/lensDistortion/params';
import shader from './lensDistortion.wgsl?raw';

const PROGRAM = new PostProgram({
  label: 'lensDistortion',
  textures: [{ name: 'input' }],
  params: [
    { name: 'edge', type: 'f32' },
    { name: 'chroma', type: 'f32' },
  ],
  shader,
});

/** 렌즈 왜곡 모듈의 gpu판 (식은 TSL판 `node/passes/lensDistortion.ts`와 같다) */
export function createLensDistortionGpu(values: LensDistortionValues): ScreenPass {
  return {
    gpuPass: true,
    name: 'lensDistortion',
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      ctx.post.draw(ctx.graph, { program: PROGRAM, output: io.output, size: ctx.size, textures: { input: io.input }, values: { edge: values.edge, chroma: values.chroma } });
    },
    dispose() {},
  };
}
