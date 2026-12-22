import { Geometry } from '../../../../../lib/geometry';
import type { Vec3 } from '../../../../../lib/math';
import type { MaterialType } from '../../../../../lib/render';
import { Material, Mesh, Node } from '../../../../../lib/scene';
import type { ImageTexture } from '../../../../../lib/texture';
import { DESK_ROOM } from '../../look/deskRoom';
import { branchSwayAt, leafShadowOf, LEAF_SHADOW_INTERVAL, outsideBranchGeometry, outsideSolidGeometry, swayBranch, type BranchMotion } from '../../look/outside';
import type { LeafShadow } from '../../look/windowMask';
import { TUNED } from '../../tuning';

export const HOME_OUTSIDE_MATERIAL = 'home.outside';

/**
 * 창밖 풍경 재질 (three 길 `shaders/outside.ts`의 TSL판과 같은 식): 이웃 지붕·건물, 전봇대·전깃줄, 나뭇가지·잎을 선형 RGB로 노을빛을 받아 그리고,
 * 멀수록 뒤 하늘 판의 색으로 옅어진다. 하늘 판처럼 톤 매핑 없이 낸다. `BRANCH`면 나뭇가지·잎 흔들림을 켠다.
 * 꼭짓점 값은 gpu 층의 의미 자리에 묶는다 (`outsideGpuGeometry`): 색 rgb + 창 시드(`color`), 잎·껍질 자리(`uv`), 잎인지·전깃줄 출렁임(`uv1`),
 * 굽힘·떨림·잎 씨앗(`tangent`, 나뭇가지만).
 */
export const HOME_OUTSIDE_TYPE: MaterialType = {
  name: HOME_OUTSIDE_MATERIAL,
  params: [
    { name: 'skyInverse', type: 'mat4x4f' },
    { name: 'sunDirection', type: 'vec3f', default: [0, 0, 1] },
    { name: 'time', type: 'f32', default: 0 },
    { name: 'sunColor', type: 'vec3f', default: [1, 1, 1] },
    { name: 'wireSway', type: 'f32', default: 0 },
    { name: 'ambient', type: 'vec3f', default: [0, 0, 0] },
    { name: 'sunLight', type: 'f32', default: 1 },
    { name: 'windowColor', type: 'vec3f', default: [1, 1, 1] },
    { name: 'shade', type: 'f32', default: 1 },
    { name: 'branchSway', type: 'vec3f', default: [0, 0, 0] },
    { name: 'leafGlow', type: 'f32', default: 0 },
    { name: 'skySize', type: 'vec2f', default: [1, 1] },
    { name: 'veins', type: 'f32', default: 0 },
    { name: 'bark', type: 'f32', default: 0 },
    { name: 'windowLight', type: 'f32', default: 1 },
    { name: 'lit', type: 'f32', default: 0 },
    { name: 'skyBrightness', type: 'f32', default: 1 },
    { name: 'haze', type: 'f32', default: 0 },
    { name: 'hazeStart', type: 'f32', default: 0 },
    { name: 'hazeDistance', type: 'f32', default: 1 },
    { name: 'metersPerUnit', type: 'f32', default: 0.09 },
    { name: 'branchWind', type: 'f32', default: 0 },
  ],
  textures: [{ name: 'sky' }],
  vertex: ['position', 'normal', 'color', 'uv', 'uv1'],
  optionalVertex: ['tangent'],
  defines: ['BRANCH'],
  state: { cull: 'none', castShadow: false },
  shader: /* wgsl */ `struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec4f,
  @location(3) uv: vec2f,
  @location(4) leaf: f32,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  var p = v.position;
  let tags = vertexUv1(v);
  let w = tags.y * material.wireSway;
  let t = material.time;
  p.x += w * sin(t * 0.9 + v.position.y * 0.05);
  p.z += w * 0.5 * sin(t * 1.3 + v.position.y * 0.07 + 1.0);
  if (BRANCH) {
    let branch = vertexTangent(v);
    let f = branch.y * material.branchWind * 0.12 * sin(t * (branch.z * 2.0 + 3.0) + branch.z * 40.0);
    p += material.branchSway * branch.x + vec3f(f, f * 0.6, f);
  }
  let world = modelMatrix(v) * vec4f(p, 1.0);
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.normal = normalize((modelMatrix(v) * vec4f(vertexNormal(v), 0.0)).xyz);
  out.color = vertexColor(v);
  out.uv = vertexUv(v);
  out.leaf = tags.x;
  return out;
}

/** 잎맥 몫 (0~1): 가운데 맥과 끝 쪽으로 비스듬히 뻗는 곁맥 */
fn leafVeins(uv: vec2f) -> f32 {
  let t = abs(uv.y);
  let rib = exp(-pow(t / 0.07, 2.0)) * (1.0 - uv.x * 0.6);
  let side = abs(fract((uv.x - t * 0.55) * 5.0 + 0.5) - 0.5);
  let branchVein = (1.0 - smoothstep(0.03, 0.09, side)) * (1.0 - smoothstep(0.55, 0.95, t)) * smoothstep(0.08, 0.2, uv.x) * step(0.1, t);
  return max(rib, branchVein * 0.55);
}

/** 카메라에서 이 자리를 지나 뒤 하늘 판에 닿는 곳의 하늘색 (판 그림 좌표로 읽는다) */
fn skyBehind(world: vec3f) -> vec3f {
  let o = (material.skyInverse * vec4f(frame.cameraPosition, 1.0)).xyz;
  let d = (material.skyInverse * vec4f(world, 1.0)).xyz - o;
  let t = -o.z / select(d.z, 1e-5, abs(d.z) < 1e-5);
  let uv = (o.xy + d.xy * t) / material.skySize + 0.5;
  return textureSampleLevel(skyTexture, skySampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rgb * material.skyBrightness;
}

@fragment
fn fs(input: VertexOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let n = normalize(select(-input.normal, input.normal, front));
  let toCamera = normalize(frame.cameraPosition - input.world);
  let uv = input.uv;
  var albedo = input.color.rgb;
  // 잎: 잎자루 쪽이 조금 밝고 노르스름하며, 가장자리는 조금 어둡다
  let leaf = input.leaf > 0.5;
  let leafVein = leafVeins(uv) * material.veins;
  let leafAlbedo = albedo * (1.0 + (1.0 - uv.x) * 0.25) * (1.0 - smoothstep(0.7, 1.0, abs(uv.y)) * 0.25);
  // 나무껍질: 둘레를 따라 갈라진 세로 결이 길이를 따라 조금씩 굽는다
  let around = (uv.y - 1.0) * 6.2831853;
  let ridge = sin(around * 7.0 + sin(uv.x * 2.3) * 1.8 + sin(uv.x * 0.7 + around * 2.0)) * 0.5 + 0.5;
  let barkAlbedo = albedo * mix(1.0, ridge * 0.6 + 0.65, material.bark);
  let vein = select(0.0, leafVein, leaf);
  albedo = select(select(albedo, barkAlbedo, uv.y >= 1.0), mix(leafAlbedo, leafAlbedo * vec3f(1.7, 1.6, 0.9), leafVein), leaf);

  var color = albedo * (material.ambient * material.shade + material.sunColor * max(dot(n, material.sunDirection), 0.0) * material.sunLight);
  // 잎은 해를 등지고 볼 때 빛이 비쳐 밝다 (잎맥은 더 밝게 비친다)
  color += input.leaf * albedo * (vein + 1.0) * material.sunColor * material.leafGlow * pow(max(dot(-toCamera, material.sunDirection), 0.0), 2.0);
  // 창: 시드가 켜진 몫보다 작으면 불이 켜져 있다 (창마다 조금 다른 밝기)
  let glow = input.color.a;
  let seed = glow - 1.0;
  let on = step(seed, material.lit);
  let windowShade = material.windowColor * material.windowLight * (fract(seed * 7.31) * 0.3 + 0.7);
  color = select(color, mix(color, windowShade, on), glow > 0.5);
  let meters = max(length(input.world - frame.cameraPosition) * material.metersPerUnit - material.hazeStart, 0.0);
  let hazeAmount = material.haze * (1.0 - exp(-meters / material.hazeDistance));
  color = mix(color, skyBehind(input.world), hazeAmount);
  return vec4f(outputFromLinear(color), 1.0);
}
`,
};

/** 창밖 모양(속성 이름은 three 길 셰이더의 것)을 gpu 층 의미 자리로 묶는다. 위치·법선·uv 배열은 함께 쓴다 */
export function outsideGpuGeometry(source: Geometry, branch?: BranchMotion): Geometry {
  const array = (name: string) => source.getAttribute(name)!.array as Float32Array;
  const position = array('position');
  const count = position.length / 3;
  const color = new Float32Array(count * 4);
  const tags = new Float32Array(count * 2);
  const aColor = array('aColor');
  const glow = array('aGlow');
  const leaf = array('aLeaf');
  const sway = array('aSway');
  for (let i = 0; i < count; i++) {
    color.set([aColor[i * 3], aColor[i * 3 + 1], aColor[i * 3 + 2], glow[i]], i * 4);
    tags[i * 2] = leaf[i];
    tags[i * 2 + 1] = sway[i];
  }
  const g = new Geometry(source.label);
  g.setAttribute('position', position, 3)
    .setAttribute('normal', array('normal'), 3)
    .setAttribute('color', color, 4)
    .setAttribute('uv', array('aUv'), 2)
    .setAttribute('uv1', tags, 2);
  if (branch) {
    const packed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) packed.set([branch.bend[i], branch.flutter[i], branch.leafSeed[i], 0], i * 4);
    g.setAttribute('tangent', packed, 4);
  }
  return g;
}

/**
 * gpu 길 창밖 풍경 (three 길 `graphics/outsideView.ts`의 `createOutsideView` 짝): 집·전깃줄과 나뭇가지 두 메시를 방 무리 아래에 달고,
 * 프레임마다 바람·창 불빛을 시각에 맞추고, 잎 그늘(잎 테두리 점만 CPU로 옮긴 것)을 창빛 가림 그림에 넘긴다.
 */
export class HomeOutside {
  readonly root = new Node('outside');
  private readonly materials: Material[];
  private readonly branch: BranchMotion;
  private readonly shadowPoints: Float32Array;
  private shadowAt = Number.NEGATIVE_INFINITY;
  /** 지금 잎 그늘 (창빛 가림 그림에 넣는다) */
  leafShadow: LeafShadow;

  /** `sky`는 뒤 하늘 판 (안개 색을 읽는다): 메시와 그 그림 */
  constructor(
    private readonly sky: { readonly mesh: Mesh; readonly texture: ImageTexture },
    private readonly sun: { readonly direction: Vec3; readonly ambient: Vec3 },
  ) {
    const solid = new Mesh(outsideGpuGeometry(outsideSolidGeometry()), this.material(false), 'outside-town');
    const shape = outsideBranchGeometry();
    this.branch = shape;
    const tree = new Mesh(outsideGpuGeometry(shape.geometry, shape), this.material(true), 'outside-branch');
    // 흔들려도 잘리지 않게
    tree.frustumCulled = false;
    for (const mesh of [solid, tree]) mesh.castShadow = false;
    // 창밖 풍경은 추상화에서 숨고, 와이어·노멀 보기에서는 집·나뭇가지·잎을 보인다 (three 길 `deskRoom.ts`와 같다, docs/tools/editor/renderModes.md)
    for (const mesh of [solid, tree]) Object.assign(mesh.userData, { layoutHidden: true, debugDrawn: true });
    this.root.add(solid, tree);
    this.materials = [solid.material, tree.material];
    this.shadowPoints = new Float32Array(shape.rest);
    this.leafShadow = leafShadowOf(shape, this.shadowPoints, TUNED.outside.leafShadow);
  }

  /** 바람·창 불빛을 시각(초)에 맞춘다. 잎 그늘을 다시 셌으면 true (초당 12번까지) */
  update(seconds: number): boolean {
    const tuned = TUNED.outside;
    const sway = branchSwayAt(seconds, tuned.sway);
    const sunColor: Vec3 = [
      TUNED.windowSun.color[0] * TUNED.windowSun.intensity,
      TUNED.windowSun.color[1] * TUNED.windowSun.intensity,
      TUNED.windowSun.color[2] * TUNED.windowSun.intensity,
    ];
    const skyInverse = Array.from(this.sky.mesh.worldMatrix.clone().invert().elements);
    for (const material of this.materials) {
      material
        .set('time', seconds)
        // 켜진 창의 몫이 4분쯤에 한 번 천천히 늘었다 준다
        .set('lit', tuned.windowsOn + 0.15 * Math.sin((2 * Math.PI * seconds) / 240))
        .set('branchWind', sway.wind)
        .set('branchSway', [sway.x, sway.y, sway.z])
        .set('wireSway', tuned.wireSway)
        .set('sunLight', tuned.sunLight)
        .set('shade', tuned.shade)
        .set('leafGlow', tuned.leafGlow)
        .set('veins', tuned.veins)
        .set('bark', tuned.bark)
        .set('windowColor', [...tuned.windowColor] as Vec3)
        .set('windowLight', tuned.windowLight)
        .set('haze', tuned.haze)
        .set('hazeStart', tuned.hazeStart)
        .set('hazeDistance', tuned.hazeDistance)
        .set('sunColor', sunColor)
        .set('skyInverse', skyInverse);
    }
    if (Math.abs(seconds - this.shadowAt) < LEAF_SHADOW_INTERVAL) return false;
    this.shadowAt = seconds;
    swayBranch(this.branch, seconds, tuned.sway, this.shadowPoints, this.branch.leafOutline);
    this.leafShadow = leafShadowOf(this.branch, this.shadowPoints, tuned.leafShadow);
    return true;
  }

  private material(branch: boolean): Material {
    const material = new Material(HOME_OUTSIDE_MATERIAL, {}, branch ? 'outside branch' : 'outside');
    material
      .set('sunDirection', this.sun.direction)
      .set('ambient', this.sun.ambient)
      .set('skySize', [DESK_ROOM.sky.width, DESK_ROOM.sky.height])
      .set('skyBrightness', DESK_ROOM.sky.brightness)
      .set('metersPerUnit', 0.09)
      .setTexture('sky', this.sky.texture);
    if (branch) material.define('BRANCH', true);
    return material;
  }
}
