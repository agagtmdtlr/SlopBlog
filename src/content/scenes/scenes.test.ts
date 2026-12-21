import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MATERIAL,
  MODEL_MATERIAL,
  SceneObjectBook,
  materialKey,
  newModelObject,
  newSceneFile,
  newSceneObject,
  propertyKey,
  readSceneFile,
  sceneFilePath,
  scenePages,
  type SceneMaterial,
  type SceneObject,
} from '../../lib/sceneFile';
import { defineTuning, findTuning, LOOK_MAX } from '../../lib/tuning';
import { orbitOf, sceneContent, type SceneTuning } from '.';
import { SceneObjects, type SceneObjectView } from './objects';
import { SceneGpuScene } from './graphics/gpu/sceneGpuScene';
import { writeGlb } from '../../lib/gltf';
import { RenderContext } from '../../lib/render';
import { fakeGpu } from '../../lib/render/testing/fakeGpu';
import { Mesh, type Node } from '../../lib/scene';

describe('씬 실행기', () => {
  it('씬 파일 하나로 콘텐츠를 만들고 튜닝을 올린다 (값은 씬 파일에 저장)', () => {
    const scene = { ...newSceneFile('시험 씬'), ground: { ...newSceneFile('x').ground, size: 33 } };
    const definition = sceneContent('test-scene', JSON.parse(JSON.stringify(scene)));
    expect(definition.id).toBe('test-scene');
    const tuning = findTuning('test-scene');
    expect(tuning?.problems).toEqual([]);
    expect(tuning?.values.ground.size).toBe(33);
    expect(tuning?.saveFiles('stored')).toEqual([]);
    expect(tuning?.look.length).toBeGreaterThan(0);
    expect(tuning?.look.length).toBeLessThanOrEqual(LOOK_MAX);
    tuning!.set('ground', 'size', 50);
    const [file] = tuning!.saveFiles('stored');
    expect(file.file).toBe('src/content/scenes/test-scene/scene.json');
    expect((file.values as typeof scene).ground.size).toBe(50);
    expect((file.values as typeof scene).title).toBe('시험 씬');
  });

  it('틀린 씬 파일은 만들지 않는다', () => {
    expect(() => sceneContent('broken', { version: 1 })).toThrow(/title/);
  });

  it('도는 카메라는 씬 파일의 자리에서 시작한다', () => {
    const camera = { fovY: 45, position: [3, 4, 5] as [number, number, number], target: [1, 1, 1] as [number, number, number] };
    const orbit = orbitOf(camera);
    orbit.position.forEach((v, i) => expect(v).toBeCloseTo(camera.position[i], 6));
  });
});

describe('씬 오브젝트 더하기·빼기', () => {
  const setup = () => {
    const scene = { ...newSceneFile('오브젝트 시험'), objects: [newSceneObject('box', 'box-1')] };
    const read = readSceneFile(JSON.parse(JSON.stringify(scene)));
    const book = new SceneObjectBook(read.objects);
    const tuning: SceneTuning = defineTuning('objects-test', sceneFilePath('objects-test'), scenePages(read, sceneFilePath('objects-test'), book), {});
    const shown = new Map<string, number[]>();
    const looks = new Map<string, SceneObject>();
    const materialLooks = new Map<string, SceneMaterial>();
    const view: SceneObjectView = {
      addObject: (o) => {
        shown.set(o.id, [...o.pose]);
        looks.set(o.id, o);
      },
      removeObject: (o) => shown.delete(o),
      setPose: (o, pose) => shown.set(o, [...pose]),
      setLook: (o) => looks.set(o.id, o),
      setMaterial: (m) => materialLooks.set(m.id, m),
      removeMaterial: (id) => materialLooks.delete(id),
      bounds: () => null,
    };
    let changed = 0;
    const objects = new SceneObjects(tuning, book, view, () => changed++);
    const list = objects.list(() => [1, 0, 2]);
    return { tuning, shown, looks, materialLooks, objects, list, changed: () => changed };
  };

  it('더하면 칸·그림이 생기고 되돌리기·다시 하기가 된다', () => {
    const { tuning, shown, objects, list, changed } = setup();
    expect([...shown.keys()]).toEqual(['box-1']);
    const added = list.add('sphere')!;
    expect(added.id).toBe('sphere-1');
    expect(objects.ids()).toEqual(['box-1', 'sphere-1']);
    expect(shown.get('sphere-1')).toEqual([1, 0.5, 2, 0, 0, 0, 1, 1, 1]);
    expect(changed()).toBe(1);
    const [file] = tuning.saveFiles('stored');
    expect((file.values as { objects: { id: string; kind: string }[] }).objects.map((o) => `${o.id}:${o.kind}`)).toEqual(['box-1:box', 'sphere-1:sphere']);
    tuning.set('objects', 'sphere-1', [3, 0.5, 2, 0, 0, 0, 1, 1, 1]);
    expect(shown.get('sphere-1')?.[0]).toBe(3);
    added.action.undo();
    expect(objects.ids()).toEqual(['box-1']);
    added.action.redo();
    // 다시 하면 걷을 때의 자세로 돌아온다
    expect(shown.get('sphere-1')?.[0]).toBe(3);
    expect(list.add('teapot')).toBeNull();
  });

  it('복제는 옆에 같은 모양을 놓고, 지우기는 되돌리면 그 자세로 돌아온다', () => {
    const { objects, list, shown } = setup();
    const copy = list.duplicate('box-1')!;
    expect(copy.id).toBe('box-2');
    expect(shown.get('box-2')).toEqual([0.5, 0.5, 0.5, 0, 0, 0, 1, 1, 1]);
    const removed = list.remove('box-1')!;
    expect(objects.ids()).toEqual(['box-2']);
    removed.action.undo();
    expect(objects.ids()).toEqual(['box-2', 'box-1']);
    expect(shown.get('box-1')).toEqual([0, 0.5, 0, 0, 0, 0, 1, 1, 1]);
    expect(list.remove('nothing')).toBeNull();
    expect(objects.editables().map((o) => o.pose?.key)).toEqual(['box-2', 'box-1']);
  });

  it('속성 칸(이름·재질·모양 값)을 바꾸면 그림과 씬 파일이 따르고, 복제는 재질·모양을 잇는다', () => {
    const { tuning, looks, objects, list, changed } = setup();
    const added = list.add('cylinder')!;
    expect(Object.keys(tuning.page('properties').params).filter((key) => key.startsWith('cylinder-1:'))).toEqual([
      'cylinder-1:label',
      'cylinder-1:material',
      'cylinder-1:sides',
      'cylinder-1:top',
    ]);
    // 메쉬를 더하면 기본 재질이 붙는다
    expect(objects.objectOf('cylinder-1').material).toBe(DEFAULT_MATERIAL);
    const before = changed();
    tuning.set('properties', propertyKey('cylinder-1', 'label'), '  기둥  ');
    expect(changed()).toBe(before + 1);
    expect(objects.editables().find((o) => o.id === 'cylinder-1')?.label).toBe('기둥');
    tuning.set('properties', propertyKey('cylinder-1', 'sides'), 6);
    expect(looks.get('cylinder-1')?.shape).toEqual({ sides: 6, top: 1 });
    const [file] = tuning.saveFiles('stored');
    const saved = readSceneFile(file.values).objects;
    expect(saved.find((o) => o.id === 'cylinder-1')).toMatchObject({ label: '기둥', material: DEFAULT_MATERIAL, shape: { sides: 6, top: 1 } });
    // 모양 값이 없는 도형은 파일에 shape를 적지 않는다
    expect((file.values as { objects: Record<string, unknown>[] }).objects[0]).not.toHaveProperty('shape');
    // 이름을 비우면 지운다
    tuning.set('properties', propertyKey('cylinder-1', 'label'), '');
    expect(readSceneFile(tuning.saveFiles('stored')[0].values).objects[1].label).toBeUndefined();
    const copy = list.duplicate('cylinder-1')!;
    expect(objects.objectOf(copy.id)).toMatchObject({ kind: 'cylinder', material: DEFAULT_MATERIAL, shape: { sides: 6, top: 1 } });
    // 지우고 되돌리면 속성도 돌아온다
    const removed = list.remove('cylinder-1')!;
    expect(Object.keys(tuning.page('properties').params).some((key) => key.startsWith('cylinder-1:'))).toBe(false);
    removed.action.undo();
    expect(objects.objectOf('cylinder-1').shape.sides).toBe(6);
    added.action.undo();
    expect(objects.ids()).not.toContain('cylinder-1');
  });

  it('재질은 여러 메쉬가 함께 쓰고, 새 재질(프리셋·본뜨기)과 안 쓰는 재질 지우기가 되돌려진다', () => {
    const { tuning, objects, materialLooks } = setup();
    const materials = objects.materials();
    expect(materials.list()).toEqual([{ id: DEFAULT_MATERIAL, label: '기본 재질', users: 1, fixed: true }]);
    const list = objects.list(() => [0, 0, 0]);
    list.add('sphere');
    expect(materials.list()[0].users).toBe(2);
    // 기본 재질 색을 바꾸면 그림 재질 하나가 바뀐다 (두 메쉬가 함께 쓴다)
    tuning.set('materials', materialKey(DEFAULT_MATERIAL, 'color'), [0.2, 0.4, 0.6]);
    expect(materialLooks.get(DEFAULT_MATERIAL)?.color).toEqual([0.2, 0.4, 0.6]);
    const gold = materials.add({ preset: 'metal.gold' })!;
    expect(objects.materialOf(gold.id)).toMatchObject({ label: '금', metalness: 1, roughness: 0.25 });
    expect(objects.materialOf(gold.id).color.every((c) => c >= 0 && c <= 1)).toBe(true);
    tuning.set('properties', propertyKey('box-1', 'material'), gold.id);
    expect(materials.list().map((m) => `${m.id}:${m.users}`)).toEqual([`${DEFAULT_MATERIAL}:1`, `${gold.id}:1`]);
    const copy = materials.add({ copy: gold.id })!;
    expect(objects.materialOf(copy.id).label).toBe('금 복사');
    const saved = readSceneFile(tuning.saveFiles('stored')[0].values);
    expect(saved.materials.map((m) => m.id)).toEqual([DEFAULT_MATERIAL, gold.id, copy.id]);
    expect(saved.objects.find((o) => o.id === 'box-1')?.material).toBe(gold.id);
    // 안 쓰는 재질(본뜬 것)만 지우고, 되돌리면 돌아온다
    const clean = materials.removeUnused()!;
    expect(clean.count).toBe(1);
    expect(objects.materialIds()).toEqual([DEFAULT_MATERIAL, gold.id]);
    clean.action.undo();
    expect(objects.materialIds()).toEqual([DEFAULT_MATERIAL, gold.id, copy.id]);
    // 만들기를 되돌리면 (쓰는 메쉬가 없으면) 재질이 빠진다
    copy.action.undo();
    expect(objects.materialIds()).not.toContain(copy.id);
  });
});

describe('공용 소품 더하기', () => {
  it('목록에 기본 도형과 공용 소품이 무리로 있고, 소품은 밑동이 바닥에 앉고 종류마다 제 색 재질을 함께 쓴다', () => {
    const scene = readSceneFile(JSON.parse(JSON.stringify(newSceneFile('소품 시험'))));
    const book = new SceneObjectBook(scene.objects);
    const tuning: SceneTuning = defineTuning('props-test', sceneFilePath('props-test'), scenePages(scene, sceneFilePath('props-test'), book), {});
    const looks = new Map<string, SceneObject>();
    const view: SceneObjectView = {
      addObject: (o) => looks.set(o.id, o),
      removeObject: (o) => looks.delete(o),
      setPose: () => {},
      setLook: (o) => looks.set(o.id, o),
      setMaterial: () => {},
      removeMaterial: () => {},
      bounds: () => null,
    };
    const objects = new SceneObjects(tuning, book, view);
    const list = objects.list(() => [2, 0, 3]);
    expect(list.kinds.filter((k) => k.group === '공용 소품').map((k) => k.id)).toEqual(['house', 'lighthouse', 'pine', 'roundTree', 'rock']);
    expect(list.kinds.filter((k) => k.group === '기본 도형')).toHaveLength(6);
    const house = list.add('house')!;
    expect(looks.get(house.id)?.pose.slice(0, 3)).toEqual([2, 0, 3]);
    expect(looks.get(house.id)?.material).toBe('prop-house');
    expect(objects.materialOf('prop-house').label).toBe('작은 집 지붕');
    const second = list.add('house')!;
    expect(objects.materialIds()).toEqual([DEFAULT_MATERIAL, 'prop-house']);
    expect(objects.users('prop-house')).toBe(2);
    second.action.undo();
    // 아직 쓰는 집이 있으면 재질은 남는다
    expect(objects.materialIds()).toContain('prop-house');
    list.add('roundTree');
    expect(objects.materialIds()).toContain('prop-round-tree');
    const rock = list.add('rock')!;
    tuning.set('properties', propertyKey(rock.id, 'seed'), 7);
    expect(looks.get(rock.id)?.shape).toEqual({ seed: 7 });
    const saved = readSceneFile(tuning.saveFiles('stored')[0].values);
    expect(saved.objects.map((o) => o.kind)).toEqual(['house', 'roundTree', 'rock']);
    expect(saved.objects[2].shape).toEqual({ seed: 7 });
    expect(saved.materials.map((m) => m.id)).toEqual([DEFAULT_MATERIAL, 'prop-house', 'prop-round-tree', 'prop-rock']);
  });
});

describe('모델 파일 더하기', () => {
  it('목록에 리소스의 모델이 있고, 더하면 모델에 든 재질로 시작하며 씬 재질로 바꾸고 되돌릴 수 있다', () => {
    const scene = readSceneFile(JSON.parse(JSON.stringify(newSceneFile('모델 시험'))));
    const book = new SceneObjectBook(scene.objects);
    const tuning: SceneTuning = defineTuning('models-test', sceneFilePath('models-test'), scenePages(scene, sceneFilePath('models-test'), book), {});
    const looks = new Map<string, SceneObject>();
    const view: SceneObjectView = {
      addObject: (o) => looks.set(o.id, o),
      removeObject: (o) => looks.delete(o),
      setPose: () => {},
      setLook: (o) => looks.set(o.id, o),
      setMaterial: () => {},
      removeMaterial: () => {},
      bounds: () => null,
    };
    const objects = new SceneObjects(tuning, book, view, () => {}, () => ['sausage/chair']);
    const list = objects.list(() => [1, 0, 1]);
    expect(list.kinds.filter((k) => k.group === '모델 파일').map((k) => k.id)).toEqual(['model:sausage/chair']);
    expect(list.kinds.map((k) => k.id)).not.toContain('model');
    expect(list.add('model:not-listed')).toBeNull();
    const added = list.add('model:sausage/chair')!;
    const model = looks.get(added.id)!;
    expect(model).toMatchObject({ kind: 'model', asset: 'sausage/chair', material: MODEL_MATERIAL });
    expect(objects.materialIds()).toEqual([DEFAULT_MATERIAL]);
    const editable = objects.editables().find((e) => e.id === added.id)!;
    expect(editable.material?.extra).toEqual([{ id: MODEL_MATERIAL, label: '모델에 든 재질' }]);
    tuning.set('properties', propertyKey(added.id, 'material'), DEFAULT_MATERIAL);
    expect(looks.get(added.id)?.material).toBe(DEFAULT_MATERIAL);
    tuning.set('properties', propertyKey(added.id, 'material'), MODEL_MATERIAL);
    expect(looks.get(added.id)?.material).toBe(MODEL_MATERIAL);
    const copy = list.duplicate(added.id)!;
    expect(looks.get(copy.id)).toMatchObject({ kind: 'model', asset: 'sausage/chair', material: MODEL_MATERIAL });
    const saved = readSceneFile(tuning.saveFiles('stored')[0].values);
    expect(saved.objects.map((o) => [o.kind, o.asset, o.material])).toEqual([
      ['model', 'sausage/chair', MODEL_MATERIAL],
      ['model', 'sausage/chair', MODEL_MATERIAL],
    ]);
    added.action.undo();
    expect(looks.has(added.id)).toBe(false);
  });
});

describe('씬 gpu 길', () => {
  /** 상자 하나짜리 GLB (가로 2, 높이 4, 바탕 위 1) */
  function boxGlb(): ArrayBuffer {
    const positions = new Float32Array([-1, 1, 0, 1, 1, 0, 0, 5, 0]);
    return writeGlb(
      {
        asset: { version: '2.0' },
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
        buffers: [{ byteLength: 36 }],
        materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.2, 0.3, 0.4, 1], metallicFactor: 0.5, roughnessFactor: 0.6 } }],
      },
      new Uint8Array(positions.buffer),
    );
  }

  const setup = () => {
    const scene = {
      ...newSceneFile('gpu 시험'),
      materials: [{ id: 'red', label: '빨강', color: [1, 0, 0] as [number, number, number], roughness: 0.5, metalness: 0 }],
      objects: [newSceneObject('box', 'box-1', [0, 0.5, 0], 'red'), newSceneObject('house', 'house-1', [2, 0, 0], 'red'), newModelObject('test/model', 'model-1', [-2, 0, 0])],
    };
    const read = readSceneFile(JSON.parse(JSON.stringify(scene)));
    const book = new SceneObjectBook(read.objects);
    const tuning: SceneTuning = defineTuning('gpu-scene-test', sceneFilePath('gpu-scene-test'), scenePages(read, sceneFilePath('gpu-scene-test'), book), {});
    const render = new RenderContext(fakeGpu().gpu, { onError: (e) => { throw e; } });
    const view = new SceneGpuScene(render, () => tuning.values.ground, null, async () => boxGlb());
    const objects = new SceneObjects(tuning, book, view);
    return { tuning, view, objects };
  };
  const meshes = (root: Node) => {
    const found: Mesh[] = [];
    root.traverse((n) => {
      if (n instanceof Mesh) found.push(n);
    });
    return found;
  };

  it('기본 도형·소품은 씬 재질을 받고, 소품의 고정 색은 제 재질이다', () => {
    const { view } = setup();
    const all = meshes(view.scene);
    const red = all.filter((m) => m.material.label === 'scene material red');
    // 상자 하나 + 집의 지붕 (바꿀 수 있는 색)
    expect(red).toHaveLength(2);
    expect(red[0].material.get('baseColor')).toEqual([1, 0, 0]);
    expect(all.some((m) => m.material.label.startsWith('scene prop'))).toBe(true);
    expect(all.find((m) => m.name === 'scene-ground')).toBeDefined();
  });

  it('모델은 가장 긴 변이 한 칸, 밑동 가운데가 원점이고 씬 재질로 바꿨다 돌아온다', async () => {
    const { tuning, view } = setup();
    for (let i = 0; i < 50 && !view.bounds('model-1'); i++) await new Promise((r) => setTimeout(r, 0));
    const box = view.bounds('model-1')!;
    expect(box.max[1] - box.min[1]).toBeCloseTo(1, 6);
    expect(box.min[1]).toBeCloseTo(0, 6);
    expect((box.min[0] + box.max[0]) / 2).toBeCloseTo(0, 6);
    const model = () => meshes(view.scene).find((m) => m.material.label.startsWith('test/model'));
    expect(model()?.material.get('metallic')).toBe(0.5);
    tuning.set('properties', propertyKey('model-1', 'material'), 'red');
    expect(model()).toBeUndefined();
    tuning.set('properties', propertyKey('model-1', 'material'), MODEL_MATERIAL);
    expect(model()?.material.get('baseColor')).toEqual([0.2, 0.3, 0.4]);
  });

  it('바닥 값은 sync 때 따른다', () => {
    const { tuning, view } = setup();
    tuning.set('ground', 'size', 12);
    view.sync();
    const ground = meshes(view.scene).find((m) => m.name === 'scene-ground')!;
    expect(ground.scale[0]).toBe(12);
  });
});
