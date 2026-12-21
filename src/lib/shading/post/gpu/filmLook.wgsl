// 필름 룩 (display, gpu판. TSL `node/passes/filmLook.ts`와 같은 식): 화면 출력값(sRGB) 기준으로 미리 곱한 색을 덮는다.
// 입력(선형)을 sRGB로 바꾼 값 위에 직접 섞고 선형으로 되돌려 낸다 (캔버스에 쓰면 postOutput이 다시 sRGB로).
#import hash, color

const TAU = 6.2831853;

/// 미리 곱한 색 s(rgb, a) 위에 c를 a만큼 덮는다
fn over(s: vec4f, c: vec3f, a: f32) -> vec4f {
  return vec4f(c * a + s.rgb * (1.0 - a), a + s.a * (1.0 - a));
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let coord = postCoord(p);
  let uv = postUv(p);
  let clock = params.clock;
  var s = vec4f(0.0);
  s = over(s, params.wash.xyz, params.wash.w);
  let d = (uv - 0.5) * vec2f(params.resolution.x / params.resolution.y, 1.0);
  s = over(s, vec3f(0.0), smoothstep(0.35, 1.05, length(d)) * params.vignette);
  let period = max(2.0, params.unit * 2.5);
  s = over(s, vec3f(0.0), params.scanline * (sin(coord.y * TAU / period) * 0.5 + 0.5));
  s = over(s, vec3f(0.0), params.flicker * hash(vec2f(3.0, 7.0), floor(clock * 24.0)));
  let band = fract(clock * params.tracking.y) * 1.3 - 0.15;
  let bandDistance = (uv.y - band) / 0.012;
  let track = exp(-(bandDistance * bandDistance));
  s = over(s, vec3f(1.0), track * params.tracking.x * hash(vec2f(floor(coord.x / 3.0), floor(coord.y / 2.0)), floor(clock * 30.0)));
  let cell = floor(coord / params.grain.y);
  let seed = floor(clock * 30.0);
  let n = hash(cell, seed) + hash(cell + 101.0, seed + 17.0) - 1.0;
  s = over(s, vec3f(step(0.0, n)), abs(n) * params.grain.x);
  let scene = inputAt(uv);
  let display = linearToSrgb(clamp(scene.rgb, vec3f(0.0), vec3f(1.0)));
  return postOutput(vec4f(srgbToLinear(s.rgb + display * (1.0 - s.a)), scene.a));
}
