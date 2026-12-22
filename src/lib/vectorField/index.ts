/** 3D 벡터 필드: 격자 자료구조와 필드 모양 (docs/lib/vectorField.md). GPU와 DOM에 의존하지 않는다 */
export { VectorField, FIELD_STRIDE, SAMPLE_FIELD_WGSL, type FieldFunction, type VectorFieldDesc } from './vectorField';
export { curlNoise, sumFields, thomasAttractor, tornado, vortexRing, type TornadoShape } from './shapes';
