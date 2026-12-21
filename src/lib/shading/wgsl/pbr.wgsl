// 공용 PBR 조각 (WGSL판, TSL `lib/shading/node/pbr.ts`와 같은 식). 금속성·거칠기 Cook-Torrance (GGX, Smith-Schlick, Schlick 프레넬).
// 색과 빛은 선형 RGB. n, v, l은 정규화한 법선, 표면→카메라, 표면→빛 방향이다.

const PBR_PI = 3.14159265;

/// 비스듬할수록 1로 가는 (1 - cos)^power. 반올림으로 cos가 1을 넘으면 pow가 NaN이 되므로 0에서 자른다
fn grazing(cosine: f32, power: f32) -> f32 {
  return pow(max(1.0 - cosine, 0.0), power);
}

/// 정면 반사율: 유전체는 4%, 금속은 바탕색
fn pbrF0(base: vec3f, metallic: f32) -> vec3f {
  return mix(vec3f(0.04), base, metallic);
}

/// 직사광 하나가 내는 빛. 빛 색 1이면 정면에서 바탕색이 그대로 보이게 PI를 곱한다
fn pbrDirect(n: vec3f, v: vec3f, l: vec3f, base: vec3f, metallic: f32, roughness: f32, lightColor: vec3f) -> vec3f {
  let h = normalize(l + v);
  let NoL = max(dot(n, l), 0.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = max(dot(n, h), 0.0);
  let VoH = max(dot(v, h), 0.0);
  let rough = clamp(roughness, 0.04, 1.0);
  let a = rough * rough;
  let a2 = a * a;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (d * d * PBR_PI);
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  let F0 = pbrF0(base, metallic);
  let Fr = F0 + (1.0 - F0) * grazing(VoH, 5.0);
  let specular = Fr * (D * G) / (NoV * 4.0 * max(NoL, 1e-4));
  let diffuse = (1.0 - Fr) * (1.0 - metallic) * base / PBR_PI;
  return (diffuse + specular) * lightColor * NoL * PBR_PI;
}

/// 둘레 빛(퍼지는 빛·반사 빛)으로 비추기. 거칠기를 고려한 Schlick 프레넬로 나눈다
fn pbrAmbientLit(n: vec3f, v: vec3f, base: vec3f, metallic: f32, roughness: f32, diffuseLight: vec3f, specularLight: vec3f) -> vec3f {
  let rough = clamp(roughness, 0.04, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let F0 = pbrF0(base, metallic);
  let Fr = F0 + (max(vec3f(1.0 - rough), F0) - F0) * grazing(NoV, 5.0);
  return diffuseLight * (1.0 - Fr) * (1.0 - metallic) * base + specularLight * Fr * (1.0 - rough * 0.7);
}

/// 하늘·땅 반구 앰비언트 (반사는 반사 방향의 반구 색, 거칠수록 법선 쪽 색, 밝은 지평선 띠)
fn pbrAmbient(n: vec3f, v: vec3f, up: vec3f, base: vec3f, metallic: f32, roughness: f32, skyColor: vec3f, groundColor: vec3f) -> vec3f {
  let rough = clamp(roughness, 0.04, 1.0);
  let u = normalize(up);
  let r = reflect(-v, n);
  let hemiN = dot(n, u) * 0.5 + 0.5;
  let hemiR = smoothstep(-0.25, 0.25, dot(r, u));
  let diffuseLight = mix(groundColor, skyColor, hemiN);
  let specularLight = mix(groundColor, skyColor, mix(hemiR, hemiN, rough)) + skyColor * 0.8 * exp(abs(dot(r, u)) * -7.0) * (1.0 - rough);
  return pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
}

/// 천의 보풀 광택 (Charlie 분포). pbrDirect와 같은 눈금
fn pbrSheen(n: vec3f, v: vec3f, l: vec3f, sheenColor: vec3f, sheenRoughness: f32, lightColor: vec3f) -> vec3f {
  let h = normalize(l + v);
  let NoL = max(dot(n, l), 0.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = max(dot(n, h), 0.0);
  let a = max(sheenRoughness * sheenRoughness, 0.01);
  let invA = 1.0 / a;
  let sin2h = max(1.0 - NoH * NoH, 1e-4);
  let D = (invA + 2.0) * pow(sin2h, invA * 0.5) / (2.0 * PBR_PI);
  let V = 1.0 / ((NoL + NoV - NoL * NoV) * 4.0 + 1e-4);
  return sheenColor * (D * V) * lightColor * NoL * PBR_PI;
}

/// 둘레 빛이 내는 보풀 광택의 어림값: 정면에서 옅고 윤곽에서 짙다
fn pbrSheenAmbient(n: vec3f, v: vec3f, sheenColor: vec3f, diffuseLight: vec3f) -> vec3f {
  let NoV = max(dot(n, v), 0.0);
  return sheenColor * diffuseLight * (grazing(NoV, 3.0) * 0.6 + 0.15);
}

/// 판 광원 i가 world에 닿는 방향(xyz)과 빛(rgb 세기는 따로). 프레임 uniform `panelPosition`·`panelNormal`·`panelColor`를 읽는다
struct PanelHit {
  l: vec3f,
  color: vec3f,
}

fn panelHit(i: u32, world: vec3f) -> PanelHit {
  let toLight = frame.panelPosition[i].xyz - world;
  let d2 = dot(toLight, toLight);
  var hit: PanelHit;
  hit.l = toLight * inverseSqrt(max(d2, 1e-6));
  let facing = max(dot(-hit.l, normalize(frame.panelNormal[i].xyz)), 0.0);
  hit.color = frame.panelColor[i].rgb * facing / (d2 + frame.panelSize * frame.panelSize);
  return hit;
}

/// 판 광원을 모두 더한 직사광 (frame.panelCount개). base를 검게 주면 반사만 남는다.
/// 판마다 render 층 머리의 `panelShadow`(판 광원 그림자 기능이 없으면 1)로 가린다. `geometryNormal`은 요철을 넣지 않은 면 법선 (그림자 읽기 밀기)
fn pbrPanels(n: vec3f, v: vec3f, world: vec3f, geometryNormal: vec3f, base: vec3f, metallic: f32, roughness: f32) -> vec3f {
  var sum = vec3f(0.0);
  let count = u32(frame.panelCount + 0.5);
  for (var i = 0u; i < count; i++) {
    let hit = panelHit(i, world);
    sum += pbrDirect(n, v, hit.l, base, metallic, roughness, hit.color * panelShadow(i, world, geometryNormal));
  }
  return sum;
}
