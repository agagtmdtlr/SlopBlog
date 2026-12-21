import { capsuleGeometry, Geometry, mergeGeometries } from '../../../../lib/geometry';
import type { Vec3 } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Node, Scene, type InstanceSemantic } from '../../../../lib/scene';
import { installShading } from '../../../../lib/shading/wgsl';
import { createTvParts } from '../../../../lib/tv/tvParts';
import type { FrameView } from '../../../../runtime/frame';
import type { GiantSegment } from '../../objects/giants';
import { LIGHTNING, type LightningStrike } from '../../objects/lightning';
import { MEADOW } from '../../objects/meadowTerrain';
import { RAIN } from '../../objects/rain';
import { growScale, type SkyTv } from '../../objects/skyTvs';
import type { WindFrame } from '../../objects/wind';
import { TUNED } from '../../tuning';
import {
  bladeArrays,
  boltArrays,
  CABINET_CENTER_Y,
  cameraForward,
  CLOUD_CORNERS,
  GLOW_CORNERS,
  GRASS_BLADE,
  GRASS_RINGS,
  grassFadeColor,
  grassGridCenter,
  GROUND_GRID,
  groundGridArrays,
  RAIN_CORNERS,
  RainMotion,
  skyTvPartColors,
  stringCorners,
  toSrgb,
} from '../look';
import {
  BOLT_MATERIAL,
  CLOUD_GLOW_MATERIAL,
  GIANT_MATERIAL,
  GRASS_MATERIAL,
  GROUND_MATERIAL,
  MEADOW_TYPES,
  RAIN_MATERIAL,
  SKY_TV_GLOW_MATERIAL,
  SKY_TV_MATERIAL,
  SKY_TV_STRING_MATERIAL,
} from './meadowTypes';

/** 이번 프레임에 초원 그림이 받는 값 (`MeadowWorld`가 낸다, three 길 층마다의 `set`과 같다) */
export interface MeadowFrameInput {
  /** 씬 시간 (땅 너울·텔레비전 둥실거림) */
  readonly time: number;
  readonly wind: WindFrame;
  /** 잔디를 밀어내는 몸 */
  readonly pusher: { readonly center: Vec3; readonly radius: number };
  readonly strike: LightningStrike | undefined;
  /** 번개 밝기 */
  readonly flash: number;
  readonly tvs: readonly SkyTv[];
  readonly giants: readonly GiantSegment[];
}

/** 프레임마다 값을 받는 그림 조각 하나 (three 길의 층 하나) */
interface MeadowPart {
  readonly node: Node;
  update(input: MeadowFrameInput, view: FrameView, drawHeight: number): void;
}

/** 2성분 자리 하나뿐인 지오메트리 (사각형 모서리·칸 번호) */
function cornerGeometry(corners: Float32Array, label: string): Geometry {
  return new Geometry(label).setAttribute('position', corners, 2);
}

/** 카메라 둘레의 땅 격자 (three 길 `GroundLayer`) */
class GroundPart implements MeadowPart {
  readonly material = new Material(GROUND_MATERIAL.name, { spacing: GROUND_GRID.spacing }, 'meadow ground');
  readonly node: Mesh;

  constructor(private readonly albedo: Vec3) {
    const { positions, indices } = groundGridArrays();
    this.node = new Mesh(cornerGeometry(positions, 'meadow ground grid').setIndex(indices), this.material, 'meadow-ground');
    this.node.frustumCulled = false;
  }

  update(input: MeadowFrameInput, view: FrameView): void {
    const p = view.camera.position;
    this.material
      .set('gridCenter', [Math.round(p[0] / GROUND_GRID.spacing), Math.round(p[2] / GROUND_GRID.spacing)])
      .set('swellTime', input.time)
      .set('swellStrength', MEADOW.swellStrength)
      .set('albedo', this.albedo)
      .set('saturation', GRASS_BLADE.saturation);
  }
}

/** 잔디 격자 셋 (three 길 `GrassLayer`): 인스턴스 버퍼 없이 칸 수만큼 그린다 */
class GrassPart implements MeadowPart {
  readonly node = new Node('meadow-grass');
  private readonly rings: Material[];

  constructor(private readonly groundColor: Vec3) {
    const { positions, indices } = bladeArrays();
    const blade = new Geometry('meadow grass blade').setAttribute('position', positions, 3).setIndex(indices);
    this.rings = GRASS_RINGS.map((ring, i) => {
      const material = new Material(GRASS_MATERIAL.name, { ringSize: ring.size, spacing: ring.spacing, widthScale: ring.widthScale, band: [...ring.band] }, `meadow grass ${i}`);
      const mesh = new Mesh(blade, material, `meadow-grass-${i}`);
      mesh.frustumCulled = false;
      mesh.instanceCount = ring.size * ring.size;
      this.node.add(mesh);
      return material;
    });
  }

  update(input: MeadowFrameInput, view: FrameView): void {
    const { camera, environment } = view;
    const forward = cameraForward(camera.position, camera.target);
    const fade = grassFadeColor(this.groundColor, environment);
    const blade = GRASS_BLADE;
    const { wind, pusher } = input;
    GRASS_RINGS.forEach((ring, i) => {
      this.rings[i]
        .set('cameraForward', forward)
        .set('gridCenter', grassGridCenter(ring, camera.position, forward))
        .set('fadeColor', fade)
        .set('height', [blade.height[0], blade.height[1], blade.tallHeight[0], blade.tallHeight[1]])
        .set('tallChance', blade.tallChance)
        .set('width', blade.width)
        .set('pushReach', blade.pushReach)
        .set('saturation', blade.saturation)
        .set('rootColor', blade.rootColor)
        .set('tipColor', blade.tipColor)
        .set('colorFade', blade.colorFade)
        .set('time', wind.time)
        .set('windDir', wind.direction)
        .set('windStrength', wind.strength)
        .set('gustTravel', wind.gustTravel)
        .set('pusher', [pusher.center[0], pusher.center[1], pusher.center[2], pusher.radius])
        .set('swellTime', input.time)
        .set('swellStrength', MEADOW.swellStrength);
    });
  }
}

/** 담을 수 있는 거인 마디 수 (거인 7명 × 11마디보다 넉넉하다) */
const GIANT_CAPACITY = 128;

/** 원경의 거인 (three 길 `GiantLayer`): 캡슐 마디 인스턴스 */
class GiantPart implements MeadowPart {
  readonly material = new Material(GIANT_MATERIAL.name, {}, 'meadow giant');
  readonly node = new InstanceSet(capsuleGeometry({ radius: 1, height: 1, capSegments: 6, radialSegments: 14 }), this.material, ['instanceData', 'instanceData1'], GIANT_CAPACITY, 'meadow-giants');

  update(input: MeadowFrameInput): void {
    const tuned = TUNED.giant;
    this.material.set('albedo', tuned.color).set('haze', [tuned.haze, tuned.hazeFar]).set('fadeOut', tuned.fadeOut);
    const set = this.node;
    const count = Math.min(input.giants.length, GIANT_CAPACITY);
    set.setCount(count);
    const { stride, data } = set;
    const a = set.offsetOf('instanceData');
    const b = set.offsetOf('instanceData1');
    for (let i = 0; i < count; i++) {
      const s = input.giants[i];
      data.set([s.a[0], s.a[1], s.a[2], s.radius], i * stride + a);
      data.set([s.b[0], s.b[1], s.b[2], 0], i * stride + b);
    }
    set.markChanged();
  }
}

const SKY_TV_INSTANCE: readonly InstanceSemantic[] = ['instanceData', 'instanceData1', 'instanceTag'];

/** 텔레비전 부품을 합친 지오메트리: 자리·법선과 `uv1.x` 부품 번호 (0 몸통, 1 테·손잡이, 2 조작판, 3 화면). 몸통 가운데가 원점이다 */
function skyTvGeometry(): Geometry {
  const parts = createTvParts({ legs: false });
  const numbered = [parts.wood, parts.trim, parts.dark, parts.screen].map((g, part) => {
    const count = g.attribute('position').count;
    const tag = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) tag[i * 2] = part;
    return g.setAttribute('uv1', tag, 2);
  });
  return mergeGeometries(numbered).translate(0, -CABINET_CENTER_Y, 0);
}

/** 하늘 텔레비전 (three 길 `SkyTvLayer`): 본체·줄·빛 번짐 셋이 같은 인스턴스 값을 쓴다 */
class SkyTvPart implements MeadowPart {
  readonly node = new Node('meadow-sky-tvs');
  private readonly tv = new Material(SKY_TV_MATERIAL.name, {}, 'meadow sky tv');
  private readonly glow = new Material(SKY_TV_GLOW_MATERIAL.name, {}, 'meadow sky tv glow');
  private readonly string = new Material(SKY_TV_STRING_MATERIAL.name, {}, 'meadow sky tv string');
  private readonly sets: InstanceSet[];

  constructor() {
    const tv = new InstanceSet(skyTvGeometry(), this.tv, SKY_TV_INSTANCE, 512, 'meadow-sky-tv');
    const string = new InstanceSet(cornerGeometry(stringCorners(), 'meadow sky tv string'), this.string, SKY_TV_INSTANCE, 512, 'meadow-sky-tv-string');
    const glow = new InstanceSet(cornerGeometry(GLOW_CORNERS, 'meadow sky tv glow'), this.glow, SKY_TV_INSTANCE, 512, 'meadow-sky-tv-glow');
    // three 길의 반투명 차례: 빛 번짐 → 줄 (뒤의 번개·비보다 먼저)
    glow.renderOrder = 0;
    string.renderOrder = 1;
    this.sets = [tv, string, glow];
    this.node.add(tv, string, glow);
  }

  update(input: MeadowFrameInput, view: FrameView, drawHeight: number): void {
    const tuned = TUNED.skyTv;
    const strings = TUNED.skyTvString;
    const [body, trim, dark, screen] = skyTvPartColors();
    this.tv
      .set('time', input.time)
      .set('bodyColor', body)
      .set('trimColor', trim)
      .set('darkColor', dark)
      .set('screenColor', screen)
      .set('saturation', tuned.saturation)
      .set('screenGlow', tuned.screenGlow)
      .set('spill', tuned.spill);
    this.glow.set('time', input.time).set('glow', TUNED.skyTvGlow.glow);
    this.string
      .set('time', input.time)
      .set('stringColor', strings.color)
      .set('stringLength', strings.length)
      .set('stringWidth', strings.width)
      .set('stringMinPixels', strings.minPixels)
      .set('pixelSize', (2 * Math.tan(view.camera.fovY / 2)) / Math.max(1, drawHeight));

    const tvs = input.tvs;
    for (const set of this.sets) {
      set.setCount(tvs.length);
      const { stride, data } = set;
      const d = set.offsetOf('instanceData');
      const r = set.offsetOf('instanceData1');
      const t = set.offsetOf('instanceTag');
      tvs.forEach((tv, i) => {
        const at = i * stride;
        data.set([tv.position[0], tv.position[1], tv.position[2], tv.size * growScale(input.time - tv.spawnedAt)], at + d);
        data.set(tv.rotation, at + r);
        data[at + t] = tv.tint;
        data[at + t + 1] = tv.phase;
      });
      set.markChanged();
    }
  }
}

/** 카메라 둘레에 내리는 비 (three 길 `RainLayer`): 인스턴스 번호의 해시로 자리를 정한다 */
class RainPart implements MeadowPart {
  private readonly material = new Material(RAIN_MATERIAL.name, {}, 'meadow rain');
  readonly node = new Mesh(cornerGeometry(RAIN_CORNERS, 'meadow rain streak'), this.material, 'meadow-rain');
  private readonly motion = new RainMotion();

  constructor() {
    this.node.frustumCulled = false;
    // three 길의 반투명 차례: 텔레비전 → 번개 → 비
    this.node.renderOrder = 4;
  }

  update(input: MeadowFrameInput, view: FrameView): void {
    const motion = this.motion;
    motion.advance(input.wind);
    const size = RAIN.radius * 2;
    const height = RAIN.below + RAIN.above;
    this.node.instanceCount = RAIN.count;
    this.material
      .set('boxMin', [-RAIN.radius, -RAIN.below, -RAIN.radius])
      .set('boxSize', [size, height, size])
      .set('fallJitter', RAIN.fallJitter)
      .set('streakSeconds', RAIN.streakSeconds)
      .set('width', RAIN.width)
      .set('opacity', RAIN.opacity)
      .set('fall', motion.fall)
      .set('drift', motion.drift)
      .set('velocity', motion.velocity)
      .set('color', RainMotion.color(view.environment.background));
  }
}

/** 번개 줄기와 구름 속 번쩍임 (three 길 `LightningLayer`). 번개가 바뀔 때만 줄기 지오메트리를 새로 짓는다 */
class LightningPart implements MeadowPart {
  readonly node = new Node('meadow-lightning');
  private readonly material = new Material(BOLT_MATERIAL.name, {}, 'meadow bolt');
  private readonly cloudMaterial = new Material(CLOUD_GLOW_MATERIAL.name, {}, 'meadow cloud glow');
  private readonly bolt = new Mesh(new Geometry('meadow bolt'), this.material, 'meadow-bolt');
  private readonly cloud = new Mesh(cornerGeometry(CLOUD_CORNERS, 'meadow cloud glow'), this.cloudMaterial, 'meadow-cloud-glow');
  private shown: LightningStrike | undefined;

  constructor() {
    for (const mesh of [this.bolt, this.cloud]) mesh.frustumCulled = false;
    this.bolt.renderOrder = 2;
    this.cloud.renderOrder = 3;
    this.node.add(this.cloud, this.bolt);
    this.node.visible = false;
  }

  update(input: MeadowFrameInput): void {
    const strike = input.strike;
    this.node.visible = !!strike && input.flash > 0.002;
    if (!strike || !this.node.visible) return;
    if (strike !== this.shown) {
      this.shown = strike;
      const { start, end, corner, weight, glow } = boltArrays(strike);
      const tag = new Float32Array(weight.length * 2);
      for (let i = 0; i < weight.length; i++) {
        tag[i * 2] = weight[i];
        tag[i * 2 + 1] = glow[i];
      }
      this.bolt.geometry = new Geometry('meadow bolt').setAttribute('position', start, 3).setAttribute('normal', end, 3).setAttribute('uv', corner, 2).setAttribute('uv1', tag, 2);
      this.bolt.visible = strike.bolt.length > 0;
    }
    const tuned = TUNED.lightning;
    // 제곱근으로 줄기가 장면 빛보다 조금 더 오래 남아 눈에 걸린다
    for (const material of [this.material, this.cloudMaterial]) {
      material
        .set('flash', Math.sqrt(input.flash) * tuned.flashGain)
        .set('width', tuned.boltWidth)
        .set('color', toSrgb(LIGHTNING.color))
        .set('center', strike.cloud)
        .set('size', tuned.cloudGlowSize)
        .set('glow', tuned.cloudGlow);
    }
  }
}

/**
 * 초원의 gpu 길 장면 (docs/content/meadow.md "두 그리기 길", 포팅 단계 6). three 길의 층(땅·거인·텔레비전·잔디·번개·비)과 같은 그림을
 * scene 데이터와 초원 재질 타입(`meadowTypes.ts`)으로 짓는다. 조각마다 three 길 층 하나다 (`MeadowPart`).
 * 캠코더 HUD는 후처리 체인 끝의 덧입히기 모듈이다 (`camcorderHud.ts`).
 */
export class MeadowGpuScene {
  readonly scene = new Scene('meadow');
  private readonly parts: MeadowPart[];

  /** @param groundColor 땅 색 (선형 RGB, 편집기가 같은 배열을 고친다) */
  constructor(
    private readonly render: RenderContext,
    groundColor: Vec3,
  ) {
    installShading(render);
    for (const type of MEADOW_TYPES) render.materials.register(type);
    this.parts = [new GroundPart(groundColor), new GiantPart(), new SkyTvPart(), new GrassPart(groundColor), new LightningPart(), new RainPart()];
    for (const part of this.parts) this.scene.add(part.node);
    render.addScene(this.scene);
  }

  /** 이번 프레임의 값을 재질·인스턴스로 옮긴다 (그리기 전에 부른다). `drawHeight`는 그리기 버퍼 높이 (줄의 최소 픽셀 폭) */
  sync(input: MeadowFrameInput, view: FrameView, drawHeight: number): void {
    for (const part of this.parts) part.update(input, view, drawHeight);
  }

  dispose(): void {
    this.render.removeScene(this.scene);
  }
}
