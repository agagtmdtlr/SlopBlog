import { describe, expect, it } from 'vitest';
import { sceneIdProblem } from './newScene';

describe('새 씬 이름', () => {
  it('주소에 쓰는 꼴이고 이미 있는 콘텐츠와 겹치지 않아야 한다', () => {
    expect(sceneIdProblem('tiny-garden', ['home', 'meadow'])).toBeNull();
    expect(sceneIdProblem('meadow', ['home', 'meadow'])).toMatch(/이미 있는/);
    expect(sceneIdProblem('scenes', [])).toMatch(/이미 있는/);
    for (const id of ['', 'A', 'x', '1a', 'a_b', 'a--b']) expect(sceneIdProblem(id, []), id).toMatch(/영문 소문자/);
  });
});
