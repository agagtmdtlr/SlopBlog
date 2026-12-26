# 제목 카드 (lib/titleCard)

<!-- 색인: 제목 카드 | `lib/titleCard/`, 스크린 패스 `titleCard`, 장면 위 큰 제목·손글씨 부제, 글꼴 리소스 -->

장면 위에 로파이 영상 표지처럼 큰 제목과 손글씨 부제를 얹는 그림(`src/lib/titleCard/`)과 그것을 합성하는 스크린 패스 모듈 `titleCard`를 다룬다.

- **기준:** main `9dd23af` (2026-12-14)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"(스크린 패스 모듈), "리소스"(글꼴 파일)

## 한눈에

```
loadTitleCardFonts([{ family, url }])  ─ FontFace로 글꼴을 문서에 더함 (실패해도 대체 글꼴로, 같은 글꼴은 한 번만)
drawTitleCard(canvas, { title, subtitle, titleFont, subtitleFont })  ─ 2048 × 720 투명 캔버스
   └ CanvasTexture(sRGB) ─▶ createTitleCard(values, { texture }) ─ linear 스크린 패스가 장면 위에 덮음
```

- 2026-12-13 사용자 요청 (로파이 영상 표지 참고 그림). 결정: 캔버스로 그려 스크린 패스로 합성(뒤의 렌즈 왜곡·필름 룩이 글자에도 걸림), 둥글고 굵은 글꼴 파일, 부제만(낙서 없음).
- **그림 (`drawTitleCard.ts`):** 제목을 (`titleUppercase`면 대문자로) 캔버스 너비의 `fill`만큼 꽉 차게 재어(글자 사이 `tracking`) 옅은 그림자만 건 평평한 글자로 쓴다. 2026-12-13에 레트로 블록 글자(테두리·빨간 입체 그림자·아치)였다가 2026-12-14 사용자 요청으로 처음 모양(겨자색 `#f4d25a`)으로 되돌렸다. 제목 기준선은 처음 자리 그대로(제목 덩이와 그 아래 몫 `belowRoom`을 세로 가운데에 놓은 자리, 부제가 없어도 같다)라 태엽 로봇이 끝 글자를 가리는 자리가 바뀌지 않는다. 부제(선택)는 `subtitleX` 자리에 `subtitleTilt`만큼 기울여, 글자 윗끝이 제목 기준선에서 `subtitleGap`만큼 아래에 오게 붙인다. 가로 가운데는 글자 폭이 아니라 잉크 끝(첫 글자 왼쪽 끝 ~ 끝 글자 오른쪽 끝)으로 맞춘다 (2026-12-14 사용자 요청: 제목이 왼쪽으로 치우쳐 보임). 색과 값은 `TITLE_CARD_LOOK`.
- **모듈 (`lib/shading/post/passes/titleCard/`):** linear, 성질 없음, 콘텐츠가 그림 텍스처를 먹인다(`standalone: false`). 튜닝: `opacity`, `width`(화면 너비 몫), `top`(위 여백), `offsetX`, `sceneLight`(뒤 장면 밝기를 따르는 몫). 자리는 `titleCardRect`(그림 비율 유지)이고 테스트가 본다. 그림이 아직 비었으면(글꼴을 부르는 중) 아무것도 덮지 않는다.
- **가림 그림 (`TitleCardSource.mask`, 선택):** 콘텐츠가 화면과 같은 자리의 가림 그림(r 1이 가림)을 주면 그 자리의 글자를 지워, 장면 속 물건이 글자를 앞에서 가린 것처럼 보인다. 패스는 매 프레임 `mask()`를 읽기만 하고, 그림은 콘텐츠가 메인 패스 직후 그린다. 화면을 휘는 모듈보다 앞에 있어야 자리가 맞는다 (2026-12-13, 메인 페이지 모니터 위 태엽 로봇).

## 쓰는 곳

| 콘텐츠 | 제목 · 부제 | 글꼴 리소스 | 자리 |
|---|---|---|---|
| 메인 페이지 | 블로그 제목(`contents.json` `title`) · 없음 (2026-12-14 사용자 요청으로 뺐다. 손글씨 글꼴은 말풍선 힌트가 쓴다) | `fonts/fraunces-soft-black`, `fonts/caveat-semibold` | 글·글꼴 `content/home/titleCardStyle.ts`, 장면 `handheld/graphics/titleCardImage.ts`, 로딩 화면 `bootCover.ts`(같은 그림을 DOM 캔버스로, 같은 자리에), 가림 그림 `handheld/graphics/titleMask.ts`(모니터 위 태엽 로봇) ([content/home/room.md](../content/home/room.md)) |

## 글꼴

- 글꼴은 리소스(`woff2`, 종류 `font`)로 R2에 둔다 ([tools/assets.md](../tools/assets.md)). 라이선스 표시는 `content/home/credits.ts`.
- 메인 페이지 글꼴은 Google Fonts 저장소의 글꼴을 fontTools로 영문(U+0020~007E)만 남겼다: 제목 Fraunces(OFL 1.1, 가변 축 `wght=900, SOFT=100, opsz=144, WONK=0`으로 굳힘), 부제 Caveat(OFL 1.1, `wght=600`으로 굳힘). 한글이나 다른 글자를 쓰려면 다시 만든다. 제목은 2026-12-13에 잠깐 Ultra 대문자(`fonts/ultra-regular`, 목록에 남아 있음)였다가 2026-12-14 사용자 요청으로 처음 도입한 Fraunces 대소문자로 되돌렸다. 대문자는 `titleUppercase`로 켠다.
- 캔버스는 CSS `font-variation-settings`를 못 쓰므로 가변 축은 파일에서 굳힌다.

## 함정·한계

- 글자는 그림이라 스크린 리더가 읽지 않는다. 같은 제목은 페이지의 숨은 제목(`heading`)이 읽힌다.
- 제목 너비는 화면 너비 몫이라 아주 넓은 화면에서는 글자가 커진다. 메인 페이지는 늘 4:3 틀이라 괜찮다.
