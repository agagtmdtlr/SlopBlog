import { PostProgram, type ScreenPass } from '../../../render';
import { filmLookUnit } from '../passes/filmLook/params';
import type { RetroValues } from '../passes/retro/params';
import shader from './retro.wgsl?raw';

const PROGRAM = new PostProgram({
  label: 'retro',
  textures: [{ name: 'input' }],
  params: [
    { name: 'dither', type: 'vec3f' },
    { name: 'clock', type: 'f32' },
    { name: 'unit', type: 'f32' },
    { name: 'aberration', type: 'f32' },
    { name: 'bleed', type: 'f32' },
    { name: 'softness', type: 'f32' },
    { name: 'jitter', type: 'f32' },
  ],
  shader,
});

/** 레트로 열화 모듈 (gpu판) */
export interface RetroGpuPass extends ScreenPass {
  setClock(seconds: number): void;
  setStill(still: boolean): void;
}

/** 레트로 열화 모듈의 gpu판 (linear, 식은 TSL판 `node/passes/retro.ts`와 같다) */
export function createRetroGpu(values: RetroValues): RetroGpuPass {
  let time = 0;
  let still = false;
  return {
    gpuPass: true,
    name: 'retro',
    kind: 'linear',
    warps: true,
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      time = seconds;
    },
    setStill(value) {
      still = value;
    },
    record(ctx, io) {
      ctx.post.draw(ctx.graph, {
        program: PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input },
        values: {
          clock: time,
          unit: filmLookUnit(ctx.size[0], ctx.size[1], values.unitHeight),
          aberration: values.aberration,
          bleed: values.bleed,
          softness: values.softness,
          jitter: still ? 0 : values.jitter,
          dither: [values.levels, values.dither, values.ditherPixels],
        },
      });
    },
    dispose() {},
  };
}
