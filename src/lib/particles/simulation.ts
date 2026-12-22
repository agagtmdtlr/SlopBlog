import type { Vec3 } from '../math/math';
import type { VectorField } from '../vectorField';

/** 파티클 하나의 수 개수: 자리 xyz·나이, 속도 xyz·수명 (`vec4f` 둘) */
export const PARTICLE_STRIDE = 8;

/** 한 걸음에 넘기는 가장 긴 시간 (초). 탭을 떠났다 오거나 프레임이 크게 밀려도 필드를 건너뛰지 않는다 */
export const MAX_STEP_SECONDS = 1 / 20;

/** 파티클 움직임 값 */
export interface ParticleMotion {
  /** 필드 벡터 길이 1일 때의 빠르기 (월드/초) */
  readonly speed: number;
  /** 필드의 속도를 따라잡는 데 걸리는 시간 (초). 0에 가까우면 흐름을 그대로 타고, 크면 관성으로 바깥으로 밀린다 */
  readonly response: number;
  /** 수명의 범위 (초). 다하면 새 자리에서 다시 난다 */
  readonly life: readonly [number, number];
  /** 태어나는 곳: 필드 상자에 꼭 맞는 타원체의 몇 배 안 (0~1) */
  readonly spawn: number;
}

/**
 * 파티클 시뮬레이션의 CPU판 (docs/lib/particles.md). GPU판 `particles.wgsl.ts`와 같은 식이라 GPU 없이 움직임을 시험하고,
 * `tools/gpu/particles.gpucheck.ts`가 두 판을 견준다. 씬은 GPU판을 쓴다. 상태 배열은 0으로 시작하고, 첫 걸음에 모두 태어난다.
 */
export function stepParticles(state: Float32Array, field: VectorField, motion: ParticleMotion, dt: number): void {
  const keep = Math.exp(-dt / Math.max(motion.response, 1e-4));
  for (let i = 0; i * PARTICLE_STRIDE < state.length; i++) {
    const o = i * PARTICLE_STRIDE;
    const position: Vec3 = [state[o], state[o + 1], state[o + 2]];
    const life = state[o + 7];
    const age = state[o + 3] + dt;
    const outside = position.some((v, k) => v < field.min[k] || v > field.max[k]);
    if (life <= 0 || age >= life || outside) {
      spawn(state, i, field, motion, life <= 0);
      continue;
    }
    // 반 걸음 앞의 필드를 읽어(중점법) 굽은 흐름에서 바깥으로 새지 않게 한다
    const velocity: Vec3 = [state[o + 4], state[o + 5], state[o + 6]];
    const target = field.sample([0, 1, 2].map((k) => position[k] + velocity[k] * dt * 0.5) as unknown as Vec3);
    for (let k = 0; k < 3; k++) {
      const wish = target[k] * motion.speed;
      const v = wish + (velocity[k] - wish) * keep;
      state[o + k] = position[k] + v * dt;
      state[o + 4 + k] = v;
    }
    state[o + 3] = age;
  }
}

const bits = new DataView(new ArrayBuffer(4));
const floatBits = (v: number): number => {
  bits.setFloat32(0, v);
  return bits.getUint32(0);
};

/** PCG 해시: 32비트 수 → 고르게 흩어진 32비트 수 */
function pcg(v: number): number {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}

/** 새 자리에서 다시 난다. 번호와 죽은 자리로 난수를 만들어 되풀이마다 다른 곳에 난다. `first`면 나이를 흩어 한꺼번에 죽지 않게 한다 */
function spawn(state: Float32Array, index: number, field: VectorField, motion: ParticleMotion, first: boolean): void {
  const o = index * PARTICLE_STRIDE;
  let seed = (pcg(index) ^ floatBits(state[o]) ^ pcg(floatBits(state[o + 2]))) >>> 0;
  const random = () => (seed = pcg(seed)) / 4294967296;
  const up = random() * 2 - 1;
  const turn = random() * Math.PI * 2;
  const r = Math.cbrt(random()) * motion.spawn;
  const flat = Math.sqrt(Math.max(0, 1 - up * up));
  const unit = [Math.cos(turn) * flat, up, Math.sin(turn) * flat];
  const life = motion.life[0] + (motion.life[1] - motion.life[0]) * random();
  const position = unit.map((u, k) => (field.min[k] + field.max[k]) / 2 + ((field.max[k] - field.min[k]) / 2) * u * r) as unknown as Vec3;
  const v = field.sample(position);
  state.set([...position, first ? random() * life : 0, v[0] * motion.speed, v[1] * motion.speed, v[2] * motion.speed, life], o);
}
