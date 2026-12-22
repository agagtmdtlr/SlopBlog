import { describe, expect, it } from 'vitest';
import { chooseEngine } from './engine';

describe('그리는 길 고르기', () => {
  it('콘텐츠가 길을 말하지 않으면 three', () => {
    expect(chooseEngine('', undefined, true)).toBe('three');
    expect(chooseEngine('?engine=gpu', undefined, true)).toBe('three');
  });

  it('주소가 콘텐츠가 그릴 수 있는 길을 고른다', () => {
    expect(chooseEngine('?content=box-stack', ['three', 'gpu'], true)).toBe('three');
    expect(chooseEngine('?content=box-stack&engine=gpu', ['three', 'gpu'], true)).toBe('gpu');
    expect(chooseEngine('?engine=three', ['gpu', 'three'], true)).toBe('three');
    expect(chooseEngine('?engine=webgl', ['gpu', 'three'], true)).toBe('gpu');
  });

  it('WebGPU가 없으면 three 길로 간다 (그 길이 있을 때)', () => {
    expect(chooseEngine('?engine=gpu', ['three', 'gpu'], false)).toBe('three');
    expect(chooseEngine('', ['gpu'], false)).toBe('gpu');
    expect(chooseEngine('', ['gpu', 'three'], false)).toBe('three');
  });

  it('gpu가 앞이면 기본은 gpu 길이고 ?engine=three로 옛 길을 연다 (포팅 단계 8a)', () => {
    expect(chooseEngine('?content=sponza', ['gpu', 'three'], true)).toBe('gpu');
    expect(chooseEngine('?content=sponza&engine=three', ['gpu', 'three'], true)).toBe('three');
  });
});
