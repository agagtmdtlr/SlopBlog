/**
 * 공용 셰이더 엔진의 WGSL판 (gpu 길, docs/lib/shading/wgsl.md, 계획 docs/plans/webgpuPort.md 단계 4). three.js를 가져오지 않는다.
 * 조각(`*.wgsl`)과 공용 재질 타입을 render 층에 등록한다: `installShading(renderContext)`.
 */
export { installShading, SHARED_CHUNKS } from './install';
export { OUTLINE_MATERIAL, PBR_MATERIAL, SHARED_MATERIALS, TOON_MATERIAL, pbrCoatMaterial, type PbrCoatOptions } from './materials';
