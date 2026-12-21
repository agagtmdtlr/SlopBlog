import { PostProgram, type ScreenPass } from '../../../render';
import { filmLookUnit, type FilmLookValues } from '../passes/filmLook/params';
import shader from './filmLook.wgsl?raw';

const PROGRAM = new PostProgram({
  label: 'filmLook',
  textures: [{ name: 'input' }],
  params: [
    { name: 'clock', type: 'f32' },
    { name: 'unit', type: 'f32' },
    { name: 'grain', type: 'vec2f' },
    { name: 'scanline', type: 'f32' },
    { name: 'vignette', type: 'f32' },
    { name: 'flicker', type: 'f32' },
    { name: 'tracking', type: 'vec2f' },
    { name: 'wash', type: 'vec4f' },
  ],
  shader,
});

/** 필름 룩 모듈 (gpu판) */
export interface FilmLookGpuPass extends ScreenPass {
  setClock(seconds: number): void;
}

/** 필름 룩 모듈의 gpu판 (display, 식은 TSL판 `node/passes/filmLook.ts`와 같다) */
export function createFilmLookGpu(values: FilmLookValues): FilmLookGpuPass {
  let time = 0;
  return {
    gpuPass: true,
    name: 'filmLook',
    kind: 'display',
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      time = seconds;
    },
    record(ctx, io) {
      ctx.post.draw(ctx.graph, {
        program: PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input },
        values: {
          clock: time,
          unit: filmLookUnit(ctx.size[0], ctx.size[1], values.scanlineHeight),
          grain: [values.grain, values.grainPixels],
          scanline: values.scanline,
          vignette: values.vignette,
          flicker: values.flicker,
          tracking: [values.tracking, values.trackingSpeed],
          wash: [...values.washColor, values.washAmount],
        },
      });
    },
    dispose() {},
  };
}
