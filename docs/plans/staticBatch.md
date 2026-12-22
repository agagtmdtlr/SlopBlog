# 정적 묶음 그리기 계획 (gpu 길)

움직이지 않는 같은 재질 메시를 하나로 합쳐 장면 패스 그리기 호출을 줄인다 (2026-12-23 사용자 요청: "정적 묶음 그리기도 진행해줘, 프로파일러 지표도 해당 요소를 측정할 수 있게"). three 길의 정적 묶음(`lib/shading/batching/`)은 단계 8e에 지웠고, gpu 길에 다시 만든다. 끝나면 남길 결정만 `lib/render` 문서로 옮기고 이 문서는 지운다.

- **기준:** main `324ea2e` (2026-12-22)
- **규칙:** [rules.md](../rules.md)의 "WebGPU", "구조". 측정은 [lib/profiler.md](../lib/profiler.md), 병목 절차는 [lib/profiler/bottlenecks.md](../lib/profiler/bottlenecks.md)
- **계층:** [webgpuPort.md](webgpuPort.md) "렌더링 계층 구조"·"핵심 객체와 데이터 구조"

## 지금 숫자

`tools/gpu/homeBatchCount.gpucheck.ts`(가짜 GPU, 모델 없이)로 메인 방을 4초어치 돌려 센 값 (2026-12-23, main `324ea2e`):

| 값 | 수 |
|---|---|
| 보이는 메시 | 351 (그린 것 337, 화면 밖 14) |
| 묶음 후보 (불투명 `pbr`·`unlit`, 멈춤, 인스턴스·뼈 아님) | 312 |
| 빼는 것 | 메인 방 전용 `home.unlit` 19, 반투명 10, 창밖·김 3, 움직임 7 (커튼 등) |
| 같은 재질 객체로 묶으면 | 28묶음에 216메시, 그리기 351 → 163 |
| 같은 재질 값으로 묶으면 | 40묶음에 253메시, 그리기 351 → 138 |
| 그림자 던지는 후보 | 205 |
| 큰 묶음 | 키캡 101, 컴퓨터 25, 탁상 달력 24, 방 7 |

모델(R2에서 받는 모니터·의자 등)은 빠진 값이다. 실제 기기 값은 디버그 패널 `DRAW`의 패스별 칸과 `scene items`로 본다 (아래 "지표").

## 단계

1. **측정** (이 문서와 함께): `DRAW` 칸에 패스별 호출·삼각형과 메인 카메라 목록(`scene items`·`culled`·`waiting`), 후보 세기 시험. 화면은 바꾸지 않는다.
2. **묶음:** render 층 `lib/render/batching/` (지운 `batchPlanner.ts`를 되살린 멈춤 판단, 합치기, 무늬 좌표 굽기 `BAKED_LOCAL`), 재질 타입이 묶일지 밝히는 `MaterialType.batch`, `SceneRenderer`가 구성원 대신 묶음을 그림, 메인 방에서 켬, `?batch=off`·패널 단추, `BATCH` 묶음, Dawn 픽셀 비교.
3. **재질 나눠 쓰기** (2의 숫자를 보고): 값이 같은 메인 방 재질을 한 객체로.
4. **다른 콘텐츠:** 하나씩.

## 결과

- 단계 1 (#324, 2026-12-23): DRAW 패스별·`scene items` 칸, 후보 세기.
- 단계 2: [lib/render/batching.md](../lib/render/batching.md). 메인 방 장면 그리기 337 → 159 (가짜 GPU, 모델 빼고), Dawn 픽셀 비교 차이 0. 실제 기기 숫자는 배포 뒤 사용자 측정을 기다린다.

## 지키는 것

- scene 트리는 바꾸지 않는다. 누르기·편집기 고르기(`intersectMeshes`)·편집기 옮기기는 그대로다.
- 렌더 모드(재질 바꾸기 `drawOverride`)가 켜진 동안은 묶지 않는다.
- 화면은 묶기 전후 픽셀이 같아야 한다 (평균 차이 1/255 아래).
