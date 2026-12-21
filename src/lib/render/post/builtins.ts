import type { RenderGraph, TextureHandle } from '../renderGraph';
import { PostProgram } from './postProgram';
import type { PostRunner } from './postRunner';

/**
 * 체인이 쓰는 기본 셰이더 (three 길 `post/node/chain.ts`의 입구 변환·키우기와 같은 식, 메인 패스 깊이 풀기, 밉맵 만들기).
 * 모듈이 아니라 체인의 부품이다.
 */

/** 입력을 그대로 옮긴다 (입구 변환: 밉맵이 없는 메인 타깃을 밉맵이 있는 타깃으로) */
export const COPY_PROGRAM = new PostProgram({
  label: 'post.copy',
  textures: [{ name: 'input' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  return postOutput(inputAt(postUv(p)));
}`,
});

/**
 * 키우기: 작은 그림을 쌍선형으로 읽고 상하좌우 네 이웃과 견줘 조금 선명하게 한다 (이웃의 최솟값~최댓값으로 잘라 테두리에 테가 지지 않게).
 * `sourceTexel`은 작은 그림의 텍셀 크기.
 */
export const UPSCALE_PROGRAM = new PostProgram({
  label: 'post.upscale',
  textures: [{ name: 'input' }],
  params: [
    { name: 'sourceTexel', type: 'vec2f' },
    { name: 'sharpness', type: 'f32' },
  ],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let center = inputAt(uv);
  let n = inputAt(uv + vec2f(0.0, params.sourceTexel.y)).rgb;
  let s = inputAt(uv - vec2f(0.0, params.sourceTexel.y)).rgb;
  let e = inputAt(uv + vec2f(params.sourceTexel.x, 0.0)).rgb;
  let w = inputAt(uv - vec2f(params.sourceTexel.x, 0.0)).rgb;
  let lo = min(center.rgb, min(min(n, s), min(e, w)));
  let hi = max(center.rgb, max(max(n, s), max(e, w)));
  let sharp = center.rgb + (center.rgb * 4.0 - (n + s + e + w)) * 0.25 * params.sharpness;
  return postOutput(vec4f(clamp(sharp, lo, hi), center.a));
}`,
});

/** 메인 패스 깊이(멀티샘플이면 표본 0)를 거르지 않는 `r32float` 그림으로 푼다. 모듈은 이것을 `unfilterable` 자리로 읽는다 */
export const DEPTH_RESOLVE_PROGRAM = new PostProgram({
  label: 'post.depthResolve',
  textures: [{ name: 'depth', sample: 'depth-multisampled' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  return vec4f(textureLoad(depthTexture, vec2i(p.position.xy), 0), 0.0, 0.0, 1.0);
}`,
});

/** 표본이 하나인 메인 패스 깊이를 푼다 */
export const DEPTH_RESOLVE_SINGLE_PROGRAM = new PostProgram({
  label: 'post.depthResolve1',
  textures: [{ name: 'depth', sample: 'depth' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  return vec4f(textureLoad(depthTexture, vec2i(p.position.xy), 0), 0.0, 0.0, 1.0);
}`,
});

/** 밉 한 단계 줄이기: 위 단계를 쌍선형으로 읽는다 (크기가 짝수면 2×2 평균) */
export const DOWNSAMPLE_PROGRAM = new PostProgram({
  label: 'post.mip',
  textures: [{ name: 'source' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  return sourceAt(postUv(p));
}`,
});

/** 밉 단계 수 (1×1까지) */
export const fullMipCount = (width: number, height: number): number => Math.floor(Math.log2(Math.max(1, width, height))) + 1;

/** `handle`(밉 0을 그린 뒤)의 아래 단계를 차례로 채운다. 타깃은 `mips: 'full'`로 만든 것이어야 한다 */
export function generateMips(post: PostRunner, graph: RenderGraph, handle: TextureHandle, size: readonly [number, number]): void {
  const levels = fullMipCount(size[0], size[1]);
  let [w, h] = size;
  for (let mip = 1; mip < levels; mip++) {
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
    post.draw(graph, { program: DOWNSAMPLE_PROGRAM, label: `post.mip ${mip}`, output: handle, outputMip: mip, size: [w, h], textures: { source: { handle, mip: mip - 1 } } });
  }
}
