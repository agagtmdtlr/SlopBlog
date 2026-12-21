import { PostProgram, type ScreenPass } from '../../../render';
import { filmLookUnit } from '../passes/filmLook/params';
import type { WatercolorValues } from '../passes/watercolor/params';
import shader from './watercolor.wgsl?raw';

const PROGRAM = new PostProgram({
  label: 'watercolor',
  textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }],
  params: [
    { name: 'paper', type: 'vec3f' },
    { name: 'unit', type: 'f32' },
    { name: 'shadowTint', type: 'vec3f' },
    { name: 'radius', type: 'f32' },
    { name: 'edge', type: 'f32' },
    { name: 'edgeWidth', type: 'f32' },
    { name: 'saturation', type: 'f32' },
    { name: 'wash', type: 'f32' },
    { name: 'shadowTintAmount', type: 'f32' },
    { name: 'grain', type: 'f32' },
    { name: 'grainSize', type: 'f32' },
    { name: 'granulation', type: 'f32' },
    { name: 'wobble', type: 'f32' },
    { name: 'wobbleSize', type: 'f32' },
    { name: 'backgroundOnly', type: 'f32' },
  ],
  shader,
});

/** 수채화 모듈의 gpu판 (linear, `warps`·`needsDepth`. 식은 TSL판 `node/passes/watercolor.ts`와 같다) */
export function createWatercolorGpu(values: WatercolorValues): ScreenPass {
  return {
    gpuPass: true,
    name: 'watercolor',
    kind: 'linear',
    warps: true,
    // 종이 결을 배경에만 입힐 때 깊이를 읽는다. 스스로 휘는 모듈이라 앞의 모듈은 휘지 않아야 한다
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      if (!ctx.depth) throw new Error('watercolor: 체인이 깊이를 주지 않았습니다');
      ctx.post.draw(ctx.graph, {
        program: PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input, depth: ctx.depth },
        values: {
          backgroundOnly: values.grainBackgroundOnly ? 1 : 0,
          unit: filmLookUnit(ctx.size[0], ctx.size[1], values.unitHeight),
          radius: values.radius,
          edge: values.edge,
          edgeWidth: values.edgeWidth,
          saturation: values.saturation,
          paper: values.paper,
          wash: values.wash,
          shadowTint: values.shadowTint,
          shadowTintAmount: values.shadowTintAmount,
          grain: values.grain,
          grainSize: values.grainSize,
          granulation: values.granulation,
          wobble: values.wobble,
          wobbleSize: values.wobbleSize,
        },
      });
    },
    dispose() {},
  };
}
