// 공용 색 변환 (WGSL판, TSL `lib/shading/node/color.ts`와 같은 식).
// gpu 길의 캔버스는 sRGB 형식이 아니라(bgra8unorm) 셰이더가 낸 값이 그대로 화면에 나온다. 그래서 선형으로 계산한 색은
// 마지막에 `linearToSrgb`로 바꿔 내고(`finishLinear`), sRGB로 계산하는 스타일(툰·외곽선)은 그대로 낸다.

fn srgbToLinear(c: vec3f) -> vec3f {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), step(vec3f(0.04045), c));
}

fn linearToSrgb(c: vec3f) -> vec3f {
  return mix(c * 12.92, pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) * 1.055 - 0.055, step(vec3f(0.0031308), c));
}

/// Rec.709 휘도 (선형 RGB 무게)
fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

/// 채도를 saturation배로 (0 회색, 1 그대로)
fn adjustSaturation(c: vec3f, saturation: f32) -> vec3f {
  return mix(vec3f(luminance(c)), c, saturation);
}

/// ACES 근사식 (Narkowicz). three.js ACESFilmicToneMapping과 다르다
fn acesFilm(x: vec3f) -> vec3f {
  return saturate(x * (x * 2.51 + 0.03) / (x * (x * 2.43 + 0.59) + 0.14));
}

/// AgX 대비가 움직이지 않는 시그모이드 값 (TSL `AGX_CONTRAST_PIVOT`)
const AGX_CONTRAST_PIVOT = 0.6;

/// AgX 톤 매핑 (TSL `agxFilm`과 같은 식). 선형 sRGB를 받아 선형 sRGB(0~1)를 낸다
fn agxFilm(input: vec3f, saturation: f32, contrast: f32) -> vec3f {
  let srgbToRec2020 = mat3x3f(vec3f(0.6274, 0.0691, 0.0164), vec3f(0.3293, 0.9195, 0.088), vec3f(0.0433, 0.0113, 0.8956));
  let rec2020ToSrgb = mat3x3f(vec3f(1.6605, -0.1246, -0.0182), vec3f(-0.5876, 1.1329, -0.1006), vec3f(-0.0728, -0.0083, 1.1187));
  let inset = mat3x3f(
    vec3f(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3f(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3f(0.0482516061458583, 0.101439036467562, 0.811302368396859),
  );
  let outset = mat3x3f(
    vec3f(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3f(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3f(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405),
  );
  let minEv = -12.47393;
  let maxEv = 4.026069;
  var c = inset * (srgbToRec2020 * input);
  c = saturate((log2(max(c, vec3f(1e-10))) - minEv) / (maxEv - minEv));
  let x2 = c * c;
  let x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = pow(max(c, vec3f(0.0)) / AGX_CONTRAST_PIVOT, vec3f(contrast)) * AGX_CONTRAST_PIVOT;
  let luma = luminance(c);
  c = (c - luma) * saturation + luma;
  c = pow(max(outset * c, vec3f(0.0)), vec3f(2.2));
  return saturate(rec2020ToSrgb * c);
}

/// 프레임 톤 매핑(`frame.tone`: x 종류 0 ACES·1 AgX·2 없음, y AgX 노출, z 채도, w 대비)으로 선형 색을 누른다
fn toneMap(color: vec3f) -> vec3f {
  let tone = frame.tone;
  if (tone.x > 1.5) {
    return color;
  }
  if (tone.x > 0.5) {
    return agxFilm(color * tone.y, tone.z, tone.w);
  }
  return acesFilm(color);
}

/// 선형 색을 ACES 근사식으로 누르고 화면 값(sRGB)으로 (툰·안개를 sRGB로 섞는 층들이 쓴다)
fn toDisplay(c: vec3f) -> vec3f {
  return linearToSrgb(acesFilm(c));
}
