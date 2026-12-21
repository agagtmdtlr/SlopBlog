import type { MaterialType } from '../../../../lib/render';
import { pbrCoatMaterial } from '../../../../lib/shading/wgsl';
import { DEVICE_HALF_WIDTH, DEVICE_TOP } from '../../objects/device';

/**
 * 이끼 낀 게임기의 gpu 길 재질 타입 (docs/content/overgrown.md "두 그리기 길", 포팅 단계 6). 공용 PBR에 막을 단다:
 * 게임기 플라스틱 `overgrown.device`(이끼·녹물·흙때), 돌·통나무 `overgrown.nature`(위를 보는 면의 이끼), 잎·풀 `overgrown.foliage`(바람).
 * 식은 three 길 TSL판 `shaders/weather.ts`·`shaders/wind.ts`와 같다.
 */

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** 이끼 색과 가장자리 뜯기 (두 막이 함께 쓴다) */
const WEATHER = /* wgsl */ `#import noise
const MOSS_DARK = vec3f(0.045, 0.11, 0.025);
const MOSS_LIGHT = vec3f(0.17, 0.3, 0.06);
const RUST = vec3f(0.34, 0.12, 0.035);
const DIRT = vec3f(0.16, 0.1, 0.06);

fn mossColor(p: vec3f) -> vec3f {
  return mix(MOSS_DARK, MOSS_LIGHT, smoothstep(0.35, 0.7, fbm3(p * 38.0)));
}

// 노이즈로 가장자리를 뜯어 낸 몫. mask가 0.5를 넘는 곳부터 짙어진다
fn ragged(mask: f32, noise: f32) -> f32 {
  let edge = mask + (noise - 0.5) * 0.9;
  return smoothstep(0.5 - 0.12, 0.5 + 0.12, edge);
}
`;

/** 게임기 플라스틱 (`deviceCoat`): `toDevice`는 월드 → 게임기 좌표 행렬 */
export const DEVICE_MATERIAL = pbrCoatMaterial({
  name: 'overgrown.device',
  params: [
    { name: 'toDevice', type: 'mat4x4f', default: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { name: 'moss', type: 'f32', default: 1 },
  ],
  coat: /* wgsl */ `${WEATHER}
fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface {
  let p = (material.toDevice * vec4f(world, 1.0)).xyz;
  let n = (material.toDevice * vec4f(normal, 0.0)).xyz;
  let noise = fbm3(p * 9.0);
  // 앞면은 놀 자리라 낮게만 오른다
  let front = smoothstep(0.5, 0.9, n.z);
  let climb = mix(0.42, 0.17, front);
  let fromGround = 1.0 - p.y / climb;
  let bush = (1.0 - length(p - vec3f(${f(DEVICE_HALF_WIDTH * 0.65)}, ${f(DEVICE_TOP)}, 0.0)) / 0.5) * mix(1.0, 0.55, front);
  let vine = (1.0 - abs(p.x + ${f(DEVICE_HALF_WIDTH)}) / 0.09) * 0.46;
  let ledge = smoothstep(0.6, 0.95, n.y) * 0.62;
  let moss = ragged(max(max(fromGround, bush), max(vine, ledge)), noise) * material.moss;
  // 녹물: 세로로 늘어난 노이즈가 줄기를 만든다
  let across = p.x + p.z;
  let streak = smoothstep(0.52, 0.85, valueNoise2(vec2f(across * 42.0, p.y * 2.2)));
  let belowShelves = smoothstep(0.34, 0.5, p.x) * smoothstep(0.1, 0.35, p.y) * smoothstep(0.98, 0.8, p.y);
  let belowTop = smoothstep(${f(DEVICE_TOP - 0.55)}, ${f(DEVICE_TOP)}, p.y) * mix(0.75, 0.3, front);
  let rust = streak * max(belowShelves, belowTop) * (1.0 - abs(n.y)) * 0.75 * material.moss;
  // 흙때: 이끼 바로 위까지 옅게
  let dirt = smoothstep(0.75, 0.0, p.y) * 0.45 * smoothstep(0.3, 0.75, fbm3(p * 5.0 + 7.0)) * material.moss;
  var base = mix(surface.base, DIRT, dirt);
  base = mix(base, RUST, rust);
  base = mix(base, mossColor(p), moss);
  return CoatSurface(base, mix(surface.roughness, 0.95, max(moss, rust * 0.6)), surface.metallic);
}`,
});

/** 돌·통나무 (`natureCoat`): 위를 보는 면과 땅에 닿은 둘레에 이끼가 앉는다 */
export const NATURE_MATERIAL = pbrCoatMaterial({
  name: 'overgrown.nature',
  params: [{ name: 'moss', type: 'f32', default: 1 }],
  coat: /* wgsl */ `${WEATHER}
fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface {
  let noise = fbm3(world * 8.0);
  let up = smoothstep(0.35, 1.0, dot(normal, vec3f(0.0, 1.0, 0.0))) * 0.6;
  let low = (1.0 - (world.y - 0.04) / 0.2) * 0.8;
  let moss = ragged(max(up, low), noise) * material.moss;
  var base = surface.base * mix(0.72, 1.12, fbm3(world * 21.0));
  base = mix(base, mossColor(world), moss);
  return CoatSurface(base, mix(surface.roughness, 0.95, moss), surface.metallic);
}`,
});

/** 잎·풀 (`windPosition`): 끝(꼭짓점 `uv1.x`, 흔들리는 거리)이 바람에 흔들린다. 그림자 깊이에서는 멈춘 자리다 (three 길과 같다) */
const foliage = pbrCoatMaterial({
  name: 'overgrown.foliage',
  params: [
    { name: 'windTime', type: 'f32', default: 0 },
    { name: 'windStrength', type: 'f32', default: 0 },
  ],
  world: /* wgsl */ `fn pbrWorld(v: VertexIn) -> vec4f {
  let local = (instanceTransform(v) * vec4f(v.position, 1.0)).xyz;
  if (DEPTH_PASS) {
    return object.world * vec4f(local, 1.0);
  }
  let sway = vertexUv1(v).x;
  let at = (object.world * vec4f(local, 1.0)).xyz;
  let along = at.x * 2.6 + at.z * 1.1 + at.y * 0.8;
  let time = material.windTime;
  let gust = smoothstep(-0.2, 1.0, sin(along - time * 1.5));
  let flutter = sin(time * 5.3 + at.x * 23.0 + at.z * 31.0 + at.y * 17.0);
  let push = (gust * 0.9 + flutter * (gust * 0.25 + 0.12)) * material.windStrength * sway;
  return object.world * vec4f(local + vec3f(push, abs(push) * -0.3, push * 0.4), 1.0);
}`,
});

/** 흔들리는 거리를 둘째 uv로 읽는다 */
export const FOLIAGE_MATERIAL: MaterialType = { ...foliage, optionalVertex: [...(foliage.optionalVertex ?? []), 'uv1'] };

/**
 * 조명을 받지 않는 그림 (액정, 제목 스티커): sRGB 그림을 그대로 낸다 (three 길 `MeshBasicMaterial({ map, toneMapped: false })`).
 * `transparent`가 1이면 그림의 알파로 섞고 깊이를 쓰지 않는다.
 */
export const PICTURE_MATERIAL: MaterialType = {
  name: 'overgrown.picture',
  params: [{ name: 'transparent', type: 'f32', default: 0 }],
  textures: [{ name: 'map' }],
  vertex: ['position', 'uv'],
  state: (material) => (material.get('transparent') === 1 ? { bucket: 'transparent', blend: 'alpha', depthWrite: false } : {}),
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.uv = vertexUv(v);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let texel = textureSample(mapTexture, mapSampler, input.uv);
  return vec4f(outputFromLinear(texel.rgb), select(1.0, texel.a, material.transparent > 0.5));
}
`,
};

export const OVERGROWN_TYPES: readonly MaterialType[] = [DEVICE_MATERIAL, NATURE_MATERIAL, FOLIAGE_MATERIAL, PICTURE_MATERIAL];
