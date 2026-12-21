import { describe, expect, it } from 'vitest';
import { newSceneFile } from '../../lib/sceneFile';
import { findTuning, LOOK_MAX } from '../../lib/tuning';
import { orbitOf, sceneContent } from '.';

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
