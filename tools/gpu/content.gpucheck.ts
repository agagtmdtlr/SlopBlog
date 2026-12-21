import { describe, expect, it, vi } from 'vitest';
import { compareContent, type ContentCase } from './contentCompare';
import { loadDawn } from './headless';
import type { FrameView } from '../../src/runtime/frame';
import { TUNED as TRAIN } from '../../src/content/train/tuning';
import { cameraView as trainCamera } from '../../src/content/train/world';
import { giantHandView } from '../../src/content/giant-hand';
import { materialsView } from '../../src/content/materials';
import { spheresEnvironment } from '../../src/content/spheres';
import { fieldSpec, splitField } from '../../src/content/spheres/field';
import { buildSphereField } from '../../src/content/spheres/objects/sphereField';
import { TUNED as SPHERES } from '../../src/content/spheres/tuning';
import { FlyCamera } from '../../src/lib/camera/flyCamera';
import { OrbitCamera } from '../../src/lib/camera/orbitCamera';
import { normalize } from '../../src/lib/math/math';
import { savedTerrain } from '../../src/content/planet/objects/terrain';
import { TUNED as PLANET } from '../../src/content/planet/tuning';
import { TUNED as OVERGROWN } from '../../src/content/overgrown/tuning';
import { SPONZA_FLY, SPONZA_START, sponzaEnvironment } from '../../src/content/sponza';
import { TUNED as SPONZA } from '../../src/content/sponza/tuning';
import { parseGlb, withoutTextures } from '../../src/lib/gltf';
import { SausageActor } from '../../src/content/sausage/actor';
import { TUNED as SAUSAGE } from '../../src/content/sausage/tuning';
import { orbitOf, sceneEnvironment, type SceneTuning } from '../../src/content/scenes';
import { SceneObjects } from '../../src/content/scenes/objects';
import { newModelObject, newSceneFile, newSceneObject, readSceneFile, sceneFilePath, scenePages, SceneObjectBook, type SceneShape } from '../../src/lib/sceneFile';
import { defineTuning } from '../../src/lib/tuning';
import { meadowFrameInput } from '../../src/content/meadow';
import { MeadowWorld, MEADOW_GROUND_COLOR } from '../../src/content/meadow/world';
import { FirstPersonCamera } from '../../src/content/meadow/firstPersonCamera';
import { MEADOW_CENTER } from '../../src/content/meadow/objects/meadowTerrain';
import { PLAYER_RADIUS } from '../../src/lib/character/player';


/** 기차의 카메라·빛 (`TrainContent.render`와 같다) */
function trainView(aspect: number): FrameView {
  const e = TRAIN.environment;
  return { camera: trainCamera(aspect), environment: { lightDirection: e.sunDirection, lightColor: [1, 1, 1], skyColor: e.sky, groundColor: e.sky, background: e.sky } };
}

/**
 * 옮긴 콘텐츠마다 같은 장면을 두 길로 그려 캔버스 픽셀을 견준다 (결정 N8, 포팅 단계 6, docs/lib/render/post.md "확인").
 * 기준: 평균 차이 1/255 아래, 8/255를 넘는 픽셀 1% 아래. 콘텐츠를 옮기면 여기에 한 줄을 더하고 결과를 docs/plans/webgpuPort/results.md에 적는다.
 */
const CASES: ContentCase[] = [
  {
    name: 'train',
    view: trainView,
    async three(graphics) {
      const { TrainLayer } = await import('../../src/content/train/graphics/trainLayer');
      graphics.addLayer(new TrainLayer());
    },
    async gpu(render) {
      const { TrainGpuScene } = await import('../../src/content/train/graphics/gpu/trainGpuScene');
      return new TrainGpuScene(render);
    },
  },
  {
    name: 'giant-hand',
    view: () => giantHandView(),
    async three(graphics) {
      const { BlockoutLayer } = await import('../../src/content/giant-hand/graphics/blockoutLayer');
      graphics.addLayer(new BlockoutLayer());
    },
    async gpu(render) {
      const { BlockoutGpuScene } = await import('../../src/content/giant-hand/graphics/gpu/blockoutGpuScene');
      return new BlockoutGpuScene(render);
    },
  },
  {
    // 시계를 멈춰 두 길의 칸 돌림·흐르는 무늬를 맞춘다. 이름표는 그림 그릴 문서가 없어 두 길 모두 뺀다
    name: 'materials',
    view: (aspect) => materialsView(aspect),
    async three(graphics) {
      const { MaterialsLayer } = await import('../../src/content/materials/graphics/materialsLayer');
      graphics.addLayer(new MaterialsLayer(fakeCanvas(), { labels: false }));
    },
    async gpu(render) {
      const { MaterialsGpuScene } = await import('../../src/content/materials/graphics/gpu/materialsGpuScene');
      const scene = new MaterialsGpuScene(render, fakeCanvas(), { labels: false });
      return { sync: () => scene.sync(materialsView(1.5).camera), dispose: () => scene.dispose() };
    },
    viewGpu: (aspect) => materialsView(aspect, CLAY_VIEW_LIGHT),
    frozenClock: true,
  },
  {
    // 시작 자리(공간 바깥 +Z에서 가운데를 본다)의 들판 전체. 도형은 씬 시간 0 자세
    name: 'spheres',
    view: () => spheresView(),
    async three(graphics) {
      const { SphereLayer } = await import('../../src/content/spheres/graphics/sphereLayer');
      const { ShapeLayer } = await import('../../src/content/spheres/graphics/shapeLayer');
      const field = spheresField();
      graphics.addLayer(new SphereLayer(field.spheres, fakeCanvas()));
      graphics.addLayer(new ShapeLayer(field.shapes, fakeCanvas()));
    },
    async gpu(render) {
      const { SpheresGpuScene } = await import('../../src/content/spheres/graphics/gpu/spheresGpuScene');
      const scene = new SpheresGpuScene(render, fakeCanvas(), spheresField());
      return { sync: () => scene.sync(spheresView().camera, 0) };
    },
  },
  {
    // 들판 안쪽 가까이 (큰 개체의 재질 무늬·툰·안개를 본다)
    name: 'spheres-close',
    view: () => spheresView(SPHERES_CLOSE_Z),
    async three(graphics) {
      const { SphereLayer } = await import('../../src/content/spheres/graphics/sphereLayer');
      const { ShapeLayer } = await import('../../src/content/spheres/graphics/shapeLayer');
      const field = spheresField();
      graphics.addLayer(new SphereLayer(field.spheres, fakeCanvas()));
      graphics.addLayer(new ShapeLayer(field.shapes, fakeCanvas()));
    },
    async gpu(render) {
      const { SpheresGpuScene } = await import('../../src/content/spheres/graphics/gpu/spheresGpuScene');
      const scene = new SpheresGpuScene(render, fakeCanvas(), spheresField());
      return { sync: () => scene.sync(spheresView(SPHERES_CLOSE_Z).camera, 0) };
    },
  },
  {
    // 시작 구도(마을 쪽). 시계를 멈춰 구름·물결을 맞추고, 후처리(미니어처 흐림·수채화)는 빼고 장면만 견준다
    name: 'planet',
    view: () => planetView(),
    frozenClock: true,
    async three(graphics) {
      const { PlanetLayer } = await import('../../src/content/planet/graphics/planetLayer');
      graphics.addLayer(new PlanetLayer(savedTerrain()));
    },
    async gpu(render) {
      const { PlanetGpuScene } = await import('../../src/content/planet/graphics/gpu/planetGpuScene');
      const scene = new PlanetGpuScene(render, savedTerrain());
      return { sync: () => scene.sync(normalize(PLANET.light.sunDirection) as [number, number, number]) };
    },
  },
  {
    // 액정·제목 스티커 그림은 그릴 문서가 없어 두 길 모두 숨긴다. 바람은 멈춘 자리(세기 0)
    name: 'overgrown',
    view: () => overgrownView(),
    async three(graphics) {
      const { OvergrownLayer } = await import('../../src/content/overgrown/graphics/overgrownLayer');
      graphics.addLayer(new OvergrownLayer(graphics, { pictures: false }));
    },
    async gpu(render) {
      const { OvergrownGpuScene } = await import('../../src/content/overgrown/graphics/gpu/overgrownGpuScene');
      const scene = new OvergrownGpuScene(render, null);
      return { sync: () => scene.sync(overgrownView()), dispose: () => scene.dispose() };
    },
  },
];

/**
 * Sponza 모델 (리소스 `sponza/model`, 21MB라 저장소에 없다): `SPONZA_GLB`(기본 /tmp/assets/sponza.glb)에 받아 둔 것이 있으면 견준다.
 * Node에는 그림 풀기가 없어 두 길 모두 그림을 뺀 같은 모델로 그린다 (재질 값·그림자·하늘 가림·하늘을 견준다).
 */
const SPONZA_GLB = await (async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const path = process.env.SPONZA_GLB ?? '/tmp/assets/sponza.glb';
  if (!existsSync(path)) return null;
  const raw = readFileSync(path);
  return withoutTextures(parseGlb(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer));
})();

if (SPONZA_GLB) {
  const glb = SPONZA_GLB;
  // 시작 자리(아트리움 한쪽 끝 눈높이)와 마당 가운데에서 뚫린 지붕(하늘·해 쪽 벽)을 올려다본 자리.
  // 천은 멈추고 후처리(블룸·HDR 카메라)는 빼고 장면만 견준다 (재질이 ACES로 누른다)
  const spots: [name: string, at?: { position: [number, number, number]; yaw: number; pitch: number }][] = [
    ['sponza'],
    ['sponza-sky', { position: [2, 1.7, 0.5], yaw: -2.2, pitch: 0.75 }],
  ];
  for (const [name, at] of spots) {
    CASES.push({
      name,
      view: () => sponzaView(at),
      async three(graphics) {
        const { SponzaLayer } = await import('../../src/content/sponza/graphics/sponzaLayer');
        const { SponzaSky } = await import('../../src/content/sponza/graphics/skyDome');
        graphics.addLayer(new SponzaSky());
        const layer = new SponzaLayer((e) => { throw e; }, { source: glb.slice(0), cloth: false });
        graphics.addLayer(layer);
        await layer.ready;
      },
      async gpu(render) {
        const { SponzaGpuScene } = await import('../../src/content/sponza/graphics/gpu/sponzaGpuScene');
        const scene = new SponzaGpuScene(render, { source: async () => glb.slice(0), decode: null, cloth: false, onError: (e) => { throw e; } });
        await scene.ready;
        return { sync: () => scene.sync(sponzaView(at), false), dispose: () => scene.dispose() };
      },
    });
  }
}

/**
 * 소시지 모델 둘 (리소스 `sausage/model`·`sausage/chair`): `SAUSAGE_MODEL`·`SAUSAGE_CHAIR`(기본 /tmp/assets/<해시>.glb)에 받아 둔 것이 있으면 견준다.
 * 뼈·셰이프 키를 움직인 자세 하나(팔 들고 입 벌림)와 기본 자세를 그린다.
 */
const SAUSAGE_GLB = await (async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const model = process.env.SAUSAGE_MODEL ?? '/tmp/assets/5220eb817102ff253f3cbed6940a2eb304d48bcb2ec00d0b09e4f208cf1a0518.glb';
  const chair = process.env.SAUSAGE_CHAIR ?? '/tmp/assets/eaad5ef7390a6fa0ed7f55a4a89616b3e3086f1fbee8b0370cb98ca464764fba.glb';
  if (!existsSync(model) || !existsSync(chair)) return null;
  const read = (path: string) => {
    const raw = readFileSync(path);
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
  };
  return { model: read(model), chair: read(chair) };
})();

if (SAUSAGE_GLB) {
  const glb = SAUSAGE_GLB;
  const poses: [name: string, pose: (actor: SausageActor) => void, distance?: number][] = [
    ['sausage', () => {}],
    // 몸짓 하나를 중간까지 풀고 입 모양을 넣은 자세 (뼈·셰이프 키·늘이기)
    ['sausage-pose', (actor) => {
      actor.play('wave');
      actor.sing('A');
      for (let i = 0; i < 40; i++) actor.step(1 / 60);
    }],
    // 얼굴 가까이 (하이라이트·외곽선 굵기·입 안)
    ['sausage-close', (actor) => {
      actor.sing('O');
      for (let i = 0; i < 20; i++) actor.step(1 / 60);
    }, 1.7],
  ];
  for (const [name, pose, distance] of poses) {
    const actorFor = () => {
      const actor = new SausageActor();
      pose(actor);
      return actor;
    };
    CASES.push({
      name,
      view: () => sausageView(distance),
      async three(graphics) {
        const { SausageLayer } = await import('../../src/content/sausage/graphics/sausageLayer');
        const layer = new SausageLayer(graphics.canvas, (e) => { throw e; }, { model: glb.model.slice(0), chair: glb.chair.slice(0) });
        graphics.addLayer(layer);
        await layer.ready;
        layer.sync(actorFor());
      },
      async gpu(render) {
        const { SausageGpuScene } = await import('../../src/content/sausage/graphics/gpu/sausageGpuScene');
        const scene = new SausageGpuScene(render, { model: async () => glb.model.slice(0), chair: async () => glb.chair.slice(0) }, (e) => { throw e; });
        await scene.ready;
        const actor = actorFor();
        return {
          sync: () => {
            scene.sync(actor);
            scene.update(sausageView(distance), render.gpu.canvas.height);
          },
          dispose: () => scene.dispose(),
        };
      },
    });
  }
}

/**
 * 씬 실행기 (scenes): 기본 도형 여섯, 공용 소품, 씬 재질 둘, 모델 파일 하나(소시지 의자, 그림 없이)를 놓은 시험 씬.
 * 저장된 씬 파일이 아직 없어 시험이 씬 파일을 짓는다. 모델은 three 길이 주소로 받으므로 `GLTFLoader.loadAsync`를 의자 바이트 읽기로 바꿔 둔다.
 */
const SCENE_CHAIR = SAUSAGE_GLB && withoutTextures(parseGlb(SAUSAGE_GLB.chair));
function sceneSetup(id: string) {
  let objects0 = 1;
  const place = (kind: SceneShape, at: [number, number, number], material = 'default', shape: Record<string, number> = {}, rotate: [number, number, number] = [0, 0, 0], size = 1) => {
    const object = newSceneObject(kind, `${kind.toLowerCase()}-${objects0++}`, at, material);
    object.pose = [...at, ...rotate, size, size, size];
    return { ...object, shape: { ...object.shape, ...shape } };
  };
  const objects = [
    place('box', [-2.2, 0.5, 0], 'clay', {}, [0, 30, 0]),
    place('sphere', [-0.7, 0.5, 0.4], 'metal', { detail: 24 }),
    place('cylinder', [0.8, 0.5, -0.2], 'default', { top: 0.5 }),
    place('cone', [2.2, 0.5, 0.3], 'clay', {}, [0, 0, 15]),
    place('torus', [-1.4, 0.15, 1.8], 'metal', { thickness: 0.2 }),
    place('plane', [1.2, 0.01, 1.8], 'clay', {}, [0, 20, 0], 1.5),
    place('house', [-2.5, 0, -2.5], 'clay'),
    place('pine', [0, 0, -2.8], 'default'),
    place('rock', [2.5, 0, -2.2], 'metal', { seed: 3 }),
    ...(SCENE_CHAIR ? [{ ...newModelObject('sausage/chair', 'chair', [0.2, 0, 1.6]), pose: [0.2, 0, 1.6, 0, -35, 0, 1.4, 1.4, 1.4] }] : []),
  ];
  const file = readSceneFile({
    ...newSceneFile('비교 씬'),
    camera: { fovY: 45, position: [5.5, 4.2, 7.5], target: [0, 0.6, 0] },
    materials: [
      { id: 'clay', label: '흙', color: [0.78, 0.46, 0.32], roughness: 0.85, metalness: 0 },
      { id: 'metal', label: '쇠', color: [0.62, 0.66, 0.72], roughness: 0.35, metalness: 0.9 },
    ],
    objects,
  });
  const book = new SceneObjectBook(file.objects);
  const tuning: SceneTuning = defineTuning(id, sceneFilePath(id), scenePages(file, sceneFilePath(id), book), {});
  const view = (aspect: number): FrameView => {
    void aspect;
    const camera = orbitOf(tuning.values.camera);
    const distance = camera.distance;
    return { camera: camera.view(tuning.values.camera.fovY, distance * 0.005, Math.max(distance, tuning.values.ground.size) * 60), environment: sceneEnvironment(tuning.values.light) };
  };
  return { tuning, book, view };
}

/** 모델이 다 놓일 때까지 (모델 오브젝트의 경계가 생길 때까지) 기다린다 */
async function untilModel(bounds: (id: string) => unknown): Promise<void> {
  if (!SCENE_CHAIR) return;
  for (let i = 0; i < 200 && !bounds('chair'); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  if (!bounds('chair')) throw new Error('씬 모델이 놓이지 않았다');
}

{
  const three = sceneSetup('gpucheck-scene-three');
  const gpu = sceneSetup('gpucheck-scene-gpu');
  CASES.push({
    name: 'scenes',
    view: three.view,
    async three(graphics) {
      const { SceneLayer } = await import('../../src/content/scenes/graphics/sceneLayer');
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: InstanceType<typeof GLTFLoader>) {
        return this.parseAsync(SCENE_CHAIR!.slice(0), '');
      });
      const layer = new SceneLayer(three.tuning);
      graphics.addLayer(layer);
      new SceneObjects(three.tuning, three.book, layer);
      await untilModel((id) => layer.bounds(id)).finally(() => load.mockRestore());
    },
    async gpu(render) {
      const { SceneGpuScene } = await import('../../src/content/scenes/graphics/gpu/sceneGpuScene');
      const scene = new SceneGpuScene(render, () => gpu.tuning.values.ground, null, async () => SCENE_CHAIR!.slice(0));
      const objects = new SceneObjects(gpu.tuning, gpu.book, scene);
      await untilModel((id) => scene.bounds(id));
      return {
        sync: () => scene.sync(),
        dispose: () => {
          objects.dispose();
          scene.dispose();
        },
      };
    },
  });
}

/**
 * 초원 (meadow): 시작 자리에서 번개가 친 뒤의 한 프레임. 위를 본 자리(하늘 텔레비전·줄·번짐·번개·비·거인)와 발치를 본 자리(잔디·땅) 둘.
 * 후처리와 캠코더 HUD는 빼고 견준다 (모듈은 post.gpucheck가 견주고, HUD 글자는 DOM이 필요하다).
 */
function meadowSetup(pitch: number) {
  const world = new MeadowWorld();
  for (let i = 0; i < 4000 && !(world.lightning.current && world.lightningFlash() > 0.3); i++) world.fixedStep(1 / 60, { direction: [0, 0, 0] });
  const camera = new FirstPersonCamera(world.player.position, MEADOW_CENTER, PLAYER_RADIUS);
  camera.pitch = pitch;
  for (let i = 0; i < 30; i++) camera.follow(world.interpolatedPlayerPosition(1), 1 / 30);
  const input = meadowFrameInput(world, 1);
  const view = (): FrameView => ({ camera: camera.view, environment: world.environment(1) });
  return { input, view };
}
for (const [name, pitch] of [['meadow', 0.32], ['meadow-grass', -0.35]] as const) {
  const setup = meadowSetup(pitch);
  CASES.push({
    name,
    view: setup.view,
    async three(graphics) {
      const { MeadowLayers } = await import('../../src/content/meadow/graphics/meadowLayers');
      new MeadowLayers(graphics, MEADOW_GROUND_COLOR, false).set(setup.input);
    },
    async gpu(render) {
      const { MeadowGpuScene } = await import('../../src/content/meadow/graphics/gpu/meadowGpuScene');
      const scene = new MeadowGpuScene(render, MEADOW_GROUND_COLOR);
      return { sync: () => scene.sync(setup.input, setup.view(), render.gpu.canvas.height), dispose: () => scene.dispose() };
    },
  });
}

/** 소시지 방의 시작 카메라·빛 (`SausageContent.render`와 같다: 빛은 카메라와 함께 돈다) */
function sausageView(distance = 5.4): FrameView {
  const e = SAUSAGE.environment;
  const camera = new OrbitCamera({ target: [0, distance < 3 ? 1.45 : 0.98, 0.05], distance, minDistance: 1.6, maxDistance: 8, yaw: -0.25, pitch: 0.16, minPitch: 0.03 });
  const [x, y, z] = e.lightDirection;
  const c = Math.cos(camera.yaw);
  const s = Math.sin(camera.yaw);
  return {
    camera: camera.view(e.fovDegrees, 0.05, 40),
    environment: { lightDirection: normalize([x * c + z * s, y, z * c - x * s]), lightColor: [1, 1, 1], skyColor: e.background, groundColor: e.background, background: e.background },
  };
}

/** Sponza 시작 카메라·빛 (`SponzaContent.render`와 같다) */
function sponzaView(at: { position: [number, number, number]; yaw: number; pitch: number } = SPONZA_START): FrameView {
  const camera = new FlyCamera(at.position, SPONZA_FLY);
  camera.yaw = at.yaw;
  camera.pitch = at.pitch;
  return { camera: camera.view(0, SPONZA.environment.fovDegrees, 120), environment: sponzaEnvironment() };
}

/** 이끼 낀 게임기의 시작 카메라·빛 (`OvergrownContent`와 같다) */
function overgrownView(): FrameView {
  const l = OVERGROWN.light;
  const camera = new OrbitCamera({ target: [0, 0.71, 0], distance: 7.9, minDistance: 3, maxDistance: 11, yaw: -0.68, pitch: 0.46, minPitch: 0.06, maxPitch: 1.3 });
  return {
    camera: camera.view(OVERGROWN.camera.fovDegrees, 1, 30),
    environment: { lightDirection: normalize(l.sunDirection), lightColor: l.sunColor, skyColor: l.sky, groundColor: l.ground, background: l.background },
  };
}

/** 작은 행성의 시작 카메라·빛 (`PlanetContent`와 같다) */
function planetView(): FrameView {
  const l = PLANET.light;
  const camera = new OrbitCamera({ target: [0, 0, 0], distance: 5.2, minDistance: 1.8, maxDistance: 10, yaw: 0.5, pitch: 0.45, minPitch: -1.45, maxPitch: 1.45 });
  return {
    camera: camera.view(PLANET.camera.fovDegrees, 0.05, 40),
    environment: { lightDirection: normalize(l.sunDirection), lightColor: l.sunColor, skyColor: l.sky, groundColor: l.ground, background: l.background },
  };
}

/** 들판 안쪽 카메라의 z */
const SPHERES_CLOSE_Z = 150;

/** 구체 들판의 배치 (튜닝 값 그대로) */
function spheresField() {
  return splitField(buildSphereField(fieldSpec()));
}

/** 구체 들판의 시작 카메라·빛 (`SpheresContent.render`와 같다) */
function spheresView(z = SPHERES.field.halfSize + 40): FrameView {
  const e = SPHERES.environment;
  return { camera: new FlyCamera([0, 0, z]).view(0, e.fovDegrees, e.far), environment: spheresEnvironment() };
}

/** 재질 격자의 gpu 길 프레임 빛 (`CLAY_LIGHT`와 같다, 이 파일이 gpu 모듈을 미리 가져오지 않게 적어 둔다) */
const CLAY_VIEW_LIGHT = { lightColor: [1.7, 1.7, 1.7], skyColor: [0.5, 0.52, 0.56], groundColor: [0.12, 0.12, 0.13] } as const;

/** 눌림 처리만 다는 화면 없는 캔버스 */
function fakeCanvas(): HTMLCanvasElement {
  return { width: 192, height: 128, clientWidth: 192, clientHeight: 128, style: {}, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
}

const dawn = await loadDawn();

describe.skipIf(!dawn)('옮긴 콘텐츠: three 길과 gpu 길의 캔버스 픽셀', () => {
  for (const test of CASES) {
    it(test.name, async () => {
      const clock = test.frozenClock ? vi.spyOn(performance, 'now').mockReturnValue(5000) : null;
      const result = await compareContent(test).finally(() => clock?.mockRestore());
      console.log(`${test.name}: 평균 ${result.mean.toFixed(3)} 최대 ${result.max} 8 넘음 ${(result.over * 100).toFixed(2)}% 밝기 ${result.level.toFixed(1)} 그리기 ${result.draws}`);
      if (result.errors.length) console.log(result.errors.join("\n").slice(0, 3000));
      expect(result.errors).toEqual([]);
      expect(result.mean).toBeLessThan(1);
      expect(result.over).toBeLessThan(0.01);
    }, 60_000);
  }
});
