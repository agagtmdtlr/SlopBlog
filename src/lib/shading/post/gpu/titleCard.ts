import { GpuImageTexture, type GpuContext, type GpuTexture } from '../../../gpu';
import { PostProgram, type ScreenPass, type TextureHandle } from '../../../render';
import type { ImageTexture } from '../../../texture';
import { titleCardRect, type TitleCardValues } from '../passes/titleCard/params';
import { GpuOwned } from './owned';

/**
 * 콘텐츠가 먹이는 것 (TSL판 `TitleCardNodeSource`와 같다): 제목 그림과, 제목을 앞에서 가리는 물건의 가림 그림.
 * 제목 그림은 sRGB 값을 그대로 담은 그림이다 (`colorSpace: 'linear'`로 만든다: 셰이더가 직접 선형으로 바꾼다. three판의 `NoColorSpace`).
 */
export interface TitleCardGpuSource {
  readonly texture: ImageTexture;
  /** 화면과 같은 자리의 가림 그림 (r 1이 가림). `null`이면 가리지 않는다 */
  readonly mask?: () => TextureHandle | GpuTexture | null;
  /** 가림 그림이 깊이 그림이다 (지운 값 1이 빈 곳, 그 밖은 가림. 고른 메시만 그린 깊이 보기를 그대로 꽂는다) */
  readonly maskIsDepth?: boolean;
}

/** 셰이더 (확인 도구가 따로 그려 본다). `depth`면 가림 그림이 깊이 그림이다 (`maskIsDepth`) */
function titleCardProgram(depth: boolean): PostProgram {
  return new PostProgram({
    label: depth ? 'titleCard (depth mask)' : 'titleCard',
    textures: [{ name: 'input' }, { name: 'title' }, depth ? { name: 'mask', sample: 'unfilterable' } : { name: 'mask' }],
    params: [
      /** 제목 그림 사각형 (uv 0~1, 왼쪽 아래 원점): 왼쪽, 아래, 너비, 높이 */
      { name: 'rect', type: 'vec4f' },
      { name: 'opacity', type: 'f32' },
      { name: 'sceneLight', type: 'f32' },
      { name: 'hasMask', type: 'f32' },
    ],
    shader: /* wgsl */ `#import color

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  let local = (uv - params.rect.xy) / params.rect.zw;
  var out = scene;
  // 텍스처 읽기는 고른 흐름에서 한다 (사각형 밖이면 섞지 않는다). 제목 그림은 three판처럼 uv 그대로 읽는다:
  // 올릴 때 뒤집은 그림(flipY, 기본)이면 v = 0이 그림 아래다
  let t = textureSampleLevel(titleTexture, linearSampler, local, 0.0);
  let m = ${depth ? 'select(0.0, 1.0, maskAt(uv).r < 1.0)' : 'maskAt(uv).r'};
  if (local.x >= 0.0 && local.x <= 1.0 && local.y >= 0.0 && local.y <= 1.0) {
    var color = srgbToLinear(t.rgb);
    // 뒤 장면 밝기를 조금 따라 글자가 빛에 물든다 (밝기 0.18을 기준 1로 본다)
    let luma = luminance(scene.rgb);
    color *= mix(1.0, clamp(luma / 0.18 * 0.45 + 0.55, 0.55, 1.6), params.sceneLight);
    // 장면 속 물건이 제목 글자를 앞에서 가린다
    let a = t.a * params.opacity * (1.0 - m * params.hasMask);
    out = vec4f(mix(scene.rgb, color, a), scene.a);
  }
  return postOutput(out);
}`,
  });
}

export const TITLE_CARD_PROGRAM = titleCardProgram(false);
export const TITLE_CARD_DEPTH_PROGRAM = titleCardProgram(true);

/** 제목 카드 모듈의 gpu판 (linear, 식은 TSL판 `node/passes/titleCard.ts`와 같다). 제목 그림은 장치마다 한 번 올리고 바뀌면 다시 올린다 */
export function createTitleCardGpu(values: TitleCardValues, source: TitleCardGpuSource): ScreenPass {
  const title = new GpuOwned((gpu: GpuContext) => new GpuImageTexture(gpu, source.texture));
  return {
    gpuPass: true,
    name: 'titleCard',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      const image = title.get(ctx.gpu);
      image.update();
      const { width, height } = source.texture;
      const imageAspect = width && height ? width / height : 3;
      const mask = source.mask?.() ?? null;
      ctx.post.draw(ctx.graph, {
        program: mask && source.maskIsDepth ? TITLE_CARD_DEPTH_PROGRAM : TITLE_CARD_PROGRAM,
        output: io.output,
        size: ctx.size,
        textures: { input: io.input, title: image.texture, mask: mask ?? image.texture },
        values: {
          rect: titleCardRect(values, ctx.size[0] / ctx.size[1], imageAspect),
          opacity: values.opacity,
          sceneLight: values.sceneLight,
          hasMask: mask ? 1 : 0,
        },
      });
    },
    dispose() {
      title.release();
    },
  };
}
