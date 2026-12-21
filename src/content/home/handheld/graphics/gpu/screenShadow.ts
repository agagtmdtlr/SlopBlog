import type { Vec3 } from '../../../../../lib/math';
import { PanelShadowFeature, type RenderContext } from '../../../../../lib/render';
import { SCREEN_SHADOW_LOOK, screenShadowPose } from '../../look/screenShadow';

/** gpu 길 화면 빛 그림자: 모니터마다 카메라를 놓고, 그림자를 쓰는 모니터 수를 정하고, 소품이 옮기면 다시 그리게 한다 */
export interface ScreenShadowGpu {
  readonly feature: PanelShadowFeature;
  /** 모니터 `i`의 화면 빛 자리·앞쪽과 책상 면 법선 (월드). three 길 `placeScreenShadow`와 같다 */
  place(i: number, position: Vec3, normal: Vec3, deskUp: Vec3): void;
  /** 그림자를 쓰는 모니터 수 (앞 `n`개) */
  setCount(n: number): void;
}

/**
 * 모니터 화면 빛 그림자를 켠다 (gpu 길, three 길 `graphics/screenShadow.ts`): lib `PanelShadowFeature`에 모니터마다 한 층을 두고
 * 같은 카메라 값(`look/screenShadow.ts`)과 읽는 값으로 공용 PBR의 판 광원 빛을 가린다. 판 광원 i가 모니터 i의 화면 빛이다.
 */
export function enableScreenShadow(render: RenderContext): ScreenShadowGpu {
  const look = SCREEN_SHADOW_LOOK;
  const feature = new PanelShadowFeature({ panels: look.monitors, size: look.tile, fov: look.fov, near: look.near, far: look.far });
  feature.setReading(look.bias, look.normalBias);
  render.enable(feature);
  return {
    feature,
    place: (i, position, normal, deskUp) => void feature.setPanel(i, screenShadowPose(position, normal, deskUp)),
    setCount: (n) => void feature.setCount(n),
  };
}
