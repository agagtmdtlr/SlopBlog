import { PostProgram, type ScreenPassContext, type ScreenPassIO } from '../../../render';
import type { DepthOfFieldEdgeValues, DepthOfFieldValues } from '../passes/depthOfField/params';
import common from './depthOfFieldSoftCommon.wgsl?raw';

/** 흐림 크기를 셈하는 값 (`depthOfFieldSoftCommon.wgsl`) */
const CIRCLE_PARAMS = [
  /** 카메라 near, far */
  { name: 'camera', type: 'vec2f' },
  /** 초점 구간의 디옵터(1/거리): x는 먼 쪽, y는 가까운 쪽 */
  { name: 'focus', type: 'vec2f' },
  /** 화면 가장자리 흐림: 가로·세로 배율, 시작, 폭의 역수 */
  { name: 'edge', type: 'vec4f' },
  /** 디옵터 차이 1당 흐림 반지름, 가장자리가 더하는 반지름, 가장 큰 반지름 (화면 높이에 대한 몫) */
  { name: 'aperture', type: 'f32' },
  { name: 'edgeBlur', type: 'f32' },
  { name: 'maxRadius', type: 'f32' },
] as const;

/** 1단계: 줄인 색 + 흐림 크기(알파). 텍셀이 덮는 네 자리 가운데 가장 가까운 것의 크기를 남기고 크기가 비슷한 색만 섞는다 (경계 번짐 막기) */
const SHRINK = new PostProgram({
  label: 'depthOfField.shrink',
  textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }],
  params: [...CIRCLE_PARAMS],
  shader: /* wgsl */ `${common}
@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  var colors: array<vec3f, 4>;
  var circles: array<f32, 4>;
  var nearest = 1.0;
  for (var i = 0; i < 4; i++) {
    let at = uv + (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * 0.5 * params.texel;
    colors[i] = inputAt(at).rgb;
    circles[i] = circleAt(at);
    nearest = min(nearest, circles[i]);
  }
  var sum = vec3f(0.0);
  var weight = 0.0;
  for (var i = 0; i < 4; i++) {
    let w = 1.0 / (1.0 + abs(circles[i] - nearest) * params.resolution.y * 4.0);
    sum += colors[i] * w;
    weight += w;
  }
  return vec4f(sum / weight, nearest);
}`,
});

/** 2단계: 칸(TILE 텍셀)마다 둘레에서 가장 크게 흐린 앞쪽 것의 반지름. 앞의 흐린 것이 선명한 곳 위로 번질 거리다 */
const TILE = 8;
const TILES = new PostProgram({
  label: 'depthOfField.tiles',
  textures: [{ name: 'small' }],
  params: [
    /** 둘러볼 반지름 (uv) */
    { name: 'reach', type: 'vec2f' },
  ],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  var nearest = 0.0;
  for (var y = 0; y < 8; y++) {
    for (var x = 0; x < 8; x++) {
      let at = uv + (vec2f(f32(x), f32(y)) / 3.5 - 1.0) * params.reach;
      nearest = min(nearest, smallNearest(clamp(at, vec2f(0.0), vec2f(1.0))).a);
    }
  }
  return vec4f(-nearest, 0.0, 0.0, 1.0);
}`,
});

/**
 * 3단계: 줄인 그림에서 원판 모으기. 표본 하나는 제 흐림 원 넓이에 색을 고르게 뿌린다고 보고 무게를 준다 (모자란 몫은 가운데 색).
 * 2 × 2 텍셀이 원판을 90도씩 돌려 나눠 맡고, 4단계가 2 × 2로 섞어 무늬를 지운다. 알파는 앞의 흐린 것이 덮은 몫이다
 */
const GATHER = new PostProgram({
  label: 'depthOfField.gather',
  textures: [{ name: 'small' }, { name: 'tiles' }],
  defines: { SAMPLES: 32 },
  shader: /* wgsl */ `const GOLDEN_ANGLE = 2.39996323;
@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let center = smallNearest(uv);
  let height = params.resolution.y;
  let own = center.a * height;
  let reach = max(abs(own), tilesAt(uv).r * height);
  if (reach < 0.75) {
    return vec4f(center.rgb, 0.0);
  }
  let turn = u32(p.position.x) % 2u + (u32(p.position.y) % 2u) * 2u;
  let count = f32(SAMPLES);
  // 표본 사이 간격만큼 원 가장자리를 부드럽게 한다
  let soft = max(0.5, reach / sqrt(count));
  var sum = vec3f(0.0);
  var total = 0.0;
  var covered = 0.0;
  for (var i = 0; i < SAMPLES; i++) {
    let radius = reach * sqrt((f32(i) + (f32(turn) + 0.5) * 0.25) / count);
    let angle = f32(i) * GOLDEN_ANGLE + f32(turn) * 1.57079633;
    let at = clamp(uv + vec2f(cos(angle), sin(angle)) * radius * params.texel, params.texel * 0.5, 1.0 - params.texel * 0.5);
    let tap = smallNearest(at);
    let circle = tap.a * height;
    // 가운데보다 먼 것은 가운데의 원만큼만 섞는다: 선명한 것 위로는 번지지 않고, 앞의 흐린 것 가장자리에서는 비쳐 보인다
    let spread = select(abs(circle), abs(own), circle > own);
    let area = min(8.0, (reach * reach) / max(spread * spread, 0.25));
    let w = (1.0 - smoothstep(spread - soft * 0.5, spread + soft * 0.5, radius)) * area;
    sum += tap.rgb * w;
    total += w;
    covered += w * smoothstep(0.5, 2.0, own - circle) * step(circle, 0.0);
  }
  let rest = max(count - total, 0.0) + 1.0;
  return vec4f((sum + center.rgb * rest) / (total + rest), clamp(covered / count, 0.0, 1.0));
}`,
});

/** 4단계: 화면 크기에서 선명한 입력과 흐린 그림을 픽셀의 흐림 크기로 섞는다 */
const COMPOSITE = new PostProgram({
  label: 'depthOfField.composite',
  textures: [{ name: 'input' }, { name: 'depth', sample: 'unfilterable' }, { name: 'blurred' }],
  params: [...CIRCLE_PARAMS, { name: 'smallTexel', type: 'vec2f' }],
  shader: /* wgsl */ `${common}
@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let sharp = inputAt(uv);
  var soft = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    soft += blurredAt(uv + (vec2f(f32(i & 1), f32(i >> 1u)) - 0.5) * params.smallTexel) * 0.25;
  }
  // 흐림 원이 줄인 그림의 한 텍셀쯤 되면 흐린 그림으로 다 넘어간다
  let texels = abs(circleAt(uv)) / params.smallTexel.y;
  let share = max(smoothstep(0.2, 1.1, texels), smoothstep(0.02, 0.35, soft.a));
  return postOutput(vec4f(mix(sharp.rgb, soft.rgb, share), sharp.a));
}`,
});

/** 흐린 그림의 가장 큰 높이 (픽셀). 화면이 커도 흐림을 모으는 값이 늘지 않는다 */
const MAX_BLUR_HEIGHT = 540;

/** 흐림을 모으는 그림의 크기: 화면의 반, 높이는 `MAX_BLUR_HEIGHT`까지 */
export function blurSize([width, height]: readonly [number, number]): [number, number] {
  const scale = Math.min(0.5, MAX_BLUR_HEIGHT / height);
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/**
 * 화면 가장자리 흐림의 자. 가운데가 0이고 짧은 쪽 끝이 1보다 조금 작거나 같다: 짧은 쪽과 긴 쪽의 기하 평균을 1로 두되 높이를 넘지 않아
 * 넓은 화면은 높이로, 세로로 긴 휴대폰은 폭 쪽으로 좁혀 잰다.
 */
export function edgeScale(aspect: number): [number, number] {
  const unit = Math.min(1, Math.sqrt(aspect));
  return [aspect / unit, 1 / unit];
}

export interface SoftFocus {
  readonly near: number;
  readonly far: number;
  /** 디옵터 차이 1당 흐림 반지름 (화면 높이에 대한 몫) */
  readonly aperture: number;
  readonly blurScale: number;
  readonly samples: number;
}

/** 부드러운 길 한 프레임: 줄이기 → 앞쪽 칸 → 모으기 → 섞기 */
export function recordSoftDepthOfField(ctx: ScreenPassContext, io: ScreenPassIO, values: DepthOfFieldValues & Partial<DepthOfFieldEdgeValues>, focus: SoftFocus): void {
  const { graph, post, camera } = ctx;
  const depth = ctx.depth!;
  const small = blurSize(ctx.size);
  const [width, height] = small;
  const tiles: [number, number] = [Math.ceil(width / TILE), Math.ceil(height / TILE)];
  const maxRadius = values.maxRadius * focus.blurScale;
  const circle = {
    camera: [camera.near, camera.far],
    focus: [1 / focus.far, 1 / focus.near],
    edge: [...edgeScale(ctx.size[0] / ctx.size[1]), values.edgeStart ?? 0, 1 / Math.max(1e-3, values.edgeWidth ?? 1)],
    aperture: focus.aperture,
    edgeBlur: (values.edgeBlur ?? 0) * focus.blurScale,
    maxRadius,
  };
  const target = (label: string, size: readonly [number, number], format: GPUTextureFormat) => graph.createTexture({ label: `depthOfField ${label}`, format, size: { width: size[0], height: size[1] } });
  const shrunk = target('small', small, 'rgba16float');
  const nearTiles = target('tiles', tiles, 'r16float');
  const blurred = target('blurred', small, 'rgba16float');
  // 번질 수 있는 가장 먼 거리 + 칸 하나 (칸 사이를 쌍선형으로 읽는다)
  const reach = [(maxRadius * height + TILE) / width, maxRadius + TILE / height];
  post.draw(graph, { program: SHRINK, output: shrunk, size: small, textures: { input: io.input, depth }, values: circle });
  post.draw(graph, { program: TILES, output: nearTiles, size: tiles, textures: { small: shrunk }, values: { reach } });
  post.draw(graph, { program: GATHER, output: blurred, size: small, textures: { small: shrunk, tiles: nearTiles }, defines: { SAMPLES: focus.samples } });
  post.draw(graph, { program: COMPOSITE, output: io.output, size: ctx.size, textures: { input: io.input, depth, blurred }, values: { ...circle, smallTexel: [1 / width, 1 / height] } });
}
