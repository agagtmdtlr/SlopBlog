import type { Environment, FrameView } from '../../runtime/frame';
import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import { WalkFlyControls } from '../../runtime/controls/walkFlyControls';
import { PlayScreen } from '../../runtime/ui/playScreen';
import { assetUrl } from '../../lib/assets/assetUrl';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { debugControls } from '../../lib/profiler';
import { ScreenPassList } from '../../lib/shading/post';
import type { SponzaLayer } from './graphics/sponzaLayer';
import type { SponzaSky } from './graphics/skyDome';
import type { SponzaGpuScene } from './graphics/gpu/sponzaGpuScene';
import { clothEnabled } from './look';
import { SPONZA_PASS_OPTIONS, SPONZA_TUNING, TUNED } from './tuning';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: {
  layer: typeof import('./graphics/sponzaLayer');
  sky: typeof import('./graphics/skyDome');
  post: typeof import('../../lib/shading/post/node');
  shading: typeof import('../../lib/shading');
} | null = null;
let gpuGraphics: { scene: typeof import('./graphics/gpu/sponzaGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/** 후처리 모듈 하나 (두 길이 같은 꼴) */
interface SponzaPass {
  readonly name: string;
  tick?(time: { clock: number; scene: number }): void;
  dispose(): void;
}

/**
 * 그래픽스 데모로 널리 쓰이는 Crytek Sponza 아트리움을 PBR로 그리고 자유 카메라로 둘러보는 씬 (docs/content/sponza.md).
 * 모델은 Khronos glTF Sponza를 줄여 묶은 리소스 `sponza/model`이다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6): 기본은 순수 WebGPU 길(`SponzaGpuScene`, 편집기 없음), `?engine=three`면 three 길(`SponzaLayer`·`SponzaSky`).
 */
export const sponzaContent: ContentDefinition = {
  id: 'sponza',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') {
      if (!gpuGraphics) {
        const [scene, post] = await Promise.all([import('./graphics/gpu/sponzaGpuScene'), import('../../lib/shading/post/gpu')]);
        gpuGraphics = { scene, post };
      }
    } else if (!threeGraphics) {
      const [layer, sky, post, shading] = await Promise.all([
        import('./graphics/sponzaLayer'),
        import('./graphics/skyDome'),
        import('../../lib/shading/post/node'),
        import('../../lib/shading'),
      ]);
      threeGraphics = { layer, sky, post, shading };
    }
  },
  create(ctx) {
    return new SponzaContent(ctx);
  },
};

/** 자유 카메라 값 (모델 단위는 미터) */
export const SPONZA_FLY = { speed: 4, acceleration: 5, near: 0.05 };
/** 카메라 먼 면 (미터). 아트리움 전체가 30m 남짓이다 */
const FAR = 120;
/** 시작 자리: 아트리움 한쪽 끝, 사람 눈높이에서 긴 쪽(+X)을 본다 */
export const SPONZA_START = { position: [-11, 1.7, -0.4] as [number, number, number], yaw: -Math.PI / 2, pitch: 0.08 };

/**
 * 후처리를 쓰는지: 주소에 `?post=off`를 붙이면 스크린 패스 없이 예전처럼 재질 안에서 ACES로 톤 매핑해 캔버스에 바로 그린다
 * (HDR 카메라를 켜고 끈 화면·프레임 시간 견주기).
 */
export function postEnabled(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('post') !== 'off';
}

/** 지금 튜닝 값으로 HDR 카메라를 쓰는지 (체인에 있고 켜져 있다). 그러면 재질은 톤 매핑하지 않은 밝기를 낸다 */
export function hdrActive(chain: readonly string[], hdrCameraEnabled: boolean, post = true): boolean {
  return post && hdrCameraEnabled && chain.includes('hdrCamera');
}

/** 튜닝 `environment` 값으로 만든 엔진 환경 (배경색만 엔진이 쓴다. 빛은 층의 PBR 재질이 받는다) */
export function sponzaEnvironment(): Environment {
  const e = TUNED.environment;
  return {
    lightDirection: e.sunDirection,
    lightColor: e.sunColor,
    skyColor: e.skyColor,
    groundColor: e.groundColor,
    background: e.skyZenith,
  };
}

class SponzaContent implements ContentInstance {
  private readonly controls: WalkFlyControls;
  private readonly camera = new FlyCamera(SPONZA_START.position, SPONZA_FLY);
  /** three 길 층 또는 gpu 길 장면 (둘 다 천을 `advance`로 움직인다) */
  private readonly sponza: SponzaLayer | SponzaGpuScene;
  private readonly gpuScene: SponzaGpuScene | null = null;
  private readonly passes: ScreenPassList<SponzaPass>;
  private hdr = false;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    const graphics = ctx.graphics;
    // 시작·멈춤 화면과 나는 조작 (앞뒤·옆·위아래 Q/E·Shift·시점)
    ctx.own(new PlayScreen(ctx.session));
    this.controls = ctx.own(new WalkFlyControls(ctx));
    graphics.setSkybox(null);
    this.camera.yaw = SPONZA_START.yaw;
    this.camera.pitch = SPONZA_START.pitch;
    let sky: SponzaSky | null = null;
    let setTone: (hdr: boolean) => void;
    if (ctx.engine === 'gpu') {
      const render = graphics.renderContext;
      if (!gpuGraphics || !render) throw new Error('sponza: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.scene.SponzaGpuScene(render, {
        source: () => fetch(assetUrl('sponza/model')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`sponza/model: ${r.status}`)))),
        decode: gpuGraphics.scene.decodeImage,
        cloth: clothEnabled(),
        onError: ctx.onError,
      });
      this.sponza = this.gpuScene = scene;
      ctx.own({ dispose: () => scene.dispose() });
      this.passes = new ScreenPassList<SponzaPass>(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false);
      // HDR 카메라를 쓰면 재질은 톤 매핑하지 않은 밝기(HDR)를 낸다 (톤 없음 2), 안 쓰면 ACES(0)
      setTone = (hdr) => {
        render.tone = { kind: hdr ? 2 : 0 };
      };
    } else {
      if (!threeGraphics) throw new Error('sponza: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const three = threeGraphics;
      // 하늘은 층으로 그린다 (HDR 밝기와 해 원반). 가장 먼저 더해 모델이 그 위에 그려진다.
      sky = new three.sky.SponzaSky();
      graphics.addLayer(sky);
      const layer = new three.layer.SponzaLayer(ctx.onError);
      this.sponza = layer;
      graphics.addLayer(layer);
      this.passes = new ScreenPassList<SponzaPass>(three.post.standaloneNodePassFactories(TUNED), false);
      const { PBR_TONE, TONE_MAPPINGS } = three.shading;
      setTone = (hdr) => {
        PBR_TONE.value.set(hdr ? TONE_MAPPINGS.none : TONE_MAPPINGS.aces, 1, 1);
        if (sky) sky.hdr = hdr;
      };
      // 다른 콘텐츠로 가면 공유 톤 매핑을 기본(ACES)으로 되돌린다.
      ctx.own(() => PBR_TONE.value.set(TONE_MAPPINGS.aces, 1, 1));
    }

    // 후처리: 순서는 튜닝 `post.chain`(처음 블룸 → HDR 카메라). 편집기에서 바꾸면 새 순서로 다시 넘긴다 (빠진 모듈은 엔진이 지운다).
    const post = postEnabled();
    // 디버그 패널 `url` 줄: `?post=off`·`?cloth=off`를 바꿔 다시 불러온다 (docs/lib/profiler/debugPanel.md "디버그 패널")
    debugControls.flag({ param: 'post', on: post });
    debugControls.flag({ param: 'cloth', on: new URLSearchParams(location.search).get('cloth') !== 'off' });
    const chain = () => {
      const names = post ? TUNED.post.chain : [];
      for (const name of SPONZA_PASS_OPTIONS) SPONZA_TUNING.setActive(name, names.includes(name));
      return this.passes.update(names);
    };
    // HDR 카메라를 쓰면 재질은 톤 매핑하지 않은 밝기(HDR)를 내고 노출·톤은 HDR 카메라가 맡는다. 안 쓰면 예전처럼 재질이 ACES로 누른다.
    const applyTone = () => {
      this.hdr = hdrActive(TUNED.post.chain, TUNED.hdrCamera.enabled, post);
      setTone(this.hdr);
    };
    ctx.own(this.passes);
    graphics.setScreenPasses(chain() as never);
    applyTone();
    ctx.own(
      SPONZA_TUNING.onChange(() => {
        graphics.setScreenPasses(chain() as never);
        applyTone();
      }, 'post', 'chain'),
    );
    ctx.own(SPONZA_TUNING.onChange(applyTone, 'hdrCamera', 'enabled'));
    this.debug = { camera: this.camera, sponza: this.sponza, passes: this.passes };
  }

  beforeStep(): void {
    const { forward, strafe, rise, fast, lookX, lookY } = this.controls.read();
    this.camera.applyLook(lookX, lookY);
    this.camera.steer(forward, strafe, rise, fast);
  }

  fixedStep(dt: number): void {
    this.camera.fixedStep(dt);
  }

  update(seconds: number): void {
    this.sponza.advance(seconds);
    // 자동 노출 적응·필름 그레인은 일시 정지해도 흐르는 실제 시계를 따른다.
    this.passes.tick({ clock: (performance.now() / 1000) % 1000, scene: seconds });
  }

  render(alpha: number): FrameView {
    const view = this.camera.view(alpha, TUNED.environment.fovDegrees, FAR);
    const frame: FrameView = {
      camera: view,
      environment: sponzaEnvironment(),
    };
    this.gpuScene?.sync(frame, this.hdr);
    return frame;
  }
}
