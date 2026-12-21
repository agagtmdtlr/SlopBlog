// 프레임 톤 매핑 (WGSL판). 재질 셰이더가 부른다: 프레임 uniform `frame.tone`을 읽으므로 후처리 셰이더(프레임 없음)는 `color`만 부른다.
#import color

/// 프레임 톤 매핑(`frame.tone`: x 종류 0 ACES·1 AgX·2 없음, y AgX 노출, z 채도, w 대비)으로 선형 색을 누른다
fn toneMap(color: vec3f) -> vec3f {
  let tone = frame.tone;
  if (tone.x > 1.5) {
    return color;
  }
  if (tone.x > 0.5) {
    return agxFilm(color * tone.y, tone.z, tone.w);
  }
  return acesFilm(color);
}
