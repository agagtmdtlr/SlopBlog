// 소품 그림이 부르는 글꼴(Arial, Georgia, Segoe Print …)이 리눅스에 없을 때 대신할 글꼴 (docs/dev/shot.md "다른 점").
// Liberation은 Arial·Times New Roman·Courier New와 글자 폭이 같다. 나머지는 느낌만 비슷하다.

const STAND_INS = {
  'Liberation Sans': ['Arial', 'Helvetica', 'Helvetica Neue', 'Trebuchet MS', 'Verdana'],
  'Liberation Serif': ['Times New Roman', 'Times', 'Georgia'],
  'Liberation Mono': ['Courier New', 'Courier'],
  'Inter Display Black': ['Arial Black', 'Arial Bold'],
  'Comic Neue': ['Segoe Print', 'Comic Sans MS', 'Bradley Hand', 'Marker Felt'],
};

/** 있는 글꼴에 없는 이름을 단다 */
export function aliasFonts(fonts) {
  for (const [family, names] of Object.entries(STAND_INS)) {
    if (!fonts.has(family)) continue;
    for (const name of names) if (!fonts.has(name)) fonts.setAlias(family, name);
  }
}
