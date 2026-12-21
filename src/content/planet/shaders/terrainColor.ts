import { Vector3 } from 'three';
import { dot, mix, normalize, smoothstep, uniform } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import type { PbrCoat } from '../../../lib/shading';
import { fbm3 } from '../../../lib/shading/node/noise';
import { paintCells, paintMix, type PaintCellUniforms } from './paintCells';

/**
 * 행성 땅 색 (docs/content/planet.md "장면"). 공용 PBR의 `coat`로 바탕색과 거칠기를 높이와 기울기로 정한다.
 * 높이는 월드 자리에서 바로 잰다 (행성 가운데가 원점). 아래부터 모래 → 풀 → 높은 풀 → 바위 → 눈이고, 가파른 곳은 바위가 드러난다.
 * 색은 선형 RGB다.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/** 층이 매 프레임 튜닝 값을 넣는 uniform */
export function terrainColorUniforms() {
  return {
    radius: uniform(1),
    seaLevel: uniform(0),
    beach: uniform(0.012),
    forestLine: uniform(0.07),
    rockLine: uniform(0.13),
    snowLine: uniform(0.19),
    blend: uniform(0.012),
    cliff: uniform(0.82),
    roughness: uniform(0.85),
    sand: uniform(new Vector3()),
    grass: uniform(new Vector3()),
    forest: uniform(new Vector3()),
    rock: uniform(new Vector3()),
    snow: uniform(new Vector3()),
  };
}
export type TerrainColorUniforms = ReturnType<typeof terrainColorUniforms>;

/** 높이 `edge` 둘레에서 0 → 1로 넘어가는 몫 */
const band = (height: F, edge: F, blend: F): F => smoothstep(edge.sub(blend), edge.add(blend), height) as F;

/** 높이 `height`·기울기 `slope`(1이 평지)의 땅 색 */
function bandColor(u: TerrainColorUniforms, height: F, slope: F): V3 {
  const shore = u.seaLevel.add(u.beach) as F;
  let color: V3 = u.sand as unknown as V3;
  color = mix(color, u.grass, band(height, shore, u.blend)) as V3;
  color = mix(color, u.forest, band(height, u.forestLine as unknown as F, u.blend as unknown as F)) as V3;
  color = mix(color, u.rock, band(height, u.rockLine as unknown as F, u.blend as unknown as F)) as V3;
  // 가파른 비탈 (모래톱 위만)
  const steep = smoothstep(u.cliff.sub(0.05), u.cliff.add(0.05), slope).oneMinus().mul(band(height, shore, u.blend));
  color = mix(color, u.rock, steep) as V3;
  // 눈은 평평한 곳에 먼저 앉는다
  const snow = band(height, u.snowLine as unknown as F, u.blend as unknown as F).mul(smoothstep(u.cliff.sub(0.12), u.cliff.add(0.04), slope));
  return mix(color, u.snow, snow) as V3;
}

/**
 * 땅 막. 붓 조각(`paintCells`)이 있으면 칸마다 칸 점의 높이로 정한 색으로 칠하고 경계를 흐리게 섞는다 (docs/content/planet.md "붓 조각").
 * 붓 조각 높이는 높이 그림에서 읽으므로 띠를 흔드는 노이즈는 들지 않는다.
 */
export function terrainCoat(u: TerrainColorUniforms, paint: PaintCellUniforms, heights: Texture, strokes: Texture): PbrCoat {
  return ({ base, roughness, worldPos, normal }) => {
    const up = normalize(worldPos).toVar();
    // 띠 경계가 줄자로 그은 듯하지 않게 높이를 조금 흔든다
    const wobble = fbm3(worldPos.mul(7)).sub(0.5).mul(u.blend).mul(1.6);
    const height = worldPos.length().sub(u.radius).add(wobble).toVar() as F;
    const slope = dot(normal, up).toVar() as F;
    const own = bandColor(u, height, slope);
    const cells = paintCells(paint, heights, strokes, worldPos, normal);
    const first = bandColor(u, cells.first.height, slope);
    const second = bandColor(u, cells.second.height, slope);
    base.assign(paintMix(paint, own, first, second, cells));
    roughness.assign(u.roughness);
  };
}
