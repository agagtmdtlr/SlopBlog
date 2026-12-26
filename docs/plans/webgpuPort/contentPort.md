# WebGPU 포팅 단계 6: 콘텐츠 이식 결과

[../webgpuPort.md](../webgpuPort.md) 단계 6의 콘텐츠마다 무엇을 옮겼고 무엇을 쟀는지 적는다. 단계 0~5는 [results.md](results.md), 마지막 메인 페이지는 PR 여러 개로 나눠 [homePort.md](homePort.md)에 따로 적는다.

계획의 차례대로 콘텐츠를 하나씩 gpu 길로 옮긴다 (콘텐츠당 PR 하나). 옮긴 콘텐츠도 기본은 three 길이고 `?engine=gpu`로 새 길을 연다 (단계 8 전까지 두 길을 같은 배포 버전에서 견준다. 단계 8a부터는 기본이 gpu 길이고 `?engine=three`로 옛 길을 연다, [finishPort.md](finishPort.md)). 두 길의 화면은 `tools/gpu/content.gpucheck.ts`가 견준다: 실행 틀의 three `Renderer`와 콘텐츠 층, `RenderContext`와 콘텐츠 scene 데이터를 같은 카메라·빛, MSAA 4로 그려 캔버스 픽셀을 비교한다 (192 × 128, Dawn + lavapipe).

`train`·`giant-hand`는 2026-12-22에 콘텐츠를 지웠다 ([../../content/removed.md](../../content/removed.md)). 아래 결과는 옮길 때의 기록이다.

| 차례 | 콘텐츠 | 픽셀 평균 차이 (/255) | 최대 | 8 넘는 픽셀 | 번들 gzip three → gpu | 콘텐츠 그리기 코드 three / gpu |
|---|---|---|---|---|---|---|
| 2 | train | 0.006 | 1 | 0% | 367.4KB → 102.7KB | 65줄 / 63줄 (+ 두 길 공용 11줄) |
| 3 | giant-hand | 0.082 | 64 | 0.21% | 371.5KB → 106.6KB | 96줄 / 64줄 (+ 두 길 공용 75줄) |
| 4 | materials | 0.128 | 21 | 0.76% | 391.4KB → 140.4KB | 703줄 (TSL 414줄) / 579줄 (WGSL 361줄) (+ 두 길 공용 102줄) |
| 5 | spheres | 0.036 (안쪽 0.103) | 2 (148) | 0% (0.20%) | 380.9KB → 118.7KB | 705줄 (TSL 253줄) / 456줄 (WGSL 209줄) |
| 6 | planet | 0.064 | 15 | 0.02% | 497.5KB → 231.7KB | 971줄 (TSL 247줄) / 560줄 (WGSL 약 150줄) |
| 7 | overgrown | 0.331 | 51 | 0.71% | 410.9KB → 164.2KB | 1,564줄 (TSL 99줄, 게임기 모델 포함) / 1,327줄 (WGSL 약 110줄) |
| 8 | sponza | 0.096 (하늘 0.100) | 7 (6) | 0% (0%) | 418.1KB → 147.7KB | 450줄 (TSL 하늘 약 25줄) / 291줄 (WGSL 하늘 약 30줄) (+ 두 길 공용 천·설정 352줄, glTF 읽기 392줄) |
| 9 | sausage | 0.030 (자세 0.030, 가까이 0.014) | 1 | 0% | 388.2KB → 122.1KB | 280줄 (TSL 약 25줄) / 303줄 (WGSL 약 30줄) (+ 두 길 공용 29줄) |
| 10 | scenes | 0.012 | 1 | 0% | 398.0KB → 132.4KB | 468줄 / 362줄 (+ glTF 그림 풀기 59줄, Sponza와 공용) |
| 11 | meadow | 0.257 (발치 0.229) | 15 (10) | 0.01% (0%) | 411.1KB → 169.2KB | 1,879줄 (TSL 1,130줄) / 1,364줄 (WGSL 약 700줄) (+ 두 길 공용 425줄) |

**train.** 지형 메시와 상자 칸 둘을 공용 툰(`toon`)으로 그린다. 툰 값·지형 판 크기는 두 길이 함께 읽는 `graphics/shape.ts`로 뺐다. 콘텐츠가 그림 코드를 `preload`로 받게 해 gpu 길은 three.js를 받지 않는다 (three 길은 366.3KB → 367.4KB gzip, 그림 코드가 따로 갈렸다). 처음 잰 값(PR #254, 2026.12.21-34)은 평균 0.065·8 넘는 픽셀 0.53%였고 넘는 곳은 MSAA 가장자리였다. giant-hand에서 원인을 찾아 고친 뒤 표의 값이다 (아래). 기차 그림 코드에 TSL이 따로 없어(공용 툰 TSL판만 쓴다) 지울 TSL이 없다. 공용 TSL과 three 층은 단계 8에서 지운다.

**giant-hand.** 큐브마다 툰 면과 모서리 선, 풀밭·바위·연못 메시. 새로 필요했던 것: 공용 툰의 `DOUBLE_SIDED` 변형(컬링만 끈다, TSL판 `side: DoubleSide`와 같다), `lib/geometry`의 `edgesGeometry`(three `EdgesGeometry`와 같은 식, 시험으로 견줌), 선은 render 층 기본 `unlit` 재질에 `line-list` 모양으로 그린다. 지형·연못 삼각형과 큐브 자세 계산은 두 길이 함께 쓰는 `graphics/shape.ts`로 뺐다 (three 없음).

처음 비교는 평균 1.88/255, 8 넘는 픽셀 12%였다. 모서리 선을 빼도 3.7%여서 가장자리를 보니 MSAA를 푸는 공간이 달랐다: three 길은 선형 버퍼에서 풀고 sRGB로 내보내는데, gpu 길은 sRGB 값을 캔버스에서 바로 풀었다. 그래서 render 층 메인 패스가 캔버스의 sRGB 보기(`bgra8unorm-srgb`, `GpuContext.canvasSrgbFormat`)로 그리고 재질이 선형을 내게 했다 ([../../lib/gpu.md](../../lib/gpu.md) "색과 깊이"). 체인 없이 그리는 반투명도 이제 선형으로 섞인다. 고친 뒤 남은 차이(최대 64)는 모서리 선과 면이 같은 깊이에서 겹치는 곳(z 싸움)과 오리·연못처럼 맞닿은 면이다. 후처리 모듈 비교·체인 비교·재질 컴파일(Tint)은 그대로 통과하고, 조립한 공용 재질 WGSL(툰 `DOUBLE_SIDED`·unlit 포함)은 naga 31로도 오류가 없다 (`GPU_DUMP=<폴더> npm run test:gpu` 뒤 `naga <파일>`).

**materials.** 재질 아홉 가지가 공용이 아닌 제 셰이더라 처음으로 콘텐츠 재질 타입(`materials.*`, WGSL)을 썼다. render 층에 새로 넣은 것 셋 ([../../lib/render/sceneReads.md](../../lib/render/sceneReads.md)): 노드의 `renderOrder`(정렬 키 `pass` 칸), 반투명 몸이 먼저 그린 화면을 흐려 읽는 뒷배경 읽기(`readsScene`, 메인 패스를 나눠 밉 달린 복사본), 구운 텍스처를 scene 데이터에서 가리키는 텍스처 이름표(`TextureRef`)와 큐브 자리, 환경 큐브 맵 기능(`EnvironmentCubeFeature`). 방 환경 빛은 three `RoomEnvironment`를 광선으로 다시 계산하고 three의 큐브 맵과 면·밉마다 견줬다 (평균 상대 차이 0.0000, `environment.gpucheck.ts`). 젤리 속 물체는 노드 지역 행렬(`setLocalMatrix`).

견주다가 three 길 버그를 찾아 고쳤다: 실행 틀이 `autoClear`를 끄고 그려 방 환경 맵의 면 두세 장이 검게 구워졌다 (티타늄 반사가 어둡고 얼룩졌다). 고치기 전 비교는 평균 1.35/255·8 넘는 픽셀 1.9%(티타늄 칸만), 고친 뒤가 표의 값이다. 남은 차이는 반투명 몸의 흐린 뒷배경(밉 사이 걸러 읽기)과 MSAA 가장자리다. 색인(`lib/render`·`lib/shading/wgsl`)에서 환경 맵을 빼 다른 콘텐츠 번들에 들지 않게 했다 (기차 gpu 길 102.7KB → 104.8KB, 늘어난 2KB는 뒷배경 읽기·텍스처 이름표 같은 render 층 공통 코드). 재질 WGSL은 Tint(`npm run test:gpu`)와 naga로 컴파일된다.

**spheres.** 30만 개(구 임포스터 + 도형 6가지 인스턴싱)를 CPU 격자로 컬링해 보이는 것만 인스턴스 버퍼 앞쪽에 모으는 틀을 그대로 옮겼다. 컬링 코드(`lib/culling`)는 두 길이 같이 쓰고, gpu 길은 칸 순서로 미리 끼운 인스턴스 칸을 `InstanceSet.data`에 옮긴다. 구는 사각형 하나에 광선-구 교차와 조각 깊이(`frag_depth`), 재질 표(툰·PBR·절차 무늬)와 거리 안개는 WGSL 한 조각으로 두 타입이 같이 쓴다. 새로 필요했던 것: 인스턴스 자유 값 의미 둘(`instanceTag` 2·`instanceData1` 4, 자리 14·15). 한 칸 바이트(구 24B·도형 40B)를 three 길과 같게 하려고 sRGB 바이트 셋과 재질 번호를 f32 정수로 묶어 넘긴다. 비교는 시작 자리(들판 전체)와 들판 안쪽 두 곳이고, 안쪽의 최대 148은 화소보다 작은 개체 몇 개의 가장자리다. 홀로그램 들판(`holo`)은 아직 three 길뿐이다. 다른 콘텐츠 gpu 번들이 2KB쯤 늘었는데(기차 104.8KB → 106.6KB) 공용 지오메트리·셰이더 덩이가 콘텐츠 사이에서 다시 나뉜 몫이다.

**planet.** 땅·바다는 공용 PBR에 콘텐츠 막을 단 재질 타입(`planet.ground`·`planet.sea`, `pbrCoatMaterial`, [../../lib/shading/wgsl.md](../../lib/shading/wgsl.md) "콘텐츠 막")이고, 붓 조각은 보로노이 조각(`voronoi`, 행성이 제 조각으로 등록한다)과 높이 그림·붓결 그림을 읽는다. 소품·숲·구름은 공용 PBR 메시와 인스턴스다. 새로 필요했던 것: 값 그림(`DataTexture`·`GpuDataTexture`, 반정밀도 높이 그림과 밉 달린 붓결 그림, [../../lib/texture.md](../../lib/texture.md) "값 그림"), three 없는 지형 메시·높이 그림(`lib/heightField/terrainData.ts`)과 소품 모양(`lib/props/shapes.ts`), 해 그림자의 `distance`·`softness`와 바뀔 때만 다시 그리기(`redraw: 'changed'`, [lib/render/shadows.md](../../lib/render/shadows.md) "그림자"). 편집기(지형 붓·오브젝트 모드)는 단계 7에서 gpu 길에도 이었다.

처음 비교는 평균 2.5/255·8 넘는 픽셀 16%였다. 나눠 끄며 찾은 것:

- 반투명 바다가 4% 밝았다: three 노드 재질은 반투명 출력에 알파를 한 번 더 곱한다 (`premultipliedAlpha`). 공용 PBR WGSL도 그렇게 했다.
- three 길 붓 조각의 버그: TSL `Loop`에 이름을 준 반복 변수를 `{ i }`로 받아 0이 되어, 보로노이가 둘레 27칸이 아니라 제 칸 하나만 봤다 (칸이 길쭉해지지 않고 경계 흐림이 없었다). 고쳐서 계획대로 등고선을 따라 길쭉하고 경계가 흐린 칸이 됐다. **three 길의 보이는 모습이 바뀐다** (`contents.json` `updated`를 고쳤다).
- 칸 난수가 칸마다 달랐다: 칸 점 자리를 실수 해시(`hash3`)에 넣어, 두 컴파일 결과의 한 ulp 차이에 값이 통째로 바뀌었다. 두 길 모두 칸 번호(정수)의 `pcg3d`로 바꿨다 (칸마다 색 차이의 무늬가 바뀌고, 고르기는 같다).
- 숲 그림자가 빠졌다: 바뀔 때만 다시 그리는 그림자가 잎 깊이 파이프라인을 기다리는 첫 프레임에 그려져 그대로 남았다. 빠진 그리기가 있으면 다음 프레임에 다시 그린다.

다른 콘텐츠 gpu 번들이 1.4KB쯤 늘었다 (기차 106.6KB → 108.2KB): 값 그림 코드(gpu 층)와, 행성이 소품 도형을 많이 써 공용 지오메트리 덩이가 따로 갈린 몫이다. 재질 WGSL 336벌은 Tint(`npm run test:gpu`)와 naga로 컴파일된다.

**overgrown.** 풀밭 섬, 돌·통나무, 묻힌 게임기와 붙어 자란 덩굴·덤불·버섯을 옮겼다. 게임기 모델은 메인 페이지와 함께 쓰는 공용 모델이라 three 없는 판(`lib/handheld/model.ts`, [../../lib/handheld.md](../../lib/handheld.md) "두 그리기 길")을 새로 지어 메인 페이지를 옮길 때도 쓴다. 새로 필요했던 것: 공용 PBR의 꼭짓점 막(`pbrWorld`, 잎·풀 바람)과 render 층 읽기 함수 `instanceTransform(v)`, 오일러 각 사원수 `quatFromEuler`, 해 그림자의 `range`·`fromOrigin`(three 길과 같은 빛 카메라). 모양·잎 인스턴스·붙어 자란 것은 three 없는 판을 따로 두고 시험으로 꼭짓점·행렬·색을 견준다.

처음 비교는 평균 0.71/255·8 넘는 픽셀 2.3%였고 거의 모두 그림자였다: three 길은 빛 카메라를 원점에서 해 쪽으로 6 물러나 (0, 0.5, 0)을 보는데, 공용 그림자는 둘레 가운데에서 물러났다. 같은 자리(`fromOrigin`)·앞뒤(`range`)를 주니 표의 값이다. 남은 차이는 풀·이끼 잎 가장자리(화소보다 작은 잎)다. 액정과 제목 스티커 그림은 확인 도구에 문서가 없어 두 길 모두 숨기고 견줬다 (로컬에서 눈으로 본다). 다른 콘텐츠 gpu 번들은 0.6KB쯤 늘었다 (render 층 머리·PBR 템플릿).

**sponza.** glTF 모델을 처음 옮겼다. three 없는 glTF 읽기(`lib/gltf`, [../../lib/gltf.md](../../lib/gltf.md))가 GLB를 노드·지오메트리·재질 값으로 짓고, 그림은 브라우저가 풀어 공용 PBR(바탕·노멀·금속성 거칠기, 알파 자르기, 양면)에 꽂는다. 새로 필요했던 것: 하늘 가림 기능(`SkyOcclusionFeature`, 16방향 깊이 그림 층 묶음, 패스 묶음 자리 5·6, 재질 머리의 `skyVisibility`, [../../lib/render/sceneReads.md](../../lib/render/sceneReads.md) "하늘 가림"), 깊이 보기의 면 고르기(`cull`)와 알파로 자르는 깊이 조각(재질 타입 `depthFragment`, PBR `fsDepth`), gpu 층 배열 깊이 텍스처(`texture-depth-array`, `arrayView`·`layerView`), 하늘 재질 타입 `sponza.sky`. 천 시뮬레이션 묶기(`SponzaCloth`)는 three를 빼 두 길이 자리·법선 배열을 넘긴다 (바꾸기 전 코드와 같은 메시를 풀어 자리·법선이 비트까지 같은지 봤다).

견주기는 그림을 뺀 같은 모델(`withoutTextures`)을 두 길로 그려서 한다 (Node에 그림 풀기가 없다): 시작 자리와 마당에서 뚫린 지붕을 올려다본 자리 둘. 처음 비교부터 표의 값이었고, 하늘 가림을 gpu 길만 끄면 평균 47/255라 두 길 모두 가림이 든 화면이다. 그림이 든 화면·천·후처리는 브라우저에서 봐야 한다. 모델(21MB)은 저장소에 없어 `SPONZA_GLB`(기본 /tmp/assets/sponza.glb)에 받아 둔 때만 견준다. 다른 콘텐츠 gpu 번들은 2KB쯤 늘었다 (render 층 머리의 하늘 가림 읽기, 패스 묶음). 재질 WGSL 496벌은 Tint와 naga로 컴파일된다.

**sausage.** 뼈로 움직이고 셰이프 키로 표정을 짓는 캐릭터를 처음 옮겼다. 새로 필요했던 것: scene 층 `SkinnedMesh`·`Skeleton`과 셰이프 키 `MorphTargets`([../../lib/scene.md](../../lib/scene.md) "뼈와 셰이프 키"), render 층의 프레임 뼈 행렬(그룹 3 자리 1 저장 버퍼, 객체 칸 `flags.y`)과 조립한 `modelMatrix(v)`가 스킨 행렬이 되는 머리 (공용 툰·외곽선이 고치지 않고 뼈를 따른다), glTF 읽기의 스킨·모프·성긴 접근자. 법선은 three 붙어 묶음과 같게 메시 월드 행렬의 법선 행렬로 한 번 더 옮긴다 (몸을 늘이는 캐릭터라 이것이 없으면 음영이 다르다). 셰이프 키는 무게가 바뀐 프레임에 CPU에서 쓴다 (GPU 모프는 그룹이 모자라 뒤로 미뤘다).

처음 비교부터 표의 값이었다: 시작 자리, 손 흔들며 입 벌린 자세, 얼굴 가까이 셋 모두 최대 차이 1~2/255. 뼈 번호를 실수로 바꾸기 전에는 한 흐름에 정수·실수 배열을 섞을 수 없어 캐릭터가 빠졌다 (평균 3.5). 다른 콘텐츠 gpu 번들은 0.9KB쯤 늘었다 (머리의 뼈 읽기, 뼈 버퍼). 재질 WGSL 736벌(뼈 흐름 포함)은 Tint와 naga로 컴파일된다.

**scenes.** 편집기에서 만든 씬을 그리는 실행기를 옮겼다. 새 그림 기능은 없다: 기본 도형은 `lib/geometry`, 공용 소품은 행성 때 만든 `propParts`, 모델 파일은 Sponza·소시지 때 만든 glTF 읽기를 쓴다. Sponza에 있던 glTF 그림 풀기를 `lib/gltf`의 `gltfTextures`·`decodeImage`로 옮겨 씬 실행기와 함께 쓴다. 두 길이 같은 `SceneObjectView` 꼴이라 오브젝트 더하기·빼기·속성(`SceneObjects`)은 그대로다. 편집기는 단계 7에서 gpu 길에도 이었다.

저장된 씬 파일이 아직 없어 확인 도구가 시험 씬을 짓는다 (기본 도형 여섯, 집·소나무·바위, 씬 재질 둘, 그림을 뺀 소시지 의자). 처음 비교부터 표의 값이었다. 소시지 gpu 번들은 1.2KB 늘었다 (glTF 그림 풀기가 같은 조각에 들었다). 다른 콘텐츠는 그대로다.

**meadow.** 잔디·비·번개·하늘 텔레비전·거인·캠코더 화면을 옮겼다. 새로 필요했던 것: scene 층 `Mesh.instanceCount`(인스턴스 버퍼 없이 그만큼 그리고 셰이더가 `v.instanceIndex`로 갈라 쓴다. 잔디 격자 셋 약 21만 8천 칸과 비), 텔레비전 부품의 three 없는 판(`lib/tv/tvParts.ts`, 시험으로 꼭짓점·법선을 견줌), 캠코더 HUD를 체인 끝의 덧입히기 모듈로 그리는 gpu판(three 길은 화면을 덮는 층). 두 길이 함께 쓰는 꼭짓점 배열·잔디 격자·비가 흐른 거리·글자 아틀라스는 `graphics/look.ts`·`hudAtlas.ts`로 뺐다. 땅 높이·너울 WGSL은 `MEADOW` 값으로 짓는다.

견주기는 시작 자리에서 번개가 친 프레임을 위를 본 자리와 발치를 본 자리 둘로 그려서 한다 (후처리·HUD 없이). 처음 비교부터 표의 값이었다. HUD는 three 길 층이 글자 아틀라스에 DOM을 써 Node에서 그릴 수 없어, gpu판만 검은 화면 위 도형·REC 점을 본다 (글자는 브라우저에서). 재질 WGSL 844벌은 Tint와 naga로 컴파일된다. 다른 콘텐츠 gpu 번들은 0.1KB 안쪽으로 그대로다.
