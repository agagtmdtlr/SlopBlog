import { CanvasTexture } from 'three';
import { drawTitleCard, loadTitleCardFonts } from '../../../../lib/titleCard';
import { HOME_TITLE_CARD, homeTitleFonts } from '../../titleCardStyle';
import { canvasTexture } from './canvasTexture';
import { newCanvas } from '../../canvasArt';

/**
 * 메인 페이지 제목 카드 그림 (글과 글꼴은 `titleCardStyle.ts`). 글꼴을 다 불러오면 그리고 `onReady`를 부른다.
 * 그 전에는 투명한 그림이라 아무것도 덮지 않는다. 글꼴은 로딩 화면이 먼저 불러 둔 것을 그대로 쓴다 (`loadTitleCardFonts`가 한 번만 받는다).
 */
export function createTitleCardImage(title: string, onReady: () => void): CanvasTexture {
  const canvas = newCanvas(1);
  const texture = canvasTexture(canvas, { mipmaps: false });
  void loadTitleCardFonts(homeTitleFonts()).then(() => {
    drawTitleCard(canvas, { title, titleUppercase: HOME_TITLE_CARD.titleUppercase, titleFont: HOME_TITLE_CARD.titleFont, subtitleFont: HOME_TITLE_CARD.subtitleFont });
    texture.needsUpdate = true;
    onReady();
  });
  return texture;
}
