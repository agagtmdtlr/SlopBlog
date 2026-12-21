import { describe, expect, it } from 'vitest';
import { SceneObjectBook, propertyKey, propertyParams, isSceneId, newSceneFile, newSceneObject, nextObjectId, readSceneFile, readSceneObject, sceneFilePath, scenePages } from '.';

describe('씬 파일 (lib/sceneFile)', () => {
  it('새 씬은 바닥·해·하늘색·카메라를 갖춘 빈 씬이다', () => {
    const scene = newSceneFile('  작은 정원 ');
    expect(scene.title).toBe('작은 정원');
    expect(scene.objects).toEqual([]);
    expect(scene.ground.visible).toBe(true);
    expect(scene.camera.position).not.toEqual(scene.camera.target);
    expect(readSceneFile(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  });

  it('틀린 값은 어느 값인지 적어 멈춘다', () => {
    const scene = newSceneFile('정원');
    expect(() => readSceneFile({ ...scene, version: 2 })).toThrow(/version/);
    expect(() => readSceneFile({ ...scene, title: '' })).toThrow(/title/);
    expect(() => readSceneFile({ ...scene, light: { ...scene.light, sunIntensity: -1 } })).toThrow(/light\.sunIntensity/);
    expect(() => readSceneFile({ ...scene, ground: { ...scene.ground, color: [2, 0, 0] } })).toThrow(/ground\.color/);
    expect(() => readSceneFile({ ...scene, camera: { ...scene.camera, zoom: 1 } })).toThrow(/모르는 값/);
    expect(() => readSceneFile({ ...scene, camera: { ...scene.camera, target: scene.camera.position } })).toThrow(/같은 점/);
    expect(() => readSceneFile({ ...scene, objects: {} })).toThrow(/objects/);
  });

  it('빠진 묶음은 기본값으로 채운다', () => {
    expect(readSceneFile({ version: 1, title: '빈' }).light).toEqual(newSceneFile('빈').light);
  });

  it('페이지는 제 묶음만 바꾸고 다른 묶음·오브젝트·모르는 맨 위 값은 그대로 둔다', () => {
    const box = newSceneObject('box', 'box-1');
    const scene = { ...newSceneFile('정원'), objects: [box], note: '손으로 적음' };
    const pages = scenePages(readSceneFile(scene), sceneFilePath('garden'));
    expect(pages.ground.store?.file).toBe('src/content/scenes/garden/scene.json');
    const out = pages.ground.store!.write({ ...scene.ground, size: 40 }, scene) as typeof scene;
    expect(out.ground.size).toBe(40);
    expect(out.objects).toEqual([box]);
    expect(out.note).toBe('손으로 적음');
    // 같은 파일을 쓰는 앞 페이지가 만든 내용 위에 쓴다
    const both = pages.light.store!.write({ ...scene.light, ambient: 2 }, out) as typeof scene;
    expect([both.ground.size, both.light.ambient]).toEqual([40, 2]);
    expect(() => pages.ground.store!.write({ ...scene.ground, size: 0 }, scene)).toThrow(/ground\.size/);
  });

  it('씬 id는 주소에 쓰는 꼴이다', () => {
    for (const id of ['garden', 'tiny-garden', 'a1']) expect(isSceneId(id), id).toBe(true);
    for (const id of ['a', 'Garden', '1a', 'a_b', 'a--b', '-a', 'a-', 'a'.repeat(33), 3]) expect(isSceneId(id), String(id)).toBe(false);
  });

  it('오브젝트는 종류·자세를 보고, 빠진 색·거칠기·금속성은 종류의 기본값이다', () => {
    const object = readSceneObject({ id: 'box-1', kind: 'box', pose: [0, 0.5, 0, 0, 45, 0, 1, 2, 1] }, 'o');
    expect(object).toEqual({ ...newSceneObject('box', 'box-1'), pose: [0, 0.5, 0, 0, 45, 0, 1, 2, 1] });
    expect(() => readSceneObject({ id: 'Box', kind: 'box', pose: object.pose }, 'o')).toThrow(/o\.id/);
    expect(() => readSceneObject({ id: 'a', kind: 'teapot', pose: object.pose }, 'o')).toThrow(/o\.kind/);
    expect(() => readSceneObject({ id: 'a', kind: 'box', pose: [0, 0, 0] }, 'o')).toThrow(/o\.pose/);
    expect(() => readSceneObject({ id: 'a', kind: 'box', pose: [0, 0, 0, 0, 0, 0, 0, 1, 1] }, 'o')).toThrow(/o\.pose/);
    expect(() => readSceneObject({ id: 'a', kind: 'box', pose: object.pose, color: [2, 0, 0] }, 'o')).toThrow(/o\.color/);
    expect(() => readSceneFile({ ...newSceneFile('x'), objects: [object, object] })).toThrow(/겹친다/);
    expect(nextObjectId('box', ['box-1', 'box-3'])).toBe('box-2');
  });

  it('오브젝트 페이지는 id마다 자세 칸이고, 저장할 때 종류·색과 합친다 (뺀 것은 빠진다)', () => {
    const a = newSceneObject('box', 'box-1');
    const b = { ...newSceneObject('sphere', 'sphere-1', [2, 0, 1]), label: '공' };
    const scene = readSceneFile({ ...newSceneFile('정원'), objects: [a, b] });
    const book = new SceneObjectBook(scene.objects);
    const pages = scenePages(scene, sceneFilePath('garden'), book);
    expect(pages.objects.kind).toBe('objects');
    expect(Object.keys(pages.objects.params)).toEqual(['box-1', 'sphere-1']);
    expect(pages.objects.params['sphere-1'].label).toBe('공');
    const out = pages.objects.store!.write({ 'sphere-1': [3, 0.5, 1, 0, 90, 0, 2, 2, 2] }, scene) as typeof scene;
    expect(out.objects).toEqual([{ ...b, pose: [3, 0.5, 1, 0, 90, 0, 2, 2, 2] }]);
  });

  it('모양 값은 도형마다 칸이 있고, 빠지면 기본값, 범위·정수·모르는 값은 멈춘다', () => {
    const pose = newSceneObject('cylinder', 'c').pose;
    expect(readSceneObject({ id: 'c', kind: 'cylinder', pose }, 'o').shape).toEqual({ sides: 32, top: 1 });
    expect(readSceneObject({ id: 'c', kind: 'cylinder', pose, shape: { sides: 6 } }, 'o').shape).toEqual({ sides: 6, top: 1 });
    expect(readSceneObject({ id: 'b', kind: 'box', pose }, 'o').shape).toEqual({});
    expect(() => readSceneObject({ id: 'c', kind: 'cylinder', pose, shape: { sides: 6.5 } }, 'o')).toThrow(/o\.shape\.sides/);
    expect(() => readSceneObject({ id: 'c', kind: 'cylinder', pose, shape: { sides: 2 } }, 'o')).toThrow(/o\.shape\.sides/);
    expect(() => readSceneObject({ id: 'b', kind: 'box', pose, shape: { sides: 6 } }, 'o')).toThrow(/없는 값/);
  });

  it('속성 페이지는 오브젝트마다 이름·색·거칠기·금속성·모양 값 칸이고, 저장할 때 놓인 오브젝트에 얹는다', () => {
    const torus = newSceneObject('torus', 'torus-1');
    const scene = readSceneFile({ ...newSceneFile('정원'), objects: [newSceneObject('box', 'box-1'), torus] });
    const pages = scenePages(scene, sceneFilePath('garden'));
    expect(pages.properties.kind).toBe('objects');
    expect(Object.keys(propertyParams(torus))).toEqual(['label', 'color', 'roughness', 'metalness', 'thickness', 'sides'].map((name) => propertyKey('torus-1', name)));
    expect(pages.properties.store!.saved[propertyKey('torus-1', 'thickness')]).toBe(0.15);
    const values = {
      ...pages.properties.store!.saved,
      [propertyKey('box-1', 'label')]: ' 벽 ',
      [propertyKey('torus-1', 'metalness')]: 1,
      [propertyKey('torus-1', 'sides')]: 8,
    } as Record<string, never>;
    const out = pages.properties.store!.write(values, scene) as typeof scene;
    expect(out.objects[0]).toEqual({ ...newSceneObject('box', 'box-1'), label: '벽', shape: undefined } as never);
    expect(out.objects[0]).not.toHaveProperty('shape');
    expect(out.objects[1]).toMatchObject({ metalness: 1, shape: { thickness: 0.15, sides: 8 } });
    expect(() => pages.properties.store!.write({ ...values, [propertyKey('torus-1', 'roughness')]: 3 } as Record<string, never>, scene)).toThrow(/roughness/);
  });
});
