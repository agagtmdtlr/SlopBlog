# 스크린 패스 체인 (lib/shading/post)

<!-- 색인: 스크린 스페이스 후처리 | `lib/shading/post/`, 모듈 `post/gpu/`, `post.chain`, 순서 규칙, SSAO·DOF·빛줄기·블룸·HDR 카메라, 결정 P -->

화면 후처리를 모듈(`ScreenPass`)로 나눠 콘텐츠가 순서대로 늘어놓는 `src/lib/shading/post/`의 구조, 쓰는 법, 새 모듈을 더하는 절차를 다룬다.

- **기준:** main (2026-12-22, WebGPU 포팅 단계 8e: TSL판을 지운 뒤)
- **규칙:** [rules.md](../rules.md)의 "공용 셰이더"
- **결정:** 맨 아래 "결정" (P). 체인 순서 편집은 결정 C3·C7 ([tools/editor.md](../tools/editor.md))
- **관련:** 체인을 돌리는 render 층 기능은 [render/post.md](render/post.md), 공용 셰이더는 [shading.md](shading.md)

## 한눈에

```
메인 패스 ─▶ 메인 타깃 (MSAA 4, Half-float 선형, 필요하면 깊이)
          ─▶ [입구 변환: 첫 모듈이 밉맵을 읽을 때만]
          ─▶ linear 모듈 1 ─▶ 사이 타깃 (Half-float, 선형) ─▶ … ─▶ 마지막 linear 모듈
          ─▶ display 모듈들 (입력을 읽어 sRGB 값 위에 섞는다) ─▶ 캔버스 (`postOutput`이 sRGB로)
```

- 콘텐츠는 `graphics.setScreenPasses([...])`(`RenderContext.setScreenPasses`)로 모듈을 넘기고, render 층 기능 `ScreenPassChain`이 렌더 그래프 위에서 돌린다 ([render/post.md](render/post.md) "후처리"). 메인 페이지도 같다.
- 순서와 들어가는 모듈은 콘텐츠 튜닝의 목록 값 `post.chain`이 정한다. 편집기에서 바꾸고 저장한다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `post/screenPass.ts` | 타입(`PassTraits`·`PlanPass`), 순서 검사 `validatePassOrder`, GPU 없이 차례를 정하는 `planChain`, 내부 해상도 계산. 몸통은 `lib/render/post/passPlan.ts`(단계 5에 옮김)이고 이 파일은 다시 내보낸다 |
| `post/gpu/<이름>.ts`(`.wgsl`) | 모듈 하나 (아래 "gpu판"). `factories.ts`의 `standaloneGpuPassFactories`는 튜닝 값만으로 만드는 모듈 |
| `post/passList.ts` | `ScreenPassList`(이름 목록 → 모듈 배열) |
| `post/passes/modules.ts` | 모듈 목록 `PASS_MODULES`(이름표, 성질, 튜닝 조각, 구현 파일, `standalone`), `passOrderProblem`, `passChainParam`. GPU 없음 |
| `post/passes/<이름>/params.ts` | 튜닝 조각 (GPU 없음). 같은 폴더 `index.ts`는 `params`만 내보낸다 |
| `post/post.test.ts` | 순서, 차례, 렌즈 계산, 모듈 성질, 순서 값, 목록 |

TSL판(`post/node.ts`·`post/node/`, `NodeScreenPassChain`·`NodePassQuad`)은 WebGPU 포팅 단계 8e에 지웠다.

## 체인 규칙

- **색:** 메인 패스도 사이 타깃도 Half-float 선형이고 캔버스로 낼 때 `postOutput`이 sRGB로 바꾼다. 그래서 입력·출력 sRGB 표지와 8비트 대체가 없다. 모듈 안에서 화면 출력값이 필요한 곳(레트로 디더링)은 `linearToSrgb`로 바꿔 읽고 `srgbToLinear`로 되돌려 낸다.
- **display:** 캔버스 위에 직접 혼합하면 선형 혼합이 되므로, display 모듈도 앞 결과를 입력으로 읽어 sRGB 값 위에 미리 곱한 혼합을 식에서 직접 한다. 캔버스 알파는 지킨다.
- **켜진 모듈이 없으면** 메인 패스를 캔버스에 바로 그린다 ([render/post.md](render/post.md) "후처리").
- **순서 (`validatePassOrder`, 켜짐과 상관없이 전체 목록):** 깊이를 읽는 모듈(`needsDepth`)은 화면을 휘는 모듈(`warps`) 뒤에 올 수 없다. display는 맨 뒤에만 오고 `needsDepth`·`needsMipmaps`·`warps`를 가질 수 없다. 같은 이름을 두 번 넣을 수 없다. 어기면 예외다. 성질(`PassTraits`)만 있으면 만든 모듈이 아니어도 검사한다.
- **내부 해상도 (`renderScale`, 2026-12-14 사용자 요청: GPU 줄이기):** 1보다 작으면(0.25~1, `scaledSize`) 메인 타깃을 그리기 버퍼 × 배율로 만들고, 마지막 `needsDepth` 모듈까지(`scaledStepCount`) 그 크기로 돌린다. 그 모듈들의 `ctx.size`는 작은 크기다. 이어 키우기 단계가 쌍선형으로 그리기 버퍼 크기로 키우며 상하좌우 이웃과 견줘 `upscaleSharpness`만큼 선명하게 하고(이웃 최솟값~최댓값으로 잘라 테 없음), 뒤 모듈과 display는 그리기 버퍼 크기로 돈다. 켜진 linear 모듈이 없으면 배율이 들지 않는다. 메인 패스에 그리는 것 중 픽셀 크기를 쓰는 것(점 크기 등)은 콘텐츠가 작은 크기에 맞춘다. 기본 1이라 엔진은 그대로다.
- **알파:** linear 모듈은 가운데 픽셀의 알파를 그대로 낸다 (캔버스 알파로 뚫은 구멍을 지킨다).
- **소유:** 사이 타깃은 그래프의 임시 타깃이다. `setScreenPasses`로 넘긴 모듈은 엔진이 맡는다 (목록에서 빠질 때와 콘텐츠를 바꿀 때 `dispose`한다).

## 인터페이스

`ScreenPass`(`lib/render/post/screenPass.ts`): `name`, `kind`, 성질(`needsDepth`, `needsMipmaps`, `warps`, `needsHdr`), `enabled`(보통 튜닝 `enabled`), `record(ctx, io)`, `dispose()`. `ctx`(`ScreenPassContext`)는 `gpu`·`graph`·`post`·`size`·`depth`·`camera`이고, `io`(`ScreenPassIO`)는 그래프 자원 `input`·`output`이다. 모듈 안에서 임시 타깃을 더 써도 된다 (`ctx.graph.createTexture`).

## 체인 순서 데이터

콘텐츠는 튜닝 `post.chain`으로 `ScreenPassList.update(names)`를 불러 모듈 배열을 얻고, 값이 바뀌면(편집기) 다시 불러 체인에 넘긴다. `update`는 새로 들어온 모듈만 만들고 남은 모듈은 그대로 쓴다.

- **넣을 수 있는 모듈:** `passChainParam(options, defaults)`의 `options`. 튜닝에는 `options`의 모든 모듈 페이지를 미리 두고, 체인에 없는 페이지는 `setActive(false)`로 꺼짐을 보인다. 목록 값의 `check`가 `passOrderProblem`이라 규칙을 어긴 순서는 저장 파일에서도 받지 않고 기본 순서를 쓴다.
- **혼자 도는 모듈 (`standalone`):** SSAO, 렌즈 왜곡, 젖은 렌즈, 렌즈 플레어, 블룸, HDR 카메라, 레트로 열화, 수채화, 필름 룩. 튜닝 값만으로 만들고(`standaloneGpuPassFactories`), 시각은 `ScreenPassList.tick({ clock, scene, still })`이 넣는다 (필름 룩·레트로 열화·HDR 카메라 `setClock` ← `clock`, 젖은 렌즈 `setTime` ← `scene`, 없으면 `clock`, 레트로 열화 `setStill` ← `still`). 움직임 줄이기(`prefers-reduced-motion`)면 콘텐츠가 `clock: 0, still: true`를 넘겨 그레인·떨림·줄 흔들림을 멈춘다. 어느 콘텐츠에나 더할 수 있다 (결정 C7).
- **콘텐츠가 먹이는 모듈:** 피사계 심도(매 프레임 `setFocus`), 빛줄기(만들 때 빛 상자·가림 그림), 제목 카드(만들 때 제목 그림). 콘텐츠가 만드는 함수를 넘기고 `list.get('depthOfField')`로 찾아 값을 넣는다 (빠져 있으면 `undefined`).
- **빠진 모듈:** `new ScreenPassList(factories, owns)`의 `owns`가 `true`면 목록이 지우고, `false`면 잊기만 한다(엔진 `setScreenPasses`가 지움, 지금 콘텐츠는 모두 `false`). 다시 들어오면 새로 만든다.

| 콘텐츠 | `options` | 처음 순서 | 자리 |
|---|---|---|---|
| 초원 | `lensDistortion`, `wetLens`, `filmLook` | 같음 | `content/meadow/graphics/screenPasses.ts`, 엔진 ([content/meadow.md](../content/meadow.md)) |
| 메인 페이지 | `ssao`, `depthOfField`, `lightShafts`, `titleCard`, `lensDistortion`, `wetLens`, `retro`, `filmLook` | `ssao`, `lightShafts`, `titleCard`, `retro`, `filmLook` (`?retro=off`면 뒤 둘을, `?post=off`면 `titleCard` 말고 모두 뺀다) | `content/home/handheld/graphics/gpu/homePost.ts`, 엔진 ([content/home/room.md](../content/home/room.md)) |
| 홀로그래피 천 | `bloom`, `lensFlare`, `lensDistortion`, `filmLook` | `lensFlare`, `bloom` | `content/holo/index.ts`, 엔진 ([content/holo.md](../content/holo.md)) |
| 작은 행성 | `depthOfField`, `watercolor`, `filmLook` | `depthOfField`, `watercolor` (`?post=off`면 모두 뺀다) | `content/planet/index.ts`, 엔진 ([content/planet.md](../content/planet.md)) |
| Sponza | `bloom`, `hdrCamera`, `lensDistortion`, `filmLook` | `bloom`, `hdrCamera` (`?post=off`면 모두 뺀다) | `content/sponza/index.ts`, 엔진 ([content/sponza.md](../content/sponza.md)) |

## 모듈

| 모듈 | 종류·성질 | 콘텐츠가 넣는 것 | 하는 일 |
|---|---|---|---|
| `ssao` | linear, `needsDepth` | 없음 | 깊이로 되살린 면의 반구 표본 → 작은 그림(RGBA8, 그리기 버퍼의 `resolution` 몫, 기본 반. R 보이는 몫, G·B 16비트 뷰 거리) → 같은 크기에서 거리를 따르는 4 × 4 흐림 → 화면 크기에서 둘레 텍셀 넷을 쌍선형·거리 무게로 섞어 곱하기 (2026-12-14 후처리 병목 줄이기: 화면 크기 읽기 33번 → 6번, 행렬 곱 없음). `radius`·`bias`는 월드 단위. 흐림·빛 더하기 모듈보다 앞에 |
| `depthOfField` | linear, `needsDepth` | 매 프레임 `setFocus(near, far)`, `setBlurScale`, `setApertureScale` | 초점 구간 밖을 디옵터 차이에 따라 흐린다. 만들 때 `{ soft: true }`면 아래 "피사계 심도의 부드러운 길" |
| `lightShafts` | linear, `needsDepth` | 만들 때 빛 상자, 가림 그림, 빛 색(선형) | 작은 Half-float 타깃에 빛을 레이마칭해 더한다. 걸음마다 상자 좌표와 가림 그림 좌표를 더하기로만 옮긴다(2026-12-14, 걸음마다 행렬 곱 둘을 뺌). 피사계 심도 뒤에 |
| `lensDistortion` | linear, `warps` | 없음 | 배럴 왜곡과 색 번짐. `lensSourceScale`로 같은 휨을 CPU에서 계산할 수 있다 |
| `wetLens` | linear, `warps`, `needsMipmaps` | 매 프레임 `setTime` | 흐린 장면 위 빗방울 속은 또렷하게 (Élie Michel의 셰이더를 옮김, CC BY 3.0) |
| `lensFlare` | linear | 없음 | 밝은 점 그림(Half-float, 밉맵) → 별빛 갈래·고스트·고리 → 더하기. `threshold`로 고른다 |
| `bloom` | linear | 없음 | 문턱 거르기 → 단마다 반씩 줄이기(13탭, 최대 8단) → 텐트 필터로 키워 더하기. 단 타깃 Half-float. `threshold`로 고른다 |
| `hdrCamera` | linear, `needsHdr` | 매 프레임 `setClock` | HDR 카메라 (2026-12-17 Sponza). 톤 매핑 전 밝기를 받아야 하므로 프레임 톤 매핑(`RenderContext.tone`)을 없음으로 둔다. 측광: 입력을 64² 그림으로 줄이며 칸마다 16점 log2 휘도 × 가운데 무게 → 쌍선형 4탭으로 16·4·1 → 1² 두 장을 번갈아 지난 값에서 잰 값으로 시간만큼 지수 적응(밝아질 때·어두워질 때 빠르기 따로). 화면 한 장: 노출(중간 회색 / 2^적응 × 2^보정) × 렌즈 주변 감광(코사인 4제곱, 시야각을 따름) → AgX(채도·대비 `contrast`, 메인 페이지의 공유 대비와 따로)나 ACES → 채도. 자동 노출을 끄면 측광을 건너뛴다. 식은 `passes/hdrCamera/params.ts`의 CPU 함수와 같다. 블룸은 이 앞에 둔다 |
| `titleCard` | linear | 만들 때 제목 그림 텍스처 | 캔버스 제목 그림을 화면 위쪽에 덮는다. 뒤 모듈(렌즈 왜곡·필름 룩)이 글자에도 걸린다 ([titleCard.md](titleCard.md)) |
| `retro` | linear, `warps` | 매 프레임 `setClock`, `setStill` | 레트로 열화. 셰이더 한 장(입력 8번 읽기)에 줄 흔들림 → 색 어긋남 → 밝기 흐림 → YIQ 색 번짐 → 화면 출력값 기준 색 단계 줄이기와 4×4 바이어 디더링. 밝은 곳을 1로 자르므로 linear 맨 뒤에. 픽셀 값은 기준 높이 화면 기준 (`filmLookUnit`) |
| `watercolor` | linear, `warps`, `needsDepth` | 없음 | 수채화 (2026-12-21 작은 행성, 공용). 셰이더 한 장, 화면 출력값 기준: 낮은 결 노이즈로 화면을 조금 흔들고 → 쿠와하라 꼴 물감 뭉침(네 쪽 × 9점, 밝기 분산이 작은 쪽을 무겁게 섞는다, `sectorWeight`) → 밝기 기울기에 물감 가장자리 짙어짐(거듭제곱) → 채도 → 어두운 곳을 그림자 색으로 물들임 → 밝은 곳에 종이 비침 → 종이 결과 물감 가라앉음(`grainBackgroundOnly`면 깊이로 배경에만, 2026-12-21 사용자 결정 "종이 질감은 배경에만"). 입력 40번 + 깊이 5번 읽기. 흔들기 때문에 깊이 모듈보다 뒤에 둔다 |
| `filmLook` | display | 매 프레임 `setClock` | 그레인·주사선·비네트·물빠짐·밝기 떨림·트래킹 띠. 크기 단위 `filmLookUnit` |

각 모듈의 튜닝 조각(`*_PARAMS`)은 콘텐츠 `tuning.ts`가 모듈 이름을 id로 페이지에 넣는다. 표본·걸음 수처럼 셰이더를 지을 때 굽는 값은 `apply: 'reload'`다.

## 피사계 심도의 부드러운 길

`createDepthOfFieldGpu(values, { soft: true })` (`post/gpu/depthOfFieldSoft.ts`, 2026-12-25 작은 행성). 크게 흐려도 가볍고, 화면 가장자리 흐림(`DEPTH_OF_FIELD_EDGE_PARAMS`)을 쓸 수 있다. 기본(옵션 없음)은 화면 크기에서 한 패스로 모으는 옛 길 그대로다.

| 단계 | 타깃 | 하는 일 |
|---|---|---|
| `shrink` | 화면의 반, 높이 540까지 (`blurSize`), Half-float | 색과 흐림 크기(알파, 초점보다 가까우면 음수). 네 자리 가운데 가장 가까운 것의 크기를 남긴다 |
| `tiles` | 그 8분의 1, r16float | 둘레에서 가장 크게 흐린 앞쪽 것의 반지름. 앞의 흐린 것이 선명한 곳 위로 번질 거리다 |
| `gather` | `shrink`와 같음 | 보겔 원판 `samples`번. 표본마다 제 흐림 원 넓이로 나눈 무게를 주고, 가운데보다 먼 것은 가운데의 원만큼만 섞는다. 2 × 2 텍셀이 원판을 돌려 나눠 맡는다 |
| `composite` | 화면 | 2 × 2로 섞어 무늬를 지우고, 픽셀의 흐림 크기로 선명한 입력과 섞는다 |

- **값:** 텍스처 읽기는 화면 픽셀 하나에 1024 × 768에서 약 17번, 휴대폰(780 × 1688)에서 약 11번이다 (표본 32). 옛 길은 표본 48에서 98번이다. 화면이 커져도 모으는 그림은 커지지 않는다.
- **가장자리 자** (`edgeScale`): 화면 가운데 0, 위아래 끝 1. 세로로 긴 화면은 폭 쪽으로 좁혀 잰다.
- **확인:** `tools/gpu/depthOfFieldSoft.gpucheck.ts`가 초점 안 그대로, 선명한 앞의 것이 새지 않음, 흐린 앞의 것이 끊기지 않고 번짐, 가장자리 흐림을 본다.

## 새 모듈 추가

1. `passes/<이름>/params.ts`에 튜닝 조각 `<이름>_PARAMS`(`enabled` bool 포함, `satisfies Record<string, Param>`)과 값 타입을 둔다. GPU 코드를 가져오지 않는다.
2. `post/gpu/<이름>.ts`(길면 `.wgsl`도): `create<이름>Gpu(values, …)`가 `ScreenPass`를 만들고 `record`에서 `ctx.post.draw`로 셰이더(`PostProgram`)를 그린다 ([render/post.md](render/post.md) "후처리"). linear는 알파를 가운데 픽셀 것 그대로 낸다. display는 입력 위에 sRGB로 섞는다. 성질(`needsDepth` 등)을 정직하게 밝힌다 (순서 검사가 믿는다).
3. `post/gpu/index.ts`에서 내보내고, 튜닝 값만으로 만들 수 있으면 `factories.ts`의 `standaloneGpuPassFactories`(시각을 따르면 `tick`)에 더한다.
4. `passes/index.ts`에서 `params`를 내보내고 `PASS_MODULES`에 성질·조각·구현 파일·`standalone`을 적는다.
5. `post.test.ts`의 "모듈 성질" 목록에 더한다 (모듈과 `PASS_MODULES`의 성질이 같은지 본다). 계산 함수는 따로 시험하고, `tools/gpu/post.gpucheck.ts`에 확인을 더한다.
6. 쓰는 콘텐츠의 `tuning.ts`에 페이지(`files`에 셰이더 경로)를 넣고 `passChainParam`의 `options`에 더하고 `tuning.json`을 고친다. 콘텐츠가 먹이는 모듈이면 그 콘텐츠의 만드는 함수에 더한다.
7. 브라우저에서 콘솔과 화면을 보고 이 문서의 "모듈" 표를 고친다.

## gpu판

모듈은 `post/gpu/`에 WGSL로 있다 (포팅 단계 5): `create<이름>Gpu(values, …)`가 `ScreenPass`([render/post.md](render/post.md) "후처리")를 만들고, `ScreenPassList`에 넣는다 (`standaloneGpuPassFactories`). 이름·성질·튜닝 조각·`post.chain`·순서 규칙·콘텐츠가 먹이는 값(`setFocus`·`setClock`·`setTime`·`setStill`)은 단계 8e에 지운 TSL판과 같았다.

- **식:** TSL판의 식을 그대로 WGSL로 옮겼다. 좌표는 왼쪽 아래 원점(`postUv`·`postCoord`)이고, 읽기 함수(`<이름>At`)가 텍스처 좌표로 뒤집어 읽는다. 셰이더 한 장이 짧으면 `.ts` 안에, 길면 같은 이름 `.wgsl`에 둔다.
- **여러 단:** 블룸 단·렌즈 플레어 밝은 점 그림·SSAO 작은 그림·빛줄기 그림·HDR 측광은 그래프의 임시 타깃(`graph.createTexture`)이다. 렌즈 플레어의 밉맵은 GPU에서 만든다 (`generateMips`). 프레임 사이에 남는 것(HDR 적응 1×1 두 장, 젖은 렌즈 노이즈)은 모듈이 지킨다 (`GpuOwned`).
- **콘텐츠가 먹이는 것:** 빛줄기 `LightShaftsGpuSource`(상자는 scene `Node`, 가림 그림은 그래프 자원이나 `GpuTexture`, 행렬은 `lib/math` `Matrix4`), 제목 카드 `TitleCardGpuSource`(제목 그림은 `ImageTexture`, `colorSpace: 'linear'`. 가림 그림은 r 1이 가림인 그림, 또는 `maskIsDepth`면 가리는 메시만 그린 깊이 그림으로 지운 값 1이 아닌 곳이 가림).
- **깊이:** 깊이를 읽는 모듈(피사계 심도·빛줄기·SSAO)은 풀어 둔 깊이(`post depth`)를 가장 가까운 텍셀로 읽는다. 작은 타깃(SSAO)의 픽셀 가운데가 깊이 텍셀 경계에 걸려 이웃 텍셀로 뒤집히지 않게 1/4 텍셀 밀어 읽는다 (안 밀면 먼 바닥에 가로 줄무늬). SSAO는 반지름이 가림 텍셀 둘이 덮는 길이보다 짧아지는 먼 곳에서 서서히 빠진다: 거기서는 깊이 계단 때문에 비스듬한 면이 자기를 가려 통째로 어두워진다 (메인 페이지 창밖).
- **확인:** `npm run test:gpu`가 모듈마다 같은 입력을 그려 기록값과 픽셀을 견준다 (결정 N8, [render/post.md](render/post.md) "확인"). 2026-12-21 옮길 때는 TSL판과 견줘 열둘 모두 평균 차이 0.15/255 이하, 8/255를 넘는 픽셀이 없었다 (제목 카드는 셰이더만).

## 함정·한계

- 젖은 렌즈 흐림은 밉맵을 선형으로 평균한다 (sRGB 평균보다 밝은 곳이 조금 더 밝다).
- 블룸과 렌즈 플레어는 따로 밝은 곳을 거른다.
- **재질이 NaN을 내면 안 된다.** HDR 타깃의 NaN 픽셀 하나가 블룸 단을 타고 하얀 사각형으로 번지고 자동 노출 측광도 틀어진다 (2026-12-17 Sponza). WGSL `pow`는 밑이 음수면 NaN이고 단위 벡터 내적은 반올림으로 1을 살짝 넘으므로, 프레넬 꼴 `pow(1 - NoV, 5)`는 조각 `pbr`의 `grazing`을 쓴다.

## 결정

| 번호 | 결정 (날짜) |
|---|---|
| P1 | 모듈 자리는 `lib/shading/post/` (2026-12-02) |
| P2 | 모듈 사이 색은 선형 Half-float. 체인 입구·출구에서 변환하고, 화면 출력값 기준 효과는 출구 뒤 덧입히기(display)로 (2026-12-02) |
| P3 | 엔진 API는 `setScreenPasses` 하나다. 옛 단일 후처리 API는 남기지 않는다 (2026-12-02) |
| P4 | 체인은 엔진 없이도 쓸 수 있게 둔다 (메인 페이지가 직접 썼다) (2026-12-02. WebGPU 포팅 뒤로는 메인 페이지도 엔진 `setScreenPasses`로 넘긴다) |
| P5 | 렌즈는 왜곡(색 번짐 포함)과 젖은 렌즈(흐림 + 빗방울) 둘로 나눈다 (2026-12-02) |
| P6 | 그레인 등은 display 모듈 `filmLook`으로, HUD만 초원 캠코더 층에 남긴다 (2026-12-02) |
| P7 | 잘못된 순서(`warps` 뒤 `needsDepth`)는 오류다 (2026-12-02) |
| P8 | 편집기는 모듈 값, 켜고 끄기, 순서 바꾸기를 다룬다 (순서는 C3·C7로 더함) (2026-12-02, 2026-12-03) |
| P9 | 피사계 심도·빛줄기 값은 튜닝에 둔다 (2026-12-02) |

## 남은 일

- 프레임 시간을 재어(`?profile`, [profiler.md](profiler.md)) 느리면 가벼운 linear 모듈을 한 셰이더로 합친다. 첫 후보는 메인 페이지의 피사계 심도 + 빛줄기 (모듈과 튜닝 페이지는 나눈 채로).
- 색 보정 같은 새 모듈. 블룸과 렌즈 플레어의 밝은 곳 거르기를 합치면 패스 하나를 줄일 수 있다. 블룸 합성을 `hdrCamera` 화면 패스에 합치면 화면 한 장을 줄인다.
- `hdrCamera`를 쓰는 콘텐츠는 메인 패스가 처음부터 HDR(Half-float)이어야 한다. 체인이 켜지면 늘 그렇다.
