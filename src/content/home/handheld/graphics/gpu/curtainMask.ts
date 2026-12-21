import { TextureUsage } from '../../../../../lib/gpu';
import type { RenderContext } from '../../../../../lib/render';
import { HOME_CURTAIN_MASK } from '../../look/homeLights';
import { WINDOW } from '../../look/room';
import { windowOpenAmount } from '../../look/sash';
import { CURTAIN_MASK, drawWindowHole } from '../../look/windowMask';

/** gpu 길 커튼 뒤 창 구멍 그림 */
export interface CurtainMaskGpu {
  /** 창을 여닫았으면 초당 4번까지 다시 그려 올린다 (그렸으면 `true`) */
  update(seconds: number): boolean;
  /** 여닫은 뒤 그림이 아직 따라오지 않았는지 (그리기를 멈추지 않게) */
  pending(): boolean;
  dispose(): void;
}

/**
 * 커튼 뒤 창 구멍 그림을 이름표 `HOME_CURTAIN_MASK`에 단다 (gpu 길, three 길 `curtainLightMask`): 같은 캔버스 그림(`look/windowMask.ts`의 `drawWindowHole`)을
 * three 캔버스 텍스처처럼 위아래 뒤집어 올린다. 커튼 재질(`lightMask: 'curtain'`)이 비침으로 읽는다.
 */
export function enableCurtainMask(render: RenderContext): CurtainMaskGpu {
  const { size } = CURTAIN_MASK;
  const blur = size * WINDOW.curtain.behindBlur;
  const canvas = drawWindowHole(size, blur, true);
  let drawnOpen = windowOpenAmount();
  let drawnAt = Number.NEGATIVE_INFINITY;
  const texture = render.gpu.texture({
    width: size,
    height: size,
    format: 'rgba8unorm',
    usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT,
    label: 'curtain mask',
  });
  texture.writeImage(canvas, true);
  render.textures.set(HOME_CURTAIN_MASK, texture);
  return {
    update(seconds) {
      if (drawnOpen === windowOpenAmount() || Math.abs(seconds - drawnAt) < CURTAIN_MASK.interval) return false;
      drawnOpen = windowOpenAmount();
      drawnAt = seconds;
      drawWindowHole(size, blur, true, canvas);
      texture.writeImage(canvas, true);
      return true;
    },
    pending: () => drawnOpen !== windowOpenAmount(),
    dispose() {
      if (render.textures.get(HOME_CURTAIN_MASK) === texture) render.textures.delete(HOME_CURTAIN_MASK);
      texture.destroy();
    },
  };
}
