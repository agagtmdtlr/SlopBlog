// 해진 느낌 (WGSL판, TSL `pbrNodeMaterial.ts`의 wear 갈래와 같은 식). 해짐 그림(`lib/shading/wear.ts`의 `drawWearMap`, 채널 넷)을
// 물체 자체 좌표에 세 축으로 깔아 읽고, 화면 미분으로 잰 모서리 몫을 더해 거칠기를 올린다. 조각 단계에서 고른 흐름으로 부른다.

/// 세 축으로 깐 해짐 그림. q는 칸 단위 자리(물체 좌표 미터 / 칸 크기), n은 물체 좌표 법선
fn wearTriplanar(wearMap: texture_2d<f32>, wearSampler: sampler, q: vec3f, n: vec3f) -> vec4f {
  let wn = normalize(n);
  var w = pow(abs(wn), vec3f(4.0));
  w = w / max(w.x + w.y + w.z, 1e-5);
  // 축마다 자리를 어긋나게 해 같은 흔적이 겹쳐 보이지 않게 한다
  return textureSample(wearMap, wearSampler, q.zy + vec2f(0.37, 0.11)) * w.x
    + textureSample(wearMap, wearSampler, q.xz + vec2f(0.73, 0.59)) * w.y
    + textureSample(wearMap, wearSampler, q.xy) * w.z;
}

/// 모서리 몫 0~1: 화면에서 법선이 도는 빠르기 / 자리가 옮는 빠르기 = 굽은 정도 (1/반지름, 미터)
fn wearEdge(geometryNormal: vec3f, world: vec3f, metersPerUnit: f32, wearSample: vec4f) -> f32 {
  let turn = length(fwidth(geometryNormal));
  let moved = length(fwidth(world)) * metersPerUnit;
  return smoothstep(120.0, 600.0, turn / max(moved, 1e-7)) * clamp(wearSample.a + wearSample.r + 0.45, 0.0, 1.0);
}

/// 해짐을 거칠기에 더한다. weights는 채널 넷의 무게, edgeAmount는 모서리 몫의 무게
fn wearRoughness(roughness: f32, wearSample: vec4f, weights: vec4f, edgeAmount: f32, edge: f32, strength: f32) -> f32 {
  return clamp(roughness + (dot(weights, wearSample) + edgeAmount * edge) * strength, 0.04, 1.0);
}
