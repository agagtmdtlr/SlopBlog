import { Group, Mesh, PerspectiveCamera, SphereGeometry, Vector3, type Material } from 'three';
import { RayPicker } from '../../../lib/editable/graphics/rayPicker';
import { abs, float, frontFacing, mix, normalView, normalWorldGeometry, select, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { RenderMode } from '../../../lib/editable';
import type { SphereHeightField } from '../../../lib/heightField';
import { HeightTexture } from '../../../lib/heightField/graphics/heightTexture';
import { SphereTerrainGeometry } from '../../../lib/heightField/graphics/sphereTerrain';
import { createBrushStrokeTexture, PBR_CLAY, type SceneLights } from '../../../lib/shading';
import { srgbToLinear } from '../../../lib/shading/node/color';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { PLANET_RADIUS } from '../objects/terrain';
import { paintCellUniforms } from '../shaders/paintCells';
import { seaCoat, seaColorUniforms } from '../shaders/seaColor';
import { terrainCoat, terrainColorUniforms } from '../shaders/terrainColor';
import { PlanetShadow, SHADOW_SIZE } from './planetShadow';
import { PlanetProps, type Prop } from './props';
import { PlanetForest } from './forest';
import { PlanetClouds } from './clouds';
import { scatterForest } from '../forest';
import { surfaceDirection } from '../../../lib/editable';
import { followTuning, placeSpawned, spawnLayout, type SpawnedObject } from '../../../lib/sceneObjects';
import { LAYOUT } from '../placement';
import { PLANET_TUNING, TUNED } from '../tuning';

/** 바다 구의 나눔 (가로·세로) */
const SEA_SEGMENTS = [128, 96] as const;

/** 칠하는 동안 높이 그림(바다 깊이)을 다시 굽는 가장 짧은 간격 (ms). 한 번에 70ms쯤 걸린다 */
const HEIGHT_BAKE_MS = 300;

/** 땅을 칠하거나 숲 값을 바꾸는 동안 숲을 다시 뿌리는 가장 짧은 간격 (ms). 사이에는 나무를 새 땅 높이에 다시 앉히기만 한다 */
const FOREST_GROW_MS = 300;

/**
 * 작은 행성을 그리는 층 (docs/content/planet.md): 높이 마당으로 구운 땅 메시와 해수면의 바다 구, 해 그림자.
 * 바다는 땅 높이 그림으로 깊이를 읽어 얕은 곳·거품을 칠한다. 땅 높이는 `terrainChanged`로 다시 굽는다 (편집기 지형 탭). 렌더 모드(광원·와이어·노멀)는 개발 서버에서만 바꿔 끼운다.
 */
export class PlanetLayer implements RenderLayer {
  readonly object = new Group();
  private readonly terrain: SphereTerrainGeometry;
  private readonly ground: Mesh;
  private readonly sea: Mesh;
  private readonly seaGeometry = new SphereGeometry(1, ...SEA_SEGMENTS);
  private seaMaterial: Material;
  private readonly groundMaterial: Material;
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly sunColor = new Vector3();
  private readonly sky = new Vector3();
  private readonly groundLight = new Vector3();
  private readonly lights: SceneLights;
  private readonly colors = terrainColorUniforms();
  private readonly seaColors = seaColorUniforms();
  private readonly paint = paintCellUniforms();
  /** 붓결 그림 (코드로 그린다, 2026-12-21 사용자 결정) */
  private readonly strokes = createBrushStrokeTexture();
  private readonly heights: HeightTexture;
  private readonly shadowUniforms = { texel: { value: 1 / SHADOW_SIZE }, bias: { value: 0.0008 }, normalBias: { value: 0.006 } };
  private readonly shadow = new PlanetShadow(this.shadowUniforms);
  /** 손으로 놓은 소품 (배치 파일, 편집기 오브젝트 모드) */
  readonly props: SpawnedObject<Prop>[];
  readonly propKinds: PlanetProps;
  private readonly propGroup = new Group();
  /** 저절로 자라는 숲 (튜닝 `forest`) */
  readonly forest: PlanetForest;
  private forestDirty = false;
  private forestGrown = 0;
  /** 행성 둘레를 도는 구름 띠 (튜닝 `clouds`) */
  readonly clouds: PlanetClouds;
  private cloudShadowAt = 0;
  /** 편집기 고르기용: 지난 프레임 카메라를 따라 둔다 (WebGPU는 픽셀을 동기로 읽을 수 없어 광선을 쏜다) */
  private readonly pickCamera = new PerspectiveCamera();
  private readonly picker = new RayPicker();
  private canvasAspect = 1;
  private heightsDirty = false;
  private heightsBaked = 0;
  private readonly debugMaterials = new Map<'wireframe' | 'normals', Material>();
  private mode: RenderMode = 'lit';
  private readonly stops: (() => void)[] = [];

  constructor(private readonly field: SphereHeightField) {
    // 둘레 빛의 위쪽은 해 쪽: 낮 쪽은 하늘빛, 밤 쪽은 어두운 빛을 받는다
    this.lights = {
      sun: { direction: this.sunDirection, color: this.sunColor, shadow: this.shadow.shadow },
      ambient: { sky: this.sky, ground: this.groundLight, up: this.sunDirection },
    };
    this.terrain = new SphereTerrainGeometry(field, PLANET_RADIUS);
    this.heights = new HeightTexture(field);
    this.heightsBaked = performance.now();
    this.groundMaterial = createPbrNodeMaterial({ lights: this.lights, coat: terrainCoat(this.colors, this.paint, this.heights.texture, this.strokes) });
    this.ground = new Mesh(this.terrain.geometry, this.groundMaterial);
    this.ground.name = 'planet-ground';
    this.seaMaterial = this.createSeaMaterial();
    this.sea = new Mesh(this.seaGeometry, this.seaMaterial);
    this.sea.name = 'planet-sea';
    this.propKinds = new PlanetProps(field, this.lights);
    this.props = spawnLayout<Prop>(LAYOUT, this.propKinds.kinds, TUNED.objects);
    for (const prop of this.props) this.propGroup.add(prop.instance.group);
    this.propGroup.name = 'planet-props';
    this.forest = new PlanetForest(field, this.lights);
    this.clouds = new PlanetClouds(this.lights);
    this.clouds.rebuild(TUNED.clouds, TUNED.clouds);
    this.object.add(this.ground, this.sea, this.propGroup, this.forest.object, this.clouds.object);
    this.growForest();
    // 편집기에서 소품을 옮기면 그림자를 다시 그리고, 숲이 새 빈터를 비우게 다시 뿌린다
    this.stops.push(
      followTuning(PLANET_TUNING, 'objects', this.props, this.propKinds.kinds, () => {
        this.shadow.markDirty();
        this.forestDirty = true;
      }),
    );
    this.stops.push(PLANET_TUNING.onChange(() => (this.forestDirty = true), 'forest'));
    this.stops.push(PLANET_TUNING.onChange(() => (this.forestDirty = true), 'sea', 'level'));
    // 구름 값을 바꾸면 새로 짓는다 (빠르기·그림자 횟수는 매 프레임 읽는다)
    this.stops.push(
      PLANET_TUNING.onChange(({ key }) => {
        if (key === 'speed' || key === 'shadowRate') return;
        this.clouds.rebuild(TUNED.clouds, TUNED.clouds);
        this.shadow.markDirty();
      }, 'clouds'),
    );
    this.stops.push(
      PLANET_TUNING.onChange(() => {
        this.seaMaterial.dispose();
        this.seaMaterial = this.createSeaMaterial();
        if (this.mode === 'lit' || this.mode === 'lighting') this.sea.material = this.seaMaterial;
      }, 'sea', 'opacity'),
    );
  }

  private createSeaMaterial(): Material {
    return createPbrNodeMaterial({ lights: this.lights, coat: seaCoat(this.seaColors, this.paint, this.heights.texture, this.strokes), opacity: TUNED.sea.opacity });
  }

  /** 땅 높이가 바뀌었다: 메시를 다시 굽고, 그림자와 높이 그림(바다 깊이)을 다시 그리게 한다 */
  terrainChanged(): void {
    this.terrain.update();
    // 소품은 새 땅 높이에 다시 앉는다
    for (const prop of this.props) placeSpawned(prop, this.propKinds.kinds, prop.spot);
    // 나무는 곧바로 새 땅에 다시 앉고, 자라는 자리는 조금 뒤에 다시 고른다
    this.forest.refit();
    this.forestDirty = true;
    this.shadow.markDirty();
    this.heightsDirty = true;
  }

  /** 지금 땅·규칙·소품 자리로 숲을 다시 뿌린다 */
  private growForest(): void {
    const keepOut = this.props.map((p) => surfaceDirection(p.spot[0], p.spot[1]));
    const rules = TUNED.forest;
    this.forest.setTrees(scatterForest(this.field, rules, TUNED.sea.level, keepOut, PLANET_RADIUS), rules);
    this.forestDirty = false;
    this.forestGrown = performance.now();
    this.shadow.markDirty();
  }

  /** 해 그림자 깊이 그림 (해나 땅이 바뀔 때만 그린다) */
  prepare(renderer: WebGPURenderer): void {
    this.shadow.draw(renderer, this.object, this.sunDirection, TUNED.shadow.enabled);
  }

  /** 편집기 렌더 모드 (개발 서버에서만 부른다). 광원 보기는 공용 PBR의 회색 흙, 와이어·노멀은 땅만 그린다 */
  setRenderMode(mode: RenderMode): void {
    this.mode = mode;
    PBR_CLAY.value = mode === 'lighting' ? 1 : 0;
    if (mode === 'wireframe' || mode === 'normals') {
      this.ground.material = this.debugMaterial(mode);
      this.sea.material = this.seaMaterial;
    } else {
      this.ground.material = this.groundMaterial;
      this.sea.material = this.seaMaterial;
    }
  }

  private debugMaterial(mode: 'wireframe' | 'normals'): Material {
    let material = this.debugMaterials.get(mode);
    if (material) return material;
    const node = new MeshBasicNodeMaterial();
    if (mode === 'normals') {
      const faceNormal = select(frontFacing, normalWorldGeometry, normalWorldGeometry.negate());
      node.colorNode = srgbToLinear(vec3(faceNormal).mul(0.5).add(0.5));
    } else {
      node.wireframe = true;
      node.colorNode = vec3(mix(float(0.12), float(0.85), abs(normalView.z)));
    }
    material = node;
    this.debugMaterials.set(mode, material);
    return material;
  }

  /** 화면 한 점(NDC)에 보이는 소품 id를 앞에서 뒤로 (편집기 오브젝트 모드). 땅이 앞을 가리면 거기서 멈춘다 */
  pick(ndcX: number, ndcY: number, limit: number, aspect: number): string[] {
    this.canvasAspect = aspect;
    this.pickCamera.aspect = aspect;
    this.pickCamera.updateProjectionMatrix();
    const targets = this.props.map((p) => ({ id: p.id, object: p.instance.group }));
    return this.picker.pick(this.object, this.pickCamera, targets, ndcX, ndcY, limit);
  }

  update({ environment, camera }: FrameView): void {
    const pick = this.pickCamera;
    pick.fov = (camera.fovY * 180) / Math.PI;
    pick.aspect = this.canvasAspect;
    pick.near = camera.near;
    pick.far = camera.far;
    pick.up.set(...camera.up);
    pick.position.set(...camera.position);
    pick.lookAt(...camera.target);
    pick.updateProjectionMatrix();
    pick.updateMatrixWorld();

    const l = TUNED.light;
    this.sunDirection.set(...environment.lightDirection);
    this.sunColor.set(...l.sunColor).multiplyScalar(l.sunStrength);
    this.sky.set(...l.sky).multiplyScalar(l.ambient);
    this.groundLight.set(...l.ground).multiplyScalar(l.ambient);

    const t = TUNED.terrain;
    const c = this.colors;
    c.radius.value = PLANET_RADIUS;
    c.seaLevel.value = TUNED.sea.level;
    c.beach.value = t.beach;
    c.forestLine.value = t.forestLine;
    c.rockLine.value = t.rockLine;
    c.snowLine.value = t.snowLine;
    c.blend.value = t.blend;
    c.cliff.value = t.cliff;
    c.roughness.value = t.roughness;
    c.sand.value.set(...t.sand);
    c.grass.value.set(...t.grass);
    c.forest.value.set(...t.forest);
    c.rock.value.set(...t.rock);
    c.snow.value.set(...t.snow);

    const brush = TUNED.brush;
    const p = this.paint;
    p.size.value = brush.size;
    p.stretch.value = brush.stretch;
    p.soft.value = brush.soft;
    p.wobble.value = brush.wobble;
    p.strength.value = brush.enabled ? brush.strength : 0;
    p.hue.value = brush.hue;
    p.value.value = brush.value;
    p.saturation.value = brush.saturation;
    p.grain.value = brush.grain;
    p.grainScale.value = brush.grainScale;
    p.paper.value.set(...brush.paper);

    const shadow = TUNED.shadow;
    this.shadowUniforms.texel.value = shadow.softness / SHADOW_SIZE;
    this.shadowUniforms.bias.value = shadow.bias;
    this.shadowUniforms.normalBias.value = shadow.normalBias;

    const now = performance.now();
    if (this.heightsDirty && now - this.heightsBaked >= HEIGHT_BAKE_MS) {
      this.heights.update();
      this.heightsDirty = false;
      this.heightsBaked = now;
    }
    if (this.forestDirty && now - this.forestGrown >= FOREST_GROW_MS) this.growForest();
    // 구름은 돌고, 해 그림자는 정한 횟수로만 다시 그린다 (그림자 깊이 그림을 매 프레임 그리면 무겁다)
    const clouds = TUNED.clouds;
    this.clouds.update(now / 1000);
    this.clouds.object.visible = clouds.enabled && (this.mode === 'lit' || this.mode === 'lighting');
    if (this.clouds.object.visible && this.clouds.count > 0 && clouds.speed > 0 && now - this.cloudShadowAt >= 1000 / clouds.shadowRate) {
      this.cloudShadowAt = now;
      this.shadow.markDirty();
    }
    const sea = TUNED.sea;
    const s = this.seaColors;
    s.seaLevel.value = sea.level;
    s.deep.value.set(...sea.color);
    s.shallow.value.set(...sea.shallow);
    s.shallowDepth.value = sea.shallowDepth;
    s.foam.value.set(...sea.foam);
    s.foamWidth.value = sea.foamWidth;
    s.waves.value = sea.waves;
    s.waveScale.value = sea.waveScale;
    s.roughness.value = sea.roughness;
    s.time.value = (now / 1000) % 1000;
    this.sea.scale.setScalar(PLANET_RADIUS + sea.level);
    // 와이어·노멀에서는 땅 모양만 본다
    this.sea.visible = sea.visible && (this.mode === 'lit' || this.mode === 'lighting');
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    if (this.mode === 'lighting') PBR_CLAY.value = 0;
    this.terrain.dispose();
    this.heights.dispose();
    this.strokes.dispose();
    this.shadow.dispose();
    this.propKinds.dispose();
    this.forest.dispose();
    this.clouds.dispose();
    this.seaGeometry.dispose();
    this.groundMaterial.dispose();
    this.seaMaterial.dispose();
    for (const material of this.debugMaterials.values()) material.dispose();
  }
}
