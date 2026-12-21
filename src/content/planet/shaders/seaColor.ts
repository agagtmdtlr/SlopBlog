import { Vector3 } from 'three';
import { fract, max, mix, smoothstep, step, texture, uniform, vec3 } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { equirectUvNode } from '../../../lib/heightField/graphics/heightTexture';
import type { PbrCoat } from '../../../lib/shading';
import { fbm3 } from '../../../lib/shading/node/noise';
import { paintCells, paintMix, type PaintCellUniforms } from './paintCells';

/**
 * 행성 바다 색 (docs/content/planet.md "장면"). 공용 PBR의 `coat`로 바탕색과 거칠기를 정한다: 땅 높이 그림(`HeightTexture`)에서
 * 바로 아래 땅까지의 깊이를 읽어 얕은 곳은 밝은 청록, 깊은 곳은 짙은 파랑으로, 해안에는 흰 거품 줄이 밀려오고, 물 위에는 옅은 물결 무늬가 흐른다.
 * 물결은 법선을 흔들지 않고 색만 바꾼다 (수채화 모습, 2026-12-21 사용자 결정). 색은 선형 RGB다.
 */

type F = Node<'float'>;

export function seaColorUniforms() {
  return {
    seaLevel: uniform(0),
    deep: uniform(new Vector3()),
    shallow: uniform(new Vector3()),
    shallowDepth: uniform(0.03),
    foam: uniform(new Vector3()),
    foamWidth: uniform(0.008),
    waves: uniform(0.3),
    waveScale: uniform(9),
    roughness: uniform(0.2),
    time: uniform(0),
  };
}
export type SeaColorUniforms = ReturnType<typeof seaColorUniforms>;

export function seaCoat(u: SeaColorUniforms, paint: PaintCellUniforms, heights: Texture, strokes: Texture): PbrCoat {
  return ({ base, roughness, worldPos, normal }) => {
    // 행성 가운데가 원점이라 월드 자리가 곧 방향이다
    const ground = texture(heights, equirectUvNode(worldPos)).r;
    const depth = max(u.seaLevel.sub(ground), 0).toVar() as F;
    // 깊이 색. 붓 조각(docs/content/planet.md "붓 조각")이면 칸 점의 깊이로 칠하고 경계를 흐리게 섞는다
    const depthColor = (d: F) => mix(u.shallow, u.deep, smoothstep(0, u.shallowDepth, d));
    const cells = paintCells(paint, heights, strokes, worldPos, normal);
    const cellDepth = (h: F) => max(u.seaLevel.sub(h), 0) as F;
    const color = paintMix(paint, depthColor(depth), depthColor(cellDepth(cells.first.height)), depthColor(cellDepth(cells.second.height)), cells).toVar();

    // 물결: 천천히 흐르는 노이즈의 높은 곳을 밝은 줄로
    const drift = vec3(u.time.mul(0.02), u.time.mul(-0.013), u.time.mul(0.017));
    const ripple = fbm3(worldPos.mul(u.waveScale).add(drift));
    color.assign(mix(color, u.shallow.mul(1.25).add(0.04), smoothstep(0.58, 0.74, ripple).mul(u.waves)));

    // 거품: 물가에 붙은 띠와, 바다 쪽에서 밀려오는 줄 (노이즈로 끊는다)
    // smoothstep은 앞 경계가 뒤 경계보다 작아야 한다 (거꾸로면 WGSL에서 정해지지 않는다). 폭 0이면 거품이 없다
    const width = max(u.foamWidth, 1e-5);
    const shore = smoothstep(0, width.mul(0.6), depth).oneMinus().mul(step(1e-5, u.foamWidth));
    const phase = fract(depth.div(width.mul(1.5)).add(u.time.mul(0.18)));
    const lineBand = smoothstep(0, 0.12, phase).mul(smoothstep(0.14, 0.38, phase).oneMinus());
    const reach = smoothstep(width, width.mul(3), depth).oneMinus().mul(step(1e-5, u.foamWidth));
    const breakup = smoothstep(0.42, 0.62, fbm3(worldPos.mul(u.waveScale.mul(4)).add(drift.mul(3))));
    const foam = max(shore, lineBand.mul(reach).mul(breakup)).toVar() as F;
    base.assign(mix(color, u.foam, foam));
    roughness.assign(mix(u.roughness, 0.9, foam));
  };
}
