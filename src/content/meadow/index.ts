import { add, length, scale, type Vec3 } from '../../lib/math/math';
import { PLAYER_RADIUS } from '../../lib/character/player';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import type { Engine } from '../../runtime/engine';
import type { FrameView } from '../../runtime/frame';
import type { PlaySession } from '../../runtime/session';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { FirstPersonCamera } from './firstPersonCamera';
import type { MeadowFrameInput, MeadowGpuScene } from './graphics/gpu/meadowGpuScene';
import type { CamcorderHudPass } from './graphics/gpu/camcorderHud';
import type { MeadowLayers } from './graphics/meadowLayers';
import { MeadowScreenPasses } from './graphics/screenPasses';
import { MEADOW_CENTER } from './objects/meadowTerrain';
import { TUNED } from './tuning';
import { MEADOW_GROUND_COLOR, MeadowWorld } from './world';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: { layers: typeof import('./graphics/meadowLayers'); post: typeof import('../../lib/shading/post/node') } | null = null;
let gpuGraphics: {
  scene: typeof import('./graphics/gpu/meadowGpuScene');
  hud: typeof import('./graphics/gpu/camcorderHud');
  atlas: typeof import('./graphics/hudAtlas');
  post: typeof import('../../lib/shading/post/gpu');
} | null = null;

/**
 * 바람 부는 넓은 초원. 언덕진 분지를 빽빽한 잔디가 덮고, 바람 물결이 잔디를 눕히며 지나간다.
 * 하늘에는 플레이어 둘레에 절차적으로 스폰되는 검은 텔레비전들이 떠 있고, 바람에 비스듬히 비가 내리며, 하늘 곳곳에 번개가 쳐 초원을 번쩍 비춘다. 원경의 안개 속에는 거인들이 희미하게 서 있거나 걸어 다닌다.
 * 사람 눈높이의 1인칭 시점으로 걸어 다니고, 발치의 잔디가 갈라진다. 화면은 녹화 중인 옛날 캠코더처럼 보인다. 게임 규칙은 `MeadowWorld`가, 그래픽 등록은 `graphics/`가 맡는다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6): 기본은 순수 WebGPU 길(`MeadowGpuScene`, 편집기 없음), `?engine=three`면 three 길(`MeadowLayers`).
 */
export const meadowContent: ContentDefinition = {
  id: 'meadow',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') {
      if (!gpuGraphics) {
        const [scene, hud, atlas, post] = await Promise.all([
          import('./graphics/gpu/meadowGpuScene'),
          import('./graphics/gpu/camcorderHud'),
          import('./graphics/hudAtlas'),
          import('../../lib/shading/post/gpu'),
        ]);
        gpuGraphics = { scene, hud, atlas, post };
      }
    } else if (!threeGraphics) {
      const [layers, post] = await Promise.all([import('./graphics/meadowLayers'), import('../../lib/shading/post/node')]);
      threeGraphics = { layers, post };
    }
  },
  create(ctx) {
    return new MeadowContent(ctx);
  },
};

class MeadowContent implements ContentInstance {
  private readonly world = new MeadowWorld();
  private readonly camera = new FirstPersonCamera(this.world.player.position, MEADOW_CENTER, PLAYER_RADIUS);
  private readonly layers: MeadowLayers | null = null;
  private readonly gpuScene: MeadowGpuScene | null = null;
  private readonly hud: CamcorderHudPass | null = null;
  private readonly screen: MeadowScreenPasses<{ readonly name: string; readonly enabled: boolean; dispose(): void }>;
  private readonly drawCanvas: HTMLCanvasElement;
  private direction: Vec3 = [0, 0, 0];
  private readonly session: PlaySession;
  private readonly controls: WalkFlyControls;

  readonly debug = { world: this.world, camera: this.camera };

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    this.session = ctx.session;
    this.drawCanvas = graphics.canvas;
    // 시작·멈춤 화면과 걷기 조작 (1인칭: 앞뒤·옆·시점만 쓴다)
    ctx.own(new PlayScreen(ctx.session));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    graphics.setSkybox(null);
    if (ctx.engine === 'gpu') {
      const render = graphics.renderContext;
      if (!gpuGraphics || !render) throw new Error('meadow: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.scene.MeadowGpuScene(render, MEADOW_GROUND_COLOR);
      this.gpuScene = scene;
      ctx.own({ dispose: () => scene.dispose() });
      // 캠코더 HUD는 체인 맨 끝의 덧입히기 모듈이다
      this.hud = gpuGraphics.hud.createCamcorderHud(new gpuGraphics.atlas.HudAtlas());
      this.screen = new MeadowScreenPasses(gpuGraphics.post.standaloneGpuPassFactories(TUNED), this.hud);
    } else {
      if (!threeGraphics) throw new Error('meadow: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      this.layers = new threeGraphics.layers.MeadowLayers(graphics, MEADOW_GROUND_COLOR);
      this.screen = new MeadowScreenPasses(threeGraphics.post.standaloneNodePassFactories(TUNED));
    }
    // 렌즈 왜곡, 젖은 렌즈, 필름 룩은 스크린 패스로 한다. 순서는 튜닝 `post.chain`이고, 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    ctx.own(this.screen);
    graphics.setScreenPasses(this.screen.passes() as never);
    this.screen.watch((passes) => graphics.setScreenPasses(passes as never));
  }

  beforeStep(): void {
    const { forward, strafe, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    const direction = add(scale(this.camera.forward, forward), scale(this.camera.right, strafe));
    const magnitude = length(direction);
    this.direction = magnitude > 1 ? scale(direction, 1 / magnitude) : direction;
  }

  fixedStep(dt: number): void {
    this.world.fixedStep(dt, { direction: this.direction });
  }

  update(seconds: number, alpha: number): void {
    if (this.session.playing) this.camera.follow(this.world.interpolatedPlayerPosition(alpha), seconds);
  }

  render(alpha: number): FrameView {
    const input = meadowFrameInput(this.world, alpha);
    this.layers?.set(input);
    this.hud?.set(input.time, input.flash);
    this.screen.set(input.time);
    const view = { camera: this.camera.view, environment: this.world.environment(alpha) };
    this.gpuScene?.sync(input, view, this.drawCanvas.height);
    return view;
  }
}

/** 이번 프레임에 그림이 받는 값 (두 길이 같다) */
export function meadowFrameInput(world: MeadowWorld, alpha: number): MeadowFrameInput {
  return {
    time: world.time,
    wind: world.windFrame(alpha),
    pusher: world.grassPusher(alpha),
    strike: world.lightning.current,
    flash: world.lightningFlash(),
    tvs: world.skyTvList(),
    giants: world.giantSegments(),
  };
}
