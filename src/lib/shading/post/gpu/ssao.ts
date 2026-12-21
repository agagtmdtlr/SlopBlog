import { PostProgram, type ScreenPass } from '../../../render';
import type { SsaoValues } from '../passes/ssao/params';
import common from './ssaoCommon.wgsl?raw';
import gatherShader from './ssao.wgsl?raw';

/** 셋 모두 읽는 값 */
const COMMON_PARAMS = [
  { name: 'projectionInverse', type: 'mat4x4f' },
  /** near, far */
  { name: 'camera', type: 'vec2f' },
] as const;

/** 1단계: 가림 값 모으기 (작은 그림) */
const GATHER = new PostProgram({
  label: 'ssao.gather',
  textures: [{ name: 'depth', sample: 'unfilterable' }],
  params: [
    ...COMMON_PARAMS,
    { name: 'projection', type: 'mat4x4f' },
    { name: 'occlusionTexel', type: 'vec2f' },
    { name: 'texelSpread', type: 'f32' },
    { name: 'radius', type: 'f32' },
    { name: 'bias', type: 'f32' },
    { name: 'power', type: 'f32' },
  ],
  defines: { SAMPLES: 16 },
  shader: `${common}\n${gatherShader}`,
});

/** 2단계: 같은 작은 크기로 4 × 4 흐림 (거리가 다른 표본은 덜 섞는다) */
const BLUR = new PostProgram({
  label: 'ssao.blur',
  textures: [{ name: 'depth', sample: 'unfilterable' }, { name: 'occlusion' }],
  params: [...COMMON_PARAMS, { name: 'occlusionTexel', type: 'vec2f' }, { name: 'blurDepth', type: 'f32' }],
  shader: /* wgsl */ `${common}
@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let center = occlusionNearest(uv);
  let centerDistance = unpackDistance(center.gb);
  var sum = 0.0;
  var weight = 0.0;
  for (var y = -2; y < 2; y++) {
    for (var x = -2; x < 2; x++) {
      let tap = occlusionNearest(uv + vec2f(f32(x), f32(y)) * params.occlusionTexel);
      let w = depthWeight(unpackDistance(tap.gb), centerDistance, params.blurDepth);
      sum += tap.r * w;
      weight += w;
    }
  }
  return vec4f(sum / max(weight, 1e-5), center.gb, 1.0);
}`,
});

/** 3단계: 화면 크기로 키워 입력에 곱한다 (둘레 작은 텍셀 넷을 쌍선형·거리 무게로) */
const COMPOSITE = new PostProgram({
  label: 'ssao.composite',
  textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }, { name: 'occlusion' }],
  params: [...COMMON_PARAMS, { name: 'occlusionSize', type: 'vec2f' }, { name: 'blurDepth', type: 'f32' }, { name: 'intensity', type: 'f32' }],
  shader: /* wgsl */ `${common}
@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  let centerDistance = select(-viewPosition(uv).z, params.camera.y, depthAt(uv).r >= 1.0);
  let size = params.occlusionSize;
  let pos = uv * size - 0.5;
  let base = floor(pos);
  let f = pos - base;
  var sum = 0.0;
  var weight = 0.0;
  for (var i = 0; i < 4; i++) {
    let offset = vec2f(f32(i & 1), f32(i >> 1u));
    let at = (clamp(base + offset, vec2f(0.0), size - 1.0) + 0.5) / size;
    let tap = occlusionNearest(at);
    let bilinear = mix(vec2f(1.0) - f, f, offset);
    let w = bilinear.x * bilinear.y * depthWeight(unpackDistance(tap.gb), centerDistance, params.blurDepth) + 1e-4;
    sum += tap.r * w;
    weight += w;
  }
  let seen = sum / weight;
  return postOutput(vec4f(scene.rgb * mix(1.0, seen, params.intensity), scene.a));
}`,
});

/**
 * 화면 공간 둘레 빛 가림(SSAO) 모듈의 gpu판 (식은 TSL판 `node/passes/ssao.ts`와 같다): 깊이로 가림 값과 뷰 거리를 작은 그림(RGBA8)에 모으고,
 * 거리를 따르는 4 × 4 흐림으로 무늬를 지운 뒤, 화면 크기에서 둘레 텍셀 넷을 거리 무게로 섞어 키워 입력에 곱한다. 표본 수는 만들 때 한 번 읽는다.
 */
export function createSsaoGpu(values: SsaoValues): ScreenPass {
  const samples = Math.max(1, Math.round(values.samples));
  return {
    gpuPass: true,
    name: 'ssao',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      if (!ctx.depth) throw new Error('ssao: 체인이 깊이를 주지 않았습니다');
      const { graph, post, camera } = ctx;
      const width = Math.max(1, Math.round(ctx.size[0] * values.resolution));
      const height = Math.max(1, Math.round(ctx.size[1] * values.resolution));
      const size: [number, number] = [width, height];
      const occlusion = graph.createTexture({ label: 'ssao occlusion', format: 'rgba8unorm', size: { width, height } });
      const blurred = graph.createTexture({ label: 'ssao blurred', format: 'rgba8unorm', size: { width, height } });
      const inverse = camera.projection.clone().invert();
      const common = { projectionInverse: inverse.elements, camera: [camera.near, camera.far] };
      post.draw(graph, {
        program: GATHER,
        output: occlusion,
        size,
        textures: { depth: ctx.depth },
        defines: { SAMPLES: samples },
        values: {
          ...common,
          projection: camera.projection.elements,
          occlusionTexel: [1 / width, 1 / height],
          texelSpread: (2 * inverse.elements[5]) / height,
          radius: values.radius,
          bias: values.bias,
          power: values.power,
        },
      });
      post.draw(graph, { program: BLUR, output: blurred, size, textures: { depth: ctx.depth, occlusion }, values: { ...common, occlusionTexel: [1 / width, 1 / height], blurDepth: values.blurDepth } });
      post.draw(graph, {
        program: COMPOSITE,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input, depth: ctx.depth, occlusion: blurred },
        values: { ...common, occlusionSize: size, blurDepth: values.blurDepth, intensity: values.intensity },
      });
    },
    dispose() {},
  };
}
