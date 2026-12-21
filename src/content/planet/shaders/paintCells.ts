import { cross, float, mix, normalize, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { equirectUvNode } from '../../../lib/heightField/graphics/heightTexture';
import { fbm3 } from '../../../lib/shading/node/noise';
import { voronoi3 } from '../../../lib/shading/node/voronoi';

/**
 * 붓 조각 (docs/content/planet.md "붓 조각", 2026-12-21 사용자 요청: "보르노이 텍스처 노이즈로 페인팅 영역을 나누고 경계를 흐릿하게 처리해서,
 * 붓질한 느낌이 나면 좋겠어"). 땅·바다 표면을 3D 보로노이 칸으로 나누고, 칸마다 칸 점의 땅 높이로 정한 색 하나로 칠한다.
 * 칸은 등고선 쪽으로 길쭉하고(붓이 산허리를 따라 간다), 자리를 노이즈로 흔들어 가장자리가 구불구불하며, 이웃 칸과 경계에서 흐리게 섞인다.
 * 표면에 붙어 있어 행성을 돌려도 붓 자국이 땅과 함께 돈다.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

export function paintCellUniforms() {
  return {
    size: uniform(0.035),
    stretch: uniform(2.4),
    soft: uniform(0.35),
    wobble: uniform(0.45),
    strength: uniform(0.85),
  };
}
export type PaintCellUniforms = ReturnType<typeof paintCellUniforms>;

/**
 * `worldPos`(행성 가운데가 원점)의 붓 조각: 첫째·둘째 칸 점의 땅 높이와, 둘째 칸을 섞는 몫(경계에서 0.5).
 * `normal`은 표면 법선이다. 칸은 그 등고선(`up × normal`) 쪽으로 길쭉하고, 평지·바다에서는 동서로 눕는다.
 */
export function paintCells(u: PaintCellUniforms, heights: Texture, worldPos: V3, normal: V3) {
  const up = normalize(worldPos);
  const east = cross(vec3(0, 1, 0), up);
  // 0이 되지 않게 조금 더한다 (극에서 동쪽이 없다)
  const flow = cross(up, normal).add(east.mul(0.2)).add(vec3(0.002, 0.001, 0.003));
  const p = worldPos.div(u.size);
  const shake = vec3(fbm3(worldPos.mul(9)), fbm3(worldPos.mul(9).add(vec3(31.7, 5.3, 11.1))), fbm3(worldPos.mul(9).add(vec3(7.9, 23.3, 2.7))))
    .sub(0.5)
    .mul(u.wobble.mul(2));
  const cells = voronoi3(p.add(shake), flow, u.stretch);
  const heightAt = (point: V3): F => texture(heights, equirectUvNode(point)).r as unknown as F;
  return {
    first: heightAt(cells.nearest),
    second: heightAt(cells.second),
    blend: float(0.5).mul(smoothstep(0, u.soft, cells.gap).oneMinus()) as F,
  };
}

/** 픽셀 색 `own`과 두 칸 색을 붓 조각으로 섞는다 */
export function paintMix(u: PaintCellUniforms, own: V3, first: V3, second: V3, blend: F): V3 {
  return mix(own, mix(first, second, blend), u.strength) as V3;
}
