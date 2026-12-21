import type { Vec3 } from '../../../lib/math/math';
import type { Graphics } from '../../../runtime/render/graphics';
import type { MeadowFrameInput } from './gpu/meadowGpuScene';
import { CamcorderLayer } from './camcorderLayer';
import { GiantLayer } from './giantLayer';
import { GrassLayer } from './grassLayer';
import { GroundLayer } from './groundLayer';
import { LightningLayer } from './lightningLayer';
import { RainLayer } from './rainLayer';
import { SkyTvLayer } from './skyTvLayer';

/**
 * 초원의 three 길 층 모음 (docs/content/meadow.md). 층 등록 차례: 땅 → 거인 → 텔레비전 → 잔디 → 번개 → 비 → 캠코더 HUD.
 * 번개와 비는 반투명이라 불투명한 텔레비전·잔디 다음에 그린다. 앞의 비가 먼 번개 위에 덮인다.
 * 캠코더 HUD는 스크린 패스 뒤에 화면에 바로 덮는다 (overlay).
 */
export class MeadowLayers {
  private readonly ground: GroundLayer;
  private readonly grass: GrassLayer;
  private readonly skyTvs = new SkyTvLayer();
  private readonly giants = new GiantLayer();
  private readonly rain = new RainLayer();
  private readonly lightning = new LightningLayer();
  private readonly camcorder: CamcorderLayer | null;

  /** @param hud 캠코더 HUD 층을 더한다 (글자 아틀라스에 DOM이 필요하다. 확인 도구는 끈다) */
  constructor(graphics: Graphics, groundColor: Vec3, hud = true) {
    this.ground = new GroundLayer(groundColor);
    this.grass = new GrassLayer(groundColor);
    this.camcorder = hud ? new CamcorderLayer() : null;
    for (const layer of [this.ground, this.giants, this.skyTvs, this.grass, this.lightning, this.rain, this.camcorder]) if (layer) graphics.addLayer(layer);
  }

  /** 이번 프레임의 값 (gpu 길 `MeadowGpuScene.sync`와 같은 값) */
  set(input: MeadowFrameInput): void {
    this.ground.set(input.time);
    this.grass.set(input.wind, input.pusher, input.time);
    this.rain.set(input.wind);
    this.lightning.set(input.strike, input.flash);
    this.skyTvs.set(input.tvs, input.time);
    this.giants.set(input.giants);
    this.camcorder?.set(input.time, input.flash);
  }
}
