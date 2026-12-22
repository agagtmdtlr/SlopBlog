import { UniformLayout } from '../gpu';
import { SAMPLE_FIELD_WGSL } from '../vectorField';

/** 작업 묶음 하나의 파티클 수 */
export const WORKGROUP_SIZE = 64;

/** 한 걸음의 값 (그룹 0 자리 0) */
export const STEP_LAYOUT = new UniformLayout('Step', [
  { name: 'fieldMin', type: 'vec3f' },
  { name: 'dt', type: 'f32' },
  { name: 'fieldMax', type: 'vec3f' },
  { name: 'count', type: 'f32' },
  { name: 'fieldSize', type: 'vec3f' },
  { name: 'speed', type: 'f32' },
  { name: 'life', type: 'vec2f' },
  { name: 'spawn', type: 'f32' },
  { name: 'response', type: 'f32' },
]);

/** 파티클 한 걸음 (docs/lib/particles.md). CPU판 `stepParticles`와 같은 식이다. 한쪽을 고치면 다른 쪽도 고친다 */
export const PARTICLE_STEP_WGSL = /* wgsl */ `${STEP_LAYOUT.wgsl}

struct Particle {
  position: vec3f,
  age: f32,
  velocity: vec3f,
  life: f32,
}

@group(0) @binding(0) var<uniform> stepData: Step;
@group(0) @binding(1) var<storage, read> fieldData: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> particles: array<Particle>;

${SAMPLE_FIELD_WGSL}

fn fieldAt(p: vec3f) -> vec3f {
  return sampleField(p, stepData.fieldMin, stepData.fieldMax, stepData.fieldSize);
}

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

var<private> seed: u32;

fn random() -> f32 {
  seed = pcg(seed);
  return f32(seed) / 4294967296.0;
}

fn spawned(index: u32, old: Particle) -> Particle {
  seed = pcg(index) ^ bitcast<u32>(old.position.x) ^ pcg(bitcast<u32>(old.position.z));
  let up = random() * 2.0 - 1.0;
  let turn = random() * 6.283185307;
  let r = pow(random(), 1.0 / 3.0) * stepData.spawn;
  let flat_ = sqrt(max(0.0, 1.0 - up * up));
  let unit = vec3f(cos(turn) * flat_, up, sin(turn) * flat_);
  var out: Particle;
  out.life = mix(stepData.life.x, stepData.life.y, random());
  out.position = (stepData.fieldMin + stepData.fieldMax) * 0.5 + (stepData.fieldMax - stepData.fieldMin) * 0.5 * unit * r;
  out.age = select(0.0, random() * out.life, old.life <= 0.0);
  out.velocity = fieldAt(out.position) * stepData.speed;
  return out;
}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(stepData.count)) {
    return;
  }
  var p = particles[id.x];
  let dt = stepData.dt;
  let age = p.age + dt;
  let outside = any(p.position < stepData.fieldMin) || any(p.position > stepData.fieldMax);
  if (p.life <= 0.0 || age >= p.life || outside) {
    particles[id.x] = spawned(id.x, p);
    return;
  }
  // 반 걸음 앞의 필드를 읽는다 (중점법)
  let wish = fieldAt(p.position + p.velocity * dt * 0.5) * stepData.speed;
  p.velocity = wish + (p.velocity - wish) * exp(-dt / max(stepData.response, 1e-4));
  p.position += p.velocity * dt;
  p.age = age;
  particles[id.x] = p;
}
`;
