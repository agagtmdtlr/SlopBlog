# 캐릭터 (lib/character)

<!-- 색인: 플레이어 캐릭터 | `lib/character/`, 구체 몸·다리, Blender 모델, 걷기, IK -->

구체 몸과 키프레임 클립으로 움직이는 두 다리로 된 캐릭터의 상태 코드(물리, 클립, 걸음, IK)와 Blender 다리 모델을 다룬다.

- **기준:** main `e391414` (2026-12-11)
- **규칙:** [rules.md](../rules.md)의 "캐릭터"

## 한눈에

- 상태 코드만 있다. GPU를 쓰지 않고 뼈의 위치와 축만 계산한다 (`src/layers.test.ts`의 상태 모듈).
- **지금 쓰는 곳:** 초원(`content/meadow/world.ts`, `index.ts`)이 물리 몸체 `Player`와 `PLAYER_RADIUS`만 쓴다. 초원은 1인칭이라 캐릭터를 그리지 않는다. `Walker`, 클립, NPC(`npc.ts`)는 테스트만 쓴다.
- **그리기는 지웠다 (2026-12-10):** 다리 스킨 메시를 불러와 CPU 스키닝으로 그리던 코드는 엔진 그리기 경로와 함께 지웠다. 되살릴 때는 지우기 직전 커밋 `7cad6c5`를 본다. 다리 모델 리소스 `character`(glb, R2)는 남아 있다.

## 파일

| 자리 | 하는 일 |
|---|---|
| `player.ts` | `Player`: 반지름 `PLAYER_RADIUS`(0.88 × 배율)의 보이지 않는 충돌 구. 중심이 몸 중심이고 반지름이 다리가 받치는 높이다. `step(dt, command, ground, obstacles)`가 땅(`Ground`: 구 + 높이 함수)과 장애물에 부딪힌다 |
| `walker.ts` | `Walker`: 물리 결과로 클립을 재생해 몸·엉덩이 기울기와 두 발 자리를 정하고(`pose(alpha)`), `solveLegs`가 두 마디 IK로 다리마다 뼈 3개를 낸다. `CHARACTER_SCALE`, `LEG`, `LEG_REST`, `SPHERE_HIP`, `restBones` |
| `characterClips.ts`, `keyframes.ts` | 클립 `IDLE_CLIP`(시간, 2.8초 반복), `WALK_CLIP`(걸음 위상), `STEP_CLIP`(한 걸음 진행도)과 트랙 샘플링 |
| `npc.ts` | `Wanderer`(돌아다니다 쉬고 플레이어에게 인사), `separateBodies`, `seededRandom` |
| `walker.test.ts` | IK, 키프레임 이음매, 서기·걷기, 딛는 발 고정, 방향, 멈춤, 공중·착지, 기본 자세가 Blender 스크립트와 같은지 |
| `tools/blender/build_character.py` | 다리 스킨 메시 원본 |

## 다리 모델 (Blender)

스크립트가 스킨 메시 `Leg`와 뼈 `Thigh`(엉덩이→무릎), `Shin`(무릎→발목), `Foot`(발목→발끝)을 glb로 내보낸다. 원본은 스크립트라 Blender에서 직접 고친 내용은 스크립트에 옮겨야 남는다.

```bash
npm run assets:build -- character    # 로컬 시험 자리(.assets/local/character.glb)에
npm run assets:watch -- character    # 스크립트를 고칠 때마다 다시
npm run assets:promote -- character  # 작업 브랜치에서 확정 (R2)
```

Blender는 Windows 기본 설치 자리에서 찾고 환경 변수 `BLENDER`로 바꾼다. 직접 돌리는 법은 스크립트 머리 주석에 있다. 리소스 명령은 [tools/assets.md](../tools/assets.md).

- **좌표 (배율 1, glTF):** 원점은 엉덩이, +X 몸 바깥, +Y 위, 다리는 Z = 0 평면. 무릎 `REST_KNEE (0.749, 0.22)`, 발목 `REST_ANKLE (0.72, -1.09)`, 발바닥은 발목 0.12 아래, 발끝 +X. Blender에서는 glTF (x, y, z)를 (x, -z, y)로 옮겨 모델링한다.
- 오른쪽 다리 하나로 만들고 왼쪽 다리도 같은 메시를 돌려서 쓴다 (뼈 행렬이 회전·이동뿐).
- 기본 자세는 `walker.ts`의 `LEG_REST`, `LEG`와 같아야 한다. `walker.test.ts`가 스크립트 원문을 읽어 비교한다. 서 있을 때 IK가 푸는 자세와 같게 골라 스키닝 변형을 줄였다.
- 메시는 스킨 모디파이어 관 + 서브디비전이고, 엉덩이에서 몸 중심 쪽(`HIP_INSET`)으로 더 뻗어 몸 구 안에서 시작한다. 가중치는 뼈 선분까지 거리의 역수 6제곱을 정규화하고 0.01 미만은 버린다.
- 내보내는 속성은 `POSITION`, `NORMAL`, `JOINTS_0`, `WEIGHTS_0`. 게임은 뼈 변환·역바인드 행렬을 쓰지 않고 뼈 번호를 이름으로 [Thigh, Shin, Foot]에 맞춘다.

## 크기 배율

- `CHARACTER_SCALE`(1.5)이 캐릭터 전체 크기다. 몸 반지름, 충돌 구, 뼈 길이, 엉덩이·발 자리, 걸음의 거리 값이 이 배율을 곱한다. 시간·각도와 카메라 거리·이동 속도는 곱하지 않는다.
- `LEG`, `LEG_REST`, Blender 모델은 배율 1이다. 그릴 때는 뼈 축에 배율을 곱한 행렬 × 기본 자세 뼈의 역행렬로 스키닝한다.

## 걸음과 IK

수치는 `walker.ts` 머리의 상수에 이름과 함께 있다.

- **클립:** 트랙은 `[정규화 시간, 값]` 키를 Catmull-Rom 접선의 3차 Hermite로 잇는다. 반복 클립은 끝과 처음 값·접선이 같다. 값은 -1~1로 적고 크기는 `WALK_AMPLITUDE`, `IDLE_AMPLITUDE`, `STEP_HEIGHT`가 정한다.
- **서기·걷기:** 수평 속도가 `IDLE_SPEED`(0.4)를 넘으면 걷기다. `walkWeight`가 따라가며 두 몸 클립을 섞고, 진행 방향으로 몸을 돌린다. 공중에서는 몸 클립을 쓰지 않는다. 위쪽은 `normalize(몸 위치 - 땅 중심)`이다.
- **위상:** 한 주기(두 걸음) 거리는 속도에 따라 늘고(상한 있음), 위상 0에서 왼발, 0.5에서 오른발이 닿는다. 발마다 주기의 55%(`DUTY`)는 딛는다.
- **발:** 딛는 발은 월드에 고정되어 미끄러지지 않는다. 드는 구간에 들어서면 남은 시간 동안 `STEP_CLIP`으로 진행 방향 앞 착지점에 내딛는다. 서서 발이 쉬는 자리에서 벗어나면 정리 걸음으로, 너무 멀어지면 회복 걸음으로 옮긴다. 공중에서는 발을 매달고 착지하면 걸음 중간에서 이어받는다.
- **IK:** 엉덩이는 몸 구 바깥 위쪽 약 43°(`SPHERE_HIP`, 생성자 `hip`으로 바꿈)이고 축은 `roll`만큼 돈다(`hipAxes`). 무릎은 `옆 + 위 × 2`(pole) 쪽으로 굽어 바깥 위로 솟고, 닿지 않으면 곧게 편다. 최고 속도에서도 다리가 곧게 펴지지 않는다.
- **뼈 규약:** 허벅지·정강이는 원점이 관절, +Y가 뻗는 방향, +Z가 pole 쪽이다. 발은 위쪽이 Y, 진행 방향에서 바깥으로 75° 돈 방향이 Z다. `restBones()`가 같은 규약으로 기본 자세를 만들어 기본 자세의 스키닝 행렬이 단위 행렬이 된다.

## 다시 그릴 때

- scene 데이터로 그리고(`lib/scene`의 `SkinnedMesh`) glTF는 그래픽 모듈(`graphics/`)에서 three 없는 glTF 읽기([gltf.md](gltf.md))로 불러온다.
- 다리 항목은 뼈마다 `지금 뼈 × 기본 자세 뼈의 역행렬`로 스키닝한다. 정점이 674개라 CPU 선형 블렌드 스키닝으로 충분했고, 결과가 월드 좌표라 `frustumCulled`를 끈다.
- 몸 구는 대칭이라 돌리지 않는다. 방향은 다리로만 보인다.

## 남은 일

- 발이 닿을 때의 기울기(발끝 들기)가 없다.
- 키프레임은 코드에 있다. Blender에서 만들려면 glTF 애니메이션을 같은 트랙으로 옮기는 단계가 필요하다.
- 선형 블렌드 스키닝이라 무릎을 기본 자세보다 많이 접으면 안쪽이 조금 눌린다.
- 발은 땅 구 표면에 투영만 한다.
