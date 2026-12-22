/**
 * 공용 PBR의 three.js 없는 상수 (gpu 길 재질 타입은 `lib/shading/wgsl/materials.ts`, 셰이더는 `wgsl/pbrMaterial.wgsl`).
 * 옵션 이름·기본값은 `PBR_DEFAULTS`(`pbrDefaults.ts`)이고, 빛·그림자·톤 매핑은 render 층 프레임 uniform이 맡는다 (`lib/render/frameUniforms.ts`).
 */
export { PBR_DEFAULTS } from './pbrDefaults';

/** 프레임 uniform `tone.x`(톤 매핑 종류)에 넣는 번호. 없음(2)은 톤 매핑 전 밝기(HDR, 선형)를 그대로 내고 스크린 패스 `hdrCamera`가 노출·톤을 맡는다 */
export const TONE_MAPPINGS = { aces: 0, agx: 1, none: 2 } as const;

/** 둘레 빛 가림이 받는 가장 많은 방향 수 (셰이더의 행렬 배열 길이, render 층 `SKY_OCCLUSION_VIEWS`와 같다) */
export const PBR_OCCLUSION_VIEWS = 16;

/** 화면 빛(판 광원)의 가장 많은 수 (셰이더의 배열 길이, `lib/scene`의 `MAX_PANEL_LIGHTS`와 같다). 메인 페이지는 모니터 둘과 천장 등 하나를 넣는다 */
export const PBR_SCREEN_LIGHTS = 3;

/** 그림자를 쓰는 화면 빛의 가장 많은 수 (앞쪽 화면 빛부터). 메인 페이지는 모니터 둘 (2026-12-17) */
export const PBR_SCREEN_SHADOWS = 2;
