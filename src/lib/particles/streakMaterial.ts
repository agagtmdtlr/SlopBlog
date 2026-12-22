import { Geometry } from '../geometry';
import type { MaterialType } from '../render';
import { Material, Mesh } from '../scene';
import type { FieldParticles } from './fieldParticles';

/**
 * 파티클을 빛줄기로 그리는 재질 타입 `particle-streak` (docs/lib/particles.md "그리기"). 파티클마다 카메라를 보는 띠 하나를
 * 지금 자리에서 지나온 쪽으로 늘인다. 더하기 섞기라 그리는 차례를 가리지 않는다. 색은 빠르기로 느림·보통·빠름 셋을 잇는다 (선형 RGB).
 * 멀어서 한 픽셀보다 가는 띠는 폭을 한 픽셀로 두고 그만큼 어둡게 한다 (깜빡임 없이).
 */
export const STREAK_MATERIAL: MaterialType = {
  name: 'particle-streak',
  params: [
    { name: 'slow', type: 'vec3f', default: [0.05, 0.15, 0.6] },
    { name: 'mid', type: 'vec3f', default: [0.1, 0.7, 0.9] },
    { name: 'fast', type: 'vec3f', default: [1, 0.6, 0.3] },
    /** 느림·빠름 색이 되는 빠르기 (월드/초) */
    { name: 'speedRange', type: 'vec2f', default: [0, 10] },
    /** 띠의 폭 (월드) */
    { name: 'width', type: 'f32', default: 0.04 },
    /** 꼬리 길이: 지나온 시간 (초) */
    { name: 'trail', type: 'f32', default: 0.12 },
    { name: 'brightness', type: 'f32', default: 1 },
    /** 태어나고 사라질 때 서서히 켜고 끄는 시간 (초) */
    { name: 'fade', type: 'f32', default: 0.6 },
  ],
  buffers: ['particles'],
  vertex: ['position'],
  state: { bucket: 'transparent', blend: 'additive', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  /** x 띠를 가로지르는 -1~1, y 꼬리 0 ~ 머리 1 */
  @location(0) across: vec2f,
  @location(1) @interpolate(flat) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  let head = particlesBuffer[v.instanceIndex * 2u];
  let motion = particlesBuffer[v.instanceIndex * 2u + 1u];
  let speed = length(motion.xyz);
  let life = motion.w;
  let eye = frame.cameraPosition - head.xyz;
  let distance = length(eye);
  // 화면의 한 픽셀이 이 거리에서 차지하는 폭
  let pixel = 2.0 * distance / (frame.projection[1][1] * frame.resolution.y);
  let width = max(material.width, pixel);
  let along = motion.xyz / max(speed, 1e-5);
  let side = normalize(cross(along, eye) + vec3f(1e-6, 0.0, 0.0));
  let reach = speed * material.trail + width;
  let world = head.xyz + side * v.position.x * width * 0.5 - along * (1.0 - v.position.y) * reach;
  let t = clamp((speed - material.speedRange.x) / max(material.speedRange.y - material.speedRange.x, 1e-4), 0.0, 1.0);
  let tint = mix(mix(material.slow, material.mid, clamp(t * 2.0, 0.0, 1.0)), material.fast, clamp(t * 2.0 - 1.0, 0.0, 1.0));
  let shown = smoothstep(0.0, material.fade, head.w) * smoothstep(0.0, material.fade, life - head.w) * smoothstep(0.5, 3.0, distance);
  out.color = tint * material.brightness * shown * material.width / width;
  out.across = v.position.xy;
  // 아직 태어나지 않은 칸은 한 점으로 접어 그리지 않는다
  out.clip = select(vec4f(0.0, 0.0, 2.0, 1.0), frame.viewProjection * object.world * vec4f(world, 1.0), life > 0.0);
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let core = 1.0 - input.across.x * input.across.x;
  let tail = input.across.y * input.across.y * smoothstep(0.0, 0.08, 1.0 - input.across.y);
  return vec4f(outputFromLinear(input.color * core * core * tail), 0.0);
}
`,
};

/** 시뮬레이션의 파티클을 그리는 메시. 장면에 더하고, 개수가 바뀌면 `instanceCount`를 맞춘다 */
export function streakMesh(particles: FieldParticles, name = 'particle streaks'): Mesh {
  const quad = new Geometry('streak quad').setAttribute('position', new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), 3);
  const mesh = new Mesh(quad, new Material(STREAK_MATERIAL.name, {}, name).setBuffer('particles', particles.particles), name);
  mesh.frustumCulled = false;
  mesh.instanceCount = particles.count;
  return mesh;
}
