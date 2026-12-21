// 레트로 열화 (linear, gpu판. TSL `node/passes/retro.ts`와 같은 식). 화면 출력값(sRGB)이 필요한 곳은 바꿔 읽고 마지막에 선형으로 되돌린다.
#import hash, color

// RGB → YIQ와 그 반대 (열 벡터로 만든다, GLSL·TSL mat3와 같다)
const RGB_TO_YIQ = mat3x3f(vec3f(0.299, 0.596, 0.211), vec3f(0.587, -0.274, -0.523), vec3f(0.114, -0.322, 0.312));
const YIQ_TO_RGB = mat3x3f(vec3f(1.0, 1.0, 1.0), vec3f(0.956, -0.272, -1.106), vec3f(0.621, -0.647, 1.703));
const LUMA = vec3f(0.299, 0.587, 0.114);

fn bayer2(lo: i32) -> i32 {
  return select(select(select(1, 3, lo == 2), 2, lo == 1), 0, lo == 0);
}

/// 4×4 바이어 문턱 (0~1, params.ts의 bayer4와 같다)
fn bayer4(cell: vec2f) -> f32 {
  let i = vec2i(cell - 4.0 * floor(cell / 4.0));
  let lo = (i.x & 1) + (i.y & 1) * 2;
  let hi = ((i.x >> 1u) & 1) + ((i.y >> 1u) & 1) * 2;
  return (f32(bayer2(lo) * 4 + bayer2(hi)) + 0.5) / 16.0;
}

fn readDisplay(uv: vec2f) -> vec3f {
  return linearToSrgb(clamp(inputAt(uv).rgb, vec3f(0.0), vec3f(1.0)));
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let coord = postCoord(p);
  let dx = params.unit / params.resolution.x;
  // 줄 흔들림: 두 줄(기준 화면)씩 초당 15번 옆으로 밀린다. 가끔 48줄 띠 하나가 더 크게 밀린다
  let row = floor(coord.y / max(1.0, params.unit * 2.0));
  let tick = floor(params.clock * 15.0);
  let n = hash(vec2f(row, 5.0), tick) * 2.0 - 1.0;
  let kick = step(0.97, hash(vec2f(floor(row / 24.0), 9.0), tick));
  let uv = postUv(p) + vec2f(params.jitter * dx * n * (kick * 2.0 + 0.3), 0.0);

  let center = inputAt(uv);
  var base = linearToSrgb(clamp(center.rgb, vec3f(0.0), vec3f(1.0)));
  // 색 어긋남: 빨강은 오른쪽, 파랑은 왼쪽을 읽는다
  let shift = params.aberration * dx;
  base.x = readDisplay(uv + vec2f(shift, 0.0)).x;
  base.z = readDisplay(uv - vec2f(shift, 0.0)).z;
  var yiq = RGB_TO_YIQ * base;

  // 흐림: 밝기만 양옆 1픽셀과 섞는다
  let left = dot(LUMA, readDisplay(uv - vec2f(dx, 0.0)));
  let right = dot(LUMA, readDisplay(uv + vec2f(dx, 0.0)));
  yiq.x = mix(yiq.x, (left + yiq.x + right) / 3.0, params.softness);

  // 색 번짐: 왼쪽 색을 끌어와 색이 오른쪽으로 번진다 (밝기는 그대로)
  let b = params.bleed * dx;
  var chroma = yiq.yz * 0.4;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2f(b, 0.0))).yz * 0.3;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2f(b * 2.0, 0.0))).yz * 0.2;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2f(b * 3.0, 0.0))).yz * 0.1;
  yiq.y = chroma.x;
  yiq.z = chroma.y;

  var color = clamp(YIQ_TO_RGB * yiq, vec3f(0.0), vec3f(1.0));

  // 색 단계 줄이기와 바이어 디더링 (화면 출력값 기준)
  if (params.dither.x < 255.5) {
    let steps = params.dither.x - 1.0;
    let offset = (bayer4(floor(coord / params.dither.z)) - 0.5) * params.dither.y;
    color = clamp(floor(color * steps + 0.5 + offset) / steps, vec3f(0.0), vec3f(1.0));
  }
  return postOutput(vec4f(srgbToLinear(color), center.a));
}
