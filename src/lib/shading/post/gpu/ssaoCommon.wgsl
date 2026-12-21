// SSAO 단계들이 함께 쓰는 식 (TSL `node/passes/ssao.ts`와 같다). 셰이더마다 params에 projectionInverse·camera(near, far)가 있다.

/// 깊이에서 되살린 뷰 공간 자리
fn viewPosition(uv: vec2f) -> vec3f {
  let q = params.projectionInverse * vec4f(uv * 2.0 - 1.0, depthAt(uv).r, 1.0);
  return q.xyz / q.w;
}

/// 뷰 거리(양수)를 먼 면에 대한 몫으로 두 8비트 채널에
fn packDistance(distance: f32) -> vec2f {
  let v = clamp(distance / params.camera.y, 0.0, 1.0) * 255.0;
  let hi = floor(v);
  return vec2f(hi / 255.0, v - hi);
}

fn unpackDistance(packed: vec2f) -> f32 {
  return (packed.x * 255.0 + packed.y) / 255.0 * params.camera.y;
}

/// 거리 차이(가운데 거리에 대한 몫)가 클수록 덜 섞는다
fn depthWeight(distance: f32, center: f32, sharpness: f32) -> f32 {
  return 1.0 / (abs(distance - center) / max(center, 1e-4) * sharpness + 1.0);
}
