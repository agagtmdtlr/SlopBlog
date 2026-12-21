import { Vector3 } from 'three';
import {
  abs,
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cross,
  Discard,
  dot,
  exp,
  floor,
  Fn,
  fract,
  If,
  max,
  mix,
  normalGeometry,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { AdditiveBlending, DoubleSide, MeshBasicNodeMaterial, NormalBlending, type Node } from 'three/webgpu';
import { aaStep, linearToSrgb, rotateByQuat, sinHash, sinHash2 } from '../../../lib/shading/node';
import { SCREEN_CENTER, SCREEN_HALF, STRING_ATTACH } from '../graphics/look';
import { desaturate, PI, toonDiffuse } from './toon';
import type { MeadowFrame } from './frame';

type F = Node<'float'>;

export { CABINET_CENTER_Y } from '../graphics/look';
const screenCenter = vec3(...SCREEN_CENTER);
const screenHalf = vec2(...SCREEN_HALF);
/** 줄을 묶는 자리 (내린 뒤의 텔레비전 좌표): 몸통 윗면 가운데 */
const stringAttach = vec3(...STRING_ATTACH);

/** 하늘 텔레비전 재질이 읽는 값 (uniform 노드). 세 메시가 함께 쓰고 층이 프레임마다 채운다. */
export function createSkyTvUniforms() {
  return {
    time: uniform(0),
    saturation: uniform(1),
    /** 화면 밝기, 화면 빛이 테·몸통 앞면에 번지는 세기 (튜닝 skyTv.screenGlow, spill) */
    screenGlow: uniform(0),
    spill: uniform(0),
    /** 화면 앞 빛 번짐 세기 (튜닝 skyTvGlow.glow) */
    glow: uniform(0),
    /** 줄: 색(선형), 길이, 굵기(월드), 최소 픽셀 폭, 거리 1에서 화면 한 픽셀의 월드 크기 */
    stringColor: uniform(new Vector3()),
    stringLength: uniform(0),
    stringWidth: uniform(0),
    stringMinPixels: uniform(0),
    pixelSize: uniform(0.001),
  };
}
export type SkyTvUniforms = ReturnType<typeof createSkyTvUniforms>;

/** 위아래로 둥실거리는 높이. 크기가 클수록 느리다. */
const tvBob = Fn(([time, scale, phase]: [F, F, F]) => sin(time.mul(scale.mul(0.2).add(0.6).reciprocal().mul(0.9)).add(phase)).mul(scale).mul(0.35 * 0.25));

/**
 * 텔레비전마다 송출되는 화면의 빛 (선형 RGB). 몇 초마다 장면이 바뀌어 색과 밝기가 달라지고,
 * 장면이 바뀌는 순간 잠깐 꺼졌다 켜지며, 브라운관처럼 미세하게 깜빡인다. phase는 0~2π.
 */
const tvSignal = Fn(([time, phase]: [F, F]) => {
  const k = time.mul(sinHash(phase.mul(7.1)).mul(0.2).add(0.15)).add(phase.mul(3)).toVar();
  const id = floor(k);
  const f = fract(k);
  const h = sinHash(id.mul(1.37).add(phase.mul(19.3)));
  const hue = select(h.lessThan(0.35), vec3(0.42, 0.6, 1.0),
    select(h.lessThan(0.62), vec3(0.82, 0.88, 1.0), select(h.lessThan(0.82), vec3(0.4, 0.95, 0.85), vec3(1.0, 0.68, 0.42))));
  const level = sinHash(id.mul(2.71).add(phase.mul(5.3))).mul(0.6).add(0.4);
  const cut = smoothstep(0, 0.02, f).mul(smoothstep(0.99, 1, f).oneMinus());
  const flicker = sin(time.mul(47).add(phase.mul(13))).mul(sin(time.mul(11).add(phase.mul(3)))).mul(0.07).add(0.93);
  return hue.mul(level).mul(cut).mul(flicker);
});

/** 인스턴스 속성 (텔레비전 본체·줄·번짐이 같은 것을 쓴다) */
const instance = () => {
  const params = attribute('iParams', 'vec3'); // (크기, 몸통 색 몫, 위상)
  return {
    position: attribute('iPosition', 'vec3'),
    rotation: attribute('iRotation', 'vec4'),
    scale: params.x,
    tint: params.y,
    phase: params.z,
  };
};

/**
 * 하늘 텔레비전 본체 (GLSL `skyTv.vert`·`skyTv.frag`의 TSL판). 한 변 1인 상자 안의 텔레비전 하나를 하늘 텔레비전마다 인스턴스로 그린다
 * (부품마다 정점 색 `color`와 번호 `aPart`: 0 몸통, 1 테·손잡이, 2 조작판, 3 화면). 제자리에서 천천히 둥실거리고,
 * 화면은 텔레비전마다 다른 방송 빛을 내며 그 빛이 앞면의 테·몸통에 번진다. 흐린 날의 빛을 받는 툰 음영의 검은 플라스틱이고,
 * 멀수록 안개(하늘색)로 사라진다. 그림자 맵은 받지 않는다.
 */
export function createSkyTvMaterial(frame: MeadowFrame, u: SkyTvUniforms): MeshBasicNodeMaterial {
  const vWorldPos = varyingProperty('vec3', 'vTvWorld');
  const vNormal = varyingProperty('vec3', 'vTvNormal');
  const vColor = varyingProperty('vec3', 'vTvColor');
  const vScreen = varyingProperty('float', 'vTvScreen');
  const vLocal = varyingProperty('vec3', 'vTvLocal');
  const vLocalNormal = varyingProperty('vec3', 'vTvLocalNormal');
  const vPhase = varyingProperty('float', 'vTvPhase');
  const vSignal = varyingProperty('vec3', 'vTvSignal');
  const material = new MeshBasicNodeMaterial();

  material.vertexNode = Fn(() => {
    const { position: iPosition, rotation: iRotation, scale: iScale, tint: iTint, phase: iPhase } = instance();
    const part = attribute('aPart', 'float');
    const bob = tvBob(u.time, iScale, iPhase);
    const world = iPosition.add(rotateByQuat(iRotation, positionGeometry.mul(iScale))).add(vec3(0, bob, 0));
    vWorldPos.assign(world);
    vNormal.assign(rotateByQuat(iRotation, normalGeometry));
    // 몸통 색만 텔레비전마다 조금씩 다르다.
    vColor.assign(attribute('color', 'vec3').mul(select(part.lessThan(0.5), iTint, 1)));
    vScreen.assign(step(2.5, part));
    vLocal.assign(positionGeometry);
    vLocalNormal.assign(normalGeometry);
    vPhase.assign(iPhase);
    vSignal.assign(tvSignal(u.time, iPhase));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const isScreen = vScreen.greaterThan(0.5);
    const V = normalize(frame.cameraPos.sub(vWorldPos));
    const n0 = normalize(vNormal);
    const N = select(dot(n0, V).lessThan(0), n0.negate(), n0);
    const L = frame.lightDir;

    const albedo = vColor;
    const NoL = dot(N, L).max(0);
    const color = albedo.div(PI).mul(frame.lightColor).mul(toonDiffuse(NoL)).toVar();
    color.addAssign(albedo.mul(mix(frame.groundColor, frame.skyColor, 0.6)));
    // 검은 플라스틱의 광택. 흐린 하늘을 비추는 반사(비스듬할수록 강하다)와, 빛 쪽의 또렷한 하이라이트.
    // 몸통이 거의 검으므로 이 광택이 모서리와 면을 드러낸다. 하이라이트는 툰 음영처럼 경계를 끊는다.
    const NoV = dot(N, V).max(0);
    const fresnel = pow(NoV.oneMinus(), 5).mul(0.96).add(0.04);
    const gloss = select(isScreen, 0.6, 1.0);
    color.addAssign(frame.skyColor.mul(fresnel).mul(0.55).mul(gloss));
    const H = normalize(L.add(V));
    const hx = pow(dot(N, H).max(0), 48);
    const highlight = aaStep(0.5, hx);
    color.addAssign(frame.lightColor.mul(highlight).mul(0.05).mul(gloss));

    // 흐린 날 빛에 맞춰 채도를 낮춘다. 방송 빛은 그 뒤에 더해 제 색을 지킨다.
    const base = desaturate(color, u.saturation).toVar();

    // 방송 화면: 장면 빛에 흐릿한 그림 얼룩, 주사선, 잡음 알갱이, 흘러내리는 띠를 얹고 가장자리를 어둡게 한다.
    const uv = vLocal.xy.sub(screenCenter.xy).div(screenHalf);
    const cell = floor(vLocal.xy.mul(90));
    const frameNo = floor(u.time.mul(14).add(vPhase.mul(10)));
    const noise = sinHash2(cell.add(frameNo));
    const band = smoothstep(0.85, 1.0, sin(vLocal.y.mul(9).add(u.time.mul(1.3)).add(vPhase)));
    const picture = sin(uv.x.mul(2.6).add(vPhase.mul(4)).add(u.time.mul(0.4))).mul(sin(uv.y.mul(2.1).sub(vPhase.mul(2)).sub(u.time.mul(0.25)))).mul(0.25).add(0.75);
    const scan = sin(vLocal.y.mul(520)).mul(0.18).add(0.82);
    const vignette = dot(uv.mul(uv), vec2(0.7, 0.9)).mul(0.35).oneMinus();
    const screenColor = base.mul(0.4).add(vSignal.mul(u.screenGlow).mul(picture).mul(scan).mul(vignette).mul(noise.mul(0.2).add(0.8))).add(vSignal.mul(band).mul(0.25));

    // 화면 빛이 앞면에 번진다. 화면 유리에서 멀수록 약해지고, 앞면 근처에서만, 화면을 향한 면일수록 밝다.
    const outside = max(abs(vLocal.xy.sub(screenCenter.xy)).sub(screenHalf), 0);
    const falloff = exp(outside.length().mul(-12));
    const front = smoothstep(SCREEN_CENTER[2] - 0.05, SCREEN_CENTER[2], vLocal.z);
    const toScreen = normalize(vec3(screenCenter.xy, SCREEN_CENTER[2] + 0.08).sub(vLocal));
    const facing = max(dot(normalize(vLocalNormal), toScreen), 0).mul(0.75).add(0.25);
    const bodyColor = base.add(vSignal.mul(u.spill).mul(falloff).mul(front).mul(facing));

    // 빛나는 화면은 안개를 조금 더 뚫고 보인다.
    return frame.finish(select(isScreen, screenColor, bodyColor), frame.cameraPos.sub(vWorldPos).length(), select(isScreen, 0.8, 1.0));
  })();
  return material;
}

/**
 * 하늘 텔레비전 화면 앞의 빛 번짐 (GLSL `skyTvGlow.*`의 TSL판). 화면 가운데 조금 앞에 카메라를 향한 사각형을 두고,
 * 화면이 카메라를 볼수록 밝게 한다. 가운데가 밝고 가장자리로 부드럽게 사라지며 화면에 더한다(가산 혼합).
 * 안개 속에서도 조금 남아, 먼 화면이 뿌연 빛 덩어리로 보인다. 색은 화면 출력값(sRGB)을 선형으로 바꿔 낸다.
 */
export function createSkyTvGlowMaterial(frame: MeadowFrame, u: SkyTvUniforms): MeshBasicNodeMaterial {
  const vUv = varyingProperty('vec2', 'vTvGlowUv');
  const vStrength = varyingProperty('float', 'vTvGlowStrength');
  const vDistance = varyingProperty('float', 'vTvGlowDistance');
  const vSignal = varyingProperty('vec3', 'vTvGlowSignal');
  const material = new MeshBasicNodeMaterial();
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;

  material.vertexNode = Fn(() => {
    const corner = attribute('position', 'vec2');
    const { position: iPosition, rotation: iRotation, scale: iScale, phase: iPhase } = instance();
    const center = iPosition.add(rotateByQuat(iRotation, screenCenter.add(vec3(0, 0, 0.06)).mul(iScale))).add(vec3(0, tvBob(u.time, iScale, iPhase), 0));
    const toCamera = normalize(frame.cameraPos.sub(center));
    const screenNormal = rotateByQuat(iRotation, vec3(0, 0, 1));
    const right = normalize(cross(vec3(0, 1, 0), toCamera));
    const up = cross(toCamera, right);
    const size = iScale.mul(1.5);
    const world = center.add(right.mul(corner.x).add(up.mul(corner.y).mul(0.85)).mul(size));
    vUv.assign(corner);
    // 화면을 정면에서 볼수록 밝고, 옆에서는 약하게 남으며, 뒤에서는 보이지 않는다.
    vStrength.assign(smoothstep(-0.15, 0.8, dot(screenNormal, toCamera)));
    vDistance.assign(frame.cameraPos.sub(center).length());
    vSignal.assign(tvSignal(u.time, iPhase));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const r2 = dot(vUv, vUv);
    const falloff = exp(r2.mul(-3.2)).sub(Math.exp(-3.2)).max(0);
    const fog = frame.fog(vDistance);
    const glow = vSignal.mul(falloff).mul(vStrength).mul(u.glow).mul(fog.mul(0.7).oneMinus());
    If(max(glow.r, max(glow.g, glow.b)).lessThan(0.002), () => {
      Discard();
    });
    return frame.emit(glow);
  })();
  return material;
}

/**
 * 하늘 텔레비전을 매단 줄 (GLSL `skyTvString.*`의 TSL판, 2026-11-29 사용자 요청). 텔레비전 몸통 윗면 가운데에서
 * 하늘로 곧게 올라가는 얇은 띠를 카메라를 향해 그린다. 줄은 텔레비전과 함께 둥실거리고 기울면 묶인 자리가 따라 돈다.
 * 멀수록 화면에서 너무 가늘어 깜빡이지 않도록 폭을 최소 픽셀만큼 넓히고 그만큼 옅게 한다.
 * 어두운 줄이 흐린 날 빛을 조금 받고(번개가 치면 밝아진다), 텔레비전과 같은 거리 안개로 흐려진다.
 */
export function createSkyTvStringMaterial(frame: MeadowFrame, u: SkyTvUniforms): MeshBasicNodeMaterial {
  const vWorldPos = varyingProperty('vec3', 'vTvStringWorld');
  const vAcross = varyingProperty('float', 'vTvStringAcross');
  const vCoverage = varyingProperty('float', 'vTvStringCoverage');
  const material = new MeshBasicNodeMaterial();
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = NormalBlending;

  material.vertexNode = Fn(() => {
    const corner = attribute('position', 'vec2'); // x: 폭 방향 -1~1, y: 묶인 곳 0 ~ 하늘 끝 1
    const { position: iPosition, rotation: iRotation, scale: iScale, phase: iPhase } = instance();
    const attach = iPosition.add(rotateByQuat(iRotation, stringAttach.mul(iScale))).add(vec3(0, tvBob(u.time, iScale, iPhase), 0));
    const up = vec3(0, 1, 0);
    const center = attach.add(up.mul(corner.y.mul(u.stringLength)));
    const toCamera = frame.cameraPos.sub(center);
    const distance = toCamera.length();
    const side = normalize(cross(up, toCamera.div(distance.max(1e-4))));
    const minWidth = u.stringMinPixels.mul(u.pixelSize).mul(distance);
    const width = max(u.stringWidth, minWidth);
    const world = center.add(side.mul(corner.x.mul(width).mul(0.5)));
    vWorldPos.assign(world);
    vAcross.assign(corner.x);
    vCoverage.assign(u.stringWidth.div(width));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const color = linearToSrgb(u.stringColor.mul(frame.skyColor.add(frame.lightColor.div(PI))));
    const fogged = mix(color, frame.fogColor, frame.fog(frame.cameraPos.sub(vWorldPos).length()));
    // 폭 가운데가 진하고 가장자리로 부드럽게 사라진다. 최소 픽셀 폭으로 넓힌 만큼 옅어지되,
    // 렌즈 흐림에 묻히지 않도록 제곱근으로 덜 옅게 한다.
    const edge = smoothstep(0.4, 1.0, abs(vAcross)).oneMinus();
    return frame.emit(fogged, edge.mul(sqrt(clamp(vCoverage, 0, 1))));
  })();
  return material;
}
