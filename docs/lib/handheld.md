# 게임기 모델 (`lib/handheld/`)

<!-- 색인: 게임기 모델 | `lib/handheld/`, 치수·버튼 구멍·부품, 재질 약속 `HandheldSceneSkin` -->

세로형 휴대용 게임기의 치수와 모델이다. 메인 페이지 책상 위 게임기와 [content/overgrown.md](../content/overgrown.md)가 함께 쓴다. 재질은 쓰는 쪽이 준다. three 길 파츠 `graphics/`는 WebGPU 포팅 단계 8d에 지웠다.

| 바꿀 것 | 자리 |
|---|---|
| 치수 (그림 좌표: 왼쪽 위 원점, 너비 100) | `layout.ts` |
| 버튼 구멍의 윤곽 | `sockets.ts` |
| 부품 모양, 조립, 버튼 누름, 고르기 | `model.ts` |
| 마감·색 값 | `skin.ts` |

## 쓰는 법

`model.ts`의 `createHandheldScene(skin, { titleAspect, depth? })`로 짓는다: `lib/geometry` 도형과 `lib/scene` 노드다. `root`는 너비 1, 앞이 +z, 위가 +y다.

- **`skin` (`HandheldSceneSkin`):** `plastic(options)`은 `lib/scene` 재질을, `picture('lcd' | 'title', transparent)`는 그림 재질을 돌려준다. 그림 텍스처는 쓰는 쪽이 꽂는다. 제목 판 너비는 그림의 가로/세로(`titleAspect`)로 정한다.
- **`depth`:** 몸체 두께. 앞면은 그대로 두고 뒤로만 늘어난다.
- **`hold(control, held)`·`update(dt)`:** 버튼을 누르고 움직인다 (누른 버튼은 노드 자리, 십자 기울기는 노드 회전).
- **`controlAt(mesh, point)`:** 광선이 맞은 메시와 월드 자리로 버튼을 찾는다 (십자 버튼은 자리로 방향을 고른다).

`handheld.test.ts`가 메시마다 꼭짓점·색인·월드 행렬·색·그림자 표시를 본다.

메인 페이지의 재질, 액정의 ▶ 버튼(`'play'`), 책상 위 자세(`POSE`)는 `content/home/handheld/`에 있다 ([content/home/desk.md](../content/home/desk.md) "게임기"). 게임기 모델을 짓는 곳은 `content/home/handheld/graphics/gpu/homeModels.ts`다.
