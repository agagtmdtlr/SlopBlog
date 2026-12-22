import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { Engine } from '../../runtime/engine';
import type { FrameView } from '../../runtime/frame';
import { ScreenCard } from '../../runtime/ui/screenCard';
import { ScreenPassList } from '../../lib/shading/post';
import type { Vec3 } from '../../lib/math/math';
import { cameraView } from './styles';
import { MATERIALS_PASS_OPTIONS, MATERIALS_TUNING, TUNED } from './tuning';

/** 고른 길의 그림 코드 (`preload`가 받는다). 다른 길의 코드는 받지 않는다 */
let threeGraphics: { layer: typeof import('./graphics/materialsLayer'); post: typeof import('../../lib/shading/post/node') } | null = null;
let gpuGraphics: { scene: typeof import('./graphics/gpu/materialsGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/**
 * 재질 격자 (docs/content/materials.md, docs/plans/materialStyles.md): 한 캐릭터 모양에 입힌 스타일 재질 아홉 가지를
 * 3 × 3으로 나란히 보는 고정 카메라 씬. 조작은 없다. 밝은 곳은 블룸으로 번진다.
 * 두 길로 그린다 (WebGPU 포팅 단계 6, docs/plans/webgpuPort.md): 기본은 순수 WebGPU 길(WGSL), `?engine=three`면 three 길(TSL).
 */
export const materialsContent: ContentDefinition = {
  id: 'materials',
  engines: ['gpu', 'three'],
  async preload(engine: Engine) {
    if (engine === 'gpu') {
      if (!gpuGraphics) {
        const [scene, post] = await Promise.all([import('./graphics/gpu/materialsGpuScene'), import('../../lib/shading/post/gpu')]);
        gpuGraphics = { scene, post };
      }
    } else if (!threeGraphics) {
      const [layer, post] = await Promise.all([import('./graphics/materialsLayer'), import('../../lib/shading/post/node')]);
      threeGraphics = { layer, post };
    }
  },
  create(ctx) {
    return new MaterialsContent(ctx);
  },
};

/** 그리는 쪽: 프레임마다 카메라를 받고(`sync`), 빛을 정한다(`light`) */
interface MaterialsView {
  sync?(view: FrameView): void;
  readonly light?: { readonly lightColor: Vec3; readonly skyColor: Vec3; readonly groundColor: Vec3 };
}

class MaterialsContent implements ContentInstance {
  private readonly canvas: HTMLCanvasElement;
  private readonly view: MaterialsView;
  readonly debug: Readonly<Record<string, unknown>>;

  constructor(ctx: RuntimeContext) {
    this.canvas = ctx.canvas;
    // 조작이 없는 고정 구도라 시작 화면 없이 바로 보인다 (index.html의 "불러오는 중" 카드를 걷는다).
    new ScreenCard().hide();
    ctx.graphics.setSkybox(null);
    let passes: ScreenPassList<{ readonly name: string; dispose(): void }>;
    if (ctx.engine === 'gpu') {
      if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('materials: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const scene = new gpuGraphics.scene.MaterialsGpuScene(ctx.graphics.renderContext, ctx.canvas);
      ctx.own(() => scene.dispose());
      // 진흙 몸의 빛(세기 1.7, 하늘·땅)은 three 길에서 재질이 따로 받는다. gpu 길은 프레임 빛으로 넘긴다 (다른 재질은 빛 방향만 읽는다)
      this.view = { sync: (view) => scene.sync(view.camera), light: gpuGraphics.scene.CLAY_LIGHT };
      passes = new ScreenPassList(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false);
      this.debug = { scene };
    } else {
      if (!threeGraphics) throw new Error('materials: three 길의 그림 코드를 먼저 받아야 한다 (preload)');
      const layer = new threeGraphics.layer.MaterialsLayer(ctx.canvas);
      ctx.graphics.addLayer(layer);
      this.view = {};
      passes = new ScreenPassList(threeGraphics.post.standaloneNodePassFactories(TUNED), false);
      this.debug = { layer };
    }
    ctx.own(passes);
    const chain = () => {
      const names = TUNED.post.chain;
      for (const name of MATERIALS_PASS_OPTIONS) MATERIALS_TUNING.setActive(name, names.includes(name));
      return passes.update(names);
    };
    ctx.graphics.setScreenPasses(chain() as never);
    ctx.own(MATERIALS_TUNING.onChange(() => ctx.graphics.setScreenPasses(chain() as never), 'post', 'chain'));
  }

  update(): void {}

  render(): FrameView {
    const view = materialsView(this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), this.view.light);
    this.view.sync?.(view);
    return view;
  }
}

/** 재질 격자의 카메라·빛. `light`는 gpu 길 프레임 빛 (진흙 몸, `CLAY_LIGHT`) */
export function materialsView(aspect: number, light?: MaterialsView['light']): FrameView {
  const e = TUNED.environment;
  return {
    camera: cameraView(aspect),
    environment: {
      lightDirection: e.lightDirection,
      lightColor: light?.lightColor ?? [1, 1, 1],
      skyColor: light?.skyColor ?? [0.3, 0.3, 0.3],
      groundColor: light?.groundColor ?? [0.05, 0.05, 0.05],
      background: e.background,
    },
  };
}
