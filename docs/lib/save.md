# 플레이 기록과 브라우저 저장소 (lib/save, lib/storage)

<!-- 색인: 플레이 기록과 저장소 | `lib/save/`, `lib/storage/`, IndexedDB, 이름 공간 -->

콘텐츠의 플레이 기록을 이 기기의 브라우저(IndexedDB)에 오래 남기는 공용 기록장(`src/lib/save/`)과, 브라우저 저장소 열쇠의 이름 공간(`src/lib/storage/`)을 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "플레이 기록", "구조"

## 한눈에

- **지금 `lib/save`를 쓰는 콘텐츠:** 작은 행성이 지은 집 목록을 "하다 만 판" 하나로 남긴다 (`content/planet/records.ts`, [content/planet/objects.md](../content/planet/objects.md) "누르면 서는 집"). 전에 쓰던 미니 게임(2048, 뱀, 타워 뱀, 룰렛 체스, 색칠 놀이)은 2026-12-09에 지웠다 ([content/removed.md](../content/removed.md)). 게임마다의 기록 모양(`records.ts`)은 그 기록에서 찾는다. 기록장과 테스트는 그대로 둔다.
- **`lib/storage`는 쓰인다:** 메인 페이지 위치(`gameblog.handheldIndex`, sessionStorage), 편집기 너비·프리셋(`gameblog.tuningEditor.*`), 프로파일러 표시(`gameblog.profile`), 기록장 DB 이름이 `storageKey`·`databaseName`을 거친다.

```
콘텐츠 ── openRecordBook(spec) ── RecordBook ── SaveBackend
                                               ├─ IndexedDB 'gameblog' (오래 남음)
                                               └─ 메모리 (IndexedDB를 쓸 수 없을 때, 이번 방문만)
```

## 파일

| 자리 | 하는 일 |
|---|---|
| `save/backend.ts` | `SaveBackend`: IndexedDB 구현(`openIndexedDbBackend`)과 메모리 구현(`createMemoryBackend`), `DB_NAME` |
| `save/recordBook.ts` | `RecordSpec`(게임마다의 기록 모양), `RecordBook`(기록장), `openRecordBook`, 함께 쓰는 저장소 `sharedBackend` |
| `save/check.ts` | 꺼낸 값 검사 도우미 `isRecord`, `isFiniteNumber`, `isIntegerArray` |
| `save/save.test.ts` | 두 저장소에서 쌓기·누적·최근 순서·게임별 분리·하다 만 판·복사·거래 실패·버전, IndexedDB 다시 열기와 동시 쓰기. 개발용 의존성 `fake-indexeddb`로 흉내 낸다 |
| `storage/namespace.ts` | `STORAGE_NAMESPACE`, `storageKey`, `databaseName` |
| `storage/namespace.test.ts` | 이름 공간이 없을 때와 있을 때 |
| `tools/dev/namespace.mjs` | 개발 서버가 브랜치로 이름 공간을 정해 `VITE_GAMEBLOG_NAMESPACE`로 내려 준다 |

## 기록장 (`RecordBook`)

| 메서드 | 하는 일 |
|---|---|
| `record(play, { startedAt, endedAt })` | 끝난 판 하나를 쌓고 누적 수치를 고쳐 돌려준다 |
| `stats()`, `adjustStats(change)` | 누적 수치 읽기, 판 기록 없이 직접 고치기 (옛 저장 방식에서 옮길 때) |
| `plays(limit = 50)`, `playCount()` | 최근 판부터 꺼내기(쓸 수 없는 기록은 건너뜀), 판 수 |
| `progress()`, `saveProgress(p)`, `clearProgress()` | 하다 만 판 하나 |

`RecordSpec`: `game`(저장소 열쇠), `version`, `emptyStats()`, `accumulate(stats, play, times)`(새 값을 돌려준다), `migrate?(kind, version, data)`.

### IndexedDB `gameblog` (버전 1)

| 저장소 | 열쇠 | 값 |
|---|---|---|
| `stats` | 게임 id | `{ version, data }`: 누적 수치 |
| `progress` | 게임 id | `{ version, data }`: 하다 만 판 하나 |
| `plays` | 자동 번호 `id` (색인 `game`) | `{ id, game, version, startedAt, endedAt, data }`: 끝난 판 하나 |

- 판 기록 더하기와 누적 수치 고치기는 한 거래다. 누적 계산이 실패하면 판 기록도 남지 않는다. 같은 저장소의 거래는 만든 순서대로 처리돼 기다리지 않고 연달아 저장해도 순서가 지켜진다.
- 판 번호는 늘기만 해서 색인을 뒤에서부터 읽으면 최근 판부터 나온다.
- 처음 열 때 `navigator.storage.persist()`로 오래 남기기를 부탁한다 (거절될 수 있다). IndexedDB를 열 수 없으면 경고를 남기고 메모리 저장소를 쓴다.
- 구조를 바꾸면 `DB_VERSION`을 올리고 `onupgradeneeded`에 옮기는 단계를 더한다.
- 개발자 도구 → Application → IndexedDB → `gameblog`에서 값을 본다.

### 형식 버전과 검사

- 값마다 `RecordSpec.version`을 붙인다. 모양을 바꾸면 버전을 올리고 `migrate`에 옛 모양을 옮기는 방법을 더한다.
- `migrate`는 버전이 같아도 불린다. 쓸 수 없는 값이면 `undefined`를 돌려준다: 누적 수치는 빈 값, 판 기록은 건너뜀, 하다 만 판은 없음.
- `migrate`가 없으면 같은 버전의 값만 쓴다.

## 콘텐츠에 붙이기

1. `src/content/<콘텐츠>/records.ts`에 누적 수치(`Stats`)·판 기록(`Play`)·하다 만 판(`Progress`) 모양과 `RecordSpec`을 만든다. DOM 없이 두고 테스트한다.
2. 콘텐츠에서 `openRecordBook<Stats, Play, Progress>(spec)`를 열고, 끝난 판은 `record`, 하다 만 판은 `saveProgress`·`progress`·`clearProgress`로 다룬다.
3. 저장이 실패해도 놀이는 계속한다 (`catch`에서 `console.warn`만).

## 저장소 이름 공간

브라우저 저장소는 출처(`localhost:<포트>`)마다 따로라, 여러 세션이 같은 포트를 차례로 쓰면 앞 세션의 기록·위치·프리셋을 물려받는다. 그래서 작업 브랜치의 개발 서버에서만 열쇠에 브랜치 이름 공간을 붙인다 (결정 M13, [dev/workflow.md](../dev/workflow.md)).

| 함수 | 이름 공간 없음 (배포본, 원래 폴더 서버, 빌드, 테스트) | 이름 공간 있음 (작업 브랜치 개발 서버) |
|---|---|---|
| `storageKey('gameblog.<열쇠>')` | `gameblog.<열쇠>` | `gameblog.@<브랜치>.<열쇠>` (`gameblog.`로 시작하지 않으면 `@<브랜치>.<열쇠>`) |
| `databaseName('gameblog')` | `gameblog` | `gameblog@<브랜치>` |

새 브라우저 저장소 열쇠나 DB는 늘 이 함수를 거친다. 보는 사람의 기록 형식은 바뀌지 않는다.

## 함정·한계

- 브라우저 데이터를 지우면 기록도 사라지고 다른 기기와 이어지지 않는다.
- 여러 탭에서 같은 게임을 하면 하다 만 판은 마지막에 저장한 탭의 것이 남는다.
- 저장 공간이 가득 찬 경우는 따로 다루지 않는다. 저장이 실패하면 콘텐츠가 경고만 남기고 놀이를 이어 간다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| — | 다시 와도 기록이 남고 판마다 쌓인다. 단순 수치와 복합 데이터(판 모양, 칠한 색 같은)를 함께 남긴다 (2026-11-25 사용자) |
| — | 기록은 이 기기의 IndexedDB에만 둔다. 서버 연동(Firebase 등)은 키 노출 같은 위험 때문에 보류했다 (2026-11-25 사용자). 다시 하게 되면 검토했던 방식은 익명 로그인 + Firestore(본인 경로만 쓰기, 판 기록은 추가만) + App Check + 도메인 제한 API 키, 설정값은 GitHub Actions 변수로 빌드에 넣기이고, `RecordBook.record`가 쌓는 판 기록을 그대로 올리면 된다 |
