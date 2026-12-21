import {
  abs,
  cameraNear,
  cameraFar,
  cameraPosition,
  dFdx,
  dFdy,
  Discard,
  dot,
  float,
  floor,
  Fn,
  fract,
  length,
  Loop,
  max,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  normalize,
  normalLocal,
  positionGeometry,
  pow,
  round,
  saturate,
  screenCoordinate,
  screenDPR,
  sign,
  sin,
  smoothstep,
  step,
  time,
  varying,
  vec3,
  vec4,
  viewZToPerspectiveDepth,
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { emitSrgb, fbm3, srgbToLinear } from '../../../lib/shading/node';
import { rim } from './common';

type V3 = Node<'vec3'>;

/**
 * Quicksand Glow (흐르는 모래): 어두운 남색 몸 가장자리 안쪽을 노랑~주황으로 채우고,
 * 시간에 따라 흐르는 노이즈가 그 색 띠를 일렁이게 한다.
 */
export function createQuicksandMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const f = rim(1.5);
  const flow = fbm3(positionGeometry.mul(1.8).add(vec3(0, time.mul(0.25), time.mul(0.12))));
  const sand = mix(srgbToLinear(vec3(1, 0.42, 0.05)), srgbToLinear(vec3(1, 0.85, 0.25)), smoothstep(0.3, 0.75, flow));
  const edge = smoothstep(0.08, 0.75, f.add(flow.sub(0.5).mul(0.4)));
  const base = srgbToLinear(vec3(0.05, 0.04, 0.2));
  material.fragmentNode = vec4(mix(base, sand.mul(1.25), edge), 1);
  return material;
}

/**
 * Aurora Edge (오로라): 거의 검은 몸의 가장자리가 보는 각에 따라 파랑 → 보라 → 분홍으로 변하며 빛난다 (코사인 팔레트).
 */
export function createAuroraMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const f = rim(1.8);
  // 파랑 → 보라 → 분홍: 가장자리로 갈수록, 시간에 따라 천천히 돈다
  const t = smoothstep(0.2, 1, f).add(time.mul(0.15).sin().mul(0.12)).clamp(0, 1);
  const blue: V3 = vec3(0.15, 0.45, 1);
  const violet: V3 = vec3(0.55, 0.3, 1);
  const pink: V3 = vec3(1, 0.4, 0.8);
  const palette: V3 = mix(mix(blue, violet, smoothstep(0, 0.5, t)), pink, smoothstep(0.5, 1, t));
  const glow = smoothstep(0.15, 1, f);
  material.fragmentNode = vec4(mix(srgbToLinear(vec3(0.01, 0.01, 0.04)), srgbToLinear(palette).mul(1.15), glow), 1);
  return material;
}

/**
 * Sunset Neon (석양 네온): 몸 좌표의 높이로 위 노랑·아래 주황을 선명한 경계로 나누고, 안쪽 테두리를 밝은 흰빛으로 둔다.
 * 경계는 옆으로 갈수록 살짝 휜다.
 */
export function createSunsetMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const horizon = float(-0.12).sub(normalLocal.x.mul(normalLocal.x).mul(0.12));
  const t = smoothstep(horizon.sub(0.025), horizon.add(0.025), positionGeometry.y);
  const body = mix(srgbToLinear(vec3(1, 0.5, 0.04)), srgbToLinear(vec3(1, 0.88, 0.3)), t);
  const border = rim(3.2).mul(0.7);
  material.fragmentNode = vec4(mix(body.mul(0.95), srgbToLinear(vec3(1, 1, 0.85)), border), 1);
  return material;
}

import { CATHODE_PIXEL, CATHODE_SHELL } from './constants';
export { CATHODE_PIXEL, CATHODE_SHELL };
/** 칸 가운데 광선이 몸에 닿는지 볼 때 거리장을 따라가는 횟수와, 닿았다고 보는 거리 */
const MARCH_STEPS = 24;
const HIT_DISTANCE = 0.01;

/** 둥근 큐브의 크기: 한 변의 반, 모서리 반지름 */
export interface RoundedBox {
  readonly half: number;
  readonly radius: number;
}

/**
 * Cathode Tube (음극선관): 몸을 화면의 굵은 화소(`CATHODE_PIXEL`) 칸으로 나눠, 칸마다 한 색으로 칠하고 윤곽을 계단처럼 깎는다.
 * 칸 하나에는 가로 줄(주사선)과 세로 틈이 들어가고, 형광체 밝기가 흔들린다 (docs/content/materials.md "Cathode 계단 윤곽").
 *
 * 몸보다 조금 큰 겉면(`CATHODE_SHELL`)을 그려 칸이 몸 윤곽 밖까지 차게 하고, 조각마다 칸 가운데를 지나는 광선을
 * 둥근 큐브 거리장으로 따라가 몸에 닿지 않는 칸은 버린다. 색·깊이는 그 닿은 점에서 정하므로 몸 위 눈이 가려지지 않는다.
 */
export function createCathodeMaterial(box: RoundedBox): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const core = vec3(box.half - box.radius);
  const distance = (p: V3) => length(max(abs(p).sub(core), 0)).sub(box.radius);

  material.positionNode = positionGeometry.mul(CATHODE_SHELL);
  const shellPoint = varying(positionGeometry.mul(CATHODE_SHELL));
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const pixel = max(round(screenDPR.mul(CATHODE_PIXEL)), 1);
  const coord = screenCoordinate.xy;

  // 칸 가운데 광선이 몸에 닿는 점 (xyz)과 그 점의 거리 (w, 닿았으면 0 가까이)
  const surface = Fn(() => {
    const offset = floor(coord.div(pixel)).add(0.5).mul(pixel).sub(coord);
    // 겉면 위 점을 칸 가운데로 옮긴다. 화면 좌표의 미분으로 나눠 WebGL(세로 뒤집힘)에서도 방향이 맞는다
    const start = shellPoint
      .add(dFdx(shellPoint).mul(offset.x.div(dFdx(coord.x))))
      .add(dFdy(shellPoint).mul(offset.y.div(dFdy(coord.y))))
      .toVar();
    const dir = normalize(start.sub(eye)).toVar();
    Loop(MARCH_STEPS, () => {
      start.addAssign(dir.mul(distance(start)));
    });
    return vec4(start, distance(start));
  })().toVar();
  const point = surface.xyz;

  material.depthNode = viewZToPerspectiveDepth(modelViewMatrix.mul(vec4(point, 1)).z, cameraNear, cameraFar);
  material.fragmentNode = Fn(() => {
    Discard(surface.w.greaterThan(HIT_DISTANCE));
    const normal = normalize(sign(point).mul(max(abs(point).sub(core), 0)));
    const face = saturate(dot(normal, normalize(eye.sub(point))));
    const edge = pow(float(1).sub(face), 2.5);
    const cell = fract(coord.div(pixel));
    const scan = mix(float(0.35), float(1), step(0.25, cell.y));
    const gap = mix(float(0.85), float(1), step(0.25, cell.x));
    const flicker = sin(time.mul(41)).mul(0.04).add(0.96);
    const lit = face.mul(0.45).add(0.55);
    const phosphor = mix(srgbToLinear(vec3(0.3, 0.95, 0.1)), srgbToLinear(vec3(0.75, 1, 0.45)), edge.mul(0.7));
    return vec4(phosphor.mul(scan).mul(gap).mul(lit).mul(flicker), 1);
  })();
  return material;
}

/** 눈과 같은 단색 자체 발광 (sRGB) */
export function createGlowColorMaterial(srgb: readonly [number, number, number]): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.fragmentNode = emitSrgb(vec3(...srgb));
  return material;
}

