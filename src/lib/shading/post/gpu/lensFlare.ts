import { generateMips, PostProgram, type ScreenPass } from '../../../render';
import type { LensFlareValues } from '../passes/lensFlare/params';
import flareShader from './lensFlare.wgsl?raw';

/** 1단계: 밝은 점 그림 (플레어 해상도) */
const BRIGHT = new PostProgram({
  label: 'lensFlare.bright',
  textures: [{ name: 'input' }],
  params: [
    { name: 'sourceTexel', type: 'vec2f' },
    { name: 'threshold', type: 'f32' },
    { name: 'softness', type: 'f32' },
  ],
  shader: /* wgsl */ `fn brightAt(uv: vec2f) -> vec3f {
  let c = inputAt(uv).rgb;
  let peak = max(c.r, max(c.g, c.b));
  return c * smoothstep(params.threshold, params.threshold + params.softness, peak);
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let o = params.sourceTexel;
  let sum = brightAt(uv + vec2f(-o.x, -o.y)) + brightAt(uv + vec2f(o.x, -o.y)) + brightAt(uv + vec2f(-o.x, o.y)) + brightAt(uv + vec2f(o.x, o.y));
  // 4 픽셀 중 하나만 밝아도 흐려지지 않게 평균 대신 가장 밝은 쪽에 무게를 준다
  return vec4f(sum * 0.5, 1.0);
}`,
});

/** 2단계: 플레어 빛 모으기 */
const FLARE = new PostProgram({
  label: 'lensFlare.flare',
  textures: [{ name: 'bright' }],
  params: [
    { name: 'aspect', type: 'f32' },
    { name: 'rays', type: 'f32' },
    { name: 'rayAngle', type: 'f32' },
    { name: 'rayLength', type: 'f32' },
    { name: 'rayIntensity', type: 'f32' },
    { name: 'rayRainbow', type: 'f32' },
    { name: 'glow', type: 'f32' },
    { name: 'ghostCount', type: 'f32' },
    { name: 'ghostSpacing', type: 'f32' },
    { name: 'ghostIntensity', type: 'f32' },
    { name: 'haloWidth', type: 'f32' },
    { name: 'haloIntensity', type: 'f32' },
    { name: 'chroma', type: 'f32' },
  ],
  shader: flareShader,
});

/** 3단계: 입력에 더하기 */
const COMPOSITE = new PostProgram({
  label: 'lensFlare.composite',
  textures: [{ name: 'input' }, { name: 'flare' }],
  params: [{ name: 'tint', type: 'vec3f' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  return postOutput(vec4f(scene.rgb + flareAt(uv).rgb * params.tint, scene.a));
}`,
});

/**
 * 렌즈 플레어 모듈의 gpu판 (식은 TSL판 `node/passes/lensFlare.ts`와 같다): 밝은 점 그림(밉맵 Half-float, 플레어 해상도)에서
 * 별빛 줄기·번짐·고스트·고리를 모아 입력에 더한다. 밉맵은 render 층 `generateMips`가 GPU에서 만든다.
 */
export function createLensFlareGpu(values: LensFlareValues): ScreenPass {
  return {
    gpuPass: true,
    name: 'lensFlare',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      const { graph, post } = ctx;
      const size: [number, number] = [Math.max(1, Math.round(ctx.size[0] * values.resolution)), Math.max(1, Math.round(ctx.size[1] * values.resolution))];
      const bright = graph.createTexture({ label: 'lensFlare bright', format: 'rgba16float', size: { width: size[0], height: size[1] }, mips: 'full' });
      const flare = graph.createTexture({ label: 'lensFlare flare', format: 'rgba16float', size: { width: size[0], height: size[1] } });
      post.draw(graph, {
        program: BRIGHT,
        output: bright,
        size,
        textures: { input: io.input },
        values: { sourceTexel: [1 / ctx.size[0], 1 / ctx.size[1]], threshold: values.threshold, softness: values.softness },
      });
      generateMips(post, graph, bright, size);
      post.draw(graph, {
        program: FLARE,
        output: flare,
        size,
        textures: { bright },
        values: {
          aspect: ctx.size[0] / ctx.size[1],
          rays: Math.round(values.rays),
          rayAngle: (values.rayAngle * Math.PI) / 180,
          rayLength: values.rayLength,
          rayIntensity: values.rayIntensity,
          rayRainbow: values.rayRainbow,
          glow: values.glow,
          ghostCount: Math.round(values.ghostCount),
          ghostSpacing: values.ghostSpacing,
          ghostIntensity: values.ghostIntensity,
          haloWidth: values.haloWidth,
          haloIntensity: values.haloIntensity,
          chroma: values.chroma,
        },
      });
      post.draw(graph, { program: COMPOSITE, output: io.output, size: ctx.size, textures: { input: io.input, flare }, values: { tint: values.tint.map((c) => c * values.intensity) } });
    },
    dispose() {},
  };
}
