import type { MaterialType } from '../../../../lib/render';

/**
 * Sponza gpu 길의 재질 타입 (docs/content/sponza.md "두 그리기 길"): 뚫린 지붕 위로 보이는 하늘 `sponza.sky`.
 * 식은 three 길 `SponzaSky`(TSL)와 같다: 높이^0.6 그러데이션(지평선 아래는 0.85배), HDR이면 밝기 배율과 해 원반을 더한다.
 * 하늘 구 안쪽(뒷면)을 깊이를 쓰지 않고 가장 먼저 그린다. 그림자·하늘 가림에는 들어가지 않는다.
 */
export const SKY_MATERIAL: MaterialType = {
  name: 'sponza.sky',
  params: [
    /** 꼭대기·지평선 색 (화면 출력값, sRGB) */
    { name: 'zenith', type: 'vec3f', default: [0.36, 0.58, 0.9] },
    { name: 'hdr', type: 'f32', default: 0 },
    { name: 'horizon', type: 'vec3f', default: [0.78, 0.86, 0.95] },
    /** 하늘 밝기 배율 (HDR일 때만) */
    { name: 'brightness', type: 'f32', default: 1 },
    { name: 'sunDirection', type: 'vec3f', default: [0, 1, 0] },
    /** 해 원반 반지름의 코사인 (안쪽 끝) */
    { name: 'sunInner', type: 'f32', default: 1 },
    { name: 'sunColor', type: 'vec3f', default: [1, 1, 1] },
    /** 해 원반 반지름의 코사인 (바깥 끝) */
    { name: 'sunOuter', type: 'f32', default: 1 },
  ],
  vertex: ['position'],
  state: { cull: 'front', depthWrite: false, castShadow: false },
  shader: /* wgsl */ `#import color
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) local: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.local = v.position;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let dir = normalize(input.local);
  let height = dir.y;
  // 높이^0.6으로 꼭대기 쪽, 지평선 아래는 지평선 색을 조금 어둡게 (아트리움 벽에 가려 거의 보이지 않는다)
  let t = pow(max(height, 0.0), 0.6);
  let shade = select(1.0, 0.85, height < 0.0);
  let display = mix(material.horizon, material.zenith, t) * shade;
  let sky = srgbToLinear(display);
  let sun = smoothstep(material.sunOuter, material.sunInner, dot(dir, material.sunDirection));
  let hdrSky = sky * material.brightness + material.sunColor * sun;
  return vec4f(outputFromLinear(select(sky, hdrSky, material.hdr > 0.5)), 1.0);
}
`,
};

export const SPONZA_TYPES: readonly MaterialType[] = [SKY_MATERIAL];
