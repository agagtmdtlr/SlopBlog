import { CubeCamera, HalfFloatType, LinearMipmapLinearFilter, Scene } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CubeRenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { EnvironmentMap, RoomEnvironmentOptions } from '../environment';

/**
 * 환경 큐브 맵 만들기의 TSL판 (WebGPU 길, docs/engine/rendering.md). `environment.ts`와 같은 모양(`EnvironmentMap`)을 돌려줘
 * 공용 PBR의 `envMap`·`envMaxLod`에 그대로 넣는다. `WebGLCubeRenderTarget` 대신 `CubeRenderTarget`(three/webgpu)에 그린다.
 */
export function createNodeRoomEnvironment(renderer: WebGPURenderer, options: RoomEnvironmentOptions = {}): EnvironmentMap {
  const room = new RoomEnvironment();
  if (options.rotation) room.rotation.set(...options.rotation);
  const stage = new Scene();
  stage.add(room, ...(options.extras ?? []));
  const map = createNodeSceneEnvironment(renderer, stage, options.size);
  room.dispose();
  return map;
}

/** 직접 꾸민 장면을 원점에서 둘러보아 환경 큐브 맵을 만든다 (`createSceneEnvironment`의 TSL판) */
export function createNodeSceneEnvironment(renderer: WebGPURenderer, stage: Scene, size = 256): EnvironmentMap {
  const target = new CubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  // 면마다 지우고 그린다: 실행 틀은 `autoClear`를 끄고 그리므로(runtime/render/renderer.ts), 끈 채로 두면 앞 면의 깊이가 남아 뒤 면 몇 장이 비어 검게 나온다
  const autoClear = renderer.autoClear;
  renderer.autoClear = true;
  new CubeCamera(0.05, 50, target).update(renderer, stage);
  renderer.autoClear = autoClear;
  return { texture: target.texture, maxLod: Math.log2(size), dispose: () => target.dispose() };
}
