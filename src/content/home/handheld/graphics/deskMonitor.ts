import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  Group,
  type Intersection,
  LinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector2,
  Vector3,
  RenderTarget,
} from 'three';
import type { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { homeNodeShaders } from './pbr';
import { homeMaterial } from './homeMaterial';
import { homeMaterialSpec, type HomeMaterialSpec } from '../look/homeMaterial';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import type { HandheldControl } from './handheldModel';
import { ROOM_BOOST } from './materials';
import { SCREEN_SAMPLE, averageLinearColor } from './screenLight';
import { drawPlayButton, playButtonAt } from '../playButton';
import { TUNED } from '../tuning';
import { canvasTexture } from './canvasTexture';
import { newCanvas } from '../../canvasArt';

/**
 * 책상 위 17인치급 CRT 모니터 (2026-12-10 사용자 요청, docs/content/home/crtMonitor.md). 메인 페이지의 주인공 장치다:
 * 피사계 심도·먼지 초점이 모니터를 따라가고, 화면에 지금 콘텐츠의 미리 보기가 나온다.
 * 모델은 Blender 스크립트(`tools/blender/crtMonitor.py`)로 만든 리소스 `handheld/crt-monitor`다
 * (메시 `crt_case` 케이스·받침·버튼, `crt_screen` 볼록한 화면 유리).
 *
 * 화면(`crt_screen`)은 렌더 타깃(`screen.target`)을 그대로 입힌다. 모델의 UV는 보이는 화면 네 모서리에 0~1로 깔려 있고
 * 곡면을 따라 고르게 퍼진다. glTF는 v가 위에서 아래로 가고, WebGPU 렌더 타깃도 읽을 때 v = 0이 위 행이라 uv를 뒤집지 않는다.
 * 그래서 `screen.scene`을 `screen.camera`로 그리면 화면 위아래·좌우가 그대로 모니터에 나온다.
 * 누른 자리는 메시 uv(v 아래로)를 `screenUv`가 v 위로 바꿔 넘긴다 (플레이 버튼·로파이 포인터가 쓰는 방향).
 *
 * 모델은 미터 단위, glTF y 위·앞이 +z다. 월드 1 = 9cm로 키우고 눕힌 책상 판(z 위)에 세운다. 원점은 받침 바닥 가운데.
 * 세운 뒤 그룹 좌표는 Blender 좌표와 같다 (x 오른쪽, −y 앞, z 위) — 아래 `SHAPE`의 값이 그 좌표다.
 */
export const MONITOR = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 렌더 타깃 크기 (보이는 화면 4:3) */
  targetSize: [640, 480] as const,
  /** 케이스 색 (밝은 회백색 플라스틱) */
  caseColor: [0.9, 0.86, 0.78] as const,
  /**
   * 케이스가 스스로 내는 옅은 빛 (선형). 어두운 남색 방 빛만 받으면 회백색이 짙은 파랑으로 보여, 화면에서 새어 나온 빛을
   * 받는 셈으로 중립색을 조금 더한다 (2026-12-11)
   */
  caseFill: [0.012, 0.011, 0.01] as const,
  roughness: 0.45,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (이어폰의 `roomBoost`와 같은 꾀) */
  roomBoost: ROOM_BOOST.monitor,
  /**
   * 화면 빛이 앞 책상에 번지는 자국 (2026-12-10 저녁 방): 크기(월드), 늘 있는 푸른 바탕빛.
   * 세기(화면 평균색에 곱함)는 튜닝 `screenLight.deskGlow`다 (편집기 "모니터 화면 빛 → 책상 번짐", 2026-12-17 광원 구조 개선으로 뺐다)
   */
  glow: { width: 8, depth: 6, base: [0.03, 0.045, 0.08] as const },
} as const;

/**
 * 뒤 몸통 윗면 (미터, 그룹 좌표): 앞·뒤 끝의 y, 그곳의 윗면 높이 z와 반폭. `tools/blender/crtMonitor.py`의 `back` 몸통(`TUBE_*`)과 맞춘다.
 * 위에 태엽 양철 로봇(`deskRobot.ts`)이 서고, 테스트가 로봇 자리를 이것으로 잰다
 */
export const MONITOR_TOP = {
  front: { y: 0.116, z: 0.41, halfWidth: 0.15 },
  back: { y: 0.4, z: 0.4, halfWidth: 0.125 },
} as const;

/** 모델 모양 (미터, 그룹 좌표 = Blender 좌표). `tools/blender/crtMonitor.py`의 치수와 맞춘다 */
const SHAPE = {
  /** 보이는 화면 가운데 (유리 곡면의 가운데 쯤) */
  screenCenter: [0, -0.03, 0.289],
  /** 구도 윤곽용 꼭짓점: 앞 베젤 네 귀, 뒤 몸통 네 귀, 받침 네 귀 */
  outline: [
    ...[-1, 1].flatMap((sx) => [0.075, 0.445].map((z) => [sx * 0.2025, -0.0325, z])),
    ...[-1, 1].flatMap((sx) => [0.12, 0.34].map((z) => [sx * 0.125, 0.4, z])),
    ...[-1, 1].flatMap((sx) => [-0.035, 0.215].map((y) => [sx * 0.15, y, 0])),
  ],
  /** 아래 띠의 버튼 자리 (x 범위, z 범위) → 게임기와 같은 동작 */
  buttons: [
    { control: 'left', x: [0.01, 0.065], z: [0.097, 0.123] },
    { control: 'right', x: [0.065, 0.12], z: [0.097, 0.123] },
    { control: 'start', x: [0.142, 0.168], z: [0.099, 0.121] },
    { control: 'select', x: [-0.139, -0.078], z: [0.106, 0.114] },
  ] as { control: HandheldControl; x: [number, number]; z: [number, number] }[],
} as const;

/** 모니터 화면에 그릴 것: 이 장면을 이 카메라로 `target`에 그린다 (`render`) */
export interface MonitorScreen {
  readonly target: RenderTarget;
  /** 화면 내용 장면. 카메라는 x −0.5~0.5, y −0.375~0.375(4:3)를 본다 */
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  /** 지금 화면 그림의 평균색 (선형). 화면 빛(`screenLight.ts`)의 색이다 */
  readonly average: Color;
}

/**
 * 직접 그리는 작은 4:3 픽셀 그림 (왼쪽 모니터의 로파이, `lofiLoop.ts`). 큰 화면 캔버스에 다시 그리지 않고 이 캔버스를 그대로
 * 텍스처로 올려 CRT 셰이더가 가장 가까운 픽셀로 키워 읽는다. 화면 평균색도 그림을 읽지 않고 `average`로 받는다
 * (2026-12-15 휴대폰 트레이스: 장마다 640×480 다시 그리기·업로드와 평균색 읽기가 한 번에 40~90ms였다, docs/lib/profiler/bottlenecks.md)
 */
export interface MonitorPixels {
  readonly canvas: HTMLCanvasElement;
  /** 지금 그림의 평균색 (선형 RGB) */
  average(): readonly [number, number, number];
}

/** 화면에 띄울 미리 보기 (그림, 영상, 직접 그리는 캔버스·픽셀 그림). 없으면 빈 화면. 캔버스는 픽셀 그림이라 키울 때 번지지 않게 그린다 */
export type MonitorSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | MonitorPixels | null;

const isPixels = (source: MonitorSource): source is MonitorPixels => source !== null && 'average' in source && 'canvas' in source;

export interface DeskMonitor {
  readonly group: Group;
  readonly loaded: Promise<void>;
  readonly screen: MonitorScreen;
  /** 누를 수 있는 메시 (모델을 불러온 뒤 채워진다) */
  readonly pickables: Mesh[];
  /** 그룹 좌표의 구도 윤곽 꼭짓점 (월드 단위, x y z를 이어 놓은 배열) */
  readonly outline: readonly number[];
  /** 그룹 좌표의 화면 가운데 (월드 단위) */
  readonly screenCenter: Vector3;
  /** 누른 곳이 화면이나 버튼이면 그 동작 */
  controlAt(hit: Intersection): HandheldControl | null;
  /** 누른 곳이 화면이면 화면 자리(u 왼쪽 → 오른쪽, v 아래 → 위, 0~1)를 `out`에 적고 true */
  screenUv(hit: Intersection, out: Vector2): boolean;
  /** 화면에 띄울 미리 보기를 바꾼다. 바꿀 때 잠깐 화면이 번쩍인다 */
  show(source: MonitorSource): void;
  /** 화면 오른쪽 아래 플레이 버튼을 그리고 누를 수 있게 한다 (오른쪽 주인공 모니터만, `../playButton.ts`). 미리 보기가 없으면 그리지 않는다 */
  setPlayButton(on: boolean): void;
  /** 영상·캔버스 미리 보기의 새 장면을 읽어 다시 그린다 (픽셀 그림은 텍스처만 다시 올린다) */
  frameChanged(): void;
  /** 화면 내용을 렌더 타깃에 다시 그린다. 메인 장면을 그리기 전에 부른다. 바꾸는 중이라 다음 프레임도 그려야 하면 true */
  render(renderer: WebGPURenderer, seconds: number): boolean;
}

/** 미리 보기를 바꿀 때 번쩍이며 넘어가는 시간 (초) */
const SWITCH_SECONDS = 0.35;

/** 모니터 케이스 재질 값 묶음 (광택 플라스틱, 그늘에서 옅게 스스로 밝다) */
export function monitorCaseSpec(): HomeMaterialSpec {
  return homeMaterialSpec({
    color: [...MONITOR.caseColor],
    emissive: [...MONITOR.caseFill],
    roughness: MONITOR.roughness,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: 'plasticGlossy',
    roomBoost: MONITOR.roomBoost,
  });
}

/** 모니터 소품. 모델은 따로 불러와 다 오면 `loaded`가 풀린다 */
export function createDeskMonitor(): DeskMonitor {
  const group = new Group();
  group.name = 'monitor';

  const screen = createScreen();
  // 화면 재질은 장면에 들어가기 전에 만들어 sRGB 고치기를 바로 건다 (모델이 스크린 패스보다 늦게 와도 맞게).
  const glass = new MeshBasicMaterial({ map: screen.target.texture, toneMapped: false });
  // 화면 빛 번짐: 어두운 방에서 화면 앞 책상이 화면 평균색으로 옅게 밝다. 책상 위에 더하기로 겹치는 판이다 (소품이 가리면 그 뒤는 안 밝다).
  const glow = createGlow();
  group.add(glow.mesh);
  const tintGlow = () => {
    glow.setColor(screen.average);
  };
  tintGlow();
  const caseMaterial = homeMaterial(monitorCaseSpec());

  const pickables: Mesh[] = [];
  let screenMesh: Mesh | null = null;
  const loaded = new GLTFLoader()
    .loadAsync(assetUrl('handheld/crt-monitor'))
    .then((gltf) => {
      const model = gltf.scene;
      // glTF는 y 위다. 눕힌 책상 판은 z 위라 x 축으로 세운다 (앞 +z → 판의 −y, 보는 쪽).
      model.rotation.x = Math.PI / 2;
      model.scale.setScalar(MONITOR.scale);
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        if (child.name === 'crt_screen') {
          child.material = glass;
          screenMesh = child;
        } else {
          child.material = caseMaterial;
          child.castShadow = true;
        }
        pickables.push(child);
      });
      group.add(model);
    })
    .catch((error: unknown) => console.warn('CRT 모니터 모델을 못 불러왔다', error));

  const toGroup = new Matrix4();
  const local = new Vector3();
  const at = new Vector2();
  const screenUv = (hit: Intersection, out: Vector2): boolean => {
    if (hit.object !== screenMesh || !hit.uv) return false;
    // 메시 uv는 glTF 그대로 v가 아래로 간다 (WebGPU로 옮기며 불러올 때 뒤집지 않게 됐다). 누르기는 v 위로 잰다
    out.set(hit.uv.x, 1 - hit.uv.y);
    return true;
  };
  let dirty = true;
  let switchStart = -1;
  return {
    group,
    loaded,
    screen,
    pickables,
    outline: SHAPE.outline.flat().map((v) => v * MONITOR.scale),
    screenCenter: new Vector3(...SHAPE.screenCenter).multiplyScalar(MONITOR.scale),
    screenUv,
    controlAt(hit) {
      if (hit.object === screenMesh) return screen.playButtonShown() && screenUv(hit, at) && playButtonAt(at.x, at.y) ? 'play' : 'screen';
      group.updateWorldMatrix(true, false);
      local.copy(hit.point).applyMatrix4(toGroup.copy(group.matrixWorld).invert()).divideScalar(MONITOR.scale);
      if (local.y > -0.02) return null;
      const button = SHAPE.buttons.find(({ x, z }) => local.x >= x[0] && local.x <= x[1] && local.z >= z[0] && local.z <= z[1]);
      return button?.control ?? null;
    },
    show(source) {
      screen.draw(source);
      tintGlow();
      dirty = true;
      // 번쩍임은 다음 `render`에서 그 시각부터 잰다
      switchStart = Number.NaN;
    },
    setPlayButton(on) {
      screen.setPlayButton(on);
      tintGlow();
      dirty = true;
    },
    frameChanged() {
      screen.redraw();
      tintGlow();
      dirty = true;
    },
    render(renderer, seconds) {
      glow.refresh();
      if (Number.isNaN(switchStart)) switchStart = seconds;
      const switching = switchStart >= 0 && seconds - switchStart < SWITCH_SECONDS;
      screen.setSwitch(switching ? (seconds - switchStart) / SWITCH_SECONDS : 1);
      if (!dirty && !switching) return false;
      dirty = switching;
      screen.setTime(seconds);
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(screen.target);
      renderer.render(screen.scene, screen.camera);
      renderer.setRenderTarget(previous);
      return switching;
    },
  };
}

interface Screen extends MonitorScreen {
  /** 지금 화면 그림의 평균색 (선형). 그림을 읽을 수 없으면 옅은 푸른빛 */
  readonly average: Color;
  draw(source: MonitorSource): void;
  redraw(): void;
  setPlayButton(on: boolean): void;
  /** 플레이 버튼이 지금 화면에 그려져 있는지 */
  playButtonShown(): boolean;
  setSwitch(t: number): void;
  setTime(seconds: number): void;
}

function createScreen(): Screen {
  const [width, height] = MONITOR.targetSize;
  // 코어 `RenderTarget`에 그린다 (읽을 때 v=0이 위 행이라 화면 메시 uv를 뒤집지 않는다)
  const target = new RenderTarget(width, height, { depthBuffer: false });
  target.texture.minFilter = LinearFilter;
  target.texture.magFilter = LinearFilter;
  const scene = new Scene();
  const aspect = height / width;
  const camera = new OrthographicCamera(-0.5, 0.5, aspect / 2, -aspect / 2, -1, 1);

  // 미리 보기를 4:3로 가운데를 잘라 그리는 캔버스
  const canvas = newCanvas(width, height);
  const context = canvas.getContext('2d');
  const texture = canvasTexture(canvas);
  let current: MonitorSource = null;
  let playButton = false;
  const average = new Color(0.3, 0.4, 0.6);
  // 평균색: 작은 캔버스로 줄여 그린 뒤 픽셀마다 선형으로 풀어 평균한다 (`screenLight.ts`).
  // 한 점으로 줄이면 브라우저가 가운데 몇 픽셀만 읽어, 가운데가 어두운 그림은 화면 빛이 거의 꺼졌다.
  const sample = newCanvas(SCREEN_SAMPLE.width, SCREEN_SAMPLE.height);
  const tiny = sample.getContext('2d', { willReadFrequently: true });
  const measure = () => {
    if (!tiny) return;
    tiny.drawImage(canvas, 0, 0, sample.width, sample.height);
    try {
      const [r, g, b] = averageLinearColor(tiny.getImageData(0, 0, sample.width, sample.height).data);
      average.setRGB(r, g, b, LinearSRGBColorSpace);
    } catch {
      // 다른 출처 그림이라 읽을 수 없으면 그대로 둔다.
    }
  };
  // 픽셀 그림 (`MonitorPixels`): 처음 띄울 때 그 캔버스를 읽는 CRT 재질을 따로 만들어 화면 메시에 바꿔 단다
  let pixels: { texture: CanvasTexture; material: MeshBasicNodeMaterial } | null = null;
  const paintPixels = (source: MonitorPixels) => {
    if (pixels?.texture.image !== source.canvas) {
      pixels?.texture.dispose();
      pixels?.material.dispose();
      // 예전 큰 캔버스에 번지지 않게 키워 그리던 것과 같은 그림: 가장 가까운 픽셀, 밉맵 없음
      const pixelTexture = canvasTexture(source.canvas, { pixelated: true });
      // 번지는 빛 탭 간격(`uSize`)은 화면 픽셀(640×480) 그대로 둔다
      pixels = { texture: pixelTexture, material: homeNodeShaders().crt.createCrtNodeMaterial({ ...uniforms, uMap: { value: pixelTexture } }) };
    }
    pixels.texture.needsUpdate = true;
    mesh.material = pixels.material;
    const [r, g, b] = source.average();
    average.setRGB(r, g, b, LinearSRGBColorSpace);
  };
  const paint = () => {
    const source = current;
    if (isPixels(source)) {
      paintPixels(source);
      return;
    }
    mesh.material = material;
    if (!context) return;
    context.fillStyle = '#050607';
    context.fillRect(0, 0, width, height);
    if (source) {
      const sw = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
      const sh = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
      if (sw && sh) {
        const scale = Math.max(width / sw, height / sh);
        const w = sw * scale;
        const h = sh * scale;
        context.imageSmoothingEnabled = !(source instanceof HTMLCanvasElement);
        context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
        context.imageSmoothingEnabled = true;
      }
      if (playButton) drawPlayButton(context, width, height);
    }
    texture.needsUpdate = true;
    measure();
  };
  const uniforms = {
    uMap: { value: texture },
    uSize: { value: [width, height] as [number, number] },
    uTime: { value: 0 },
    uSwitch: { value: 1 },
  };
  const material = homeNodeShaders().crt.createCrtNodeMaterial(uniforms);
  const mesh = new Mesh(new PlaneGeometry(1, aspect), material);
  scene.add(mesh);
  paint();
  return {
    target,
    scene,
    camera,
    average,
    draw(source) {
      current = source;
      paint();
    },
    redraw: paint,
    setPlayButton(on) {
      if (playButton === on) return;
      playButton = on;
      paint();
    },
    playButtonShown: () => playButton && current !== null && !isPixels(current),
    setSwitch(t) {
      uniforms.uSwitch.value = t;
    },
    setTime(seconds) {
      uniforms.uTime.value = seconds % 1000;
    },
  };
}

/** 화면 앞 책상에 번지는 빛 자국: 모니터 앞에서 밝고 멀어질수록 사라지는 판 (그룹 좌표, 책상 면 바로 위) */
function createGlow(): { mesh: Mesh; setColor(screen: Color): void; refresh(): void } {
  const { width, depth, base } = MONITOR.glow;
  // 마지막 화면 평균색과 그때 쓴 세기. 편집기에서 세기를 바꾸면 다음 프레임에 다시 칠한다
  const last = new Color();
  let strength = Number.NaN;
  const canvas = newCanvas(128);
  const g = canvas.getContext('2d');
  if (g) {
    // 캔버스 위쪽(판의 모니터 쪽)에서 퍼지는 반타원. 판 가장자리에서 완전히 0이 되게 반지름을 판 안에 둔다
    g.scale(1, 2);
    const gradient = g.createRadialGradient(64, 0, 0, 64, 0, 62);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(0.65, 'rgba(255,255,255,0.15)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 64);
  }
  const texture = new CanvasTexture(canvas);
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.name = 'monitor-glow';
  // 빛 번짐은 물건이 아니다: 고르기·상자에서 빼고, 추상화 보기는 단색 판으로 칠하지 않고 숨긴다 (`objects.ts`)
  mesh.userData.pickable = false;
  mesh.userData.layoutHidden = true;
  // 모니터 앞 베젤(그룹 y ≈ −0.36)부터 앞으로 `depth`만큼. 책상 면에서 조금 띄워 깊이 싸움을 피하고, 장패드(두께 0.033) 위에도 번지게 그보다 높이 둔다
  mesh.position.set(0, -0.3 - depth / 2, 0.05);
  mesh.renderOrder = 1;
  return {
    mesh,
    setColor(screen) {
      last.copy(screen);
      strength = TUNED.screenLight.deskGlow;
      material.color.setRGB(base[0] + screen.r * strength, base[1] + screen.g * strength, base[2] + screen.b * strength);
    },
    refresh() {
      if (TUNED.screenLight.deskGlow !== strength) this.setColor(last);
    },
  };
}
