# 편집기와 튜닝: 튜닝 값과 저장

콘텐츠의 보이는 값을 페이지별로 모은 튜닝(`src/lib/tuning/`), 콘텐츠가 값을 읽는 방식, 저장 경로(`tools/tuning/`), 새 값을 옮기는 절차를 다룬다. [editor.md](../editor.md)의 나눈 문서다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../../rules.md)의 "구조", "공용 셰이더"

## 튜닝

```ts
import saved from './tuning.json';
export const TUNING = defineTuning('meadow', 'src/content/meadow/tuning.json', {
  grass: { label: '잔디', files: ['shaders/grass.vert'], shared: ['environment.fogNear'], params: {
    saturation: { type: 'number', default: 0.7, min: 0, max: 1, group: '잎' },
  } },
}, saved);
TUNING.values.grass.saturation; // 0.7
```

- **페이지:** 셰이더 하나에 한 페이지. `label`, 원문 파일 `files`(튜닝 파일 폴더 기준, `../../lib/...`도 된다), 함께 읽는 다른 페이지 값 `shared`(`'<페이지>.<키>'`), 값 스키마 `params`. 넣은 순서가 넘기는 순서이자 저장 파일의 순서다.
- **환경 페이지 (D8):** 여러 셰이더가 함께 읽는 값(빛, 안개, 하늘)과 셰이더에 닿지 않는 보이는 값은 맨 앞 "환경" 페이지에 둔다. 다른 페이지에는 `shared` 링크만 둔다.
- **무리 (D9):** 여러 쓰임이 쓰는 공용 스타일은 한 페이지 안에 `group`으로 나눈다.
- **등록부:** `defineTuning(content, file, pages, saved)`. `content`는 주소 `?content=` 값과 같아야 편집기가 찾는다 (메인 페이지 `home`, 홀로그램 들판 `holo`). 같은 id로 다시 만들면 바꾼다. 콘텐츠 등록부(`content/index.ts`)는 연 콘텐츠의 코드만 내려받으므로, 튜닝 등록부에는 보통 연 콘텐츠의 것만 올라온다. `findTuning`, `listTunings`, `onTuningsChanged`. `options.sections`(`lib/tuning/sections.ts`)는 편집기 페이지 목록의 묶음 `{ name, pages }`이다: 페이지 정의는 그대로 두고 id로 묶으며, 밝히지 않은 페이지는 "기타", 모르는 페이지나 두 번 든 페이지는 만들 때 멈춘다 ([panel.md](panel.md) "패널 배치").
- `lib/`이라 `runtime/`·`content/`를 가져오지 않고, GPU·DOM 없이 돈다.

**값 종류 (`schema.ts`)**

| `type` | 값 | 비고 |
|---|---|---|
| `number` | 수 | `min`·`max`·`step` |
| `int` | 정수 | `min`·`max` |
| `bool` | 참거짓 | |
| `vec2`·`vec3`·`vec4` | 수 튜플 | 성분마다 같은 `min`·`max` (없으면 자르지 않음) |
| `color` | `[r, g, b]` 0~ | `space: 'linear' \| 'srgb'`. 패널은 sRGB로 보이고 이 공간으로 넣는다 |
| `text` | 글자 | 짧은 글 한 줄, `maxLength`자를 넘으면 자른다 (편집기에서 만든 씬의 오브젝트 이름). 룩 목록에 넣지 않는다 |
| `select` | 글자 | `options` 중 하나 |
| `list` | 글자 배열 | `options` 중 몇 개를 겹침 없이 차례로, 목록 전체 검사 `check` (후처리 체인 순서) |
| `transform` | `[a, b, turn, scale]` | 오브젝트 기준 자리. `space: 'plane'`(판 x·y, `extent` 필수) 또는 `'sphere'`(위도·경도 °). 각 ±2π, 크기 `scale` 범위(기본 0.25~4). `axes`에서 뺀 축은 늘 기본값 |
| `material` | 글자 | 재질 슬롯. `style: 'pbr'`, `options`는 `materialOptions(style)`(`original` + 프리셋), 기본 보통 `original` |

`pose`(`[x, y, z, rx, ry, rz, sx, sy, sz]`, 월드 자리 ±`extent`, 돌린 각 °를 (-180, 180]로 감음, 축마다 크기 `scale` 범위)는 편집기에서 만든 씬의 오브젝트 자세다 ([content/scenes.md](../../content/scenes.md) "오브젝트"). 그런 페이지는 `addParam`·`removeParam`으로 칸을 더하고 빼며 `onParamsChanged`로 알린다.

`transform`·`pose`·`material`은 오브젝트 모드에서만 바꾼다 ([objects.md](objects.md)). 셰이더 패널은 이 칸을 그리지 않는다.

**적용 방식 `apply`:** `live`(기본, 다음 프레임에 보임), `rebuild`(손을 뗄 때 넣고 콘텐츠가 `onChange`에서 다시 만든다), `reload`(구워 넣는 값, 저장 뒤 다시 불러와야 보임).

**페이지 선택지**

| 항목 | 뜻 |
|---|---|
| `kind: 'objects'` | 오브젝트 배치 페이지 (키 = 편집 대상 id). 셰이더 넘기기·페이지 목록에 들지 않는다 |
| `store: { file, saved, write(values, base?) }` | 값을 `tuning.json` 대신 다른 파일에 둔다 (C8). 콘텐츠가 그 파일을 읽어 `saved`로 넘기고, 저장 때 `write`가 만든 파일 전체 내용을 쓴다. 이런 페이지인지는 `hasStore`. 편집기는 저장 단추로 함께 쓴다 (D16). `tuning.json`에 그 페이지가 있으면 `problems` |

**값 객체 `Tuning`**

- `TUNING.values.<페이지>.<키>`. 배열 값은 늘 같은 배열 객체를 제자리에서 고쳐 쓴다 (목록은 길이가 바뀌어도). 그 배열을 쥔 uniform은 따로 옮기지 않아도 따라온다.
- `TUNING.uniform(페이지, 키)`는 값을 따라가는 `{ value }`(같은 키는 같은 객체)다. 공용 스타일의 공유 uniform 옵션에 그대로 넘긴다.
- 메서드: `set`(범위 밖은 잘라 넣고 종류가 틀리면 예외), `onChange(listener, 페이지?, 키?)`, `isDirty`, `resetToSaved`·`resetToDefault`, `saveFiles`·`savedFiles`(같은 파일들의 저장된 값, 저장의 `base`)·`markSaved`(`'stored'`를 주면 따로 두는 파일만), `setActive`(꺼진 페이지는 `(꺼짐)`), `needsReload`.
- **저장 파일 읽기:** 없는 키는 기본값, 범위 밖은 잘라 쓰고, 모르는 페이지·키·틀린 종류와 함께 `problems`에 적는다. `defineTuning`은 콘솔에 경고하고, 콘텐츠 테스트는 `problems`가 빈 배열이기를 본다.
- **`saveFiles()`:** 맨 앞은 `tuning.json`(따로 두는 페이지 뺌). 따로 두는 파일은 그 파일을 쓰는 페이지가 하나라도 바뀌었을 때만 더한다. 같은 파일을 여러 페이지가 쓰면(메인 페이지 `objects`·`camera`가 `layout.json`) 페이지 차례로 `write`를 이어 불러(앞 내용이 `base`) 모든 페이지의 지금 값을 한 내용에 넣는다.
- **`applyValues(tuning, file, only?)`:** 값 묶음을 넣고 맞지 않는 수를 돌려준다 (프리셋, A/B 비교).

## 콘텐츠가 값을 읽는 방식

옮기기 전 상수와 같은 기본값을 넣어 화면을 그대로 두고, 읽는 곳만 바꾼다.

| 방식 | 언제 | 예 |
|---|---|---|
| uniform·공용 스타일 옵션이 `TUNING.uniform()`이나 `{ value: 튜닝 배열 }`을 쥔다 | uniform 하나에 값 하나 (배열을 그대로 넘기면 복사되어 따라가지 않는다) | 메인 페이지 커튼 결 (`look/curtain.ts`) |
| 옛 상수 객체를 튜닝 값을 읽는 게터로 바꾼다 | 상수를 여러 곳이 읽을 때 | 초원 `MEADOW_ENVIRONMENT`, `WIND` |
| `onChange`에서 다시 만들거나 칠한다 (`rebuild`) | 정점·인스턴스 색, 텍스처, 배치 | 구체 들판 `field` |
| `reload` | 한 번 굽는 값 | 초원 너울 세기 |

셰이더 상수였던 값은 uniform으로 바꾼다. 비용은 상수와 같다.

## 콘텐츠별 페이지

| 콘텐츠 (id) | 튜닝 파일 | 페이지 (넘기는 순서) | 문서 |
|---|---|---|---|
| 바람 부는 초원 (`meadow`) | `src/content/meadow/tuning.json` | 환경 (공용), 땅, 잔디, 하늘 텔레비전, 텔레비전 빛 번짐, 텔레비전 매단 줄, 거인, 번개, 비, 캠코더 HUD, 후처리 순서, 렌즈 왜곡, 젖은 렌즈, 필름 룩 | [meadow.md](../../content/meadow.md) |
| 구체 들판 (`spheres`) | `src/content/spheres/tuning.json` | 환경 (공용), 구체·도형, 구체 배치, 재질 비중 | [spheres.md](../../content/spheres.md) |
| 홀로그램 들판 (`holo`) | `src/content/spheres/holo/tuning.json` | 환경, 홀로그램 재질, 후처리 순서, 렌즈 플레어, 블룸, 렌즈 왜곡, 필름 룩 | [spheres.md](../../content/spheres.md) |
| Sponza (`sponza`) | `src/content/sponza/tuning.json` | 환경, PBR 재질 | [sponza.md](../../content/sponza.md) |
| 작은 행성 (`planet`) | `src/content/planet/tuning.json` | 빛과 배경, 땅 색, 바다, 붓 조각, 산 그림자, 후처리 순서, 수채화, 필름 룩, 소품 배치(`objects`, 값은 `layout.json`), 숲(`forest`), 누르면 서는 집(`village`), 배(`boats`), 구도. 땅 높이는 지형 도구(`terrain.json`) | [planet.md](../../content/planet.md) |
| 벡터 필드 파티클 (`flow-field`) | `src/content/flow-field/tuning.json` | 배경과 카메라, 흐름, 빛줄기, 필드 화살표, 후처리 순서, 블룸, HDR 카메라 | [flowField.md](../../content/flowField.md) |
| 메인 페이지 (`home`) | `src/content/home/handheld/tuning.json` | 오브젝트 배치(`objects`, 값은 `layout.json`), 소품 재질(`materials`), 메인 카메라(`camera`, 값은 `layout.json`의 `camera`), 손에 든 카메라, 후처리 순서, SSAO, 피사계 심도, 창 틈새 빛줄기, 렌즈 왜곡, 젖은 렌즈, 필름 룩. 소리 탭: 배경 음악, 키보드, 마우스, 게임기 버튼, 모니터 버튼, 로봇, 의자 끼익, 선풍기 바람, 창밖 ([sound.md](../../content/home/sound.md)) | [home.md](../../content/home.md) |

메인 페이지의 `objects`·`materials`는 오브젝트 모드에서, `camera`는 셰이더 창 숫자나 추상화 보기의 카메라 개체로 바꾼다. 후처리 모듈 페이지는 모듈 목록(`lib/shading/post/passes/modules.ts`)의 튜닝 조각을 모듈 이름 id로 넣은 것이다 ([screenPass.md](../../lib/screenPass.md)).

## 저장 경로 (`tools/tuning/`)

- `POST /__tuning/save` `{ file, values, base }`: `base`(편집기가 들고 있던 저장된 값)가 있으면 바꾼 값만 지금 파일에 얹는다. `file`은 `src/content/<이름>/tuning.json`과 한 단계 아래 `src/content/<이름>/<이름>/tuning.json`(`home/handheld`, `spheres/holo`), 이미 있는 배치 파일 `src/content/(home/)<이름>/layout.json`만 받는다. 그 밖, `..`, 절대 경로, 없는 폴더는 400. JSON만(415), 1MB까지. 로컬 호스트 밖 `Origin`이나 `sec-fetch-site: cross-site`는 403. 원래 폴더(main) 서버도 저장한다 (M22).
- 쓰기 꼴: `tuning.json`은 `formatTuning`(2칸, 벡터·목록은 한 줄), `layout.json`은 `formatLayout` ([sceneObjects.md](../../lib/sceneObjects.md)).
- `GET /__tuning/info`: `{ root, publish }`. `publish`는 원래 폴더(main) 서버일 때 참 (편집기의 반영 줄).
- `GET /__tuning/pending`: `{ files, behind }` 원래 폴더에서 반영 안 한 값 파일과 main이 앞선 커밋 수. `?fetch`면 원격을 먼저 받는다 (작업 워크트리 서버는 빈 목록과 0). `POST /__tuning/publish`는 그 파일을 main에 반영하고 `POST /__tuning/sync`는 최신 main만 받는다. 본문은 없거나 `{ choices }`(같은 값이 갈렸을 때 고른 쪽). 원래 폴더 서버가 아니면 403, main 잠금 중 423, 같은 값이 갈림 409와 `conflicts`, 깨진 JSON 400 ([publish.md](publish.md)).
- 편집기가 쓴 지 2초 안의 파일 변경은 HMR을 건너뛴다. 손으로 고치면 Vite가 평소처럼 다시 불러온다.

## 새 값·새 콘텐츠를 튜닝으로 옮기는 절차

1. 콘텐츠 폴더에 `tuning.ts`를 만들고 `defineTuning('<주소 id>', 'src/content/<이름>/tuning.json', { … }, saved)`로 페이지를 늘어놓는다. 맨 앞 환경 페이지, 다음은 셰이더마다 한 페이지. 이름·설명은 옛 상수 주석에서 `label`·`help`로 옮긴다. 파일 자리가 저장 경로가 받는 꼴인지 본다.
2. 기본값은 옛 상수 그대로, 색은 원래 색공간(`space`)을 밝힌다.
3. 읽는 곳을 위 방식 중 하나로 바꾼다. 셰이더 상수는 uniform으로, 구워 넣는 값은 `reload`로.
4. `tuning.json`을 `{}`로 두고 편집기에서 저장하거나 `formatTuning(TUNING.toJSON())`으로 채운다.
5. 콘텐츠 테스트에 `expect(TUNING.problems).toEqual([])`를 더한다.
6. 옮기기 전(main)과 뒤 화면을 같은 자리에서 비교해 같으면 `updated`와 미리 보기는 고치지 않는다.
7. 그 콘텐츠 문서의 파일 표에 `tuning.ts`·`tuning.json`을 두고, 적힌 수치가 튜닝 값이면 "기본값, 튜닝 `<페이지>`"로 적는다. 위 "콘텐츠별 페이지" 표도 고친다.
