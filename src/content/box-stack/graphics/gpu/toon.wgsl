// 상자 쌓기의 툰 재질 템플릿 (재질 타입 `box-stack.toon`, `toonMaterial.ts`). TSL판 `lib/shading/styles/toon/toonNodeMaterial.ts`와 같은 식이다:
// 빛 양(N·L)을 경계 둘에서 끊은 세 단계 밝기, 빛 쪽 가장자리의 얇은 밝은 띠(rim). fade·flash는 이 씬이 쓰지 않아 뺐다.
// 색은 sRGB 값으로 계산해 그대로 낸다. 캔버스 형식이 sRGB가 아니라(bgra8unorm) 화면에 그 값이 나온다
// (three 길은 srgbToLinear로 낸 뒤 렌더러가 다시 sRGB로 바꿔 같은 값이 된다, 결정 W2).
// 단계 4에서 공용 조각(lib/shading/wgsl/)으로 옮긴다.
//
// 이 앞에 render 층이 붙인다 (docs/lib/render.md "셰이더 조립"): uniform `frame`(viewProjection, cameraPosition, lightDirection 따위),
// `object`(월드·법선 행렬), `material`(이 타입의 스키마: color, shadeEdges, rim, shadeLevels), 꼭짓점 레이아웃에서 만든 `VertexIn`과
// 읽기 함수 `modelMatrix(v)`·`normalMatrix(v)`·`instanceColor(v)` (인스턴스가 아니면 객체 행렬만, 색 1).

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = modelMatrix(v) * vec4f(v.position, 1.0);
  var output: VertexOut;
  output.clip = frame.viewProjection * world;
  output.world = world.xyz;
  // 상자·공은 크기가 고르므로 위 3×3로 법선을 돌리고 조각에서 정규화한다
  output.normal = normalMatrix(v) * v.normal;
  output.color = material.color * instanceColor(v);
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
  let ndl = dot(n, frame.lightDirection);
  var shaded = input.color * toonShade(ndl, material.shadeEdges, material.shadeLevels);
  let toCamera = normalize(frame.cameraPosition - input.world);
  shaded = mix(shaded, vec3f(1.0), toonRim(n, toCamera, ndl, 0.72, 0.2) * material.rim);
  return vec4f(shaded, 1.0);
}
