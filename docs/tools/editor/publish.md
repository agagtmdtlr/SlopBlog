# 편집기와 튜닝: main에 반영하기

원래 폴더(main) 서버의 편집기가 고친 값 파일(`tuning.json`·`layout.json`·지형 `terrain.json`·씬 파일 `scene.json`)을 main과 주고받는 길을 다룬다 (`tools/tuning/publish.mjs`, `mergeValues.mjs`). [editor.md](../editor.md)의 나눈 문서다.

- **기준:** 2026-12-17 (값 단위 병합)
- **규칙:** [rules.md](../../rules.md) "병렬 작업", 결정 M22 ([workflow.md](../../dev/workflow.md)), D11 ([editor.md](../editor.md))

## 반영

원래 폴더 서버에서 열면 바닥 줄에 **main에 반영** 단추가 생긴다 (`/__tuning/info`의 `publish`).

- **반영 안 한 값 파일 N개**: 원래 폴더에서 커밋 안 한 값 파일 (`GET /__tuning/pending`). 편집기에서 새로 만든 씬 파일(`src/content/scenes/<id>/scene.json`)은 git이 모르는 새 파일이어도 담는다 ([content/scenes.md](../../content/scenes.md)). 저장할 때마다 다시 읽는다. 이름에 마우스를 올리면 파일이 보인다. 줄 끝만 다른 파일은 세지 않는다 (`refreshSameFiles`).
- **main에 반영** (`POST /__tuning/publish`): 저장 안 한 값이 있으면 먼저 저장한다 (실패하면 멈춘다). main 잠금을 잡고 origin/main을 받아 원래 폴더를 맞춘 뒤, 그 파일만 담은 커밋(`Update <콘텐츠> values from the editor`)을 push한다. 콘텐츠 값이면 `contents.json`의 그 항목 `updated`도 같은 커밋에 고친다 (메인 페이지는 목록에 없어 고치지 않는다). 그사이 main이 또 움직여 push가 밀리면 세 번까지 다시 맞춰 올린다.
- **실패:** 다른 도구가 main 잠금을 잡고 있으면 423(조금 뒤 다시), 같은 값이 갈렸으면 409(아래에서 고르기), JSON이 깨졌으면 400, 폴더를 맞추지 못하면 403. 어느 쪽이든 고친 값은 파일에 그대로 남는다.
- 반영 안 한 값이 남은 채 창을 닫으면 브라우저가 한 번 묻는다. 남은 값 파일은 `task:status`에 "편집기 반영 대기"로 보이고, 세션은 건드리지 않는다.
- 테스트·빌드는 돌리지 않는다 (값 파일만 바뀐다). 배포 워크플로가 전체 테스트를 돌고, 실패하면 사이트는 그대로이고 `task:status`·`task:start`가 알린다. 그래서 테스트는 값 숫자를 박아 두지 않고 꼴·범위만 본다.

## main이 앞서 있을 때

편집기가 떠 있는 동안 다른 곳에서 main이 바뀌어도 값을 잃거나 손으로 병합하지 않게 한다. 값 하나는 튜닝이면 `페이지.키`, 배치면 카메라의 칸이나 오브젝트 id의 칸(`objects.mug.transform`)이고, 벡터·목록은 통째로 한 값이다.

| 상황 | 처리 |
|---|---|
| 서로 다른 값을 고침 | 묻지 않고 둘 다 살린다 |
| 같은 값을 똑같이 고침 | 그대로 지나간다 |
| 같은 값을 다르게 고침 | 패널에서 값마다 **내 값 / main 값**을 고른다. 고르는 사이 main 값이 또 바뀌면 다시 묻는다 |
| main에서 없앤 값 | 고쳤어도 빼고 이름을 알린다 (코드의 스키마에서 빠졌다) |

합치는 때:

- **열 때** (`catchUpView`): 원래 폴더를 최신 main으로 맞추고 반영 안 한 값은 합쳐 남긴다. 같은 값이 갈렸으면 그대로 열고, **최신 받기**에서 고른다.
- **떠 있는 동안:** 화면이 보이면 1분마다 원격을 뒤에서 받아(`pending?fetch`) main이 앞서면 "main이 N커밋 앞서 있음"과 **최신 받기**(`POST /__tuning/sync`)를 보인다. 누르면 저장 → 맞추기 → 다시 불러오기다. 커밋은 하지 않는다.
- **반영할 때:** 맞춘 뒤 올린다. 폴더가 바뀌었으면 화면을 다시 불러와 옛 값을 버린다.
- **저장할 때** (`valuesToSave`): 편집기는 들고 있던 저장된 값(`Tuning.savedFiles`)을 `base`로 함께 보내고, 서버는 바꾼 값만 지금 파일에 얹는다. 옛 화면이 새로 들어온 값을 덮지 않는다.
- **git 병합** (`.gitattributes`의 `merge=editor-values`): 브랜치끼리의 병합(`task:sync`, CI)도 값 단위다. 같은 값이 갈리면 충돌 표시를 남긴다.

맞추는 순서(`catchUpValues`)는 병합 결과 계산 → 고친 값 사본을 `.git/gameblog/backup/`에 남김 → 겹친 파일만 되돌림 → 빨리 감기 → 합친 값 쓰기다. 충돌이면 아무것도 바꾸지 않고, 빨리 감기가 막히면(값 파일이 아닌 변경과 겹침) 고친 값을 돌려놓는다.

테스트(`shared`): `tools/tuning/mergeValues.test.mjs`, `publish.test.mjs`, `save.test.mjs`, `tools/dev/resume.test.mjs`.
