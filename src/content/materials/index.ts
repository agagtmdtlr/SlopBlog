import type { ContentDefinition, ContentInstance, RuntimeContext } from '../../runtime/content';
import type { FrameView } from '../../runtime/frame';
import { ScreenCard } from '../../runtime/ui/screenCard';
import { ScreenPassList } from '../../lib/shading/post';
import type { Vec3 } from '../../lib/math/math';
import { cameraView } from './styles';
import { MATERIALS_PASS_OPTIONS, MATERIALS_TUNING, TUNED } from './tuning';

/** 그림 코드 (`preload`가 받는다) */
let gpuGraphics: { scene: typeof import('./graphics/gpu/materialsGpuScene'); post: typeof import('../../lib/shading/post/gpu') } | null = null;

/**
 * 재질 격자 (docs/content/materials.md, docs/plans/materialStyles.md): 한 캐릭터 모양에 입힌 스타일 재질 아홉 가지를
 * 3 × 3으로 나란히 보는 고정 카메라 씬. 조작은 없다. 밝은 곳은 블룸으로 번진다.
 * 순수 WebGPU 길(WGSL)로 그린다 (docs/plans/webgpuPort.md, three 길은 단계 8b에서 지웠다).
 */
export const materialsContent: ContentDefinition = {
  id: 'materials',
  engines: ['gpu'],
  async preload() {
    if (!gpuGraphics) {
      const [scene, post] = await Promise.all([import('./graphics/gpu/materialsGpuScene'), import('../../lib/shading/post/gpu')]);
      gpuGraphics = { scene, post };
    }
  },
  create(ctx) {
    return new MaterialsContent(ctx);
  },
};

/** 그리는 쪽: 프레임마다 카메라를 받고(`sync`), 빛을 정한다(`light`) */
interface MaterialsView {
  sync(view: FrameView): void;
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
    if (!gpuGraphics || !ctx.graphics.renderContext) throw new Error('materials: gpu 길의 그림 코드를 먼저 받아야 한다 (preload)');
    const scene = new gpuGraphics.scene.MaterialsGpuScene(ctx.graphics.renderContext, ctx.canvas);
    ctx.own(() => scene.dispose());
    // 진흙 몸의 빛(세기 1.7, 하늘·땅)은 프레임 빛으로 넘긴다 (다른 재질은 빛 방향만 읽는다)
    this.view = { sync: (view) => scene.sync(view.camera), light: gpuGraphics.scene.CLAY_LIGHT };
    const passes = ctx.own(new ScreenPassList(gpuGraphics.post.standaloneGpuPassFactories(TUNED), false));
    this.debug = { scene };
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
    this.view.sync(view);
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
