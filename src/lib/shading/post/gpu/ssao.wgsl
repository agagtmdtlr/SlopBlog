// 화면 공간 둘레 빛 가림(SSAO) 1단계 (gpu판, TSL `node/passes/ssao.ts`와 같은 식): 깊이로 가림 값과 뷰 거리를 작은 그림(RGBA8)에 모은다.
// R은 보이는 몫, G·B는 16비트로 나눈 뷰 거리. 표본 수 SAMPLES는 굽는다. 깊이 NDC는 WebGPU(0~1)라 그대로 쓴다.

const GOLDEN_ANGLE = 2.39996323;

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let d = depthAt(uv).r;
  var out = vec4f(1.0, packDistance(params.camera.y), 1.0);
  if (d < 1.0) {
    let pos = viewPosition(uv);
    let texel = params.occlusionTexel;
    // 면 법선: 좌우·위아래 중 깊이 차이가 작은 쪽 이웃으로 (물체 경계 너머를 잇지 않게)
    let left = pos - viewPosition(uv - vec2f(texel.x, 0.0));
    let right = viewPosition(uv + vec2f(texel.x, 0.0)) - pos;
    let down = pos - viewPosition(uv - vec2f(0.0, texel.y));
    let up = viewPosition(uv + vec2f(0.0, texel.y)) - pos;
    let dx = select(right, left, abs(left.z) < abs(right.z));
    let dy = select(up, down, abs(down.z) < abs(up.z));
    var n = normalize(cross(dx, dy));
    if (dot(n, pos) > 0.0) {
      n = -n;
    }

    // 4 × 4 픽셀마다 도는 각으로 접선 축을 돌린다
    let coord = postCoord(p);
    let cell = coord - 4.0 * floor(coord / 4.0);
    let spin = (cell.x * 4.0 + cell.y) / 16.0 * 6.2831853 + fract(cell.y * 0.37) * 0.4;
    let helper = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9);
    let t0 = normalize(cross(helper, n));
    let b0 = cross(n, t0);
    let t = t0 * cos(spin) + b0 * sin(spin);
    let b = cross(n, t);

    var occluded = 0.0;
    for (var i = 0; i < SAMPLES; i++) {
      let k = (f32(i) + 0.5) / f32(SAMPLES);
      // 반구 위 고른 방향 (높이 k), 길이는 가운데에 모이게
      let z = 1.0 - k;
      let r = sqrt(max(0.0, 1.0 - z * z));
      let a = f32(i) * GOLDEN_ANGLE;
      let dir = t * (cos(a) * r) + b * (sin(a) * r) + n * z;
      let f = fract(k * 7.31 + 0.13);
      let len = params.radius * mix(0.15, 1.0, f * f);
      let s = pos + n * params.bias + dir * len;
      let clip = params.projection * vec4f(s, 1.0);
      let suv = clip.xy / clip.w * 0.5 + 0.5;
      if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) {
        let sceneZ = viewPosition(suv).z;
        // 표본 앞에 표면이 있으면 가림. 반지름보다 훨씬 앞의 표면(다른 물체)은 서서히 덜 센다
        let range = smoothstep(0.0, 1.0, params.radius / max(abs(pos.z - sceneZ), 1e-5));
        occluded += step(s.z + params.bias, sceneZ) * range;
      }
    }
    // 먼 곳은 가림 텍셀 하나가 반지름보다 넓은 자리를 덮는다: 반지름이 텍셀 둘보다 작아지면 서서히 빼고, 하나보다 작으면 가리지 않는다
    let footprint = -pos.z * params.texelSpread;
    let resolved = smoothstep(1.0, 2.0, params.radius / footprint);
    let seen = mix(1.0, pow(clamp(1.0 - occluded / f32(SAMPLES), 0.0, 1.0), params.power), resolved);
    out = vec4f(seen, packDistance(-pos.z), 1.0);
  }
  return out;
}
