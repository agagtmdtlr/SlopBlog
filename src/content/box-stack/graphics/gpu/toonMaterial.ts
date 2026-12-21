import type { MaterialType } from '../../../../lib/render';
import { TOON_DEFAULTS } from '../../../../lib/shading/styles/toon/toonMaterial';
import toonSource from './toon.wgsl?raw';

/**
 * 상자 쌓기 gpu 길의 툰 재질 타입 (render 층에 등록, docs/lib/render.md "재질 타입"). 값 스키마가 셰이더의 `material.<이름>`이 된다.
 * 바탕색(`color`)에 인스턴스 색을 곱한다. 공용 툰은 단계 4에서 `lib/shading/wgsl/`로 옮겨 이 타입을 대신한다.
 */
export const BOX_STACK_TOON: MaterialType = {
  name: 'box-stack.toon',
  params: [
    { name: 'color', type: 'vec3f', default: [1, 1, 1] },
    /** 밝음 시작, 중간 시작 (N·L) */
    { name: 'shadeEdges', type: 'vec2f', default: TOON_DEFAULTS.shadeEdges },
    { name: 'rim', type: 'f32', default: 0 },
    /** 밝음, 중간, 어두움 */
    { name: 'shadeLevels', type: 'vec3f', default: TOON_DEFAULTS.shadeLevels },
  ],
  vertex: ['position', 'normal'],
  shader: toonSource,
};
