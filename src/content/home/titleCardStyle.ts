import { assetUrl } from '../../lib/assets/assetUrl';

/**
 * 메인 페이지 제목 카드의 글과 글꼴 (2026-12-13 사용자 요청: 로파이 영상 표지처럼 씬 위에 블로그 제목과 분위기 부제).
 * 큰 제목은 블로그 제목(`contents.json`의 `title`)이다. 손글씨 부제(`stay a while`)는 2026-12-14 사용자 요청으로 뺐다.
 * 손글씨 글꼴(`subtitleFont`)은 말풍선 힌트(`hoverHint.ts`)가 쓴다.
 * 큰 제목은 처음처럼 평평한 겨자색 글자다 (2026-12-14 사용자 요청. 12-13에 잠깐 레트로 블록 글자였다). 글꼴은 처음 도입한 Fraunces로 되돌렸다
 * (2026-12-14 사용자 요청: "처음 도입한게 제일 나은 거 같아". 12-13에 잠깐 Ultra 대문자였다).
 * 글꼴은 Fraunces(SOFT 100, Black, opsz 144로 굳힘)와 Caveat(SemiBold)를 영문만 남긴 woff2 리소스다 (OFL 1.1, `credits.ts`).
 * 장면 위 제목(`handheld/graphics/gpu/homePost.ts`)과 로딩 화면(`bootCover.ts`)이 같은 값을 쓴다. three.js를 가져오지 않는다.
 */
export const HOME_TITLE_CARD = {
  /** 제목을 대문자로 그린다 (블로그 제목 글은 `contents.json` 그대로). Fraunces는 처음처럼 대소문자 그대로 쓴다 */
  titleUppercase: false,
  titleFont: 'GameBlog Title',
  subtitleFont: 'GameBlog Hand',
} as const;

/** 제목 카드 글꼴 리소스 (`loadTitleCardFonts`에 넘긴다) */
export const homeTitleFonts = (): { family: string; url: string }[] => [
  { family: HOME_TITLE_CARD.titleFont, url: assetUrl('fonts/fraunces-soft-black') },
  { family: HOME_TITLE_CARD.subtitleFont, url: assetUrl('fonts/caveat-semibold') },
];
