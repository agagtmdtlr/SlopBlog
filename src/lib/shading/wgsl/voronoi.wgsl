// 3D 보로노이 칸 (WGSL판, TSL `lib/shading/node/voronoi.ts`와 같은 식). 자리 p(칸 하나 = 1)에서 가장 가까운 점과 둘째로 가까운 점을 찾는다.
// 칸마다 점 하나를 hash3로 흩고(jitter 0이면 칸 가운데, 1이면 칸 전체), 거리는 flow 방향으로 stretch배 늘인 잣대로 재서 칸이 그 방향으로 길쭉해진다.
#import hash

struct VoronoiCells {
  nearest: vec3f,
  second: vec3f,
  /// 둘째 거리 - 첫째 거리 (칸 경계에서 0)
  gap: f32,
}

fn voronoi3(p: vec3f, flow: vec3f, stretch: f32, jitter: f32) -> VoronoiCells {
  let cell = floor(p);
  let f = normalize(flow);
  // 흐름 방향 성분을 1/stretch로 줄여 재면 그 방향으로 stretch배 긴 칸이 된다
  let squeeze = 1.0 / (stretch * stretch) - 1.0;
  var nearest = vec3f(0.0);
  var second = vec3f(0.0);
  var d1 = 1e9;
  var d2 = 1e9;
  for (var z = -1; z < 2; z++) {
    for (var y = -1; y < 2; y++) {
      for (var x = -1; x < 2; x++) {
        let c = cell + vec3f(f32(x), f32(y), f32(z));
        let jit = vec3f(hash3(c), hash3(c + vec3f(17.1, 3.7, 9.3)), hash3(c + vec3f(5.3, 21.9, 13.7)));
        // 묶음은 TSL판과 같게 둔다 (hash3가 작은 반올림 차이를 키운다)
        let point = c + ((jit - 0.5) * jitter + 0.5);
        let delta = point - p;
        let along = dot(delta, f);
        let d = dot(delta, delta) + along * along * squeeze;
        let isFirst = d < d1;
        let isSecond = d < d2;
        // 첫째가 바뀌면 옛 첫째가 둘째로 내려간다
        second = select(select(second, point, isSecond), nearest, isFirst);
        d2 = select(select(d2, d, isSecond), d1, isFirst);
        nearest = select(nearest, point, isFirst);
        d1 = select(d1, d, isFirst);
      }
    }
  }
  return VoronoiCells(nearest, second, sqrt(d2) - sqrt(d1));
}
