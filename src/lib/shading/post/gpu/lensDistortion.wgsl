// 렌즈 왜곡 (gpu판, TSL `node/passes/lensDistortion.ts`와 같은 식): 배럴 왜곡과 색 번짐. 좌표는 왼쪽 아래 원점(postUv).

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let q0 = postUv(p) * 2.0 - 1.0;
  let aspect = params.resolution.x / params.resolution.y;
  let q = q0 * vec2f(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  let r2 = dot(q, q);
  let source = q0 * (params.edge * r2 * r2 + 1.0) / (params.edge + 1.0);
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  let split = params.chroma * r2;
  let g = inputAt(source * 0.5 + 0.5);
  let red = inputAt(source * (split + 1.0) * 0.5 + 0.5).r;
  let blue = inputAt(source * (1.0 - split) * 0.5 + 0.5).b;
  return postOutput(vec4f(red, g.g, blue, g.a));
}
