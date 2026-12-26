# 벡터 필드 파티클 (lib/particles)

<!-- 색인: 벡터 필드 파티클 | `lib/particles/`, `FieldParticles`(컴퓨트), 빛줄기 재질 `particle-streak`, CPU판 `stepParticles` -->

벡터 필드([vectorField.md](vectorField.md))를 타고 흐르는 파티클을 GPU 컴퓨트로 옮기고 빛줄기로 그린다. 첫 쓰임은 [content/flowField.md](../content/flowField.md).

- **기준:** main `e3a737f` 위 (2026-12-22)
- **규칙:** [rules.md](../rules.md)의 "구조", "WebGPU"

## 파일

| 자리 | 하는 일 |
|---|---|
| `fieldParticles.ts` | `FieldParticles`: render 층 기능. 필드·값·상태 버퍼를 갖고 메인 패스 앞에 컴퓨트 패스를 더한다 |
| `particles.wgsl.ts` | 한 걸음의 WGSL과 uniform 스키마 |
| `simulation.ts` | 같은 식의 CPU판 `stepParticles` (시험용), 움직임 값 `ParticleMotion` |
| `lifecycleView.ts` | 상태 버퍼의 칸 상태 분류(`lifecycleOf`)와 격자 그림 칠하기(`paintLifecycle`) |
| `streakMaterial.ts` | 재질 타입 `particle-streak`과 `streakMesh` |

## 쓰는 법

```ts
render.materials.register(STREAK_MATERIAL);
const particles = new FieldParticles(render.buffers, { field, motion, count, warmup: 60 });
render.enable(particles);
scene.add(streakMesh(particles));
// 프레임마다
particles.advance(seconds); // 부르지 않으면 멈춰 있다
```

`field`·`motion`·`count`는 바꿔 끼워도 된다. 개수를 바꾸면 메시의 `instanceCount`도 맞춘다. 버퍼가 커질 때는 모두 새로 태어난다.

## 한 걸음

파티클 상태는 `vec4f` 둘(자리·나이, 속도·수명)이고 GPU에만 있다.

1. 수명이 다했거나 상자를 벗어났으면 필드 상자 안의 타원체(`spawn`배) 속 새 자리에서 난다. 첫 걸음에는 나이를 흩어 한꺼번에 죽지 않게 한다.
2. 반 걸음 앞의 필드 벡터 × `speed`를 바라는 속도로 읽는다 (중점법, 굽은 흐름에서 바깥으로 새지 않게).
3. 속도가 `response`초의 빠르기로 그것을 따라잡고, 자리를 옮긴다. `response`가 크면 관성으로 밀린다.

한 걸음은 길어야 1/20초다. 처음 보일 때 `warmup` 걸음을 한꺼번에 돌려 흐름의 모양이 바로 보인다.

## 그리기

파티클마다 카메라를 보는 띠 하나를 지나온 쪽으로 늘여 더하기로 섞는다. 색은 빠르기로 정한다. 한 픽셀보다 가는 띠는 폭을 한 픽셀로 두고 그만큼 어둡게 한다. 선형 밝기를 내므로 후처리(블룸, HDR 카메라)와 함께 쓴다.

## 생명주기 디버그 뷰

`FieldParticles.readState()`가 상태 버퍼를 CPU로 읽어 온다 (복사 패스를 한 번 끼우고 다음 프레임에 연다. 몇 프레임 늦다). `paintLifecycle`이 칸 0~n을 한 픽셀씩 격자로 칠한다: 초록 살아 있음(어릴수록 밝음), 노랑 나이가 수명의 90% 넘음, 빨강 비활성(필드 상자 밖이거나 수명 0인 아직 안 태어난 칸). 한 걸음에 죽은 칸이 바로 다시 나므로 빨강은 짧게만 보인다. 쓰임은 [content/flowField.md](../content/flowField.md).

## 확인·함정

- `npm run test:only shared`의 CPU판 시험과, 실제 GPU에서 두 판의 자리를 견주는 `npm run test:gpu -- particles`. 식을 고치면 두 판을 함께 고친다.
- 새 자리의 난수는 번호와 죽은 자리의 비트에서 나온다. GPU마다 마지막 자릿수가 달라 다시 난 자리는 기기마다 다르다.
- 장치를 잃으면 상태가 사라져 처음부터 다시 태어난다.
