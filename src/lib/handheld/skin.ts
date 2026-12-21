/** 게임기 재질 약속의 three 없는 값 (마감·색). three 길 `graphics/skin.ts`와 gpu 길 `model.ts`가 함께 쓴다 */

/**
 * 플라스틱 마감 (공용 PBR의 표면 무늬):
 * - `rough`: 케이스처럼 고운 오돌토돌한 결이 있는 무광 플라스틱 (`SURFACE_KINDS.plastic`)
 * - `glossy`: 버튼처럼 매끈하게 빛나는 사출 플라스틱 (`SURFACE_KINDS.glossyPlastic`)
 * - `lens`: 화면을 덮는 반투명한 아크릴 (`SURFACE_KINDS.glass`, 정면에서 비치고 비스듬히 볼수록 반사)
 * - `flat`: 무늬 없이 `roughness`만 쓰는 작은 장식
 */
export type Finish = 'rough' | 'glossy' | 'lens' | 'flat';

export interface PlasticOptions {
  /** sRGB 색 (예: 0xd4d0c6) */
  readonly color: number;
  readonly finish?: Finish;
  /** `flat` 마감의 거칠기 */
  readonly roughness?: number;
  /** 스스로 내는 빛 sRGB 색과 세기 */
  readonly glow?: { readonly color: number; readonly strength: number };
}

/** 파츠 색 (sRGB). `well`은 버튼 둘레 접시와 구멍 벽, `slot`은 구멍 밑바닥(버튼 아래 고무판) */
export const COLORS = {
  body: 0xd4d0c6,
  well: 0xc2bdb1,
  groove: 0xa9a397,
  bezel: 0x666978,
  lens: 0x1c2228,
  stripeTop: 0xe2552f,
  stripeBottom: 0xf2a65a,
  dpad: 0x2c2d33,
  dimple: 0x1d1e22,
  faceButton: 0xb8355f,
  pill: 0x8e8d95,
  slot: 0x4f4a42,
  led: 0xe8322a,
} as const;
