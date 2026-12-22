import type { MaterialType } from './materialType';

/**
 * render 층 기본 재질 타입 `unlit`: 빛 없이 색 하나 (× 인스턴스 색 × 꼭짓점 색). 틀 시험과 디버그 그리기에 쓴다.
 * 색은 화면 값(sRGB)으로 받아 `outputFromSrgb`로 낸다: 캔버스면 그대로, 후처리 체인의 선형 타깃이면 선형으로 (docs/lib/gpu.md "색과 깊이").
 */
export const UNLIT_MATERIAL: MaterialType = {
  name: 'unlit',
  params: [
    { name: 'color', type: 'vec3f', default: [1, 1, 1] },
    { name: 'opacity', type: 'f32', default: 1 },
  ],
  vertex: ['position'],
  optionalVertex: ['color'],
  batch: true,
  state: (material) => {
    const opacity = material.get('opacity');
    return typeof opacity === 'number' && opacity < 1 ? { bucket: 'transparent', blend: 'alpha', depthWrite: false } : {};
  },
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.color = material.color * instanceColor(v) * vertexColor(v).rgb;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  return vec4f(outputFromSrgb(input.color), material.opacity);
}
`,
};
