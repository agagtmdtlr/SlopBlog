// 공용 툰 음영 (WGSL판, TSL `lib/shading/node/toon.ts`와 같은 식).

/// 빛의 양(N·L)을 경계 두 개에서 끊어 세 단계 밝기로. edges = (밝음 시작, 중간 시작), levels = (밝음, 중간, 어두움)
fn toonShade(ndl: f32, edges: vec2f, levels: vec3f) -> f32 {
  return select(select(levels.z, levels.y, ndl > edges.y), levels.x, ndl > edges.x);
}

/// 빛 쪽 가장자리의 얇은 밝은 띠 (0 또는 1). n, toCamera는 정규화한 법선과 표면→카메라 방향
fn toonRim(n: vec3f, toCamera: vec3f, ndl: f32, edge: f32, minLight: f32) -> f32 {
  return step(edge, 1.0 - max(dot(n, toCamera), 0.0)) * step(minLight, ndl);
}
