import {
  cameraPosition,
  clamp,
  cross,
  cubeTexture,
  dot,
  float,
  floor,
  Fn,
  fract,
  fwidth,
  length,
  max,
  mix,
  modelWorldMatrix,
  normalize,
  normalLocal,
  normalWorldGeometry,
  positionWorld,
  pow,
  reflect,
  saturate,
  select,
  sin,
  smoothstep,
  sqrt,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { CubeRenderTarget, HalfFloatType, LinearMipmapLinearFilter, MeshBasicNodeMaterial, type CubeTexture, type Node, type Vector3 } from 'three/webgpu';
import { acesFilm, agxFilm, pbrAmbientLit } from '../../../lib/shading/node';
import { PBR_TONE, PBR_TONE_CONTRAST } from '../../../lib/shading';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const PI = 3.14159265;

import { TITANIUM } from './constants';
export { TITANIUM };

export interface TitaniumMaterial {
  readonly material: MeshBasicNodeMaterial;
  /** 환경 맵(방 반사)을 잇는다. 첫 그리기 전에 부른다 */
  setEnvironment(texture: CubeTexture, maxLod: number): void;
  dispose(): void;
}

/**
 * 결 방향으로 늘어진 GGX 직사광 반사 (Burley 이방성 분포). `t`는 결(솔질) 방향, `b`는 결을 가로지르는 방향.
 * 결을 가로지르는 쪽 거칠기가 커서 빛 점이 `b` 쪽으로 길게 늘어난다. 금속이라 퍼지는 빛은 없다.
 */
const brushedDirect = Fn(([n, v, l, t, b, base, roughness, grain, lightColor]: [V3, V3, V3, V3, V3, V3, F, F, V3]) => {
  const h = normalize(l.add(v));
  const NoL = max(dot(n, l), 0);
  const NoV = max(dot(n, v), 1e-4);
  const NoH = max(dot(n, h), 0);
  const VoH = max(dot(v, h), 0);
  const rough = clamp(roughness, 0.04, 1);
  const a = rough.mul(rough);
  const along = max(a.mul(grain.oneMinus()), 0.002);
  const across = max(a.mul(grain.add(1)), 0.002);
  const th = dot(t, h).div(along);
  const bh = dot(b, h).div(across);
  const s = th.mul(th).add(bh.mul(bh)).add(NoH.mul(NoH));
  const D = float(1).div(along.mul(across).mul(s).mul(s).mul(PI));
  const k = rough.add(1).mul(rough.add(1)).div(8);
  const G = NoV.div(NoV.mul(k.oneMinus()).add(k)).mul(NoL.div(NoL.mul(k.oneMinus()).add(k)));
  const Fr = base.add(base.oneMinus().mul(pow(VoH.oneMinus(), 5)));
  return Fr.mul(D.mul(G)).div(NoV.mul(4).mul(max(NoL, 1e-4))).mul(lightColor).mul(NoL).mul(PI);
});

/**
 * Brushed Titanium (솔질한 티타늄): 몸의 위아래 축을 도는 고리 방향으로 결을 낸 금속 (docs/content/materials.md "티타늄 결").
 * 직사광 빛 점과 방 반사가 결을 가로질러(세로로) 길게 늘어나고, 결 줄마다 밝기가 조금씩 달라 가는 줄무늬가 보인다.
 * 공용 `pbr`에는 이방성이 없어 이 콘텐츠 안에서 짓는다. 톤 매핑은 공용 PBR과 같이 `PBR_TONE`·`PBR_TONE_CONTRAST`를 따른다.
 */
export function createTitaniumMaterial(lightDir: Vector3): TitaniumMaterial {
  const material = new MeshBasicNodeMaterial();
  // 환경 맵이 오기 전 자리를 채우는 1px 큐브 (`setEnvironment`가 바꾼다)
  const placeholder = new CubeRenderTarget(1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  const env = cubeTexture(placeholder.texture);
  const envMaxLod = uniform(0);
  const light = uniform(lightDir);
  const tone = uniform(PBR_TONE.value);
  const toneContrast = uniform(PBR_TONE_CONTRAST.value).onRenderUpdate(() => PBR_TONE_CONTRAST.value);
  const c = TITANIUM;

  material.fragmentNode = Fn(() => {
    const n = normalize(normalWorldGeometry).toVar();
    const v = normalize(cameraPosition.sub(positionWorld)).toVar();
    // 결: 몸의 위아래 축(칸과 함께 돈다)을 도는 고리 방향. 극에서는 축과 법선이 겹치니 아무 옆 방향을 쓴다
    const axis = normalize(modelWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz);
    const ring = cross(axis, n);
    const t = normalize(select(length(ring).lessThan(1e-3), cross(vec3(1, 0, 0), n), ring)).toVar();
    const b = cross(n, t).toVar();

    // 결 줄: 위아래로 촘촘한 고리마다 밝기를 조금 흔든다. 줄이 화소보다 가늘어지면 흐려 무늬가 깨지지 않게 한다
    const y = normalLocal.y.mul(c.lines);
    const id = floor(y);
    const hash = (x: F) => fract(sin(x.mul(12.9898)).mul(43758.5453));
    const line = mix(hash(id), hash(id.add(1)), smoothstep(0, 1, fract(y)));
    const fade = saturate(float(1).sub(fwidth(y).mul(0.8)));
    const streak = line.sub(0.5).mul(c.lineContrast * 2).mul(fade).add(1);

    const base = vec3(...c.baseColor);
    const roughness = float(c.roughness).add(line.sub(0.5).mul(0.08).mul(fade));
    const grain = float(c.grain);
    const direct = brushedDirect(n, v, normalize(light), t, b, base, roughness, grain, vec3(...c.lightColor));

    // 방 반사: 직접광처럼 결을 가로지르는 방향(b)으로 늘어나게, 법선을 결 방향(t)에 수직인 보는 면 쪽으로 굽힌다 (Filament의 굽힌 법선)
    const bentTangent = cross(t, v);
    const bentNormal = cross(bentTangent, t);
    const bent = normalize(mix(n, bentNormal, float(c.envStretch).mul(roughness.oneMinus())));
    const rough = clamp(roughness, 0.04, 1);
    const specularLight = env.sample(reflect(v.negate(), bent)).level(sqrt(rough).mul(envMaxLod)).rgb.mul(c.envIntensity);
    const ambient = pbrAmbientLit(n, v, base, float(1), roughness, vec3(0), specularLight);

    const color = direct.add(ambient).mul(streak).toVar();
    const mapped = select(tone.x.greaterThan(0.5), agxFilm(color.mul(tone.y), tone.z, toneContrast), acesFilm(color));
    return vec4(mapped, 1);
  })();

  return {
    material,
    setEnvironment(texture, maxLod) {
      env.value = texture;
      envMaxLod.value = maxLod;
    },
    dispose() {
      material.dispose();
      placeholder.dispose();
    },
  };
}
