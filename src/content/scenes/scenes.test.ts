import { describe, expect, it } from 'vitest';
import { SceneObjectBook, newSceneFile, newSceneObject, readSceneFile, sceneFilePath, scenePages } from '../../lib/sceneFile';
import { defineTuning, findTuning, LOOK_MAX } from '../../lib/tuning';
import { orbitOf, sceneContent, type SceneTuning } from '.';
import { SceneObjects, type SceneObjectView } from './objects';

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
    const view: SceneObjectView = {
      addObject: (o) => shown.set(o.id, [...o.pose]),
      removeObject: (o) => shown.delete(o),
      setPose: (o, pose) => shown.set(o, [...pose]),
      bounds: () => null,
    };
    let changed = 0;
    const objects = new SceneObjects(tuning, book, view, () => changed++);
    const list = objects.list(() => [1, 0, 2]);
    return { tuning, shown, objects, list, changed: () => changed };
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
});
