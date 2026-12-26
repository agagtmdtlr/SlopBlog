/** 벡터 필드를 타고 흐르는 GPU 파티클 (docs/lib/particles.md) */
export { FieldParticles, type FieldParticlesOptions } from './fieldParticles';
export { STREAK_MATERIAL, streakMesh } from './streakMaterial';
export { stepParticles, MAX_STEP_SECONDS, PARTICLE_STRIDE, type ParticleMotion } from './simulation';
export { PARTICLE_STEP_WGSL, STEP_LAYOUT } from './particles.wgsl';
export { paintLifecycle, lifecycleOf, DYING_FRACTION, type LifecycleCounts, type LifecycleState } from './lifecycleView';
