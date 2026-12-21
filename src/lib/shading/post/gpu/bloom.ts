import { PostProgram, type ScreenPass, type TextureHandle } from '../../../render';
import type { BloomValues } from '../passes/bloom/params';

/** 단은 많아야 이만큼 (튜닝 `levels`의 최대) */
const MAX_LEVELS = 8;

// 필터가 모두 좌우상하 대칭이라 TSL판(screenUV)과 같은 자리를 읽는다
const PREFILTER = new PostProgram({
  label: 'bloom.prefilter',
  textures: [{ name: 'input' }],
  params: [
    { name: 'sourceTexel', type: 'vec2f' },
    { name: 'threshold', type: 'f32' },
    { name: 'knee', type: 'f32' },
  ],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let o = params.sourceTexel;
  let c = (inputAt(uv + vec2f(-o.x, -o.y)).rgb + inputAt(uv + vec2f(o.x, -o.y)).rgb + inputAt(uv + vec2f(-o.x, o.y)).rgb + inputAt(uv + vec2f(o.x, o.y)).rgb) * 0.25;
  let peak = max(c.r, max(c.g, c.b));
  var soft = clamp(peak - params.threshold + params.knee, 0.0, params.knee * 2.0);
  soft = soft * soft / (params.knee * 4.0 + 1e-4);
  return vec4f(c * max(soft, peak - params.threshold) / max(peak, 1e-4), 1.0);
}`,
});

/** 한 단 줄이기 (13탭) */
const DOWN = new PostProgram({
  label: 'bloom.down',
  textures: [{ name: 'input' }],
  params: [{ name: 'sourceTexel', type: 'vec2f' }],
  shader: /* wgsl */ `fn tap(uv: vec2f, x: f32, y: f32) -> vec3f {
  return inputAt(uv + vec2f(x, y) * params.sourceTexel).rgb;
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let center = tap(uv, 0.0, 0.0);
  let inner = tap(uv, -1.0, -1.0) + tap(uv, 1.0, -1.0) + tap(uv, -1.0, 1.0) + tap(uv, 1.0, 1.0);
  let cross4 = tap(uv, -2.0, 0.0) + tap(uv, 2.0, 0.0) + tap(uv, 0.0, -2.0) + tap(uv, 0.0, 2.0);
  let corners = tap(uv, -2.0, -2.0) + tap(uv, 2.0, -2.0) + tap(uv, -2.0, 2.0) + tap(uv, 2.0, 2.0);
  return vec4f(center * 0.125 + inner * 0.125 + cross4 * 0.0625 + corners * 0.03125, 1.0);
}`,
});

/** 작은 단을 텐트 필터(9탭)로 키워 이 단의 줄인 그림에 더하기 */
const UP = new PostProgram({
  label: 'bloom.up',
  textures: [{ name: 'input' }, { name: 'base' }],
  params: [
    { name: 'sourceTexel', type: 'vec2f' },
    { name: 'radius', type: 'f32' },
  ],
  shader: /* wgsl */ `fn tap(uv: vec2f, x: f32, y: f32) -> vec3f {
  return inputAt(uv + vec2f(x, y) * params.sourceTexel * params.radius).rgb;
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let tent = tap(uv, 0.0, 0.0) * 4.0
    + (tap(uv, -1.0, 0.0) + tap(uv, 1.0, 0.0) + tap(uv, 0.0, -1.0) + tap(uv, 0.0, 1.0)) * 2.0
    + tap(uv, -1.0, -1.0) + tap(uv, 1.0, -1.0) + tap(uv, -1.0, 1.0) + tap(uv, 1.0, 1.0);
  return vec4f(baseAt(uv).rgb + tent / 16.0, 1.0);
}`,
});

/** 입력에 번진 빛 더하기 (알파는 입력 것 그대로) */
const COMPOSITE = new PostProgram({
  label: 'bloom.composite',
  textures: [{ name: 'input' }, { name: 'bloom' }],
  params: [{ name: 'tint', type: 'vec3f' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  return postOutput(vec4f(scene.rgb + bloomAt(uv).rgb * params.tint, scene.a));
}`,
});

/**
 * 블룸 모듈의 gpu판 (식은 TSL판 `node/passes/bloom.ts`와 같다): 반 크기로 문턱을 넘는 빛만 남기고, 단마다 반씩 줄이고(13탭),
 * 작은 단부터 텐트 필터로 키워 위 단에 더한 합을 입력에 더한다. 단 타깃은 그래프의 임시 타깃(Half-float)이다.
 */
export function createBloomGpu(values: BloomValues): ScreenPass {
  return {
    gpuPass: true,
    name: 'bloom',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      const { graph, post } = ctx;
      const levels = Math.max(1, Math.min(MAX_LEVELS, Math.round(values.levels)));
      const sizes: [number, number][] = [];
      let [width, height] = ctx.size;
      for (let i = 0; i < levels; i++) {
        width = Math.max(1, Math.round(width / 2));
        height = Math.max(1, Math.round(height / 2));
        sizes.push([width, height]);
      }
      const level = (label: string, i: number) => graph.createTexture({ label: `bloom ${label} ${i}`, format: 'rgba16float', size: { width: sizes[i][0], height: sizes[i][1] } });
      const down: TextureHandle[] = sizes.map((_, i) => level('down', i));
      post.draw(graph, {
        program: PREFILTER,
        output: down[0],
        size: sizes[0],
        textures: { input: io.input },
        values: { sourceTexel: [1 / ctx.size[0], 1 / ctx.size[1]], threshold: values.threshold, knee: Math.max(values.knee, 1e-3) },
      });
      for (let i = 1; i < levels; i++) {
        post.draw(graph, { program: DOWN, output: down[i], size: sizes[i], textures: { input: down[i - 1] }, values: { sourceTexel: [1 / sizes[i - 1][0], 1 / sizes[i - 1][1]] } });
      }
      // 작은 단부터 키워 더한다. 맨 아래 단은 줄인 그림 그대로다
      let result = down[levels - 1];
      for (let i = levels - 2; i >= 0; i--) {
        const up = level('up', i);
        post.draw(graph, { program: UP, output: up, size: sizes[i], textures: { input: result, base: down[i] }, values: { sourceTexel: [1 / sizes[i + 1][0], 1 / sizes[i + 1][1]], radius: values.radius } });
        result = up;
      }
      // 단마다 더했으니 단 수로 나눠, 단 수를 바꿔도 밝기가 크게 튀지 않게 한다
      const k = values.intensity / levels;
      post.draw(graph, { program: COMPOSITE, output: io.output, size: ctx.size, textures: { input: io.input, bloom: result }, values: { tint: values.tint.map((c) => c * k) } });
    },
    dispose() {},
  };
}
