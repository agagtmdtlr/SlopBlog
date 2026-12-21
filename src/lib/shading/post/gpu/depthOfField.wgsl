// 피사계 심도 (gpu판, TSL `node/passes/depthOfField.ts`와 같은 식): 한 패스 모으기 흐림. 표본 수 SAMPLES는 굽는다.
// 깊이(`depth`, r32float NDC)로 픽셀마다 흐림 반지름을 정한다.

const GOLDEN_ANGLE = 2.39996323;

fn viewDistance(uv: vec2f) -> f32 {
  let d = depthAt(uv).r;
  return params.camera.x * params.camera.y / (params.camera.y - d * (params.camera.y - params.camera.x));
}

fn blurRadius(distance: f32) -> f32 {
  let diopter = 1.0 / distance;
  let outside = max(params.focus.x - diopter, 0.0) + max(diopter - params.focus.y, 0.0);
  return min(outside * params.scale, params.maxRadius);
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv0 = postUv(p);
  let pixel = params.texel;
  let centerDistance = viewDistance(uv0);
  let centerRadius = blurRadius(centerDistance);
  let center = inputAt(uv0);
  var color = center.rgb;
  var total = 1.0;
  // 표본 사이 간격만큼 경계를 부드럽게 한다
  let edge = params.maxRadius / sqrt(f32(SAMPLES));
  for (var i = 0; i < SAMPLES; i++) {
    let fi = f32(i);
    let radius = params.maxRadius * sqrt((fi + 0.5) / f32(SAMPLES));
    let angle = fi * GOLDEN_ANGLE;
    let uv = clamp(uv0 + vec2f(cos(angle), sin(angle)) * radius * pixel, pixel * 0.5, vec2f(1.0) - pixel * 0.5);
    let sampleDistance = viewDistance(uv);
    var sampleRadius = blurRadius(sampleDistance);
    if (sampleDistance > centerDistance) {
      sampleRadius = min(sampleRadius, centerRadius * 2.0);
    }
    let weight = smoothstep(radius - edge, radius + edge, sampleRadius);
    color += mix(color / total, inputAtLod(uv, 0.0).rgb, weight);
    total += 1.0;
  }
  return postOutput(vec4f(color / total, center.a));
}
