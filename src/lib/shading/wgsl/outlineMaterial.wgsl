// 공용 외곽선 재질 템플릿 (재질 타입 `outline`, `materials.ts`). TSL판 `styles/outline/outlineNodeMaterial.ts`와 같은 식이다:
// 뒷면 껍데기(앞면을 버린다)를 화면에서 법선 쪽으로 `thickness` 픽셀만큼 밀어낸다. 두께의 잣대는 그리는 타깃 크기(`frame.resolution`).
// RECEDE를 켜면 카메라를 보는 면일수록 덜 밀고, 껍데기를 `recede`(월드)만큼 카메라 뒤로 물린다 (매끈하고 굴곡진 물체).

struct VertexOut {
  @builtin(position) clip: vec4f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let viewPos = frame.view * modelMatrix(v) * vec4f(v.position, 1.0);
  var clip = frame.projection * viewPos;
  if (RECEDE) {
    // 화면 자리는 그대로 두고 깊이만 물린다 (자리까지 물리면 원근으로 줄어들어 선이 얇아진다)
    let behind = frame.projection * (viewPos - vec4f(0.0, 0.0, material.recede, 0.0));
    clip = vec4f(clip.xy, behind.z / behind.w * clip.w, clip.w);
  }
  let viewNormal = normalize((frame.view * vec4f(normalMatrix(v) * vertexNormal(v), 0.0)).xyz);
  let dir = viewNormal.xy;
  let len = length(dir);
  let offset = select(select(vec2f(0.0), dir / len, len > 1e-4), dir, RECEDE);
  clip = vec4f(clip.xy + offset * material.thickness * 2.0 / frame.resolution * clip.w, clip.zw);
  var out: VertexOut;
  out.clip = clip;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  return vec4f(outputFromSrgb(material.ink), 1.0);
}
