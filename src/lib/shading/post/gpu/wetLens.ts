import { TextureUsage, type GpuContext } from '../../../gpu';
import { PostProgram, type ScreenPass } from '../../../render';
import { WET_LENS_NOISE, wetLensNoiseData, type WetLensValues } from '../passes/wetLens/params';
import { GpuOwned } from './owned';

/** `겹 수`의 최댓값 (튜닝 `layers`의 max와 같다) */
const MAX_LAYERS = 8;

const PROGRAM = new PostProgram({
  label: 'wetLens',
  textures: [{ name: 'input' }, { name: 'noise' }],
  params: [
    /** blur, density, chance, refraction */
    { name: 'bead', type: 'vec4f' },
    { name: 'time', type: 'f32' },
    { name: 'layers', type: 'f32' },
  ],
  shader: /* wgsl */ `const TAU = 6.2831853;
const MAX_LAYERS = ${MAX_LAYERS};

/// 노이즈 그림은 되풀이로, 뒤집지 않고 읽는다 (TSL판이 화면 좌표 그대로 읽는다)
fn noiseRepeat(uv: vec2f) -> vec4f {
  return textureSampleLevel(noiseTexture, repeatSampler, uv, 0.0);
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let u = postUv(p);
  let aspect = params.resolution.x / params.resolution.y;
  let bead = params.bead;
  // 젖은 렌즈: 방울 밖은 흐리다 (밉맵 단계를 화면 높이 720 기준으로 맞춘다)
  let blur = max(0.0, bead.x + log2(params.resolution.y / 720.0));
  var color = inputAtLod(u, blur);
  // 방울 모양을 흔드는 변위
  let n = noiseRepeat(u * 0.1).rg;
  let grid = vec2f(aspect * 720.0, 720.0) * bead.y;
  for (var i = 0; i < MAX_LAYERS; i++) {
    // GLSL: for (r = layers; r > 0; r--)
    let r = params.layers - f32(i);
    if (r > 0.0) {
      let x = grid * r;
      let q = u * x * TAU + (n - 0.5) * 2.0;
      let s = sin(q);
      // 방울마다 같은 값을 읽도록 칸 좌표를 반올림한다. r: 켜질지, g: 위상, b: 빠르기
      let d = noiseRepeat(round(u * x - 0.25) / x);
      let t = (s.x + s.y) * max(0.0, 1.0 - fract(params.time * (d.b + 0.1) + d.g) * 2.0);
      if (d.r < (params.layers + 1.0 - r) * bead.z && t > 0.5) {
        let v = -normalize(vec3f(cos(q), mix(0.2, 2.0, t - 0.5)));
        // 방울 속은 법선만큼 비껴 또렷하게 읽는다 (원본의 "가난한 굴절")
        color = inputAtLod(u - v.xy * bead.w, 0.0);
      }
    }
  }
  return postOutput(color);
}`,
});

function noiseTexture(gpu: GpuContext) {
  const { size } = WET_LENS_NOISE;
  const texture = gpu.texture({ width: size, height: size, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'wetLens noise' });
  texture.write(wetLensNoiseData(), size * 4);
  return texture;
}

/** 젖은 렌즈 모듈 (gpu판). 빗방울은 `setTime`의 시각을 따라간다 */
export interface WetLensGpuPass extends ScreenPass {
  setTime(seconds: number): void;
}

/**
 * 젖은 렌즈 모듈의 gpu판 (식은 TSL판 `node/passes/wetLens.ts`와 같다): 방울 밖은 흐리고(입력 밉맵, 체인이 만든다) 맺힌 방울은 또렷하게 비친다.
 * 맺힌 방울은 Élie Michel의 셰이더(CC BY 3.0, 2017)를 옮겨 고친 것이다.
 */
export function createWetLensGpu(values: WetLensValues): WetLensGpuPass {
  const noise = new GpuOwned(noiseTexture);
  let seconds = 0;
  return {
    gpuPass: true,
    name: 'wetLens',
    kind: 'linear',
    warps: true,
    needsMipmaps: true,
    get enabled() {
      return values.enabled;
    },
    setTime(value) {
      seconds = value;
    },
    record(ctx, io) {
      ctx.post.draw(ctx.graph, {
        program: PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input, noise: noise.get(ctx.gpu) },
        values: { bead: [values.blur, values.density, values.chance, values.refraction], time: seconds, layers: values.layers },
      });
    },
    dispose() {
      noise.release();
    },
  };
}
