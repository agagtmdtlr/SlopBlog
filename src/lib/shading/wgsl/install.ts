import type { RenderContext } from '../../render';
import colorSource from './color.wgsl?raw';
import fogSource from './fog.wgsl?raw';
import hashSource from './hash.wgsl?raw';
import noiseSource from './noise.wgsl?raw';
import pbrSource from './pbr.wgsl?raw';
import surfaceSource from './surface.wgsl?raw';
import toneSource from './tone.wgsl?raw';
import toonSource from './toon.wgsl?raw';
import wearSource from './wear.wgsl?raw';
import { SHARED_MATERIALS } from './materials';

/**
 * 공용 셰이더 조각 (gpu 길, docs/lib/shading/wgsl.md). 재질 템플릿과 콘텐츠 셰이더가 `#import 이름`으로 부른다.
 * three 길 TSL 조각(`lib/shading/node/`)과 이름·식이 같다. 조각끼리 부르는 것은 글 안의 `#import`가 적는다.
 */
export const SHARED_CHUNKS: readonly { readonly name: string; readonly source: string }[] = [
  { name: 'hash', source: hashSource },
  { name: 'noise', source: noiseSource },
  { name: 'color', source: colorSource },
  { name: 'tone', source: toneSource },
  { name: 'fog', source: fogSource },
  { name: 'toon', source: toonSource },
  { name: 'pbr', source: pbrSource },
  { name: 'surface', source: surfaceSource },
  { name: 'wear', source: wearSource },
];

/**
 * 공용 조각과 공용 재질 타입(`toon`·`outline`·`pbr`)을 render 층 창구에 등록한다. 콘텐츠를 바꿔도 남는 기본으로 넣으므로
 * 여러 번 불러도 된다 (같은 글·같은 객체는 그대로 둔다).
 */
export function installShading(render: RenderContext): void {
  for (const chunk of SHARED_CHUNKS) render.shaders.register(chunk, true);
  for (const type of SHARED_MATERIALS) render.materials.register(type, true);
}
