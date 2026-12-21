import { describe, expect, it } from 'vitest';
import { isSceneId, newSceneFile, readSceneFile, sceneFilePath, scenePages } from '.';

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
    const scene = { ...newSceneFile('정원'), objects: [{ id: 'box' }], note: '손으로 적음' };
    const pages = scenePages(readSceneFile(scene), sceneFilePath('garden'));
    expect(pages.ground.store?.file).toBe('src/content/scenes/garden/scene.json');
    const out = pages.ground.store!.write({ ...scene.ground, size: 40 }, scene) as typeof scene;
    expect(out.ground.size).toBe(40);
    expect(out.objects).toEqual([{ id: 'box' }]);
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
});
