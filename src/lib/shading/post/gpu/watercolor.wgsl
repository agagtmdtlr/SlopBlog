// 수채화 (linear, warps, gpu판. TSL `node/passes/watercolor.ts`와 같은 식). 식은 화면 출력값(sRGB)에서 하고 선형으로 되돌려 낸다.
// 입력 읽기는 쿠와하라 네 쪽 × 9 = 36번 + 가장자리 4번, 종이 결을 배경에만 입힐 때 깊이 다섯 번.
#import color, noise

const LUMA = vec3f(0.299, 0.587, 0.114);
/// 쿠와하라 한 쪽의 표본 자리 (params.ts의 WATERCOLOR_SECTOR_TAPS와 같다: 0·½·1 칸씩 3 × 3)
const TAPS = array<vec2f, 9>(
  vec2f(0.0, 0.0), vec2f(0.5, 0.0), vec2f(1.0, 0.0),
  vec2f(0.0, 0.5), vec2f(0.5, 0.5), vec2f(1.0, 0.5),
  vec2f(0.0, 1.0), vec2f(0.5, 1.0), vec2f(1.0, 1.0),
);
const SECTORS = array<vec2f, 4>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));

fn display(uv: vec2f) -> vec3f {
  return linearToSrgb(clamp(inputAt(uv).rgb, vec3f(0.0), vec3f(1.0)));
}

/// 배경 몫: 깊이가 지운 값(가장 멂) 그대로인 곳
fn blank(at: vec2f) -> f32 {
  return smoothstep(0.99995, 1.0, depthAt(at).r);
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let coord = postCoord(p);
  let pixel = params.texel;
  let unit = params.unit;

  // 손으로 그은 듯 흔들기: 화면 자리를 낮은 결의 노이즈만큼 민다 (기준 화면 픽셀)
  let wp = coord / max(1.0, params.wobbleSize * unit);
  let shift = vec2f(valueNoise2(wp) - 0.5, valueNoise2(wp + vec2f(17.3, 5.1)) - 0.5) * (params.wobble * unit * 2.0);
  let uv = postUv(p) + shift * pixel;

  // 물감 뭉침: 네 쪽마다 고른 색과 밝기 분산을 구해, 분산이 작은 쪽을 무겁게 섞는다
  let stepSize = pixel * (params.radius * unit);
  var total = vec3f(0.0);
  var weights = 0.0;
  for (var s = 0; s < 4; s++) {
    var sum = vec3f(0.0);
    var sumSq = 0.0;
    for (var t = 0; t < 9; t++) {
      let c = display(uv + TAPS[t] * SECTORS[s] * stepSize);
      sum += c;
      let l = dot(c, LUMA);
      sumSq += l * l;
    }
    let mean = sum / 9.0;
    let lum = dot(mean, LUMA);
    let variance = max(sumSq / 9.0 - lum * lum, 0.0);
    // params.ts의 sectorWeight와 같다
    let w = 1.0 / (1e-4 + variance * variance * 400.0);
    total += mean * w;
    weights += w;
  }
  let center = inputAt(uv);
  var color = total / weights;

  // 물감 가장자리: 밝기가 바뀌는 곳에 물감이 고여 짙고 진하다
  let e = pixel * (params.edgeWidth * unit);
  let lx = dot(display(uv + vec2f(e.x, 0.0)), LUMA) - dot(display(uv - vec2f(e.x, 0.0)), LUMA);
  let ly = dot(display(uv + vec2f(0.0, e.y)), LUMA) - dot(display(uv - vec2f(0.0, e.y)), LUMA);
  let rim = smoothstep(0.03, 0.25, length(vec2f(lx, ly))) * params.edge;
  color = pow(max(color, vec3f(1e-4)), vec3f(rim + 1.0));

  // 채도, 그림자 물들임, 종이 비침
  let lum = dot(color, LUMA);
  color = mix(vec3f(lum), color, params.saturation);
  let dark = (1.0 - smoothstep(0.05, 0.65, lum)) * params.shadowTintAmount;
  color = mix(color, color * params.shadowTint * 1.6 + params.shadowTint * lum * 0.4, dark);
  color = mix(color, params.paper, params.wash * smoothstep(0.1, 1.0, lum));

  // 종이 결과 물감 가라앉음: 짙은 곳일수록 종이 오목한 데 고인다
  let fiber = fbm2(coord / max(0.25, params.grainSize * unit)) / 0.9375 - 0.5;
  let pigment = 1.0 - dot(color, LUMA);
  // 둘레 넷과 고르게 섞어 장면 테두리에서 결이 뚝 끊기지 않게 한다
  let around = pixel * (unit * 1.5);
  let background = (blank(uv) + blank(uv + vec2f(around.x, 0.0)) + blank(uv - vec2f(around.x, 0.0)) + blank(uv + vec2f(0.0, around.y)) + blank(uv - vec2f(0.0, around.y))) / 5.0;
  let paperShare = mix(1.0, background, params.backgroundOnly);
  let tone = 1.0 + (fiber * params.grain - abs(fiber) * params.granulation * pigment) * paperShare;
  color = clamp(color * tone, vec3f(0.0), vec3f(1.0));
  return postOutput(vec4f(srgbToLinear(color), center.a));
}
