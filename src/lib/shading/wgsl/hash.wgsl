// 공용 해시 (WGSL판, TSL `lib/shading/node/hash.ts`와 같은 식). 같은 입력이면 같은 값이 나온다.
// 정수 해시(pcg·pcg2d·pcg3d)는 칸·인스턴스 번호처럼 정수에서, 실수 해시(sinHash·sinHash2·hash3)는 자리에서 0~1 값을 낸다.

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

/// 칸 좌표와 시드에서 0~1 난수 (pcg 셋을 잇는다). 스크린 패스의 잡음·흔들림이 쓴다
fn hash(p: vec2f, seed: f32) -> f32 {
  let u = vec2u(vec2i(p) + vec2i(65536));
  return f32(pcg(u.x + pcg(u.y + pcg(u32(seed))))) / 4294967295.0;
}

/// 정수 두 개에서 고르게 섞인 정수 두 개. 0~1로 쓰려면 vec2f(…) / 4294967296.0
fn pcg2d(v0: vec2u) -> vec2u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  return v;
}

/// 정수 세 개에서 섞인 정수 세 개 (pcg3d의 한 바퀴 반)
fn pcg3d(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

fn sinHash(n: f32) -> f32 {
  return fract(sin(n * 12.9898) * 43758.5453);
}

fn sinHash2(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

/// 3D 자리에서 0~1 (곱 해시). 표면 무늬의 값 노이즈가 쓴다
fn hash3(p0: vec3f) -> f32 {
  let p = fract(p0 * 0.3183099 + vec3f(0.71, 0.113, 0.419)) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
