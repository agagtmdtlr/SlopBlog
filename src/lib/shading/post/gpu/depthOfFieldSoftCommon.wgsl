// 피사계 심도 부드러운 길(depthOfFieldSoft.ts)의 네 셰이더가 함께 쓰는 흐림 크기.
// 크기(CoC)는 화면 높이에 대한 몫이고, 초점보다 가까운 것은 음수다. 그래서 작을수록 카메라에 가깝다.

const GOLDEN_ANGLE = 2.39996323;

fn viewDistance(uv: vec2f) -> f32 {
  let d = depthAt(uv).r;
  return params.camera.x * params.camera.y / (params.camera.y - d * (params.camera.y - params.camera.x));
}

/// 화면 가운데에서 멀어질수록 흐려지는 몫 (0~1). edge는 가로·세로 배율, 시작, 폭의 역수
fn edgeShare(uv: vec2f) -> f32 {
  let away = length((uv * 2.0 - 1.0) * params.edge.xy);
  let t = clamp((away - params.edge.z) * params.edge.w, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn circleAt(uv: vec2f) -> f32 {
  let diopter = 1.0 / viewDistance(uv);
  let behind = max(params.focus.x - diopter, 0.0);
  let before = max(diopter - params.focus.y, 0.0);
  let wanted = (behind + before) * params.aperture + edgeShare(uv) * params.edgeBlur;
  // 가장 큰 흐림에 부드럽게 다가간다 (뚝 멈추면 그 자리에 테가 보인다)
  let radius = params.maxRadius * (1.0 - exp(-wanted / max(params.maxRadius, 1e-6)));
  return select(radius, -radius, before > 0.0);
}
