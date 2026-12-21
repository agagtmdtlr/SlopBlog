import { type Object3D, type PerspectiveCamera, type RenderTarget, type Scene, type Texture, Vector2, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { debugControls, profiler } from '../../../lib/profiler';
import { ScreenPassList, titleCardRect } from '../../../lib/shading/post';
import { createDepthOfFieldNode, createLightShaftsNode, createTitleCardNode, NodeScreenPassChain, standaloneNodePassFactories, type DepthOfFieldNodePass } from '../../../lib/shading/post/node';
import type { NodeScreenPass } from '../../../lib/shading/post/node';
import { HOME_PASS_OPTIONS, HOME_TUNING, TUNED, withoutPost, withoutRetro } from '../handheld/tuning';
import { DUSK } from '../handheld/graphics/duskRoom';
import type { TitleMask } from '../handheld/graphics/titleMask';
import { windowLightMask } from '../handheld/graphics/windowLight';

/**
 * 창으로 든 노을이 공기 중에 보이는 빛 상자 (책상 판 좌표, 게임기 너비 1). z는 책상 면에서 위로 잰 높이.
 * 왼쪽 창 벽에서 책상 위 공간을 지나 뒤 벽까지 덮는다 (2026-12-13, 방과 창을 만들며 게임기 둘레에서 넓혔다).
 */
export const LIGHT_SHAFT_BOX = { x: [-8.5, 14], y: [-9, 4.2], z: [0, 15] } as const;

/** WebGPU 길 메인 페이지 스크린 패스 (`handheld/graphics/screenPasses.ts`의 TSL판, 단계 8c-2) */
export interface HandheldNodeScreenPasses {
  render(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, blurScale: number): void;
  /** 장면을 그리는 타깃 (지금 크기에 맞춘 것). 재질을 미리 컴파일할 때 이 타깃을 걸어야 같은 파이프라인이 만들어진다. 켜진 패스가 없으면 캔버스(`null`) */
  sceneTarget(renderer: WebGPURenderer): RenderTarget | null;
  dispose(): void;
}

/**
 * GLSL판과 같은 기본 순서(SSAO → 창 틈새 빛줄기 → 제목 카드 → 레트로 열화 → 필름 룩)·튜닝(`post.chain`)·초점 구간 계산을 쓰고,
 * 블룸·렌즈 플레어도 같은 이름으로 목록에 있으면 만들 수 있다.
 */
export function createHandheldNodeScreenPasses(
  table: Object3D,
  floorZ: number,
  focus: Vector3,
  focusPoints: readonly number[],
  keepSharp: ((target: Vector3) => Vector3) | undefined,
  titleImage: Texture,
  titleMask: TitleMask | null,
): HandheldNodeScreenPasses {
  const { x, y, z } = LIGHT_SHAFT_BOX;
  const list = new ScreenPassList<NodeScreenPass>(
    {
      ...standaloneNodePassFactories(TUNED),
      depthOfField: () => createDepthOfFieldNode(TUNED.depthOfField),
      lightShafts: () =>
        createLightShaftsNode(TUNED.lightShafts, {
          box: table,
          min: new Vector3(x[0], y[0], floorZ + z[0]),
          max: new Vector3(x[1], y[1], floorZ + z[1]),
          mask: windowLightMask(),
          color: DUSK.sunColor,
        }),
      titleCard: () => createTitleCardNode(TUNED.titleCard, { texture: titleImage, mask: () => titleMask?.texture ?? null }),
    },
    true,
  );
  const search = typeof location === 'undefined' ? '' : location.search;
  // 디버그 패널 `url` 줄: 누르면 `?post=off`·`?retro=off`를 바꿔 다시 불러온다 (docs/lib/profiler/debugPanel.md "디버그 패널")
  const query = new URLSearchParams(search);
  debugControls.flag({ param: 'post', on: query.get('post') !== 'off' });
  debugControls.flag({ param: 'retro', on: query.get('retro') !== 'off' });
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const passes = () => {
    const order = withoutPost(withoutRetro(TUNED.post.chain, search), search);
    for (const name of HOME_PASS_OPTIONS) HOME_TUNING.setActive(name, order.includes(name));
    return list.update(order);
  };
  const chain = new NodeScreenPassChain(passes());
  const stop = HOME_TUNING.onChange(() => chain.setPasses(passes()), 'post', 'chain');

  const point = new Vector3();
  const bufferSize = new Vector2();
  const forward = new Vector3();
  const sharp = new Vector3();

  const sceneTarget = (renderer: WebGPURenderer): RenderTarget | null => {
    chain.renderScale = TUNED.post.renderScale;
    chain.upscaleSharpness = TUNED.post.sharpness;
    return chain.begin(renderer);
  };

  return {
    sceneTarget,
    render(renderer, mainScene, camera, blurScale) {
      // 초점 구간 (GLSL판과 같다): 카메라 시선 방향으로 잰 초점 점들의 가장 가까운·먼 거리를 초점 가운데 쪽으로 줄인다.
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      const center = point.copy(focus).sub(camera.position).dot(forward);
      let near = Infinity;
      let far = 0;
      for (let i = 0; i < focusPoints.length; i += 3) {
        point.set(focusPoints[i], focusPoints[i + 1], focusPoints[i + 2]).sub(camera.position);
        const distance = point.dot(forward);
        near = Math.min(near, distance);
        far = Math.max(far, distance);
      }
      const spread = TUNED.depthOfField.focusSpread;
      let from = center - (center - near) * spread;
      let to = center + (far - center) * spread;
      if (keepSharp) {
        const distance = keepSharp(sharp).sub(camera.position).dot(forward);
        from = Math.min(from, distance);
        to = Math.max(to, distance);
      }
      const depthOfField = list.get<DepthOfFieldNodePass>('depthOfField');
      depthOfField?.setFocus(Math.max(from, camera.near), to);
      depthOfField?.setBlurScale(blurScale);
      list.tick({ clock: still ? 0 : (performance.now() / 1000) % 1000, still });

      const target = sceneTarget(renderer);
      profiler.time('scene', () => {
        renderer.setRenderTarget(target);
        renderer.render(mainScene, camera);
      });
      if (titleMask && list.get('titleCard')?.enabled) {
        profiler.time('mask', () => {
          renderer.getDrawingBufferSize(bufferSize);
          const image = titleImage.image as { width?: number; height?: number } | null;
          const imageAspect = image?.width && image.height ? image.width / image.height : 3;
          titleMask.render(renderer as never, camera, titleCardRect(TUNED.titleCard, bufferSize.x / bufferSize.y, imageAspect));
        });
      }
      profiler.time('post', () => chain.end(renderer, camera));
    },
    dispose() {
      stop();
      titleMask?.dispose();
      chain.dispose();
      list.dispose();
    },
  };
}
