# 게임기 모델 (`lib/handheld/`)

세로형 휴대용 게임기의 치수와 모델이다. 메인 페이지 책상 위 게임기와 [content/overgrown.md](../content/overgrown.md)가 함께 쓴다. 재질은 쓰는 쪽이 준다.

| 바꿀 것 | 자리 |
|---|---|
| 치수 (그림 좌표: 왼쪽 위 원점, 너비 100) | `layout.ts` |
| 버튼 구멍의 윤곽 | `sockets.ts` (three.js 없음) |
| 부품 모양 | `graphics/parts/`, `graphics/shapes.ts` |
| 조립, 버튼 누름, 고르기 | `graphics/handheldModel.ts` |
| 재질 약속, 부품 색 | `graphics/skin.ts` (마감·색 값은 three 없는 `skin.ts`) |
| gpu 길 모델 (three 없음) | `model.ts` (아래 "두 그리기 길") |

## 쓰는 법

`createHandheldModel(skin, { lcdCanvas, titleCanvas, depth? })`를 부른다. `root`는 너비 1, 앞이 +z, 위가 +y다.

- **`skin` (`HandheldSkin`):** `plastic(options)`은 부품 재질을, `picture(canvas, transparent)`는 액정과 제목 그림의 재질·텍스처를 돌려준다. 만든 재질은 쓰는 쪽이 푼다.
- **`depth`:** 몸체 두께. 앞면은 그대로 두고 뒤로만 늘어난다.
- **`hold(control, held)`·`update(dt)`:** 버튼을 누르고 움직인다. `controlAt(hit)`은 레이가 맞은 버튼을 알려 준다.

메인 페이지의 재질, 액정의 ▶ 버튼(`'play'`), 책상 위 자세(`POSE`)는 `content/home/handheld/`에 있다 ([content/home/desk.md](../content/home/desk.md) "게임기").

## 두 그리기 길

gpu 길(WebGPU 포팅 단계 6, 이끼 낀 게임기부터)은 `model.ts`의 `createHandheldScene(skin, { titleAspect, depth? })`로 짓는다: `lib/geometry` 도형과 `lib/scene` 노드다.

- `skin` (`HandheldSceneSkin`): `plastic(options)`은 `lib/scene` 재질을, `picture('lcd' | 'title', transparent)`는 그림 재질을 돌려준다. 그림 텍스처는 쓰는 쪽이 꽂는다. 제목 판 너비는 그림의 가로/세로(`titleAspect`)로 정한다.
- `controlAt(mesh, point)`: 광선이 맞은 메시와 월드 자리로 버튼을 찾는다 (십자 버튼은 자리로 방향을 고른다). `hold`·`update`는 three 길과 같다 (누른 버튼은 노드 자리, 십자 기울기는 노드 회전).
- three 길 파츠와 같은 도형·자리·차례다. `handheld.test.ts`가 메시마다 꼭짓점·색인·월드 행렬·색·그림자 표시를 견준다. 모양을 고치면 두 곳을 함께 고친다 (단계 8에서 three 길을 지운다).
