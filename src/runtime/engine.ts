/**
 * 그리는 길 (WebGPU 포팅 계획 docs/plans/webgpuPort.md 결정 N6). 콘텐츠 단위로 고르고 한 프레임에 섞지 않는다.
 * - `three`: 옛 길. three.js `WebGPURenderer`(WebGPU가 없으면 WebGL2 대체). 단계 8에서 지운다.
 * - `gpu`: 순수 WebGPU 길 (`lib/gpu`). 단계 8a(2026-12-22)부터 메인 페이지를 뺀 콘텐츠의 기본 길이다.
 * DOM과 three.js를 쓰지 않는다 (테스트에서 그대로 돈다).
 */
export type Engine = 'three' | 'gpu';

export const ENGINES: readonly Engine[] = ['three', 'gpu'];

/** 주소에서 길을 고르는 이름 (`?engine=gpu`) */
export const ENGINE_PARAM = 'engine';

/**
 * 이번에 쓸 길. 주소(`?engine=`)가 콘텐츠가 그릴 수 있는 길(`engines`, 첫 값이 기본)을 가리키면 그것, 아니면 기본 길이다.
 * `gpu`를 골랐어도 이 브라우저에 WebGPU가 없으면 `three`로 간다 (결정 N2 (c): 공존 기간에는 three 길이 WebGL2 대체를 맡는다).
 */
export function chooseEngine(search: string, engines: readonly Engine[] = ['three'], webgpu: boolean): Engine {
  const asked = new URLSearchParams(search).get(ENGINE_PARAM);
  const supported = engines.length > 0 ? engines : (['three'] as const);
  const picked = supported.find((engine) => engine === asked) ?? supported[0];
  return picked === 'gpu' && !webgpu && supported.includes('three') ? 'three' : picked;
}
