import { isLowQuality, qualitySettings, TextureUsage, type GpuContext, type GpuTexture } from '../../../../../lib/gpu';
import type { RenderContext, ScreenPass, TextureHandle } from '../../../../../lib/render';
import type { Node } from '../../../../../lib/scene';
import { ScreenPassList } from '../../../../../lib/shading/post';
import { createLightShaftsGpu, createTitleCardGpu, standaloneGpuPassFactories } from '../../../../../lib/shading/post/gpu';
import { drawTitleCard, loadTitleCardFonts } from '../../../../../lib/titleCard';
import { debugControls } from '../../../../../lib/profiler';
import { newCanvas, prefersReducedMotion } from '../../../canvasArt';
import { HOME_TITLE_CARD, homeTitleFonts } from '../../../titleCardStyle';
import { canvasImage } from '../../look/canvasImage';
import { LIGHT_SHAFT_BOX, windowMaskMatrix } from '../../look/homeLights';
import { HOME_PASS_OPTIONS, HOME_TUNING, TUNED, withoutPost, withoutRetro } from '../../tuning';

/** 후처리가 장면에서 읽는 것 */
export interface HomePostSource {
  /** 눕힌 책상 판 (빛 상자 좌표의 뿌리) */
  readonly table: Node;
  /** 책상 윗면 높이 (판 좌표 z) */
  readonly floorZ: number;
  /** 이번 프레임의 창빛 가림 그림 (아직 없으면 null) */
  windowLight(): GpuTexture | null;
  /** 이번 프레임의 제목 가림 깊이 그림 (가리는 메시만 그린 것, 없으면 null) */
  titleMask(): TextureHandle | null;
}

/**
 * gpu 길 메인 페이지 후처리: 순서는 튜닝 `post.chain`(SSAO → 창 틈새 빛줄기 → 제목 카드 → 레트로 열화 → 필름 룩),
 * `?post=off`·`?retro=off`로 끄고, 내부 해상도는 `post.renderScale`이다. 빛줄기는 창빛 가림 그림을 빛 상자로 읽고, 제목 카드는 글꼴을 다 불러오면 그린다.
 * 제목은 로봇이 앞에서 가린다 (가리는 메시만 그린 깊이 그림, `titleMaskFeature.ts`).
 */
export class HomePost {
  private readonly list: ScreenPassList<ScreenPass>;
  private readonly search = typeof location === 'undefined' ? '' : location.search;
  private readonly still = prefersReducedMotion();
  /** 빛줄기 색 (선형, 튜닝 `windowSun`의 색 × 세기를 프레임마다 다시 넣는다) */
  private readonly sunColor: [number, number, number] = [0, 0, 0];
  private black: GpuTexture | null = null;

  constructor(gpu: GpuContext, source: HomePostSource, title: string) {
    const canvas = newCanvas(1);
    const titleImage = canvasImage(canvas, { colorSpace: 'srgb', mipmaps: false, label: 'home title card' });
    void loadTitleCardFonts(homeTitleFonts()).then(() => {
      drawTitleCard(canvas, { title, titleUppercase: HOME_TITLE_CARD.titleUppercase, titleFont: HOME_TITLE_CARD.titleFont, subtitleFont: HOME_TITLE_CARD.subtitleFont });
      titleImage.needsUpdate();
    });
    const { x, y, z } = LIGHT_SHAFT_BOX;
    this.list = new ScreenPassList<ScreenPass>(
      {
        ...standaloneGpuPassFactories(TUNED),
        lightShafts: () =>
          createLightShaftsGpu(TUNED.lightShafts, {
            box: source.table,
            min: [x[0], y[0], source.floorZ + z[0]],
            max: [x[1], y[1], source.floorZ + z[1]],
            mask: { texture: () => source.windowLight() ?? this.blackTexture(gpu), matrix: windowMaskMatrix() },
            color: this.sunColor,
          }),
        titleCard: () => createTitleCardGpu(TUNED.titleCard, { texture: titleImage, mask: () => source.titleMask(), maskIsDepth: true }),
      },
      false,
    );
    // 디버그 패널 `url` 줄: 누르면 `?post=off`·`?retro=off`를 바꿔 다시 불러온다 (docs/lib/profiler/debugPanel.md "디버그 패널")
    const query = new URLSearchParams(this.search);
    debugControls.flag({ param: 'post', on: query.get('post') !== 'off' });
    debugControls.flag({ param: 'retro', on: query.get('retro') !== 'off' });
  }

  /** 지금 넣을 스크린 패스 (튜닝 순서에서 꺼 둔 것을 뺀다). 편집기에서 순서를 바꾸면 다시 부른다. `enabled`가 거짓이면 비운다 (편집기 렌더 모드) */
  passes(enabled = true): ScreenPass[] {
    const order = enabled ? withoutLowQuality(withoutPost(withoutRetro(TUNED.post.chain, this.search), this.search)) : [];
    for (const name of HOME_PASS_OPTIONS) HOME_TUNING.setActive(name, order.includes(name));
    return this.list.update(order);
  }

  /** 프레임마다: 필름 알갱이·레트로 흔들림의 시계, 빛줄기 색 */
  tick(): void {
    const sun = TUNED.windowSun;
    for (let i = 0; i < 3; i++) this.sunColor[i] = sun.color[i] * sun.intensity;
    this.list.tick({ clock: this.still ? 0 : (performance.now() / 1000) % 1000, still: this.still });
  }

  /** 장면을 놓을 때 (모듈은 실행 틀 `setScreenPasses`가 지운다) */
  dispose(): void {
    this.black?.destroy();
    this.black = null;
  }

  /** 창빛 가림 그림을 아직 그리지 않은 첫 프레임에 꽂는 검은 한 칸 */
  private blackTexture(gpu: GpuContext): GpuTexture {
    if (!this.black) {
      this.black = gpu.texture({ width: 1, height: 1, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'home no light mask' });
      this.black.write(new Uint8Array([0, 0, 0, 255]), 4);
    }
    return this.black;
  }
}

/** 간소화판(휴대폰)은 무거운 SSAO·빛줄기를 체인에서 뺀다 (docs/lib/gpu.md "품질 등급") */
export const LOW_QUALITY_SKIPPED_PASSES: readonly string[] = ['ssao', 'lightShafts'];

function withoutLowQuality(order: readonly string[]): readonly string[] {
  return isLowQuality() ? order.filter((name) => !LOW_QUALITY_SKIPPED_PASSES.includes(name)) : order;
}

/**
 * 후처리를 실행 틀에 잇는다: 지금 순서를 넘기고, 편집기에서 순서·내부 해상도를 바꾸면 따라간다 (빠진 모듈은 실행 틀 `setScreenPasses`가 지운다).
 * 돌려준 `tick`을 프레임마다 부르고 `dispose`로 뗀다. `setEnabled(false)`면 체인을 비운다 (편집기 렌더 모드).
 */
export function connectHomePost(
  render: RenderContext,
  source: HomePostSource,
  title: string,
  setPasses: (passes: ScreenPass[]) => void,
): { tick(): void; setEnabled(on: boolean): void; dispose(): void } {
  const post = new HomePost(render.gpu, source, title);
  const scale = () => (render.post.renderScale = Math.min(TUNED.post.renderScale, qualitySettings().renderScale));
  let enabled = true;
  scale();
  setPasses(post.passes());
  const stops = [HOME_TUNING.onChange(() => setPasses(post.passes(enabled)), 'post', 'chain'), HOME_TUNING.onChange(scale, 'post', 'renderScale')];
  return {
    tick: () => post.tick(),
    // 편집기 렌더 모드는 후처리 없이 그린다
    setEnabled: (on) => {
      if (on === enabled) return;
      enabled = on;
      setPasses(post.passes(on));
    },
    dispose: () => {
      for (const stop of stops) stop();
      post.dispose();
    },
  };
}
