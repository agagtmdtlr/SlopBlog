# 상자 쌓기 (`?content=box-stack`)

쌓인 상자를 공으로 무너뜨리는 씬. 물리 엔진 Rapier([lib/rapier.md](../lib/rapier.md))의 첫 시험 콘텐츠다.

- **기준:** main `2d86df0` (2026-12-14)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "구조"

## 놀이

- 나는 카메라(`FlyCamera`, WASD·마우스·E/Q·Shift)로 둘러본다. 시작·멈춤 화면은 `PlayScreen`, 글은 `index.ts`의 `SCREEN_TEXT`.
- **Space:** 바라보는 쪽으로 공을 던진다. 공은 16개를 돌려 쓰고, 다 쓰면 가장 오래된 공을 다시 던진다.
- **R:** 처음 모양으로 다시 쌓는다. 튜닝의 쌓는 모양은 이때 들어간다.
- 가운데 피라미드(맨 아래 6×6)와 양옆 상자 기둥 두 개(높이 10). 물리는 60Hz 고정 간격.
- 메인 페이지 목록에 있다 (2026-12-14). 미리 보기는 R2 그림 없이 메인 페이지가 코드로 그린 그림이다 ([home/drawnPreview.md](home/drawnPreview.md)).

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/box-stack/`) |
|---|---|
| 상자 크기, 피라미드 층 수, 기둥 높이·거리, 색, 하늘·해, 시야각 | `tuning.json` (편집기 페이지 "쌓기", "색", "하늘과 빛") |
| 쌓는 배치 계산, 공 수·크기·빠르기·밀도, 마찰 | `world.ts` |
| 키, 카메라 시작 자리, 물리 간격 | `index.ts` |
| 인스턴싱 그리기, 상자 색 고르기 | `graphics/boxStackLayer.ts` (three 길), `graphics/gpu/boxStackGpuScene.ts` (gpu 길: scene 데이터 바닥 메시·상자·공 인스턴스 묶음, [lib/scene.md](../lib/scene.md)) |
| gpu 길의 툰 식 | 공용 재질 타입 `toon` (`lib/shading/wgsl`, [lib/shading/wgsl.md](../lib/shading/wgsl.md)). `?shading=pbr`이면 공용 `pbr`과 해 그림자(확인 모드, `shadingCheckMode`). `?post=check`면 gpu 길 후처리 체인에 SSAO → 블룸 → 필름 룩(확인 모드 `postCheckMode`, 모듈은 `graphics/gpu/postCheck.ts`에서 이 모드일 때만 받는다, [lib/render/post.md](../lib/render/post.md)). 모양은 공용 지오메트리 `lib/geometry`의 상자·구·판 ([lib/geometry.md](../lib/geometry.md)) |

## 함정

- 공은 처음에 꺼 둔 몸(`setEnabled(false)`)으로 땅 아래에 있다. 던질 때 켜고 `snap`해야 땅 아래에서 끌려 올라오는 보간이 안 보인다.
- 다시 쌓기는 세계를 통째로 새로 만들고 옛 세계를 `dispose`한다. 상자 수가 바뀌면 층이 인스턴스 메시를 새로 만든다.
- 공용 툰 스타일은 그림자를 받지 않는다. 상자 그림자는 없다.
- 기본은 gpu 길(scene 데이터, 공용 툰 WGSL판)로 그리고, `?engine=three`면 실행 틀의 three.js 렌더러와 툰 TSL판(`createToonNodeMaterial`)으로 그린다 ([engine/rendering.md](../engine/rendering.md)).
- WebGPU 포팅 단계 0의 시험 씬이라 두 길로 그린다 (2026-12-21, [plans/webgpuPort.md](../plans/webgpuPort.md)). `?content=box-stack&engine=gpu`면 순수 WebGPU 길(`graphics/gpu/`, 같은 툰 식의 WGSL판). 단계 3부터 render 층 창구에 장면을 더하고 실행 틀이 그려, 두 길이 같은 꼴(`SceneBoxStack`: 그림 쪽 `sync` + `render`)이다 ([lib/render.md](../lib/render.md)). 놀이(`BoxStackPlay`)는 두 길이 같이 쓰고, 고른 길의 그림 코드만 `preload`로 받는다. 툰 값을 바꾸면 두 길을 함께 고친다. 단계 4부터 gpu 길은 공용 툰이고, `&shading=pbr` 확인 모드는 공용 PBR·그림자 WGSL을 눈으로 보는 자리다 (기본 화면은 바꾸지 않는다).
