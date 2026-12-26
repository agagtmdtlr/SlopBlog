# 벡터 필드 파티클 (`?content=flow-field`)

<!-- 색인: 벡터 필드 파티클 씬 | `content/flow-field/`, `?content=flow-field`, 흐름 모양 넷 바꾸기, 필드 화살표 -->

3D 벡터 필드를 타고 흐르는 빛 파티클 16만 개를 날아다니며 보는 씬. 필드는 [lib/vectorField.md](../lib/vectorField.md), 시뮬레이션은 [lib/particles.md](../lib/particles.md).

- **기준:** main `e3a737f` 위 (2026-12-22)
- **규칙:** [rules.md](../rules.md)의 "컨셉", "구조"

## 놀이

- 나는 카메라(WASD·마우스·E/Q·Shift)로 흐름 속을 둘러본다.
- **Space:** 다음 흐름으로 바꾼다: 회오리 → 고리 → 난류 → 끌개. 두 필드를 섞으며 이어서 넘어가고, 그대로 두면 14초마다 저절로 넘어간다.
- **F:** 필드를 화살표로 겹쳐 본다 (디버그 패널의 `field arrows` 단추도 같다).
- **G:** 파티클 버퍼의 생명주기를 화면 왼쪽 아래 격자로 겹쳐 본다 (디버그 패널의 `particle lifecycle` 단추도 같다). 칸 하나가 파티클 하나이고 초록 살아 있음, 노랑 곧 죽음, 빨강 비활성이며 0.25초마다 버퍼를 읽어 다시 칠한다 ([lib/particles.md](../lib/particles.md) "생명주기 디버그 뷰").
- 시작 화면 뒤에서도 흐르고, 일시 정지하면 멈춘다.
- 메인 페이지 목록에 있다. 미리 보기 그림은 `preview/flow-field`(회오리 흐름을 정면에서, 화살표·디버그 격자는 끄고 찍음).

## 고칠 곳

| 바꿀 것 | 자리 (`src/content/flow-field/`) |
|---|---|
| 필드 모양과 차례, 상자 크기, 격자 수 | `fields.ts` (`FIELD_SHAPES`) |
| 파티클 수·빠르기·관성·수명, 색·폭·꼬리, 화살표, 후처리 | `tuning.json` (편집기 페이지 "흐름", "빛줄기", "필드 화살표", 후처리) |
| 키, 시작 자리 | `index.ts` |
| 생명주기 격자(G) | `lifecycleOverlay.ts` |
| 장면 짓기, 화살표 놓기 | `graphics/gpu/flowFieldGpuScene.ts` |

## 함정

- 파티클 색·블룸은 HDR 카메라가 마지막에 누르는 밝기에 맞췄다. 체인에서 HDR 카메라를 빼면 밀집한 곳이 하얗게 날아간다.
- 자동 노출은 꺼 두었다. 켜면 어두운 배경 때문에 노출이 크게 오른다.
