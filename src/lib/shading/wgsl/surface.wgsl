// 공용 표면 조각 (WGSL판, TSL `lib/shading/node/surface.ts`와 같은 식): 절차 무늬 `surfacePattern`과 화면 미분 범프 `surfaceBump`.
// 무늬 번호는 `lib/shading/surfaceKinds.ts`의 SURFACE_KINDS (0 매끈한 칠 … 14 매끈한 플라스틱, 해당 없으면 아무것도 안 바뀐다).
#import hash, noise

struct SurfaceSample {
  tone: f32,
  height: f32,
  roughness: f32,
  metallic: f32,
  bump: f32,
}

/// 법선이 가장 크게 향하는 축에 맞춘 평면 좌표 (타일·천 무늬용)
fn surfacePlane(p: vec3f, n: vec3f) -> vec2f {
  let a = abs(n);
  return select(select(p.xy, p.zy, a.x >= a.z), p.xz, a.y >= a.x && a.y >= a.z);
}

/// 자리(미터)로 만든 표면 무늬. axis는 결 방향(단위 벡터). 안 고른 값은 tone 1, height 0, roughness 0.5, metallic 0, bump 0
fn surfacePattern(kind: i32, p: vec3f, n: vec3f, axis: vec3f) -> SurfaceSample {
  var s = SurfaceSample(1.0, 0.0, 0.5, 0.0, 0.0);
  let along = dot(p, axis);
  let across = p - axis * along;
  if (kind == 1 || kind == 2) {
    // 나무: 결을 따라 길게 늘인 노이즈와 결 둘레 나이테
    let streak = fbm3(vec3f(along * 0.7) + across * 26.0);
    let ring = sin(length(across) * 40.0 + streak * 5.0) * 0.5 + 0.5;
    s.tone = mix(ring, streak, 0.55) * 0.3 + 0.74;
    s.height = mix(ring, streak, 0.5);
    s.roughness = streak * 0.2 + 0.5;
    s.bump = 0.004;
    if (kind == 2) {
      // 마루: 0.22m 너비 널, 널마다 이음매 자리와 밝기가 다르다
      let row = p.z / 0.22;
      let id = floor(row);
      let lengthwise = fract((p.x + hash3(vec3f(id, 3.0, 7.0)) * 3.0) / 1.7);
      let seam = smoothstep(0.0, 0.05, fract(row))
        * (1.0 - smoothstep(0.95, 1.0, fract(row)))
        * smoothstep(0.0, 0.006, lengthwise)
        * (1.0 - smoothstep(0.994, 1.0, lengthwise));
      s.tone *= mix(0.5, hash3(vec3f(id, 1.0, 5.0)) * 0.2 + 0.9, seam);
      s.height = s.height * 0.4 + seam * 0.6;
      s.bump = 0.008;
    }
  } else if (kind == 3) {
    // 종이: 고운 섬유와 얼룩
    let cloud = fbm3(p * 40.0);
    let fiber = valueNoise3(p * 180.0);
    s.tone = cloud * 0.06 + 0.96 - fiber * 0.04;
    s.height = cloud * 0.6 + fiber * 0.4;
    s.roughness = 0.92;
    s.bump = 0.0015;
  } else if (kind == 4) {
    // 솔질한 금속: 결을 따라 아주 길게 늘인 줄무늬
    let brush = valueNoise3(vec3f(along * 2.0) + across * 260.0);
    let smudge = fbm3(p * 4.0);
    s.tone = brush * 0.1 + 0.9 + (smudge - 0.5) * 0.06;
    s.height = brush;
    s.roughness = brush * 0.12 + 0.16 + smudge * 0.08;
    s.metallic = 1.0;
    s.bump = 0.0008;
  } else if (kind == 5) {
    // 회벽: 넓은 얼룩과 고운 모래 결
    let blotch = fbm3(p * 2.5);
    let grain = fbm3(p * 30.0);
    s.tone = blotch * 0.12 + 0.92;
    s.height = grain;
    s.roughness = 0.88;
    s.bump = 0.004;
  } else if (kind == 6) {
    // 천: 1cm 남짓 간격으로 엇갈려 짠 올
    let uv = surfacePlane(p, n) * 95.0;
    let weave = sin(uv.x) * sin(uv.y) * 0.5 + 0.5;
    let fuzz = fbm3(p * 8.0);
    s.tone = weave * 0.14 + 0.86 + (fuzz - 0.5) * 0.08;
    s.height = weave;
    s.roughness = 0.96;
    s.bump = 0.0012;
  } else if (kind == 7) {
    // 돌 타일: 0.5m 칸, 칸마다 밝기가 다르고 줄눈이 어둡다
    let uv = surfacePlane(p, n) / 0.5;
    let cell = fract(uv);
    let id = floor(uv);
    let gap = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
    let edge = smoothstep(0.02, 0.06, gap);
    let stone = fbm3(p * 6.0);
    s.tone = mix(0.55, (hash3(vec3f(id, 2.0)) * 0.2 + 0.84) * (stone * 0.18 + 0.9), edge);
    s.height = edge * (stone * 0.2 + 0.8);
    s.roughness = 0.82;
    s.bump = 0.012;
  } else if (kind == 8) {
    // 잎: 잎 덩어리 얼룩과 그늘진 틈
    let clump = fbm3(p * 4.0);
    let leaf = valueNoise3(p * 16.0);
    s.tone = clump * 0.45 * (leaf * 0.3 + 0.7) + 0.68;
    s.height = leaf;
    s.roughness = 0.72;
    s.bump = 0.02;
  } else if (kind == 9) {
    // 풀: 넓은 얼룩과 위로 길쭉한 풀잎 결 (넓은 땅이라 큰 축척)
    let meadow = fbm3(p * 0.3);
    let blade = valueNoise3(p * vec3f(30.0, 3.0, 30.0));
    s.tone = meadow * 0.25 + 0.8 + (blade - 0.5) * 0.1;
    s.height = blade;
    s.roughness = 0.95;
    s.bump = 0.006;
  } else if (kind == 10) {
    // 유리: 매끈하고 거의 무늬가 없다
    s.tone = fbm3(p * 3.0) * 0.04 + 0.98;
    s.roughness = 0.06;
  } else if (kind == 11) {
    // 흙: 테라코타·살갗처럼 고르고 살짝 얼룩진다
    let clay = fbm3(p * 10.0);
    s.tone = clay * 0.1 + 0.94;
    s.height = clay;
    s.roughness = 0.62;
    s.bump = 0.003;
  } else if (kind == 12) {
    // 나무껍질: 결을 따라 갈라진 골
    let crack = fbm3(vec3f(along * 0.8) + across * 9.0);
    let ridge = 1.0 - abs(crack * 2.0 - 1.0);
    s.tone = ridge * 0.4 + 0.66;
    s.height = ridge;
    s.roughness = 0.9;
    s.bump = 0.03;
  } else if (kind == 13) {
    // 결 있는 무광 플라스틱: 모래알 같은 오돌토돌함과 옅은 얼룩
    let grain = valueNoise3(p * 1700.0);
    let speck = valueNoise3(p * 4200.0 + vec3f(3.1, 7.7, 1.3));
    let cloud = fbm3(p * 40.0);
    s.tone = (cloud - 0.5) * 0.06 + 0.96 - speck * 0.05 + grain * 0.03;
    s.height = grain * 0.7 + speck * 0.3;
    s.roughness = grain * 0.15 + 0.7;
    s.bump = 0.00016;
  } else if (kind == 14) {
    // 매끈한 플라스틱: 광택 나는 사출면, 아주 옅은 물결(오렌지 껍질)만 있다
    let peel = fbm3(p * 300.0);
    s.height = peel;
    s.roughness = peel * 0.04 + 0.1;
    s.bump = 0.00001;
  }
  return s;
}

/// 화면 미분으로 요철(height, 0~1)만큼 법선을 기울인다 (조각 단계 전용, 고른 흐름에서 부른다)
fn surfaceBump(n: vec3f, pos: vec3f, height: f32, strength: f32) -> vec3f {
  let dpx = dpdx(pos);
  let dpy = dpdy(pos);
  let dhx = dpdx(height);
  let dhy = dpdy(height);
  let r1 = cross(dpy, n);
  let r2 = cross(n, dpx);
  let det = dot(dpx, r1);
  let grad = (r1 * dhx + r2 * dhy) * sign(det);
  // 화면에서 무늬가 픽셀보다 잘아지면(멀리) 반짝이지 않게 요철을 줄인다
  let fade = clamp(1.0 - (abs(dhx) + abs(dhy)) * 0.8, 0.0, 1.0);
  let bumped = n * abs(det) - grad * (strength * fade);
  return select(n, normalize(bumped), length(bumped) > 1e-6);
}
