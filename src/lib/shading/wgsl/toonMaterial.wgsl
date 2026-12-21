// 공용 툰 재질 템플릿 (재질 타입 `toon`, `materials.ts`). TSL판 `styles/toon/toonNodeMaterial.ts`와 같은 식이다:
// 빛 양(N·L)을 경계 둘에서 끊은 세 단계 밝기, 빛 쪽 가장자리의 얇은 밝은 띠, 종이색으로 바래기(fade), 흰빛 번쩍임(flash).
// 색은 sRGB 값으로 계산해 `outputFromSrgb`로 낸다 (캔버스면 그대로, 후처리 체인의 선형 타깃이면 선형으로). 인스턴스 색이 있으면 `color` 대신 그 색을 쓴다.
#import toon

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = modelMatrix(v) * vec4f(v.position, 1.0);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.normal = normalMatrix(v) * vertexNormal(v);
  out.color = select(material.color, instanceColor(v), INSTANCE_COLOR);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let ndl = dot(n, frame.lightDirection);
  var shaded = input.color * toonShade(ndl, material.shadeEdges, material.shadeLevels);
  let toCamera = normalize(frame.cameraPosition - input.world);
  shaded = mix(shaded, vec3f(1.0), toonRim(n, toCamera, ndl, 0.72, 0.2) * material.rim);
  shaded = mix(shaded, mix(material.paper, vec3f(dot(shaded, vec3f(0.33))), 0.35), material.fade);
  shaded = mix(shaded, vec3f(1.0), material.flash);
  return vec4f(outputFromSrgb(shaded), 1.0);
}
