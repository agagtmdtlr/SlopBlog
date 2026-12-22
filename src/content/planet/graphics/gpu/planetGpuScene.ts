import { VORONOI_CHUNK } from '../../../../lib/shading/wgsl/voronoi';
import { icosahedronGeometry, mergeGeometries, sphereGeometry, type Geometry } from '../../../../lib/geometry';
import { surfaceAxes, surfaceDirection, surfaceLatLon } from '../../../../lib/editable';
import { HeightData, SphereTerrainMesh, type SphereHeightField } from '../../../../lib/heightField';
import type { Vec3 } from '../../../../lib/math/math';
import { pickIndex, type PropKind } from '../../../../lib/props';
import { PROP_LINEAR_COLORS, propParts, treeShapes } from '../../../../lib/props/shapes';
import { ScenePicker } from '../../../../lib/editable/gpu/scenePicker';
import { ShadowFeature, type RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Node, Scene, SceneLights } from '../../../../lib/scene';
import { spawnLayout, type KindDef, type Kinds, type SpawnedObject, type Spot } from '../../../../lib/sceneObjects';
import { BRUSH_MAP_SIZE, drawBrushStrokeMap } from '../../../../lib/shading/brushStrokeMap';
import { installShading, PBR_MATERIAL } from '../../../../lib/shading/wgsl';
import { DataTexture } from '../../../../lib/texture';
import { BoatFleet } from '../../boats';
import { cloudBand, type Cloud } from '../../clouds';
import { MAX_TREES, scatterForest, type Tree, type TreeKind } from '../../forest';
import { PLANET_RADIUS } from '../../objects/terrain';
import { KIND_SPECS, LAYOUT, type SizeShape } from '../../placement';
import { TUNED } from '../../tuning';
import { MAX_HOUSES, canStand, houseAt, popScale, type House } from '../../village';
import { BoatSets } from './boatSets';
import { PLANET_TYPES } from './planetTypes';

/** 소품 한 칸의 월드 크기와 묻는 깊이 */
const UNIT = 0.012;
const SINK = 0.25;
/** 집 바닥의 반폭 (칸, 옆·앞)과 가장 낮은 귀에서 더 묻는 깊이 (칸) */
const HOUSE_HALF = [1.2, 0.9] as const;
const HOUSE_SINK = 0.08;
/** 해 그림자: 그림 크기, 상자 반폭, 빛 카메라 거리 */
const SHADOW_SIZE = 4096;
const SHADOW_HALF = 1.32;
const SHADOW_DISTANCE = 4;
/** 칠하는 동안 높이 그림을 다시 굽는 가장 짧은 간격, 숲을 다시 뿌리는 가장 짧은 간격 (ms) */
const HEIGHT_BAKE_MS = 300;
const FOREST_GROW_MS = 300;
/** 그림자가 쓰는 해 방향이 이 각(cos)보다 벌어지면 (편집기에서 해를 옮겼을 때) 차례를 기다리지 않고 맞춘다 */
const SUN_JUMP = Math.cos(0.03);
/** 배가 한 번에 나아가는 가장 긴 시간 (초, 탭을 떠났다 돌아왔을 때) */
const BOAT_STEP = 0.1;

/** 지은 소품 하나: 노드와 크기 */
interface GpuProp {
  readonly node: Node;
  readonly size: number;
}

/** 열 우선 4 × 4: 축 셋(크기 곱한)과 자리 */
function basis(x: Vec3, y: Vec3, z: Vec3, p: Vec3): number[] {
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1];
}

/** 소품·나무 자리: 위도·경도의 땅 높이에 앉히고 크기만큼 키운다 */
export function propMatrix(field: SphereHeightField, [latitude, longitude, heading]: Spot, size: number): number[] {
  const { up, front, side } = surfaceAxes(latitude, longitude, heading);
  const r = PLANET_RADIUS + field.heightAt(up) - SINK * UNIT * size;
  const s = UNIT * size;
  return basis(
    [side[0] * s, side[1] * s, side[2] * s],
    [up[0] * s, up[1] * s, up[2] * s],
    [-front[0] * s, -front[1] * s, -front[2] * s],
    [up[0] * r, up[1] * r, up[2] * r],
  );
}

/**
 * 누르면 선 집의 자리: 바닥 네 귀 가운데 가장 낮은 땅에 앉혀 비탈에서도 뜨지 않는다. `grown`은 솟아오르는 몫 (1이 다 선 크기).
 * 모양의 위(y)가 표면 바깥, -z가 문 쪽이다
 */
export function houseMatrix(field: SphereHeightField, { direction: up, front, size }: House, grown = 1): number[] {
  const side: Vec3 = [front[1] * up[2] - front[2] * up[1], front[2] * up[0] - front[0] * up[2], front[0] * up[1] - front[1] * up[0]];
  const full = UNIT * size;
  let ground = field.heightAt(up);
  for (const x of [-HOUSE_HALF[0], HOUSE_HALF[0]])
    for (const z of [-HOUSE_HALF[1], HOUSE_HALF[1]]) {
      const at = (i: 0 | 1 | 2) => up[i] + (side[i] * x + front[i] * z) * full;
      ground = Math.min(ground, field.heightAt([at(0), at(1), at(2)]));
    }
  const r = PLANET_RADIUS + ground - HOUSE_SINK * full;
  const s = full * grown;
  return basis([side[0] * s, side[1] * s, side[2] * s], [up[0] * s, up[1] * s, up[2] * s], [-front[0] * s, -front[1] * s, -front[2] * s], [up[0] * r, up[1] * r, up[2] * r]);
}

/** 바꿀 수 있는 한 색 */
const accentColor = (kind: PropKind, id: string): Vec3 => {
  const c = PROP_LINEAR_COLORS;
  if (kind === 'house') return c.roofs[pickIndex(id, c.roofs.length)];
  return kind === 'lighthouse' ? c.towerRed : kind === 'pine' ? c.pine : kind === 'roundTree' ? c.leaf : c.rock;
};
const ACCENT_ROUGHNESS: Readonly<Record<PropKind, number>> = { house: 0.8, lighthouse: 0.8, pine: 0.8, roundTree: 0.8, rock: 0.9 };

/** 구름 하나의 도형: 아래를 눌러 합친 뭉게들 */
function cloudGeometry(cloud: Cloud): Geometry {
  return mergeGeometries(
    cloud.puffs.map((puff) => icosahedronGeometry({ radius: puff.radius, detail: 1 }).scale(1, 0.72, 1).translate(puff.x, puff.y, puff.z).computeVertexNormals()),
  );
}

/**
 * 작은 행성을 순수 WebGPU 길(docs/content/planet.md "그리기 길")의 scene 데이터로 둔다:
 * 높이 마당 땅 메시와 반투명 바다 구(공용 PBR + 콘텐츠 막, `planetTypes.ts`), 손으로 놓은 소품, 저절로 자라는 숲(인스턴싱), 도는 구름 띠, 해 그림자(4096², 바뀔 때만 다시 그린다).
 * 빛은 장면 광원 묶음 하나(`render.lights`)이고 둘레 빛의 위쪽은 해 쪽이다. 편집기(지형 붓·오브젝트 모드·렌더 모드)는 콘텐츠가 `pick`·`propsMoved`·`terrainChanged`로 잇는다 (포팅 단계 7).
 */
export class PlanetGpuScene {
  readonly scene = new Scene('planet');
  private readonly lights = new SceneLights();
  private readonly shadow = new ShadowFeature({ size: SHADOW_SIZE, depthBias: 0, slopeBias: 0, redraw: 'changed' });
  private readonly terrain: SphereTerrainMesh;
  private readonly heights: HeightData;
  private readonly strokes = new DataTexture(drawBrushStrokeMap(BRUSH_MAP_SIZE), BRUSH_MAP_SIZE, BRUSH_MAP_SIZE, 'rgba8unorm', { mipmaps: true, label: 'brush strokes' });
  private readonly ground: Material;
  private readonly sea: Material;
  private readonly seaMesh: Mesh;
  readonly props: SpawnedObject<GpuProp>[];
  /** 소품 종류 (편집기 오브젝트 모드·배치 따라가기) */
  readonly propKinds: Kinds;
  private readonly materials = new Map<string, Material>();
  private readonly forest: Record<TreeKind, { trunk: InstanceSet; crown: InstanceSet }>;
  private trees: readonly Tree[] = [];
  /** 누르면 선 집: 집 모양 조각마다 인스턴스 묶음 하나, 세운 차례대로 */
  private readonly houseSets: readonly InstanceSet[];
  private readonly houses: { house: House; born: number; grown: boolean }[] = [];
  private readonly cloudNode = new Node('clouds');
  private clouds: { node: Mesh; cloud: Cloud; base: number[] }[] = [];
  private readonly fleet: BoatFleet;
  private readonly boatSets: BoatSets;
  private boatsAt = performance.now();
  /** 그림자를 마지막으로 다시 그리게 한 때와 그때의 해 방향 */
  private movedShadowAt = 0;
  private shadowSun: Vec3 = [0, 1, 0];
  private heightsDirty = false;
  private heightsBaked = performance.now();
  private forestDirty = false;
  private forestGrown = 0;
  /** 편집기 고르기: 바다는 반투명이라 뒤를 가리지 않는다 */
  private readonly picker = new ScenePicker((material) => material === this.sea);

  constructor(
    render: RenderContext,
    private readonly field: SphereHeightField,
  ) {
    installShading(render);
    render.shaders.register(VORONOI_CHUNK);
    for (const type of PLANET_TYPES) render.materials.register(type);
    render.lights = this.lights;
    render.enable(this.shadow);
    this.terrain = new SphereTerrainMesh(field, PLANET_RADIUS);
    this.heights = new HeightData(field);
    this.ground = new Material('planet.ground', {}, 'planet ground').setTexture('heights', this.heights.texture).setTexture('strokes', this.strokes);
    this.sea = new Material('planet.sea', {}, 'planet sea').setTexture('heights', this.heights.texture).setTexture('strokes', this.strokes);
    const groundMesh = new Mesh(this.terrain.geometry, this.ground, 'planet-ground');
    groundMesh.castShadow = groundMesh.receiveShadow = true;
    groundMesh.frustumCulled = false;
    this.seaMesh = new Mesh(sphereGeometry({ radius: 1, widthSegments: 128, heightSegments: 96 }), this.sea, 'planet-sea');
    this.seaMesh.receiveShadow = true;
    this.propKinds = this.makeKinds();
    this.props = spawnLayout<GpuProp>(LAYOUT, this.propKinds, TUNED.objects);
    const propRoot = new Node('planet-props');
    propRoot.add(...this.props.map((p) => p.instance.node));
    this.forest = { pine: this.treeSets('pine'), roundTree: this.treeSets('roundTree') };
    const forestRoot = new Node('planet-forest');
    for (const { trunk, crown } of Object.values(this.forest)) forestRoot.add(trunk, crown);
    this.fleet = new BoatFleet(field);
    this.boatSets = new BoatSets((color, roughness) => this.fixed(color, roughness));
    this.launchBoats();
    this.scene.add(this.boatSets.node);
    this.houseSets = this.makeHouseSets();
    const villageRoot = new Node('planet-village');
    villageRoot.add(...this.houseSets);
    this.rebuildClouds();
    this.scene.add(groundMesh, this.seaMesh, propRoot, forestRoot, villageRoot, this.cloudNode);
    this.growForest();
    render.addScene(this.scene);
  }

  /** 소품을 옮겼다 (편집기, 배치 따라가기): 숲이 새 빈터를 비우게 다시 뿌리고 그림자를 다시 그린다 */
  propsMoved(): void {
    this.forestDirty = true;
    this.shadow.invalidate();
  }

  /**
   * 표면 방향에 집을 세운다. 바다·비탈이거나 다른 집·소품에 너무 가까우면 세우지 않고 `false`를 준다.
   * 숲은 자리마다 운이 따로라 다시 뿌리지 않고 둘레 나무만 솎아도 같은 숲이다
   */
  addHouse(direction: Vec3): boolean {
    if (this.houses.length >= MAX_HOUSES) return false;
    const house = houseAt(this.field, TUNED.village, TUNED.sea.level, direction, this.occupied(), this.houses.length + 1, PLANET_RADIUS);
    if (!house) return false;
    this.pushHouse(house, false);
    this.villageChanged();
    return true;
  }

  /** 지금 서 있는 집 (세운 차례) */
  get village(): readonly House[] {
    return this.houses.map(({ house }) => house);
  }

  /** 저장한 집을 솟아오르는 연출 없이 다시 세운다. 그 사이 땅·소품이 바뀌어 설 수 없는 집은 뺀다 */
  restoreHouses(saved: readonly House[]): void {
    const before = this.houses.length;
    for (const house of saved) {
      if (this.houses.length >= MAX_HOUSES) break;
      if (canStand(this.field, TUNED.village, TUNED.sea.level, house.direction, this.occupied(), PLANET_RADIUS)) this.pushHouse(house, true);
    }
    if (this.houses.length > before) this.villageChanged();
  }

  /** 누르면 선 집을 모두 치우고, 비웠던 자리에 숲을 다시 뿌린다 */
  clearHouses(): void {
    this.houses.length = 0;
    for (const set of this.houseSets) set.setCount(0);
    this.forestDirty = true;
    this.shadow.invalidate();
  }

  /** 이미 있는 소품과 집의 표면 방향 */
  private occupied(): Vec3[] {
    return [...this.props.map((p) => surfaceDirection(p.spot[0], p.spot[1])), ...this.houses.map((h) => h.house.direction)];
  }

  private pushHouse(house: House, grown: boolean): void {
    const index = this.houses.push({ house, born: performance.now(), grown }) - 1;
    const roofs = PROP_LINEAR_COLORS.roofs;
    for (const set of this.houseSets) {
      set.setCount(this.houses.length);
      if (set.attributes.some((a) => a.semantic === 'instanceColor')) set.setColor(index, roofs[Math.floor(house.roof * roofs.length)]);
    }
    this.placeHouse(index, grown ? 1 : 0);
  }

  /** 집이 늘었다: 둘레 나무를 솎고 그림자를 다시 그린다 */
  private villageChanged(): void {
    this.clearTrees();
    this.refitForest();
    this.paintForest();
    this.shadow.invalidate();
  }

  /** 화면 한 점(NDC)에 보이는 소품 id를 앞에서 뒤로 (편집기 오브젝트 모드). 땅이 앞을 가리면 거기서 멈춘다 */
  pick(ndcX: number, ndcY: number, limit: number, viewProjection: readonly number[] | null): string[] {
    const targets = this.props.map((p) => ({ id: p.id, node: p.instance.node }));
    return this.picker.pick(this.scene, targets, viewProjection, ndcX, ndcY, limit);
  }

  /** 땅 높이가 바뀌었다 */
  terrainChanged(): void {
    this.terrain.update();
    for (const prop of this.props) this.propKinds[prop.kind].place(prop.instance, prop.spot);
    this.refitForest();
    this.houses.forEach((_, i) => this.placeHouse(i, 1));
    this.forestDirty = true;
    this.heightsDirty = true;
    this.shadow.invalidate();
  }

  /** 구름 값을 바꿨다: 새로 짓는다 */
  rebuildClouds(): void {
    for (const { node } of this.clouds) this.cloudNode.remove(node);
    const material = this.fixed(TUNED.clouds.color as unknown as Vec3, 1);
    this.clouds = cloudBand(TUNED.clouds).map((cloud) => {
      const { up, front, side } = surfaceAxes(cloud.latitude, cloud.longitude, cloud.heading);
      const s = cloud.size;
      const base = basis([side[0] * s, side[1] * s, side[2] * s], [up[0] * s, up[1] * s, up[2] * s], [-front[0] * s, -front[1] * s, -front[2] * s], [up[0] * cloud.orbit, up[1] * cloud.orbit, up[2] * cloud.orbit]);
      const node = new Mesh(cloudGeometry(cloud), material, 'planet-cloud');
      node.castShadow = node.receiveShadow = true;
      this.cloudNode.add(node);
      return { node, cloud, base };
    });
    this.shadow.invalidate();
  }

  /** 배 규칙·해수면이 바뀌었다: 처음부터 다시 띄운다 */
  launchBoats(): void {
    this.fleet.launch(TUNED.boats, TUNED.sea.level);
    this.shadow.invalidate();
  }

  /** 숲 규칙·해수면·소품 자리가 바뀌었다: 조금 뒤 다시 뿌린다 */
  markForest(): void {
    this.forestDirty = true;
  }

  /** 튜닝 값을 빛·재질·그림자에 쓰고, 구름을 돌리고 배를 움직인다. 그리기 전에 부른다 */
  sync(sunDirection: Vec3): void {
    const l = TUNED.light;
    const shadow = TUNED.shadow;
    const now = performance.now();
    // 움직이는 것(해·구름·배)의 그림자는 정한 횟수로만 다시 그린다 (매 프레임 4096²를 그리면 무겁다)
    const redraw = now - this.movedShadowAt >= 1000 / TUNED.clouds.shadowRate;
    if (redraw) this.movedShadowAt = now;
    const s = this.shadowSun;
    if (redraw || s[0] * sunDirection[0] + s[1] * sunDirection[1] + s[2] * sunDirection[2] < SUN_JUMP) this.shadowSun = sunDirection;
    this.lights
      .setSun(sunDirection, [l.sunColor[0] * l.sunStrength, l.sunColor[1] * l.sunStrength, l.sunColor[2] * l.sunStrength])
      .setAmbient([l.sky[0] * l.ambient, l.sky[1] * l.ambient, l.sky[2] * l.ambient], [l.ground[0] * l.ambient, l.ground[1] * l.ambient, l.ground[2] * l.ambient], sunDirection);
    const shadowNow = this.lights.sun.shadow;
    const want = shadow.enabled
      ? { center: [0, 0, 0] as Vec3, radius: SHADOW_HALF, distance: SHADOW_DISTANCE, bias: shadow.bias, normalBias: shadow.normalBias, softness: shadow.softness * 1.5, direction: this.shadowSun }
      : null;
    if (JSON.stringify(shadowNow) !== JSON.stringify(want)) this.lights.setShadow(want);

    const t = TUNED.terrain;
    this.ground
      .set('radius', PLANET_RADIUS)
      .set('seaLevel', TUNED.sea.level)
      .set('beach', t.beach)
      .set('forestLine', t.forestLine)
      .set('rockLine', t.rockLine)
      .set('snowLine', t.snowLine)
      .set('blend', t.blend)
      .set('cliff', t.cliff)
      .set('groundRoughness', t.roughness)
      .set('sand', t.sand)
      .set('grass', t.grass)
      .set('forest', t.forest)
      .set('rock', t.rock)
      .set('snow', t.snow);
    const brush = TUNED.brush;
    const sea = TUNED.sea;
    for (const material of [this.ground, this.sea]) {
      material
        .set('size', brush.size)
        .set('stretch', brush.stretch)
        .set('soft', brush.soft)
        .set('wobble', brush.wobble)
        .set('strength', brush.enabled ? brush.strength : 0)
        .set('hue', brush.hue)
        .set('paintValue', brush.value)
        .set('saturation', brush.saturation)
        .set('grain', brush.grain)
        .set('grainScale', brush.grainScale)
        .set('relief', brush.enabled ? brush.relief : 0)
        .set('press', brush.enabled ? brush.press : 0)
        .set('paper', brush.paper);
    }
    this.sea
      .set('seaLevel', sea.level)
      .set('deep', sea.color)
      .set('shallow', sea.shallow)
      .set('shallowDepth', sea.shallowDepth)
      .set('foam', sea.foam)
      .set('foamWidth', sea.foamWidth)
      .set('waves', sea.waves)
      .set('waveScale', sea.waveScale)
      .set('seaRoughness', sea.roughness)
      .set('opacity', sea.opacity)
      .set('time', (now / 1000) % 1000);
    this.seaMesh.setScale(PLANET_RADIUS + sea.level);
    this.seaMesh.visible = sea.visible;

    if (this.heightsDirty && now - this.heightsBaked >= HEIGHT_BAKE_MS) {
      this.heights.update();
      this.heightsDirty = false;
      this.heightsBaked = now;
    }
    if (this.forestDirty && now - this.forestGrown >= FOREST_GROW_MS) this.growForest();
    this.growHouses(now);
    const clouds = TUNED.clouds;
    const seconds = now / 1000;
    for (const { node, cloud, base } of this.clouds) node.setLocalMatrix(rotateY(cloud.speed * seconds, base));
    this.cloudNode.visible = clouds.enabled;
    const boats = TUNED.boats;
    this.fleet.step(Math.min(BOAT_STEP, Math.max(0, (now - this.boatsAt) / 1000)), boats, sea.level);
    this.boatsAt = now;
    this.boatSets.update(this.fleet.boats, PLANET_RADIUS + sea.level, UNIT * boats.size, seconds, sea.foam, boats.wake);
    this.boatSets.node.visible = sea.visible;
    const moving = (clouds.enabled && this.clouds.length > 0 && clouds.speed > 0) || this.fleet.boats.length > 0;
    if (redraw && moving) this.shadow.invalidate();
  }

  /** 지금 땅·규칙·소품 자리로 숲을 다시 뿌린다 */
  private growForest(): void {
    const keepOut = this.props.map((p) => surfaceDirection(p.spot[0], p.spot[1]));
    const rules = TUNED.forest;
    this.trees = scatterForest(this.field, rules, TUNED.sea.level, keepOut, PLANET_RADIUS);
    this.clearTrees();
    this.refitForest();
    this.paintForest();
    this.forestDirty = false;
    this.forestGrown = performance.now();
    this.shadow.invalidate();
  }

  /** 누르면 선 집 둘레의 나무를 치운다 */
  private clearTrees(): void {
    if (this.houses.length === 0) return;
    const near = Math.cos(TUNED.village.clear);
    this.trees = this.trees.filter(({ direction: t }) => !this.houses.some(({ house: { direction: h } }) => h[0] * t[0] + h[1] * t[1] + h[2] * t[2] > near));
  }

  /** 막 세운 집을 솟아오르게 한다. 그림자는 다 섰을 때 한 번 더 그린다 (4096²라 매 프레임 그리지 않는다) */
  private growHouses(now: number): void {
    const span = TUNED.village.popSeconds * 1000;
    this.houses.forEach((entry, i) => {
      if (entry.grown) return;
      const t = span > 0 ? (now - entry.born) / span : 1;
      this.placeHouse(i, popScale(t));
      if (t < 1) return;
      entry.grown = true;
      this.shadow.invalidate();
    });
  }

  private placeHouse(index: number, grown: number): void {
    const matrix = houseMatrix(this.field, this.houses[index].house, grown);
    for (const set of this.houseSets) {
      set.data.set(matrix, index * set.stride + set.offsetOf('instanceMatrix'));
      set.markChanged();
    }
  }

  /** 집 모양 조각(벽·지붕·문·굴뚝)의 인스턴스 묶음. 지붕만 집마다 색이 다르다 */
  private makeHouseSets(): InstanceSet[] {
    return propParts('house').map((part, i) => {
      const accent = part.material === 'accent';
      const material = part.material === 'accent' ? this.fixed([1, 1, 1], ACCENT_ROUGHNESS.house) : this.fixed(part.material.color, part.material.roughness);
      const set = new InstanceSet(part.geometry.translate(...part.position), material, accent ? ['instanceMatrix', 'instanceColor'] : ['instanceMatrix'], 16, `village-house-${i}`);
      set.castShadow = set.receiveShadow = true;
      return set;
    });
  }

  private treeSets(kind: TreeKind): { trunk: InstanceSet; crown: InstanceSet } {
    const { trunk, crown } = treeShapes(kind);
    const c = PROP_LINEAR_COLORS;
    const trunkSet = new InstanceSet(trunk, this.fixed(c.trunk, 0.8), ['instanceMatrix'], 64, `forest-${kind}-trunk`);
    const crownSet = new InstanceSet(crown, this.fixed(c.leaf, 0.8), ['instanceMatrix', 'instanceColor'], 64, `forest-${kind}-crown`);
    for (const set of [trunkSet, crownSet]) set.castShadow = set.receiveShadow = true;
    return { trunk: trunkSet, crown: crownSet };
  }

  /** 나무를 새 땅 높이에 다시 앉힌다 */
  private refitForest(): void {
    const counts: Record<TreeKind, number> = { pine: 0, roundTree: 0 };
    for (const tree of this.trees) counts[tree.kind]++;
    for (const kind of ['pine', 'roundTree'] as const) {
      this.forest[kind].trunk.setCount(Math.min(counts[kind], MAX_TREES));
      this.forest[kind].crown.setCount(Math.min(counts[kind], MAX_TREES));
      counts[kind] = 0;
    }
    for (const tree of this.trees) {
      const { trunk, crown } = this.forest[tree.kind];
      const index = counts[tree.kind]++;
      const [latitude, longitude] = surfaceLatLon(tree.direction);
      const matrix = propMatrix(this.field, [latitude, longitude, tree.heading, 1, 0], tree.size);
      trunk.data.set(matrix, index * trunk.stride + trunk.offsetOf('instanceMatrix'));
      crown.data.set(matrix, index * crown.stride + crown.offsetOf('instanceMatrix'));
    }
    for (const { trunk, crown } of Object.values(this.forest)) {
      trunk.markChanged();
      crown.markChanged();
    }
  }

  /** 잎 색: 튜닝 색을 나무마다 밝기와 노란 쪽으로 흔든다 */
  private paintForest(): void {
    const colors = TUNED.forest;
    const counts: Record<TreeKind, number> = { pine: 0, roundTree: 0 };
    for (const tree of this.trees) {
      const base = tree.kind === 'pine' ? colors.pine : colors.leaf;
      const k = 1 + tree.tint * colors.tint;
      const crown = this.forest[tree.kind].crown;
      const at = counts[tree.kind]++ * crown.stride + crown.offsetOf('instanceColor');
      crown.data[at] = base[0] * k * (1 + tree.tint * colors.tint * 0.4);
      crown.data[at + 1] = base[1] * k;
      crown.data[at + 2] = base[2] * k * (1 - tree.tint * colors.tint * 0.3);
    }
    for (const { crown } of Object.values(this.forest)) crown.markChanged();
  }

  /** 고정 색 재질 (색·거칠기마다 한 벌, 공용 PBR) */
  private fixed(color: Vec3, roughness: number): Material {
    const key = `${color.join(',')}:${roughness}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new Material(PBR_MATERIAL.name, { baseColor: color, roughness }, `planet ${key}`);
      this.materials.set(key, material);
    }
    return material;
  }

  /** 소품 종류: 조각마다 메시, 자리는 `propMatrix` */
  private makeKinds(): Kinds {
    const place = (prop: GpuProp, spot: Spot) => {
      prop.node.setLocalMatrix(propMatrix(this.field, spot, prop.size));
    };
    const kind = <P extends SizeShape>(name: PropKind, seedOf: (params: P) => number = () => 1): KindDef<P, GpuProp> => ({
      ...(KIND_SPECS[name] as never as KindDef<P, GpuProp>),
      params: KIND_SPECS[name].params as never,
      build: ({ id, params }, spot) => {
        const node = new Node(id);
        const accent = this.fixed(accentColor(name, id), ACCENT_ROUGHNESS[name]);
        for (const part of propParts(name, seedOf(params))) {
          const material = part.material === 'accent' ? accent : this.fixed(part.material.color, part.material.roughness);
          const mesh = new Mesh(part.geometry, material, `${id} part`).setPosition(...part.position);
          mesh.castShadow = mesh.receiveShadow = true;
          node.add(mesh);
        }
        const prop = { node, size: params.size };
        place(prop, spot);
        return prop;
      },
      place,
    });
    return {
      house: kind('house'),
      lighthouse: kind('lighthouse'),
      pine: kind('pine'),
      roundTree: kind('roundTree'),
      rock: kind<SizeShape & { seed: number }>('rock', (params) => params.seed),
    };
  }
}

/** Y축 둘레로 `angle`만큼 돌린 행렬 × `base` (열 우선) */
function rotateY(angle: number, base: readonly number[]): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = base.slice();
  for (let col = 0; col < 4; col++) {
    const x = base[col * 4];
    const z = base[col * 4 + 2];
    out[col * 4] = c * x + s * z;
    out[col * 4 + 2] = -s * x + c * z;
  }
  return out;
}
