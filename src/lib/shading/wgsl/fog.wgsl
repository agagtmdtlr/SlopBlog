// 거리 안개 (WGSL판, TSL `lib/shading/node/fogFrame.ts`의 `distanceFog`·`DistanceFogFrame.finish`와 같은 식).
// 프레임 uniform의 `fog`(가까운 끝, 먼 끝)·`background`(sRGB)·`cameraPosition`을 읽는다. 안개는 sRGB 값끼리 섞는다.

/// 안개 몫 0~1. 먼 끝이 가까운 끝보다 크지 않으면 안개를 쓰지 않아 0
fn distanceFog(range: vec2f, dist: f32) -> f32 {
  return select(0.0, smoothstep(range.x, range.y, dist), range.y > range.x);
}

/// 화면 값(sRGB)을 이 자리의 거리 안개와 섞는다. fogScale은 안개를 받는 정도 (1 그대로)
fn applyFog(srgb: vec3f, world: vec3f, fogScale: f32) -> vec3f {
  let amount = distanceFog(frame.fog, distance(world, frame.cameraPosition)) * fogScale;
  return mix(srgb, frame.background, amount);
}
