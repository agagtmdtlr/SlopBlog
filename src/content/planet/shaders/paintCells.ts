import { Vector3 } from 'three';
import { cross, dFdx, dFdy, dot, float, floor, ivec3, mix, normalize, smoothstep, texture, uniform, uvec3, vec2, vec3 } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { equirectUvNode } from '../../../lib/heightField/graphics/heightTexture';
import { luminance } from '../../../lib/shading/node/color';
import { pcg3d } from '../../../lib/shading/node/hash';
import { fbm3 } from '../../../lib/shading/node/noise';
import { voronoi3 } from '../../../lib/shading/node/voronoi';

/**
 * 붓 조각 (docs/content/planet.md "붓 조각", 2026-12-21 사용자 요청: "보르노이 텍스처 노이즈로 페인팅 영역을 나누고 경계를 흐릿하게 처리해서,
 * 붓질한 느낌이 나면 좋겠어"). 땅·바다 표면을 3D 보로노이 칸으로 나누고, 칸마다 칸 점의 땅 높이로 정한 색 하나로 칠한다.
 * 칸은 등고선 쪽으로 길쭉하고(붓이 산허리를 따라 간다), 자리를 노이즈로 흔들어 가장자리가 구불구불하며, 이웃 칸과 경계에서 흐리게 섞인다.
 * 칸마다 색조·밝기·채도를 조금씩 흔들고(같은 바다도 붓칠마다 푸른 기가 다르다), 털 결 붓결 그림을 칸 방향으로 한 장씩 씌운다
 * (2026-12-21 사용자 요청: "나눈 붓칠 영역에 색 디테일의 차이", "붓칠한 느낌(선 느낌이 나는) 텍스처 마스크").
 * 표면에 붙어 있어 행성을 돌려도 붓 자국이 땅과 함께 돈다.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

export function paintCellUniforms() {
  return {
    size: uniform(0.035),
    stretch: uniform(2.4),
    soft: uniform(0.35),
    wobble: uniform(0.45),
    strength: uniform(0.85),
    hue: uniform(0.06),
    value: uniform(0.08),
    saturation: uniform(0.12),
    grain: uniform(0.5),
    grainScale: uniform(2),
    /** 붓결이 옅은 곳에 비치는 종이 색 (선형) */
    paper: uniform(new Vector3(0.85, 0.82, 0.76)),
  };
}
export type PaintCellUniforms = ReturnType<typeof paintCellUniforms>;

/** 칸 하나: 칸 점의 땅 높이, 칸 난수 셋(0~1), 그 칸의 붓결 값(0 종이 ~ 1 짙음) */
export interface PaintCell {
  readonly height: F;
  readonly random: V3;
  readonly grain: F;
}

/**
 * `worldPos`(행성 가운데가 원점)의 붓 조각: 첫째·둘째 칸과, 둘째 칸을 섞는 몫(경계에서 0.5).
 * `normal`은 표면 법선이다. 칸은 그 등고선(`up × normal`) 쪽으로 길쭉하고, 평지·바다에서는 동서로 눕는다.
 */
export function paintCells(u: PaintCellUniforms, heights: Texture, strokes: Texture, worldPos: V3, normal: V3) {
  const up = normalize(worldPos).toVar();
  const east = cross(vec3(0, 1, 0), up);
  // 0이 되지 않게 조금 더한다 (극에서 동쪽이 없다)
  const flow = cross(up, normal).add(east.mul(0.2)).add(vec3(0.002, 0.001, 0.003)).toVar();
  // 붓결 그림의 가로(along)는 표면에 눕힌 흐름, 세로(across)는 그에 수직
  const along = normalize(flow.sub(up.mul(dot(flow, up)))).toVar();
  const across = cross(up, along).toVar();
  const shake = vec3(fbm3(worldPos.mul(9)), fbm3(worldPos.mul(9).add(vec3(31.7, 5.3, 11.1))), fbm3(worldPos.mul(9).add(vec3(7.9, 23.3, 2.7))))
    .sub(0.5)
    .mul(u.wobble.mul(2));
  const p = worldPos.div(u.size).add(shake).toVar();
  const cells = voronoi3(p, flow, u.stretch);
  // 붓결 좌표: 칸 점에서 잰 자리를 칸 방향 틀로 (칸 단위, 가로는 늘인 만큼 줄인다)
  const local = (point: V3): V2 => {
    const d = p.sub(point);
    return vec2(dot(d, along).div(u.stretch), dot(d, across)).div(u.grainScale) as V2;
  };
  // 칸 경계에서 좌표가 끊겨도 밉맵 단계가 튀지 않게, 끊기지 않는 좌표의 미분으로 고른다
  const smooth = vec2(dot(p, along).div(u.stretch), dot(p, across)).div(u.grainScale);
  const gx = dFdx(smooth);
  const gy = dFdy(smooth);
  const cell = (point: V3): PaintCell => {
    // 칸 난수는 칸 번호(정수)로 낸다. 점 자리를 실수 해시에 넣으면 한 ulp 차이에 값이 통째로 바뀌어 두 그리기 길이 칸마다 어긋난다
    // (점은 제 칸 안에 있어 내림이 칸 번호다)
    const random = vec3(pcg3d(uvec3(ivec3(floor(point)).add(ivec3(65536, 65536, 65536))))).div(4294967296).toVar();
    // 칸마다 붓결 그림의 다른 곳을 쓴다
    const uv = local(point).add(random.xy.mul(7.31));
    return {
      height: texture(heights, equirectUvNode(point)).r as unknown as F,
      random,
      grain: texture(strokes, uv).grad(gx, gy).r as unknown as F,
    };
  };
  return {
    first: cell(cells.nearest),
    second: cell(cells.second),
    blend: float(0.5).mul(smoothstep(0, u.soft, cells.gap).oneMinus()) as F,
  };
}

/** 칸 색: 칸 난수로 색조(회색 축 둘레로 돌리기)·밝기·채도를 흔들고, 붓결이 짙은 곳은 진하게, 옅은 곳은 종이가 비치게 한다 */
function cellColor(u: PaintCellUniforms, color: V3, cell: PaintCell): V3 {
  const r = cell.random.sub(0.5).mul(2);
  // 회색 축 (1,1,1)/√3 둘레로 각 θ 돌리기 (로드리게스)
  const k = vec3(0.57735);
  const theta = r.x.mul(u.hue).mul(Math.PI);
  const c = color.mul(theta.cos()).add(cross(k, color).mul(theta.sin())).add(k.mul(dot(k, color)).mul(theta.cos().oneMinus()));
  const grey = luminance(c);
  const tinted = mix(vec3(grey), c, r.z.mul(u.saturation).add(1)).mul(r.y.mul(u.value).add(1)).max(0);
  const g = cell.grain.mul(2).sub(1);
  const deep = tinted.mul(float(1).sub(g.max(0).mul(u.grain).mul(0.35)));
  return mix(deep, u.paper, g.negate().max(0).mul(u.grain).mul(0.35)) as V3;
}

/** 픽셀 색 `own`과 두 칸 색을 붓 조각으로 섞는다 (칸 색은 칸마다 흔들고 붓결을 씌운다) */
export function paintMix(u: PaintCellUniforms, own: V3, first: V3, second: V3, cells: { first: PaintCell; second: PaintCell; blend: F }): V3 {
  const a = cellColor(u, first, cells.first);
  const b = cellColor(u, second, cells.second);
  return mix(own, mix(a, b, cells.blend), u.strength) as V3;
}
