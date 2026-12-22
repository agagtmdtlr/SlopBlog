# 오림 글자 (lib/ransomText)

<!-- 색인: 오림 글자 | `lib/ransomText/`, 종이를 오려 붙인 제목 글자 -->

종이를 찢어 오린 글자를 이어 붙인 꼴의 제목을 캔버스로 그리는 `src/lib/ransomText/`의 구조와 쓰는 법을 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "구조"

## 한눈에

- 그림 파일도 글꼴 파일도 없이 캔버스로 그린다. 같은 글과 같은 `seed`는 늘 같은 모양이다 (기본 `seed`는 글 자체).
- **쓰는 곳:** 메인 페이지(`content/home/handheldPage.ts`)가 페이지 제목을 `createRansomCanvas(제목, { letterSize: 72 })`로 그리고, 그 캔버스를 게임기 제목 판의 텍스처로 쓴다 (`lib/handheld/model.ts`의 제목 판, [content/home.md](../content/home.md)).

## 파일

| 자리 | 하는 일 |
|---|---|
| `ransomLayout.ts` | 조각 배치 `layoutRansomText`, 글자 거르기 `normalizeRansomText`, `RANSOM_CHARSET`, `RANSOM_FONTS`, `RANSOM_PAPERS`, 찢긴 테두리 `tornOutline`. DOM·캔버스 없음 |
| `drawRansomText.ts` | 캔버스 그리기 `drawRansomLayout`, `measureText` 재기 `canvasMeasure`, DOM 캔버스 만들기 `createRansomCanvas` |
| `index.ts` | 밖에서 쓰는 것 모음 |
| `ransomText.test.ts` | 글자 거르기, 조각 수, 같은 seed 같은 모양, 회전한 조각이 그림 안, 줄 쌓기, 색 면과 잉크 자리, 빈 배치 |

## 쓰는 법

DOM 캔버스 (CSS 크기는 자유, `aspect-ratio`가 걸려 있다. `role="img"`, `aria-label`에 글, class `ransom-text`):

```ts
import { createRansomCanvas } from '../lib/ransomText';
const title = createRansomCanvas('Game Blog', { letterSize: 72 });
```

다른 캔버스에 그리기 (텍스처 캔버스 등):

```ts
import { canvasMeasure, drawRansomLayout, layoutRansomText } from '../../lib/ransomText';
const layout = layoutRansomText('Hello', canvasMeasure(ctx), { letterSize: 48, seed: 3 });
ctx.save();
ctx.scale(w / layout.width, h / layout.height); // 원하는 칸 크기에 맞춤
drawRansomLayout(ctx, layout);
ctx.restore();
```

선택 값(`RansomOptions`): `letterSize`(64), `seed`, `mixCase`(대소문자 섞기, 꺼짐), `tilt`(0.13 라디안), `lineHeight`(1.35배). `createRansomCanvas`는 `pixelRatio`(기본 `devicePixelRatio`, 최대 2)도 받는다.

## 조각 하나

| 항목 | 정하는 법 |
|---|---|
| 글꼴 크기 | `letterSize` × 0.82~1.14 |
| 조각 크기 | 잉크 상자 + 안쪽 여백(가로 글꼴 크기의 0.1~0.26배, 세로 0.08~0.22배). 최소 너비 0.62~0.8배, 최소 높이 0.82~1.02배라 소문자·문장 부호도 엄지손톱만 한 조각이 된다 |
| 종이·잉크 색 | `RANSOM_PAPERS`의 14가지 종이와 종이마다 어울리는 잉크 |
| 기울기, 높낮이 | ±`tilt`, 글자 크기의 ±8% |
| 간격 | 글자 크기의 -5%~+1% (살짝 겹치거나 붙음), 공백은 0.24~0.34배 |
| 찢긴 가장자리 `torn` | 직사각형 둘레를 짧은 간격으로 흔든 다각형. 흰 속살 색(#fbfaf6)과 옅은 그림자 |
| 색 면 `face` | 변마다 다르게 안쪽으로 들인 또 하나의 찢긴 다각형. 둘 사이로 흰 가장자리가 고르지 않게 보인다 |
| 종이 결 | 옅은 얼룩 점. 크림·신문지·흰 종이는 60% 확률로 신문 글줄 같은 가는 줄(`newsprint`) |

글자는 잉크 상자(`actualBoundingBox`)가 조각 가운데에 오게 놓는다. 여러 줄(`\n`)은 줄마다 가운데 정렬해 아래로 쌓는다. 결과 크기는 회전한 조각까지 감싼다.

## 함정·한계

- 운영체제마다 시스템 글꼴이 달라 모양이 조금 다르게 보일 수 있다. 없는 글꼴은 같은 계열(serif, sans-serif, monospace)의 기본 글꼴로 바뀐다.
- 지원하지 않는 글자는 빼고 그린다. 지원하는 글자가 없으면 빈 배치(크기 0)다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| — | 영어만 지원한다: `A-Z a-z 0-9`, 공백, `. , ! ? & ' - :`, 줄바꿈 (리소스와 최적화 때문, 2026-11-24 사용자 결정) |
| — | 글꼴 파일을 내려받지 않고 시스템 글꼴 열 묶음(`RANSOM_FONTS`: Arial Black, Georgia, Georgia 기울임, Times, Impact, Courier, Trebuchet, Palatino 기울임, Rockwell, Verdana)을 쓴다 (2026-11-24) |
| — | 그림 파일 없이 캔버스로 그린다 (2026-11-24) |
