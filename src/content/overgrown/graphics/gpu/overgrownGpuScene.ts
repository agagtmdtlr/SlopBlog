import type { EditableObject } from '../../../../lib/editable';
import { ScenePicker, type ScenePickTarget } from '../../../../lib/editable/gpu/scenePicker';
import { boxGeometry, type Geometry, intersectGeometry } from '../../../../lib/geometry';
import { createHandheldScene, type HandheldControl, type HandheldScene, type HandheldSceneSkin } from '../../../../lib/handheld/model';
import { BEZEL, BODY, MODEL_SCALE, SCREEN, toModel } from '../../../../lib/handheld/layout';
import { COLORS, type PlasticOptions } from '../../../../lib/handheld/skin';
import { rayFromScreen } from '../../../../lib/editable/pick';
import { Matrix4 } from '../../../../lib/math/matrix4';
import { normalize, quatFromEuler, type Vec3 } from '../../../../lib/math/math';
import { createRandom } from '../../../../lib/math/random';
import { Ray } from '../../../../lib/math/ray';
import { Vector3 } from '../../../../lib/math/vector';
import { ShadowFeature, type RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Node, Scene, SceneLights } from '../../../../lib/scene';
import { editableObjects, followTuning, spawnLayout, type KindDef, type KindSpec, type Kinds, type SpawnedObject, type Spot } from '../../../../lib/sceneObjects';
import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { installShading, PBR_MATERIAL } from '../../../../lib/shading/wgsl';
import { ImageTexture } from '../../../../lib/texture';
import type { FrameView } from '../../../../runtime/frame';
import { DEVICE, DEVICE_HALF_DEPTH, DEVICE_HALF_WIDTH } from '../../objects/device';
import { PlantToy } from '../../objects/plantToy';
import { groundHeight, onIsland } from '../../objects/terrain';
import { KIND_SPECS, LAYOUT, SPACES, type LogShape, type RockShape, type SproutShape } from '../../placement';
import { OVERGROWN_TUNING, TUNED } from '../../tuning';
import { GREENS } from '../foliageColors';
import { createGrowthScene, leafInstanceSet, linearOf, type SceneLeaf } from './growth';
import { DEVICE_MATERIAL, FOLIAGE_MATERIAL, NATURE_MATERIAL, OVERGROWN_TYPES, PICTURE_MATERIAL } from './overgrownTypes';
import { islandShape, leafShape, logShape, rockShape, tuftShape } from './shapes';

/** 게임기 너비 1이 9cm (플라스틱 결의 크기) */
const DEVICE_METERS = 0.09;
const SHADOW_SIZE = 2048;
/** 그림자가 덮는 반 너비 (섬 전체), 빛 카메라 거리와 앞뒤 (three 길 `OvergrownLayer`와 같다) */
const SHADOW_HALF = 2.2;
const SHADOW_DISTANCE = 6;
const SHADOW_RANGE: readonly [number, number] = [0.5, 12];
const GRASS_TUFTS = 4200;
const PRESS_GUST = 1.4;
const GUST_DECAY = 1.1;

/** 그림 두 장 (액정·제목 스티커). 없으면 그 메시를 숨긴다 (그림 그릴 문서가 없는 확인 도구) */
export interface OvergrownPictures {
  readonly lcd: TextureImageLike;
  readonly title: TextureImageLike;
  /** 액정 그림을 다시 그린다 */
  paintLcd(toy: PlantToy): void;
}
type TextureImageLike = ConstructorParameters<typeof ImageTexture>[0];

/**
 * 이끼 낀 게임기의 gpu 길 장면 (docs/content/overgrown.md "두 그리기 길", 포팅 단계 6). three 길 `OvergrownLayer`와 같은 섬·오브제·붙어 자란 것·빛·그림자를
 * scene 데이터로 짓는다. 편집기(오브젝트 배치)는 `pick`·`editables`로 잇고 (포팅 단계 7), 튜닝의 오브젝트 자리는 따라간다.
 */
export class OvergrownGpuScene {
  readonly scene = new Scene('overgrown');
  readonly toy = new PlantToy();
  private readonly lights = new SceneLights();
  private readonly shadow = new ShadowFeature({ size: SHADOW_SIZE, depthBias: 0, slopeBias: 0, redraw: 'changed' });
  private readonly materials = new Map<string, Material>();
  private readonly natureMaterials: Material[] = [];
  private readonly deviceMaterials: Material[] = [];
  private readonly foliage = new Material(FOLIAGE_MATERIAL.name, { roughness: 0.62 }, 'overgrown foliage');
  private readonly leafShapes = {
    leaf: leafShape(0.62, 0.3, 0.22, 0.014),
    broad: leafShape(0.36, 0.35, 0.55, 0.045, 12),
    blade: leafShape(0.2, 0.4, 0.5, 0.03, 9),
    tuft: tuftShape(0.024),
    moss: tuftShape(0.004),
  };
  private model: HandheldScene | null = null;
  private readonly lcdTexture: ImageTexture | null;
  private readonly titleTexture: ImageTexture | null;
  private readonly stops: (() => void)[] = [];
  private windTime = 0;
  private gust = 0;
  private lastMoss = Number.NaN;
  private eye: Vec3 = [0, 0, 1];
  private readonly toDevice = new Matrix4();
  /** 편집기 오브젝트 모드: 섬 위 오브제 (고르기 대상과 편집 목록) */
  readonly editables: readonly EditableObject[];
  private readonly pickTargets: readonly ScenePickTarget[];
  private readonly picker = new ScenePicker();

  constructor(
    private readonly render: RenderContext,
    private readonly pictures: OvergrownPictures | null,
  ) {
    installShading(render);
    for (const type of OVERGROWN_TYPES) render.materials.register(type);
    render.lights = this.lights;
    render.enable(this.shadow);
    this.lcdTexture = pictures ? new ImageTexture(pictures.lcd, { anisotropy: 8, label: 'overgrown lcd' }) : null;
    this.titleTexture = pictures ? new ImageTexture(pictures.title, { anisotropy: 8, label: 'overgrown title' }) : null;
    pictures?.paintLcd(this.toy);

    this.scene.add(this.createIsland());
    const kinds = this.kinds();
    const objects = spawnLayout<Node>(LAYOUT, kinds, TUNED.objects);
    for (const o of objects) this.scene.add(o.instance);
    this.stops.push(followTuning<Node>(OVERGROWN_TUNING, 'objects', objects as SpawnedObject<Node>[], kinds, () => this.shadow.invalidate()));
    this.pickTargets = objects.map((o) => ({ id: o.id, node: o.instance }));
    this.editables = editableObjects(objects, { kinds, spaces: SPACES, page: 'objects', group: '섬 위 오브제' });
    this.scene.traverse((node) => {
      if (node instanceof Mesh || node instanceof InstanceSet) node.castShadow = node.receiveShadow = true;
    });
    render.addScene(this.scene);
  }

  /** 시간을 나아간다: 바람, 버튼 움직임. `calm`이면 바람을 멈춘다 (움직임 줄이기) */
  step(seconds: number, calm: boolean): void {
    this.windTime += seconds;
    this.gust *= Math.exp(-seconds * GUST_DECAY);
    this.foliage.set('windTime', this.windTime).set('windStrength', calm ? 0 : TUNED.wind.strength + this.gust);
    this.model?.update(seconds);
  }

  /** 튜닝 값을 빛·재질에 쓴다. 그리기 전에 부른다 */
  sync(view: FrameView): void {
    const l = TUNED.light;
    this.eye = view.camera.position;
    const scale = (c: readonly number[], k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
    this.lights
      .setSun(normalize(view.environment.lightDirection) as Vec3, scale(l.sunColor, l.sunStrength))
      .setAmbient(scale(l.sky, l.ambient), scale(l.ground, l.ambient));
    const shadow = { center: [0, 0.5, 0] as Vec3, radius: SHADOW_HALF, fromOrigin: SHADOW_DISTANCE, range: SHADOW_RANGE, bias: 0.0006, normalBias: 0.008, softness: 1.5 };
    if (JSON.stringify(this.lights.sun.shadow) !== JSON.stringify(shadow)) this.lights.setShadow(shadow);
    const moss = TUNED.weather.moss;
    if (moss !== this.lastMoss) {
      this.lastMoss = moss;
      for (const m of [...this.natureMaterials, ...this.deviceMaterials]) m.set('moss', moss);
    }
    this.updateDevice();
  }

  /** 화면 한 점(NDC)에 보이는 오브제 id를 앞에서 뒤로 (편집기 오브젝트 모드, three 길 `OvergrownLayer`의 `RayPicker`와 같은 계획) */
  pick(ndcX: number, ndcY: number, limit: number, viewProjection: readonly number[] | null): string[] {
    return this.picker.pick(this.scene, this.pickTargets, viewProjection, ndcX, ndcY, limit);
  }

  /** 화면의 한 점(NDC)에 보이는 버튼. 통나무나 돌이 가리면 없다. 풀과 잎(인스턴스)은 비켜 누른다 */
  controlAt(x: number, y: number): HandheldControl | null {
    const model = this.model;
    const viewProjection = this.render.viewProjection();
    const through = viewProjection && rayFromScreen(viewProjection, x, y);
    if (!model || !through) return null;
    const ray = new Ray(this.eye, [through.direction[0], through.direction[1], through.direction[2]]);
    let best: { mesh: Mesh; distance: number; point: Vec3 } | null = null;
    this.scene.updateWorld();
    this.scene.traverseVisible((node) => {
      if (!(node instanceof Mesh) || node.material.get('opacity') !== undefined && (node.material.get('opacity') as number) < 1) return;
      if (node.material.get('transparent') === 1) return;
      const hit = intersectGeometry(ray, node.geometry, node.worldMatrix, true);
      if (hit && (!best || hit.distance < best.distance)) best = { mesh: node, distance: hit.distance, point: hit.point };
    });
    const found = best as { mesh: Mesh; point: Vec3 } | null;
    return found ? model.controlAt(found.mesh, found.point) : null;
  }

  /** 버튼을 누르거나 뗀다. 누르는 순간 액정의 화분이 반응하고 섬에 바람이 한 번 인다 */
  hold(control: HandheldControl, held: boolean): void {
    this.model?.hold(control, held);
    if (!held) return;
    this.gust = PRESS_GUST;
    if (!this.toy.press(control)) return;
    if (this.pictures && this.lcdTexture) {
      this.pictures.paintLcd(this.toy);
      this.lcdTexture.needsUpdate();
    }
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    this.render.removeScene(this.scene);
    this.render.disable(this.shadow.name);
  }

  /** 게임기를 따라다니는 것: 겉면 얼룩의 좌표와, 액정이 앞을 비추는 초록빛 */
  private updateDevice(): void {
    const model = this.model;
    if (!model) return;
    this.scene.updateWorld();
    const body = model.root.parent!;
    this.toDevice.copy(body.worldMatrix).invert();
    const elements = Array.from(this.toDevice.elements);
    for (const m of this.deviceMaterials) m.set('toDevice', elements);
    const [x, y] = toModel(SCREEN.x + SCREEN.width / 2, SCREEN.y + SCREEN.height / 2);
    const world = model.root.worldMatrix;
    const position = world.transformPoint([x, y, BEZEL.depth]);
    const normal = normalize(world.transformDirection([0, 0, 1])) as Vec3;
    const glow = TUNED.light.screenGlow;
    this.lights.setPanels([{ position, normal, color: [0.45 * glow, glow, 0.22 * glow] }], 0.35);
  }

  // ---------- 재질과 메시 ----------

  private pbr(key: string, values: Record<string, number | readonly number[]>, surface = -1): Material {
    let material = this.materials.get(key);
    if (!material) {
      material = new Material(PBR_MATERIAL.name, { ...values, surface }, `overgrown ${key}`);
      if (surface >= 0) material.define('SURFACE', true);
      this.materials.set(key, material);
    }
    return material;
  }

  private nature(key: string, values: Record<string, number | readonly number[]>, surface = -1): Material {
    let material = this.materials.get(key);
    if (!material) {
      material = new Material(NATURE_MATERIAL.name, { ...values, surface, moss: TUNED.weather.moss }, `overgrown ${key}`);
      if (surface >= 0) material.define('SURFACE', true);
      this.materials.set(key, material);
      this.natureMaterials.push(material);
    }
    return material;
  }

  private leaves(shape: keyof OvergrownGpuScene['leafShapes'], leaves: readonly SceneLeaf[], palette: readonly number[]): InstanceSet {
    return leafInstanceSet(this.leafShapes[shape], this.foliage, leaves, palette, `overgrown ${shape}`);
  }

  // ---------- 큰 오브제 ----------

  private kinds(): Kinds {
    const place = (group: Node, [x, y, turn, scale, height]: Spot) => {
      group.setPosition(x, groundHeight(x, -y) + height, -y).setQuaternion(quatFromEuler(0, turn, 0)).setScale(scale);
    };
    const kind = <P>(spec: KindSpec<P>, build: (params: P) => Node): KindDef<P, Node> => ({
      ...spec,
      build({ params }, spot) {
        const group = build(params);
        place(group, spot);
        return group;
      },
      place,
    });
    const stone = () => this.nature('stone', { baseColor: linearOf(0x6f7391) }, SURFACE_KINDS.plaster);
    const bark = () => this.nature('bark', { baseColor: linearOf(0x8f4b2c), roughness: 0.85 });
    const wood = () => this.pbr('wood', { baseColor: linearOf(0xd39a5e), roughness: 0.8 });
    return {
      handheld: kind(KIND_SPECS.handheld, () => this.createDevice()),
      rock: kind<RockShape>(KIND_SPECS.rock, (params) => new Node('rock').add(new Mesh(rockShape(params), stone(), 'rock'), this.rockMoss(params))),
      log: kind<LogShape>(KIND_SPECS.log, (params) => {
        const shape = logShape(params);
        const body = new Node('log body').add(new Mesh(shape.bark, bark(), 'bark'), new Mesh(shape.wood, wood(), 'wood'), this.logMoss(params));
        // 아래쪽 3분의 1이 땅에 잠긴다
        body.setPosition(0, params.radius * 0.35, 0);
        return new Node('log').add(body);
      }),
      sprout: kind<SproutShape>(KIND_SPECS.sprout, (params) => this.createSprout(params)),
    };
  }

  private createIsland(): Node {
    const { top, soil } = islandShape();
    const random = createRandom(42);
    const [deviceX, deviceY] = TUNED.objects.handheld as Spot;
    const tufts: SceneLeaf[] = [];
    while (tufts.length < GRASS_TUFTS) {
      const x = (random() * 2 - 1) * 1.35;
      const z = (random() * 2 - 1) * 1.35;
      if (!onIsland(x, z, -0.02)) continue;
      const near = Math.hypot(Math.max(0, Math.abs(x - deviceX) - DEVICE_HALF_WIDTH), Math.max(0, Math.abs(z + deviceY) - DEVICE_HALF_DEPTH));
      if (near < 0.012) continue;
      const height = (0.06 + random() * 0.06) * (1 + 1.1 * Math.exp(-near * 12));
      const outward = onIsland(x, z, 0.1) ? 0.12 : 0.5 + random() * 0.6;
      const r = Math.hypot(x, z) || 1;
      const up = new Vector3((x / r) * outward + (random() - 0.5) * 0.3, 1, (z / r) * outward + (random() - 0.5) * 0.3).normalize();
      tufts.push({ position: new Vector3(x, groundHeight(x, z) - 0.008, z), up, spin: random() * 6.3, scale: [height * 1.1, height, height * 1.1], tint: 0.42 + 0.3 * Math.sin(x * 5.1 + 1) * Math.cos(z * 4.3) + (random() - 0.5) * 0.6 });
    }
    return new Node('island').add(
      new Mesh(top, this.pbr('grass top', { baseColor: linearOf(0x3c6a2f) }, SURFACE_KINDS.foliage), 'island top'),
      new Mesh(soil, this.pbr('soil', { baseColor: linearOf(0x5b3a2a) }, SURFACE_KINDS.clay), 'island soil'),
      this.leaves('tuft', tufts, GREENS.grass),
    );
  }

  private createSprout({ seed, leaves, length, tone }: SproutShape): Node {
    const random = createRandom(seed);
    const spots = Array.from({ length: leaves }, (_, i): SceneLeaf => {
      const a = (i / leaves) * Math.PI * 2 + random() * 0.5;
      const rise = 0.45 + (i % 3) * 0.38 + random() * 0.15;
      const forward = new Vector3(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise));
      const size = length * (0.75 + random() * 0.3);
      return { position: new Vector3(Math.cos(a) * 0.02, -0.01, Math.sin(a) * 0.02), up: new Vector3(0, 1, 0), forward, scale: [size, size, size], tint: random() };
    });
    return new Node('sprout').add(this.leaves(tone === 'deep' ? 'broad' : 'blade', spots, GREENS[tone]));
  }

  private rockMoss({ seed, size }: RockShape): InstanceSet {
    const random = createRandom(seed + 100);
    const cx = (random() - 0.5) * size[0] * 0.3;
    const cz = (random() - 0.5) * size[2] * 0.3;
    const spots = Array.from({ length: 46 }, (): SceneLeaf => {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 0.24;
      const position = new Vector3(cx + Math.cos(a) * r * size[0], size[1] * 0.69, cz + Math.sin(a) * r * size[2]);
      return { position, up: new Vector3(0, 1, 0), spin: random() * 6.3, scale: [0.045, 0.03, 0.045], tint: random() };
    });
    return this.leaves('moss', spots, GREENS.moss);
  }

  private logMoss({ length, radius }: LogShape): InstanceSet {
    const random = createRandom(77);
    const spots = Array.from({ length: 170 }, (): SceneLeaf => {
      const x = (random() - 0.5) * length * 0.92;
      const a = (random() - 0.5) * 1.5 - 0.35 + Math.sin(x * 7) * 0.35;
      const up = new Vector3(0, Math.cos(a), Math.sin(a));
      return { position: new Vector3(x, up.y * radius, up.z * radius), up, spin: random() * 6.3, scale: [0.045, 0.032, 0.045], tint: random() };
    });
    return this.leaves('moss', spots, GREENS.moss);
  }

  /** 플라스틱 재질 (three 길 `createDevice`의 `skin.plastic`) */
  private plastic({ color, finish = 'flat', roughness = 0.5, glow }: PlasticOptions): Material {
    const key = `plastic ${color} ${finish} ${roughness} ${glow ? `${glow.color}*${glow.strength}` : ''}`;
    let material = this.materials.get(key);
    if (material) return material;
    const surface = { rough: SURFACE_KINDS.plastic, glossy: SURFACE_KINDS.glossyPlastic, lens: SURFACE_KINDS.glass, flat: -1 }[finish];
    const values: Record<string, number | readonly number[]> = {
      baseColor: linearOf(color),
      roughness,
      surface,
      metersPerUnit: DEVICE_METERS,
      opacity: finish === 'lens' ? 0.14 : 1,
      ...(glow ? { emissive: linearOf(glow.color).map((v) => v * glow.strength) } : {}),
    };
    if (finish === 'rough') {
      material = new Material(DEVICE_MATERIAL.name, { ...values, moss: TUNED.weather.moss }, `overgrown ${key}`);
      this.deviceMaterials.push(material);
    } else {
      material = new Material(PBR_MATERIAL.name, values, `overgrown ${key}`);
    }
    if (surface >= 0) material.define('SURFACE', true);
    this.materials.set(key, material);
    return material;
  }

  /** 묻힌 게임기와 붙어 자란 것. 밑동 가운데가 원점이다 */
  private createDevice(): Node {
    const skin: HandheldSceneSkin = {
      plastic: (options) => this.plastic(options),
      picture: (which, transparent) => {
        const texture = which === 'lcd' ? this.lcdTexture : this.titleTexture;
        const material = new Material(PICTURE_MATERIAL.name, { transparent: transparent ? 1 : 0 }, `overgrown ${which}`);
        if (texture) material.setTexture('map', texture);
        return material;
      },
    };
    const title = this.pictures?.title;
    const model = createHandheldScene(skin, { titleAspect: title ? title.width / Math.max(1, title.height) : 4, depth: DEVICE.depth });
    if (!this.pictures) model.root.traverse((n) => n.name === 'display' || n.name === 'title' ? (n.visible = false) : undefined);
    model.root.setPosition(0, (BODY.height * MODEL_SCALE) / 2 - DEVICE.buried, DEVICE_HALF_DEPTH);
    this.model = model;
    const growth = createGrowthScene({
      bark: this.pbr('vine bark', { baseColor: linearOf(0x70452f), roughness: 0.85 }),
      red: this.pbr('red', { baseColor: linearOf(0xd5342b), roughness: 0.32 }),
      cream: this.pbr('cream', { baseColor: linearOf(0xf0dfc0), roughness: 0.7 }),
      orange: this.pbr('orange', { baseColor: linearOf(0xb9541d), roughness: 0.6 }),
      pale: this.pbr('pale', { baseColor: linearOf(0xe0a45c), roughness: 0.7 }),
      mesh: (geometry, material) => new Mesh(geometry, material),
      leaves: (shape, leaves, palette) => this.leaves(shape, leaves, palette),
    });
    const body = new Node('device body').add(model.root, this.createBack(), ...growth);
    body.setQuaternion(quatFromEuler(-DEVICE.leanBack, 0, DEVICE.leanSide));
    return new Node('device').add(body);
  }

  /** 뒷면: 건전지 뚜껑과 손가락 홈 줄 (게임기 좌표) */
  private createBack(): Node {
    const plate = this.plastic({ color: COLORS.body, finish: 'rough' });
    const groove = this.plastic({ color: COLORS.groove, finish: 'rough' });
    const group = new Node('back');
    const box = (material: Material, width: number, height: number, depth: number, x: number, y: number) => {
      const geometry: Geometry = boxGeometry({ width, height, depth });
      group.add(new Mesh(geometry, material, 'back part').setPosition(x, y, -DEVICE_HALF_DEPTH));
    };
    box(groove, 0.7, 0.56, 0.012, 0, 0.52);
    box(plate, 0.68, 0.54, 0.03, 0, 0.52);
    for (let i = 0; i < 4; i++) box(groove, 0.2, 0.012, 0.036, 0, 0.66 + i * 0.03);
    for (let i = 0; i < 5; i++) box(groove, 0.62, 0.014, 0.008, 0, 1.0 + i * 0.05);
    return group;
  }
}
