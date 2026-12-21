import type { RenderContext } from '../../../render';
import { EnvironmentCubeFeature } from '../../../render/features/environmentCube';
import { TextureRef } from '../../../scene';
import { roomEnvironmentWgsl, type RoomEnvironmentShaderOptions } from './room';

export { roomEnvironmentWgsl, type RoomEnvironmentShaderOptions } from './room';
export { DFG_LUT, dfgLutWgsl, halfToFloat } from './dfgLut';

export interface RoomEnvironment {
  /** 재질 큐브 자리에 꽂을 이름표 */
  readonly ref: TextureRef;
  /** 가장 흐린 밉 단계 (거칠기 → 밉, three `EnvironmentMap.maxLod`) */
  readonly maxLod: number;
}

/**
 * 방 환경 큐브 맵을 켠다 (gpu 길의 `createNodeRoomEnvironment`, docs/lib/shading/wgsl.md "환경 큐브 맵"). three `RoomEnvironment`를
 * 같은 크기(기본 128)·면·밉으로 그린다. 재질의 큐브 텍스처 자리에 `ref`를 꽂고 밉 단계 상한으로 `maxLod`를 쓴다.
 */
export function enableRoomEnvironment(render: RenderContext, options: RoomEnvironmentShaderOptions & { readonly size?: number; readonly label?: string } = {}): RoomEnvironment {
  const ref = new TextureRef(options.label ?? 'room environment', 'cube');
  const feature = new EnvironmentCubeFeature(ref, render.textures, { size: options.size ?? 128, radiance: roomEnvironmentWgsl(options), label: ref.label });
  render.enable(feature);
  return { ref, maxLod: feature.maxLod };
}
