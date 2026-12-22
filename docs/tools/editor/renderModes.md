# 편집기와 튜닝: 렌더 모드

그래픽스 화면을 확인용 그림(광원·와이어·노멀)으로 바꿔 그리는 모드. 허브는 [editor.md](../editor.md).

- **기준:** main `a6d1c01` (2026-12-21, editor.md에서 나눔)

## 렌더 모드

그래픽스 화면을 확인용 그림으로 바꿔 그린다 (2026-12-17 사용자 요청: 광원만 보이고 조절하는 모드, 와이어프레임, 노멀 색). 씬 화면 위 보기 막대의 렌더 모드 단추([panel.md](panel.md) "보기 막대", **실제 · 광원 · 와이어 · 노멀**), 주소 `&render=lighting|wireframe|normals`. 편집 장면이 `renderModes`(`lib/editable`의 `EditRenderModes`)를 밝힌 콘텐츠에만 보이고(지금 메인 페이지), 추상화 보기에서는 숨는다. 편집기를 닫으면 실제 화면으로 돌아간다 (D10).

| 모드 | 보이는 것 |
|---|---|
| 실제 | 빛·재질·후처리가 다 들어간 화면 |
| 광원 | 공용 PBR 재질이 모두 같은 회색 흙(바탕 0.6, 거칠기 0.85, 금속 0, `PBR_CLAY`)이 되어 받은 빛·그림자만 보인다. 스스로 내는 빛(로봇 눈)과 PBR이 아닌 빛나는 것(모니터 화면·하늘·창밖)은 그대로다. 광원 자리를 공과 빛 나가는 방향 선으로 표시한다 (콘텐츠가 넘기는 `DebugLight`: 메인 페이지는 모니터 화면 빛 둘·천장 등·창 가운데의 노을 창빛). 셰이더 넘기기(◀ ▶·페이지 목록)는 광원 페이지(`lightPages`)만 돈다. 메인 페이지는 노을 창빛(`windowSun`)·모니터 화면 빛·천장 등·로봇 눈 빛·창밖·톤 매핑 |
| 와이어 | 삼각형 선만. 카메라를 마주한 면일수록 밝다 |
| 노멀 | 월드 면 법선을 색으로 (x 빨강, y 초록, z 파랑, -1~1을 0~1로). 뒷면은 뒤집어 앞쪽 법선이다 |

- 확인용 그림은 후처리 없이 캔버스에 바로 그린다 (`lib/editable/gpu/renderModes.ts`, three 길 `graphics/debugView.ts`·`debugPlan.ts`는 WebGPU 포팅 단계 8d에 지웠다). 그리는 동안만 메시 재질을 바꿔 끼우고 돌려놓으며, 정적 묶음 대신 원래 메시로 그린다 (`StaticBatcher.withSources`). 셰이더에서 정점을 옮기는 재질은 그 `positionNode`를 넘기고, 정점 단계를 통째로 쓰는 재질(`vertexNode`: 먼지·김)과 더하는 빛판·추상화에서 숨는 것(`userData.layoutHidden`)은 와이어·노멀에서 숨긴다 (`planSceneDebugDraw`). 창밖 집·나뭇가지·잎은 추상화에서는 숨고 `userData.debugDrawn`으로 와이어·노멀에는 나오며, 바람 흔들림도 그대로다 (2026-12-17 사용자 요청). 노멀에서는 창유리(`userData.debugClear`)를 빼 창밖이 보인다.
- 배포에 들지 않는다: 콘텐츠는 렌더 모드를 개발 서버에서만 밝히고 그리는 모듈은 처음 켤 때 내려받는다. PBR 셰이더의 회색 흙 분기도 `import.meta.env.DEV`일 때만 넣는다.
- 노을 창빛은 튜닝 `windowSun`(편집기 "노을 창빛": 세기 2.1, 색, 방 빛 0.25, 해 쪽 방향)으로 뺐다. 값을 바꾸면 모든 소품·커튼·창밖·빛줄기가 함께 참조하는 `DUSK.sunColor`를 제자리에서 고치고 방 빛 세기(`ENVIRONMENT.intensity`)를 넣는다. 해 쪽 방향은 창빛 가림 그림·그림자 카메라·창밖이 처음에 한 번 읽어 다시 불러야 따른다(`reload`). 방 반사 그림(환경 맵)은 처음 한 번 그린 그대로다. "모니터 화면 빛" 페이지의 판 크기(`size`)와 책상 번짐(`deskGlow`)도 같은 날 박힌 값에서 뺐다. 재질은 모두 장면 빛 묶음 `HOME_LIGHTS` 하나를 읽는다 ([lib/sceneLights.md](../../lib/sceneLights.md)).

## gpu 길 (`?engine=gpu`)

WebGPU 포팅 단계 7([../../plans/webgpuPort/toolsPort.md](../../plans/webgpuPort/toolsPort.md))부터 순수 WebGPU 길에도 같은 네 모드가 있다. 메인 페이지와 행성이 밝힌다.

- 그리기는 `lib/editable/gpu/renderModes.ts`의 `GpuRenderModes`다. 장면·재질을 건드리지 않고 render 층의 바꿔 그리기(`RenderContext.override`, `DrawOverride`, [../../lib/render.md](../../lib/render.md) "기능")로 메인 패스의 재질만 바꾼다. 그림자 지도는 원래대로 그린다.
- 광원은 프레임 uniform `clay`가 공용 PBR을 회색 흙으로 바꾸고, 광원 표시(공·방향 선, `debug.marker`)를 장면 하나로 더한다. 메인 페이지는 판 광원(모니터 화면 빛 둘·천장 등)과 노을 창빛을 표시한다 (`HomeGpuScene.debugLights`).
- 와이어는 `debug.wire`, 변은 `wireframeIndex`(`lib/geometry`)로 만든 `line-list` 색인으로 그린다. 노멀은 `debug.normals`다. 숨기는 규칙은 three 길과 같고(`planSceneDebugDraw`), 외곽선 껍데기(`outline`)와 인스턴스 버퍼 없이 여럿 그리는 메시(풀)도 숨긴다.
- three 길과 다른 점: 셰이더가 정점을 옮기는 재질(바람에 흔들리는 풀·잎·커튼)은 원래 지오메트리 자리로 그린다.
- 실제 화면이 아니면 콘텐츠가 후처리 체인을 비운다. 그리는 모듈은 처음 켤 때 내려받는다 (배포 번들에 들지 않는다). 회색 흙 분기는 gpu 길 PBR 셰이더에 늘 있고 `clay`가 0이면 건너뛴다.

