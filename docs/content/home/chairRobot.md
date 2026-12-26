# 의자에 앉은 로봇 (보관)

의자에 앉은 부품 분리형 로봇(`handheld/chair-robot`, 2026-12-26 사용자 요청). 사용자가 "모델은 보관만 하고 씬에서 빼자"고 해서 main에는 넣지 않고 브랜치 `claude/vigilant-rubin-b4f136`에만 둔다. 방의 의자에는 지금처럼 가디건이 걸려 있다 ([chair.md](chair.md)).

## 무엇이 어디에 있나

| 것 | 자리 |
|---|---|
| 모델을 만드는 Blender 스크립트 (GLB는 다시 만들 수 있다) | `tools/blender/chairRobot.py` (클레이 사람 시안은 `chairSitter.py`) |
| 앉히기·팔 자세·재질 값 | `src/content/home/handheld/look/chairSitter.ts` |
| 의자 배율 `CHAIR.size` 0.85, 올림 `CHAIR.lift` 1.6 | `look/chair.ts` |
| 의자 자리 `[-1.15, -6, 0.25, 1]` (원래 `[-3.2, -6, 0.25, 1]`) | `layout.json` |
| 구운 파일 (`chair-robot.glb`·`.blend`, `chair-sitter.glb`, 화면 사진) | 사용자 PC `D:\AgentD\GameBlog\.assets\archive\chair-robot\` (git 밖) |

## 다시 넣기

1. 이 브랜치를 main에 합친다. 그 사이 바뀐 `layout.json`·`homeGpuScene.ts`·`assets/manifest.json`은 손으로 맞춘다.
2. 리소스를 굽고 초안으로 둔다: `npm run assets:build -- handheld/chair-robot` (또는 보관한 GLB를 `npm run assets:draft -- handheld/chair-robot <파일>`).
3. 화면을 확인한 뒤 확정한다: `npm run assets:promote -- handheld/chair-robot`. `assets/manifest.json`의 `handheld/chair-sitter` 초안 항목은 지운다.
4. `contents.json`의 `updated`와 메인 페이지 미리 보기 그림을 고친다 ([../home.md](../home.md) "미리 보기 최신화").
