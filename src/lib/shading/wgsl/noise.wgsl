// 공용 값 노이즈와 겹 노이즈 (WGSL판, TSL `lib/shading/node/noise.ts`와 같은 식).
#import hash

/// 2D 값 노이즈 0~1 (sinHash2 격자, smoothstep 보간)
fn valueNoise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f0 = fract(p);
  let f = f0 * f0 * (3.0 - 2.0 * f0);
  let lower = mix(sinHash2(i), sinHash2(i + vec2f(1.0, 0.0)), f.x);
  let upper = mix(sinHash2(i + vec2f(0.0, 1.0)), sinHash2(i + vec2f(1.0, 1.0)), f.x);
  return mix(lower, upper, f.y);
}

/// 2D 네 겹 노이즈 (합 0~0.9375, 나누지 않는다)
fn fbm2(p0: vec2f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var p = p0;
  for (var i = 0; i < 4; i++) {
    v += a * valueNoise2(p);
    p = p * 2.03 + vec2f(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

/// 3D 값 노이즈 0~1 (hash3 격자, smoothstep 보간)
fn valueNoise3(x: vec3f) -> f32 {
  let i = floor(x);
  let f0 = fract(x);
  let f = f0 * f0 * (3.0 - 2.0 * f0);
  let lower = mix(
    mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), f.x),
    mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), f.x),
    f.y,
  );
  let upper = mix(
    mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), f.x),
    mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), f.x),
    f.y,
  );
  return mix(lower, upper, f.z);
}

/// 3D 네 겹 노이즈 0~1 (합을 0.9375로 나눈다)
fn fbm3(p0: vec3f) -> f32 {
  var p = p0;
  var value = 0.0;
  var amplitude = 0.5;
  for (var i = 0; i < 4; i++) {
    value += valueNoise3(p) * amplitude;
    p = p * 2.03 + vec3f(1.7, 9.2, 3.1);
    amplitude *= 0.5;
  }
  return value / 0.9375;
}
