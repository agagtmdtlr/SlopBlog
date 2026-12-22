# 편집기와 튜닝: 지형 도구

붓으로 땅 높낮이를 고치는 편집기의 **지형** 도구(`src/editor/sculptView.ts`)과 콘텐츠가 땅을 밝히는 창구(`lib/editable/sculpt.ts`의 `EditSculpt`)를 다룬다. [editor.md](../editor.md)의 나눈 문서다.

- **기준:** main `0760f28` (2026-12-21)
- **규칙:** [rules.md](../../rules.md)의 "구조"
- **높이 계산:** [lib/heightField.md](../../lib/heightField.md). 지금 쓰는 콘텐츠는 작은 행성 ([content/planet.md](../../content/planet.md))

## 쓰는 법

바탕화면 바로가기 `GameBlog 지형 편집`(터미널에서는 `npm run sculpt`)이 작은 행성의 지형 도구를 바로 연다 ([../../dev/environments.md](../../dev/environments.md) "원클릭 실행"). 손으로는 `/?content=planet&edit&mode=sculpt`로 열거나 보기 막대의 **지형**을 누른다. 편집 장면에 `sculpt`가 없는 콘텐츠에서는 단추가 없다.

| 조작 | 하는 일 |
|---|---|
| 왼쪽 끌기 | 붓을 댄다. 누른 채 멈춰 있어도 계속 민다 |
| Shift + 끌기 | 올리기 ↔ 내리기, 울퉁불퉁 → 부드럽게 |
| 오른쪽(가운데) 끌기, 바퀴 | 콘텐츠 카메라 돌려 보기, 다가가기 (`EditSculpt.orbit`·`zoom`) |
| `1`~`5` | 올리기·내리기·평탄화·부드럽게·울퉁불퉁 |
| `[` `]` | 반경 줄이기·늘리기 |
| `Ctrl+Z`, `Ctrl+Shift+Z` | 한 획 되돌리기·다시 하기 (지형 도구인 동안. 셰이더 값 기록과 따로 60획) |

- 오브젝트 창 자리에서 반경(월드 단위)·세기·단단함을 막대로 고친다. 붓 원은 땅 위에 붓 색으로 그린다.
- **무작위 지형:** 씨앗 칸의 수로 땅 전체를 새로 만든다 (**무작위 지형** 단추, 🎲는 씨앗을 새로 뽑아 만든다). 한 번의 `Ctrl+Z`로 되돌아가고, 저장은 붓 획과 같다. 같은 씨앗은 같은 땅이다 ([lib/heightField.md](../../lib/heightField.md) "무작위 지형"). 콘텐츠가 `generate`를 밝혀야 보인다.
- **저장:** 패널의 **저장** 단추(Ctrl+S)를 누르면 콘텐츠가 준 파일(`EditSculpt.file()`, 행성은 `src/content/planet/terrain.json`, 압축한 형식 2)을 `/__tuning/save`로 쓴다 (자동 저장 없음, [decisions.md](decisions.md) D16). 고친 땅은 저장 단추의 수에 하나로 든다. 실패하면 **다시 저장**이 나온다. **main에 반영**은 남은 지형을 먼저 저장한다. 반영·병합은 다른 값 파일과 같다 ([publish.md](publish.md)).

## 콘텐츠가 붙이는 법

편집 장면(`defineEditScene`)에 `sculpt: EditSculpt`를 넣는다. 편집기는 콘텐츠·높이 마당을 모르고 이 창구만 부른다.

| 창구 | 하는 일 |
|---|---|
| `label`, `radius { min, max, initial }` | 패널에 보일 이름, 반경 막대 |
| `hit(ndcX, ndcY)` | 화면 점에서 닿는 표면 점과 법선. 행성은 `rayFromScreen` + `rayHitSurface` |
| `outline(hit, radius)` | 붓 원의 표면 점 (월드) |
| `begin`·`paint(hit, brush, seconds)`·`end()` | 한 획. `end`가 되돌리기 묶음(`SculptEdit`)을 돌려준다 |
| `file()` | 저장할 파일 경로와 JSON 값 (`Promise`: 형식 2는 압축이 비동기다. 부른 순간의 높이를 담는다) |
| `generate?(seed)` | 씨앗으로 땅 전체를 새로 만들고 되돌리기 묶음을 돌려준다. 없으면 씨앗 줄을 숨긴다 |
| `orbit?`·`zoom?` | 겹 캔버스가 받은 오른쪽 끌기·바퀴를 콘텐츠 카메라로 |

- 지형 도구인 동안 겹 캔버스가 누르기를 받아 콘텐츠로 보내지 않는다 (오브젝트 모드와 같다).
- 편집 장면은 개발 서버에서만 올린다 (`import.meta.env.DEV`, 결정 D2).

## 함정·한계

| 증상 | 까닭과 할 일 |
|---|---|
| 지형 단추가 없다 | 편집 장면에 `sculpt`가 없거나 추상화 보기다 |
| 저장이 400 "지형 파일이 없다" | 편집기는 이미 있는 `src/content/<id>/terrain.json`만 고쳐 쓴다. 새 콘텐츠는 빈 파일을 먼저 커밋한다 |
| 최신 받기 뒤에 칠하면 받은 높이가 사라진다 | 편집기가 들고 있는 높이로 파일을 통째로 쓴다. 최신을 받았으면 페이지를 다시 불러온 뒤 칠한다 |
