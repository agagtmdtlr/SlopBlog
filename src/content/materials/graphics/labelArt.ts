import type { Canvas2D } from '../../../lib/texture';
import { LABEL_SIZE, labelNumber, MATERIAL_STYLES } from '../styles';

// 재질 이름표 그림 (three 없이 두 그리기 길이 같이 쓴다, docs/content/materials.md)

/** 이름표 그림 한 줄의 픽셀 크기. 줄 비율은 이름표 비율(`LABEL_SIZE`)과 같다 */
const ROW_WIDTH = 1024;
const ROW_HEIGHT = Math.round((ROW_WIDTH * LABEL_SIZE.height) / LABEL_SIZE.width);
/** 글꼴: 리소스 없이 기기 글꼴. 번호는 고정폭 */
const NAME_FONT = '600 52px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const NUMBER_FONT = '500 34px ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace';
/** 글자 색 (sRGB). 이름은 옅은 흰색(블룸 문턱 바로 아래), 번호는 흐린 회색 */
const NAME_COLOR = '#d9dbe2';
const NUMBER_COLOR = '#6f7380';
/** 번호와 이름 사이 (px) */
const GAP = 22;

/** 이름표 그림의 픽셀 크기 (아홉 줄을 세로로 쌓은 한 장) */
export const LABEL_ART_SIZE = { width: ROW_WIDTH, height: ROW_HEIGHT * MATERIAL_STYLES.length } as const;

/** 아홉 스타일 이름표를 세로로 쌓은 그림 한 장 (줄 `i` = 스타일 `i`). 각 줄 가운데에 "번호 이름"을 쓴다 */
export function drawMaterialLabels(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_ART_SIZE.width;
  canvas.height = LABEL_ART_SIZE.height;
  const g = canvas.getContext('2d');
  if (g) paintMaterialLabels(g);
  return canvas;
}

/** 이름표 그림을 2D 문맥에 그린다 (three 길 `drawMaterialLabels`와 gpu 길 `CanvasTexture`가 같이 쓴다) */
export function paintMaterialLabels(g: Canvas2D): void {
  g.textBaseline = 'middle';
  MATERIAL_STYLES.forEach((style, i) => {
    const number = labelNumber(i);
    g.font = NUMBER_FONT;
    const numberWidth = g.measureText(number).width;
    g.font = NAME_FONT;
    const nameWidth = g.measureText(style.label).width;
    const left = (ROW_WIDTH - (numberWidth + GAP + nameWidth)) / 2;
    const y = ROW_HEIGHT * (i + 0.5);
    g.fillStyle = NUMBER_COLOR;
    g.font = NUMBER_FONT;
    g.fillText(number, left, y + 2);
    g.fillStyle = NAME_COLOR;
    g.font = NAME_FONT;
    g.fillText(style.label, left + numberWidth + GAP, y);
  });
}

