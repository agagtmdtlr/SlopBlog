/**
 * 공용 소품 (docs/lib/props.md, 2026-12-21 사용자 결정: 행성 소품을 어느 씬에서나 쓰게 옮긴다).
 * 작은 집·등대·뾰족한 나무·둥근 나무·바위를 그림 파일 없이 three.js 기본 도형으로 짓는 낮은 폴리곤 모양이다.
 * 여기는 종류·색·모양 값만 두고(three.js 없음), 모양은 `graphics/propShapes.ts`가 짓는다.
 * 모양은 "칸" 단위로 짓고 밑동이 원점(y가 위, -z가 앞)이다. 작은 집이 약 3칸 높이다. 쓰는 곳이 칸의 월드 크기를 정한다.
 */

/** 소품 종류 */
export const PROP_KINDS = ['house', 'lighthouse', 'pine', 'roundTree', 'rock'] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export const isPropKind = (kind: unknown): kind is PropKind => typeof kind === 'string' && (PROP_KINDS as readonly string[]).includes(kind);

/** 파스텔 색 (sRGB 16진). 행성 소품·저절로 자라는 숲·씬 소품이 함께 쓴다 */
export const PROP_COLORS = {
  wall: 0xf3e6cf,
  roofs: [0xd9785f, 0x7f9ccf, 0x8fb27a],
  door: 0x7a5a46,
  trunk: 0x9a6f52,
  pine: 0x5f9a6e,
  leaf: 0x8cc27a,
  rock: 0xa8a3a0,
  towerWhite: 0xf6f1ea,
  towerRed: 0xd96a5c,
  lamp: 0xffe9a8,
} as const;

/**
 * 종류마다 이름, 바꿀 수 있는 한 색(`accent`: 집 지붕, 등대 띠·지붕, 나무 잎, 바위 몸)의 처음 색, 대략의 높이(칸).
 * 나머지 부분(벽·문·줄기·등불)의 색은 정해져 있다
 */
export const PROP_INFO: Readonly<Record<PropKind, { label: string; accent: number; accentLabel: string; height: number }>> = {
  house: { label: '작은 집', accent: PROP_COLORS.roofs[0], accentLabel: '지붕 색', height: 3.1 },
  lighthouse: { label: '등대', accent: PROP_COLORS.towerRed, accentLabel: '띠·지붕 색', height: 5.3 },
  pine: { label: '뾰족한 나무', accent: PROP_COLORS.pine, accentLabel: '잎 색', height: 3.2 },
  roundTree: { label: '둥근 나무', accent: PROP_COLORS.leaf, accentLabel: '잎 색', height: 2.9 },
  rock: { label: '바위', accent: PROP_COLORS.rock, accentLabel: '색', height: 1.0 },
};

/** sRGB 16진 → sRGB 0~1 */
export const hexRgb = (hex: number): [number, number, number] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

/** id에서 고른 정수 (같은 id면 같은 지붕 색) */
export const pickIndex = (id: string, count: number): number => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % count;

/** 바위 모양을 정하는 씨앗의 범위 */
export const ROCK_SEED_MAX = 999;

/** 바꿀 수 있는 색 부분의 거칠기 (바위만 더 거칠다) */
export const ACCENT_ROUGHNESS: Readonly<Record<PropKind, number>> = { house: 0.8, lighthouse: 0.8, pine: 0.8, roundTree: 0.8, rock: 0.9 };
