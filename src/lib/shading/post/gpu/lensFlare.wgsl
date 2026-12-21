// 렌즈 플레어 2단계 (gpu판, TSL `node/passes/lensFlare.ts`와 같은 식): 밝은 점 그림(밉맵)에서 별빛 줄기·번짐·고스트·고리를 모은다.
// 좌표는 왼쪽 아래 원점이고 읽을 때 뒤집는다 (`brightAtLod`).

const RAY_STEPS = 24;
const MAX_RAYS = 12;
const MAX_GHOSTS = 8;

/// 홀로그램처럼 분홍 → 하늘 → 보라 → 민트로 도는 파스텔 무지개 (0~1 한 바퀴)
fn holoHue(t: f32) -> vec3f {
  return cos((vec3f(t) + vec3f(0.0, 0.33, 0.67)) * 6.28318) * 0.45 + 0.55;
}

fn edgeFade(uv: vec2f) -> f32 {
  let d = abs(uv - 0.5) * 2.0;
  return 1.0 - smoothstep(0.8, 1.0, max(d.x, d.y));
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv0 = postUv(p);
  var color = vec3f(0.0);
  let aspect = params.aspect;

  // 별빛 줄기
  if (params.rayIntensity > 0.0 && params.rayLength > 0.0) {
    var raySum = vec3f(0.0);
    for (var k = 0; k < MAX_RAYS; k++) {
      if (f32(k) >= params.rays) {
        break;
      }
      let a = params.rayAngle + f32(k) * 6.28318 / params.rays;
      let dir = vec2f(cos(a) / aspect, sin(a)) * params.rayLength;
      for (var i = 1; i <= RAY_STEPS; i++) {
        let s = f32(i) / f32(RAY_STEPS);
        let w = pow(1.0 - s, 3.0);
        let c = brightAtLod(uv0 - dir * s, 0.0).rgb;
        raySum += c * w * mix(vec3f(1.0), holoHue(s * 1.3 + f32(k) * 0.17), params.rayRainbow * s);
      }
    }
    color += raySum * params.rayIntensity / f32(RAY_STEPS) * 3.0;
  }

  // 번짐
  if (params.glow > 0.0) {
    color += (brightAtLod(uv0, 1.0).rgb + brightAtLod(uv0, 2.5).rgb + brightAtLod(uv0, 4.0).rgb) * params.glow;
  }

  // 고스트: 화면 가운데를 지나는 선 위에 맺는다
  let flip = vec2f(1.0) - uv0;
  let toCenter = (vec2f(0.5) - flip) * params.ghostSpacing;
  if (params.ghostIntensity > 0.0) {
    var ghosts = vec3f(0.0);
    for (var i = 0; i < MAX_GHOSTS; i++) {
      if (f32(i) >= params.ghostCount) {
        break;
      }
      let uv = flip + toCenter * f32(i);
      let fade = edgeFade(uv) * max(0.0, 1.0 - length(vec2f(0.5) - uv) / 0.75);
      let w = fade * fade;
      ghosts += brightAtLod(uv, f32(i) * 0.5 + 3.0).rgb * w * holoHue(f32(i) / max(1.0, params.ghostCount) + 0.1);
    }
    color += ghosts * params.ghostIntensity;
  }

  // 고리: 반대쪽 점에서 가운데 쪽으로 고리 반지름만큼. 빨강은 바깥, 파랑은 안쪽
  if (params.haloIntensity > 0.0) {
    let toward = vec2f(0.5) - flip;
    let scaled = toward * vec2f(aspect, 1.0);
    let unit = select(vec2f(0.0), normalize(scaled) / vec2f(aspect, 1.0), length(scaled) > 1e-4);
    let base = flip + unit * params.haloWidth;
    let fade = edgeFade(base) * max(0.0, 1.0 - length(vec2f(0.5) - base) / 0.75);
    let w = fade * fade * fade * fade;
    let halo = vec3f(
      brightAtLod(flip + unit * params.haloWidth * (params.chroma + 1.0), 3.0).r,
      brightAtLod(base, 3.0).g,
      brightAtLod(flip + unit * params.haloWidth * (1.0 - params.chroma), 3.0).b,
    );
    color += halo * w * params.haloIntensity;
  }
  return vec4f(color, 1.0);
}
