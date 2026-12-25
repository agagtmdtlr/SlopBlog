# 말풍선 안내

메인 페이지 장면에서 누를 수 있는 소품에 포인터를 올리면 그 쓰는 법을 말풍선으로 띄우는 것을 다룬다. 입력 전체는 [home.md](../home.md) "게임기와 책상 보기"에 있다.

- **기준:** main `c113a1c` (2026-12-13)
- **규칙:** [rules.md](../../rules.md)의 "컨셉"(첫 화면)

경로는 `src/content/home/handheld/` 기준이다. 코드는 `hoverHint.ts`(글·자리·말풍선 DOM, three.js 없음)와 `graphics/gpu/homeInput.ts`·`homeTouch.ts`(고르기·연결), 모양은 `src/style.css`의 `.home-hint*`.

## 하는 일

- **대상:** `graphics/gpu/homeTouch.ts`의 누르기 광선이 고르는 것과 같다. 게임기 버튼·화면, 두 모니터 화면·버튼, 스피커·라디오, 키보드 키, 마우스(버튼과 잡아 끄는 몸체), 태엽 로봇, 바닥 선풍기, 의자, 미닫이 창(끌어 여닫기, [outside.md](outside.md) "창 여닫기").
- **글 (`hintFor`, 2026-12-13):** 사이트 제목처럼 영어 소문자. 큰 줄은 누르면 일어나는 일, 작은 줄은 같은 일을 하는 다른 방법이다.

| 대상 | 큰 줄 | 작은 줄 |
|---|---|---|
| 게임기 화면 | click to open | drag sideways to browse |
| 주인공 모니터 화면 | drag sideways to browse | click play to open |
| 옆 모니터 화면 | click for the next one | drag sideways to browse |
| 주인공 모니터 플레이 버튼 | click to play | |
| ←·↑·B / →·↓ | previous / next | 화살표 키나 휠 |
| A·START / SELECT | open it / back to the first | enter / home |
| 스피커·라디오 | click to play some lofi (켜져 있으면 click to stop the music) | |
| 키보드 키 / 마우스 버튼 | click to press a key / click the mouse button | 마우스 버튼은 hold and drag to grab the mug |
| 마우스 몸체 | drag to move the pointer | |
| 침대 옆 TV | click to open the github repo | |
| 바닥 선풍기 | click to turn the fan off (꺼져 있으면 click to turn the fan on) | |
| 의자 | drag to spin the chair (끄는 동안 숨김, 커서는 손 모양) | |
| 창 | drag to close the window (반 넘게 닫혀 있으면 drag to open the window) | |

  버튼 글은 `handheldPage.ts`의 `ACTIONS`를 따른다. 버튼이 하는 일을 바꾸면 `BUTTON_HINTS`도 고친다. 키보드는 눌리는 모양만 있어 일반 글이다. 마우스는 끌면 왼쪽 모니터 속 포인터가 움직이고 버튼을 누른 채 끌면 머그를 집어 그 말을 적는다 ([crtMonitor.md](crtMonitor.md) "포인터와 머그").
- **모양:** 크림색 종이에 자두색 테두리·글, 제목 카드 부제와 같은 손글씨(`GameBlog Hand`, Caveat. 아직 안 받았으면 대체 손글씨 글꼴). 꼬리가 포인터를 가리킨다.
- **자리 (`placeHint`):** 포인터 오른쪽 위. 위가 모자라면 아래로, 오른쪽이 모자라면 왼쪽으로 뒤집고, 그래도 넘으면 4:3 틀 안으로 민다.

## 때

- **잠깐만 (`createHintTiming`, 2026-12-13 사용자 요청: 계속 띄우지 말고 올렸을 때 잠깐 보였다 사라지게):** 같은 것 위에 0.22초 머물면 나타나고, 1.8초(`SHOW_FOR_MS`) 뒤 천천히 흐려지며 사라진다. 나타나고 사라질 때 크기·자리는 움직이지 않고 투명도만 바뀐다 (2026-12-14 사용자 요청). 사라진 뒤에는 포인터가 그것을 떠났다 다시 올 때까지 띄우지 않는다. 보이는 동안 다른 대상으로 옮기면 글을 바꾸고 1.8초를 다시 재며, 포인터를 따라간다. 훑고 지나가거나(0.22초 안) 대상 밖으로 0.14초 넘게 나가면 띄우지 않거나 숨긴다. 화면을 누르면(밀 수도 있어) 숨기고 버튼은 그대로 둔다. 때 계산은 DOM 없이 테스트한다.
- **터치·펜:** 올려 둘 수 없으니 누른 곳의 안내를 바로 1.8초 보인다. 누르기는 그대로 동작한다.
- **숨김:** 콘텐츠 틀이 덮거나 로딩 중이면(`setPaused(true)`) 숨긴다. 편집기 자유 카메라 중에는 띄우지 않는다.
- **비용:** 레이캐스트는 포인터가 움직인 프레임에 한 번만(`requestAnimationFrame`으로 모음) 한다. 커서 모양도 같은 결과로 바꾼다. 말풍선은 글이 바뀔 때만 크기를 재고 움직일 때는 `transform`만 바꾼다.
- 말풍선은 누르기를 막지 않고(`pointer-events: none`) 스크린 리더에는 숨긴다 (같은 일은 `.handheld-a11y`가 알린다). 움직임 줄이기면 나타나고 사라지는 전환이 없다.

## 한계

- 실제 브라우저에서 아직 안 봤다 (2026-12-13, 클라우드 세션).
