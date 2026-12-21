import type { MaterialType } from '../../../../lib/render';
import { HIGHLIGHT_ABOVE, HIGHLIGHT_DIRECTION } from '../../look';

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/**
 * 소시지 껍질 `sausage.casing` (gpu 길, docs/content/sausage.md "두 그리기 길"): three 길 `createCasingMaterial`(TSL)과 같은 식이다.
 * 그늘을 정한 색으로 칠하는 2단 툰에 화면을 따라다니는 둥근 하이라이트를 머리에만 얹는다. 하이라이트를 둘 높이는 셰이프 키·뼈를 넣기 전
 * 기본 자세의 높이라서 지오메트리 `uv1.x`에 넣어 둔다 (셰이프 키는 CPU에서 자리를 고쳐 쓴다).
 */
export const CASING_MATERIAL: MaterialType = {
  name: 'sausage.casing',
  params: [
    /** 밝은 쪽·그늘·하이라이트 색 (sRGB) */
    { name: 'body', type: 'vec3f', default: [1, 1, 1] },
    /** 하이라이트 크기 (1 - 법선과 하이라이트 방향의 코사인) */
    { name: 'highlightSize', type: 'f32', default: 0.011 },
    { name: 'shade', type: 'vec3f', default: [0.8, 0.8, 0.8] },
    /** N·L이 이보다 작으면 그늘 */
    { name: 'shadeEdge', type: 'f32', default: 0.1 },
    { name: 'highlight', type: 'vec3f', default: [1, 1, 1] },
  ],
  vertex: ['position', 'normal'],
  optionalVertex: ['uv1'],
  shader: /* wgsl */ `
const HIGHLIGHT_DIRECTION = vec3f(${HIGHLIGHT_DIRECTION.map(f).join(', ')});
const HIGHLIGHT_ABOVE = ${f(HIGHLIGHT_ABOVE)};

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
  @location(1) restHeight: f32,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.normal = normalMatrix(v) * vertexNormal(v);
  out.restHeight = vertexUv1(v).x;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let ndl = dot(n, frame.lightDirection);
  var color = mix(material.shade, material.body, smoothstep(material.shadeEdge - 0.01, material.shadeEdge + 0.01, ndl));
  let viewNormal = normalize((frame.view * vec4f(n, 0.0)).xyz);
  let away = 1.0 - dot(viewNormal, HIGHLIGHT_DIRECTION);
  let spot = (1.0 - smoothstep(material.highlightSize * 0.9, material.highlightSize, away)) * step(HIGHLIGHT_ABOVE, input.restHeight);
  color = mix(color, material.highlight, spot);
  return vec4f(outputFromSrgb(color), 1.0);
}
`,
};

export const SAUSAGE_TYPES: readonly MaterialType[] = [CASING_MATERIAL];
