import type { MaterialType } from '../../../../../lib/render';
import type { HomeUnlitSpec } from '../../look/homeUnlit';
import { HOME_UNLIT_MATERIAL } from '../../look/homeUnlit';
import { STEAM_MATERIAL } from '../../look/mug';
import { HOME_OUTSIDE_TYPE } from './homeOutside';
import { HOME_CRT_TYPE } from './homeScreens';

/**
 * 메인 방 gpu 길의 재질 타입 (docs/plans/webgpuPort/homePort.md H5). 공용 PBR(`pbr`) 밖의 둘이다:
 * - `home.unlit`: 빛 안 받는 재질 묶음(`look/homeUnlit.ts`, three 길 `MeshBasicMaterial`): 선형 색 × 색 그림, 톤 매핑을 고른다, 반투명·더하기 섞기.
 * - `home.steam`: 커피 김 (three 길 `shaders/steam.ts`의 TSL판과 같은 식): 위로 갈수록 휘는 판에 위로 흐르는 노이즈 가닥.
 * - `home.outside`: 창밖 풍경 (`homeOutside.ts`).
 * - `home.crt`: 모니터 화면 CRT 느낌 (`homeScreens.ts`).
 */
export const HOME_UNLIT_TYPE: MaterialType = {
  name: HOME_UNLIT_MATERIAL,
  params: [
    /** 선형 색 (그림에 곱한다) */
    { name: 'color', type: 'vec3f', default: [1, 1, 1] },
    { name: 'opacity', type: 'f32', default: 1 },
    /** 1이면 톤 매핑을 거친다 (three `toneMapped`) */
    { name: 'toneMapped', type: 'f32', default: 1 },
    /** 1이면 더하기 섞기다: 색에 알파를 곱해 내보낸다 (three `AdditiveBlending`의 src-alpha·one, gpu `additive`는 one·one) */
    { name: 'additive', type: 'f32', default: 0 },
  ],
  textures: [{ name: 'map' }],
  vertex: ['position'],
  optionalVertex: ['uv'],
  defines: ['MAP'],
  state: (material) => {
    const spec = material.userData.homeUnlit as HomeUnlitSpec | undefined;
    const opacity = material.get('opacity');
    const transparent = spec?.transparent === true || (typeof opacity === 'number' && opacity < 1);
    const depthWrite = spec?.depthWrite !== false;
    if (!transparent) return { depthWrite, castShadow: false };
    return { bucket: 'transparent', blend: spec?.blending === 'additive' ? 'additive' : 'alpha', depthWrite, castShadow: false };
  },
  shader: /* wgsl */ `#import tone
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
  var color = material.color;
  var alpha = material.opacity;
  if (MAP) {
    let texel = textureSample(mapTexture, mapSampler, input.uv);
    color *= texel.rgb;
    alpha *= texel.a;
  }
  if (material.toneMapped > 0.5) {
    color = toneMap(color);
  }
  var out = outputFromLinear(color);
  if (material.additive > 0.5) {
    out *= alpha;
  }
  return vec4f(out, alpha);
}
`,
};

export const HOME_STEAM_TYPE: MaterialType = {
  name: STEAM_MATERIAL,
  params: [
    { name: 'time', type: 'f32', default: 0 },
    { name: 'rise', type: 'f32', default: 1 },
    { name: 'sway', type: 'f32', default: 0 },
    { name: 'opacity', type: 'f32', default: 1 },
    /** 김 색 (sRGB) */
    { name: 'color', type: 'vec3f', default: [1, 1, 1] },
  ],
  vertex: ['position'],
  optionalVertex: ['uv'],
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `#import noise, color
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  let uv = vertexUv(v);
  out.uv = uv;
  var p = v.position;
  let h = uv.y;
  let t = material.time;
  // 위로 갈수록 크게, 느린 흔들림 둘을 겹쳐 옆·앞뒤로 휜다
  let bend = h * h;
  p.x += (sin(t * 0.55 + h * 3.0) * 0.6 + sin(t * 1.13 + h * 6.5) * 0.3) * material.sway * bend;
  p.y += cos(t * 0.47 + h * 4.0) * material.sway * 0.5 * bend;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(p, 1.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let h = input.uv.y;
  let t = material.time * material.rise;
  // 줄기 가운데가 천천히 굽이친다 (위로 갈수록 크게)
  let x = input.uv.x - 0.5 - (valueNoise2(vec2f(h * 2.0 - t * 1.5, 3.1)) - 0.5) * 0.45 * h;
  // 커피 면에서는 가늘고 위로 퍼진다
  let width = mix(0.1, 0.42, smoothstep(0.0, 0.75, h));
  let column = 1.0 - smoothstep(width * 0.35, width, abs(x));
  // 세로로 늘인 노이즈가 위로 흐르며 가는 김 가닥이 된다
  let n = fbm2(vec2f(x * 4.0, h * 2.2 - t * 2.0));
  let wisps = smoothstep(0.43, 0.78, n);
  let fade = smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.4, 1.0, h));
  let alpha = wisps * column * fade * material.opacity;
  if (alpha < 0.004) {
    discard;
  }
  return vec4f(outputFromLinear(srgbToLinear(material.color)), alpha);
}
`,
};

export const HOME_TYPES: readonly MaterialType[] = [HOME_UNLIT_TYPE, HOME_STEAM_TYPE, HOME_OUTSIDE_TYPE, HOME_CRT_TYPE];
