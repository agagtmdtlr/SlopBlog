import { Vector3 } from 'three';
import { abs, clamp, dot, float, Fn, length, max, mix, pow, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { linearToSrgb, srgbToLinear } from '../../../node/color';
import { fbm2, valueNoise2 } from '../../../node/noise';
import { filmLookUnit } from '../../passes/filmLook/params';
import { WATERCOLOR_SECTOR_TAPS, type WatercolorValues } from '../../passes/watercolor/params';
import { fragCoord, NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import { createDepthReader } from './depth';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

const LUMA = vec3(0.299, 0.587, 0.114);

/**
 * 수채화 모듈의 TSL판 (linear, `warps`: 화면을 조금 흔든다). 식은 화면 출력값(sRGB)에서 하고 선형으로 되돌려 낸다.
 * 입력 읽기는 쿠와하라 네 쪽 × 9 = 36번 + 가장자리 4번. PC 품질에 맞춘 값이다 (docs/lib/screenPass.md "모듈").
 * 종이 결을 배경에만 입힐 때는 메인 패스 깊이를 다섯 번 읽어 (가운데와 둘레 넷) 장면 가장자리를 부드럽게 가른다.
 */
export function createWatercolorNode(values: WatercolorValues): NodeScreenPass {
  const quad = new NodePassQuad();
  const unit = uniform(1);
  const radius = uniform(0);
  const edge = uniform(0);
  const edgeWidth = uniform(1);
  const saturation = uniform(1);
  const paper = uniform(new Vector3());
  const wash = uniform(0);
  const shadowTint = uniform(new Vector3());
  const shadowTintAmount = uniform(0);
  const grain = uniform(0);
  const grainSize = uniform(1);
  const granulation = uniform(0);
  const wobble = uniform(0);
  const wobbleSize = uniform(40);
  const backgroundOnly = uniform(0);
  const depth = createDepthReader();

  quad.material.fragmentNode = Fn(() => {
    const pixel = vec2(1).div(resolution);
    const display = (uv: V2): V3 => linearToSrgb(clamp(quad.read(uv).rgb, 0, 1));

    // 손으로 그은 듯 흔들기: 화면 자리를 낮은 결의 노이즈만큼 민다 (기준 화면 픽셀)
    const wp = fragCoord.div(max(1, wobbleSize.mul(unit)));
    const shift = vec2(valueNoise2(wp).sub(0.5), valueNoise2(wp.add(vec2(17.3, 5.1))).sub(0.5)).mul(wobble.mul(unit).mul(2));
    const uv = vUv.add(shift.mul(pixel)).toVar();

    // 물감 뭉침: 네 쪽(왼아래·오른아래·왼위·오른위)마다 고른 색과 밝기 분산을 구해, 분산이 작은 쪽을 무겁게 섞는다
    const step = pixel.mul(radius.mul(unit));
    const total = vec3(0).toVar();
    const weights = float(0).toVar();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const sum = vec3(0).toVar();
      const sumSq = float(0).toVar();
      for (const [x, y] of WATERCOLOR_SECTOR_TAPS) {
        const c = display(uv.add(vec2(x * sx, y * sy).mul(step)));
        sum.addAssign(c);
        const l = dot(c, LUMA);
        sumSq.addAssign(l.mul(l));
      }
      const mean = sum.div(WATERCOLOR_SECTOR_TAPS.length);
      const lum = dot(mean, LUMA);
      const variance = max(sumSq.div(WATERCOLOR_SECTOR_TAPS.length).sub(lum.mul(lum)), 0);
      // params.ts의 sectorWeight와 같다
      const w = float(1).div(float(1e-4).add(variance.mul(variance).mul(400)));
      total.addAssign(mean.mul(w));
      weights.addAssign(w);
    }
    const center = quad.read(uv);
    const color = total.div(weights).toVar();

    // 물감 가장자리: 밝기가 바뀌는 곳에 물감이 고여 짙고 진하다 (곱해 어둡게 하면 색은 더 진해진다)
    const e = pixel.mul(edgeWidth.mul(unit));
    const lx = dot(display(uv.add(vec2(e.x, 0))), LUMA).sub(dot(display(uv.sub(vec2(e.x, 0))), LUMA));
    const ly = dot(display(uv.add(vec2(0, e.y))), LUMA).sub(dot(display(uv.sub(vec2(0, e.y))), LUMA));
    const rim = smoothstep(0.03, 0.25, length(vec2(lx, ly))).mul(edge);
    color.assign(pow(max(color, 1e-4), vec3(rim.add(1))));

    // 채도, 그림자 물들임, 종이 비침
    const lum = dot(color, LUMA).toVar() as F;
    color.assign(mix(vec3(lum), color, saturation));
    // smoothstep은 앞 경계가 뒤 경계보다 작아야 한다 (거꾸로면 WGSL에서 정해지지 않는다)
    const dark = smoothstep(0.05, 0.65, lum).oneMinus().mul(shadowTintAmount);
    color.assign(mix(color, color.mul(shadowTint).mul(1.6).add(shadowTint.mul(lum).mul(0.4)), dark));
    color.assign(mix(color, paper, wash.mul(smoothstep(0.1, 1, lum))));

    // 종이 결과 물감 가라앉음: 짙은 곳일수록 종이 오목한 데 고인다
    const fiber = fbm2(fragCoord.div(max(0.25, grainSize.mul(unit)))).div(0.9375).sub(0.5);
    const pigment = float(1).sub(dot(color, LUMA));
    // 배경 몫: 깊이가 지운 값(가장 멂) 그대로인 곳. 둘레 넷과 고르게 섞어 장면 테두리에서 결이 뚝 끊기지 않게 한다
    const blank = (at: V2): F => smoothstep(0.99995, 1, depth.depth(at));
    const around = pixel.mul(unit.mul(1.5));
    const background = blank(uv)
      .add(blank(uv.add(vec2(around.x, 0))))
      .add(blank(uv.sub(vec2(around.x, 0))))
      .add(blank(uv.add(vec2(0, around.y))))
      .add(blank(uv.sub(vec2(0, around.y))))
      .div(5);
    const paperShare = mix(float(1), background, backgroundOnly);
    const tone = float(1).add(fiber.mul(grain).sub(abs(fiber).mul(granulation).mul(pigment)).mul(paperShare));
    color.assign(clamp(color.mul(tone), 0, 1));
    return vec4(srgbToLinear(color), center.a);
  })();

  return {
    name: 'watercolor',
    tsl: true,
    kind: 'linear',
    warps: true,
    // 종이 결을 배경에만 입힐 때 깊이를 읽는다. 스스로 휘는 모듈이라 앞의 모듈은 휘지 않아야 한다
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      quad.bind(io);
      depth.bind(ctx);
      backgroundOnly.value = values.grainBackgroundOnly ? 1 : 0;
      unit.value = filmLookUnit(ctx.size.x, ctx.size.y, values.unitHeight);
      radius.value = values.radius;
      edge.value = values.edge;
      edgeWidth.value = values.edgeWidth;
      saturation.value = values.saturation;
      (paper.value as Vector3).set(...values.paper);
      wash.value = values.wash;
      (shadowTint.value as Vector3).set(...values.shadowTint);
      shadowTintAmount.value = values.shadowTintAmount;
      grain.value = values.grain;
      grainSize.value = values.grainSize;
      granulation.value = values.granulation;
      wobble.value = values.wobble;
      wobbleSize.value = values.wobbleSize;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
