// 공용 툰 재질의 WGSL판, 단계 0 시험용 (docs/plans/webgpuPort.md). TSL판 `lib/shading/styles/toon/toonNodeMaterial.ts`와 같은 식이다:
// 빛 양(N·L)을 경계 둘에서 끊은 세 단계 밝기, 빛 쪽 가장자리의 얇은 밝은 띠(rim). fade·flash는 이 씬이 쓰지 않아 뺐다.
// 색은 sRGB 값으로 계산해 그대로 낸다. 캔버스 형식이 sRGB가 아니라(bgra8unorm) 화면에 그 값이 나온다
// (three 길은 srgbToLinear로 낸 뒤 렌더러가 다시 sRGB로 바꿔 같은 값이 된다, 결정 W2).
// 단계 4에서 공용 조각(lib/shading/wgsl/)으로 옮긴다.

struct Frame {
  viewProjection: mat4x4f,
  cameraPosition: vec4f,
  // 표면에서 해를 향하는 단위 벡터
  lightDirection: vec4f,
}

struct Toon {
  // (밝음 시작, 중간 시작)
  shadeEdges: vec2f,
  rim: f32,
  _pad: f32,
  // (밝음, 중간, 어두움)
  shadeLevels: vec4f,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var<uniform> toon: Toon;

struct VertexIn {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  // 인스턴스: 모델 행렬 네 열과 바탕색(sRGB)
  @location(2) model0: vec4f,
  @location(3) model1: vec4f,
  @location(4) model2: vec4f,
  @location(5) model3: vec4f,
  @location(6) color: vec3f,
}

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let model = mat4x4f(v.model0, v.model1, v.model2, v.model3);
  let world = model * vec4f(v.position, 1.0);
  var output: VertexOut;
  output.clip = frame.viewProjection * world;
  output.world = world.xyz;
  // 상자·공은 크기가 고르므로 모델 행렬로 법선을 돌리고 조각에서 정규화한다
  output.normal = (model * vec4f(v.normal, 0.0)).xyz;
  output.color = v.color;
  return output;
}

fn toonShade(ndl: f32, edges: vec2f, levels: vec3f) -> f32 {
  return select(select(levels.z, levels.y, ndl > edges.y), levels.x, ndl > edges.x);
}

fn toonRim(n: vec3f, toCamera: vec3f, ndl: f32, edge: f32, minLight: f32) -> f32 {
  return step(edge, 1.0 - max(dot(n, toCamera), 0.0)) * step(minLight, ndl);
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let ndl = dot(n, frame.lightDirection.xyz);
  var shaded = input.color * toonShade(ndl, toon.shadeEdges, toon.shadeLevels.xyz);
  let toCamera = normalize(frame.cameraPosition.xyz - input.world);
  shaded = mix(shaded, vec3f(1.0), toonRim(n, toCamera, ndl, 0.72, 0.2) * toon.rim);
  return vec4f(shaded, 1.0);
}
