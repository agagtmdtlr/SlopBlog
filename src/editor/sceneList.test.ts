import { describe, expect, it } from 'vitest';
import { parseRecent, withRecent } from './recent';
import { nextCard, scenesOfFiles, updatedLabel } from './sceneList';

describe('편집기 씬 목록', () => {
  it('값 파일이 속한 씬을 찾는다 (한 단계 아래 폴더가 씬이면 그 씬)', () => {
    const files = ['src/content/home/handheld/tuning.json', 'src/content/spheres/holo/tuning.json', 'src/content/scenes/tiny-garden/scene.json', 'src/content/planet/terrain.json', 'src/content/gone/tuning.json'];
    expect([...scenesOfFiles(files, ['home', 'spheres', 'holo', 'planet', 'tiny-garden', 'meadow'])]).toEqual(['home', 'holo', 'tiny-garden', 'planet']);
  });

  it('고친 날을 적는다', () => {
    expect(updatedLabel('2026-12-05T10:46', 2026)).toBe('12월 5일');
    expect(updatedLabel('2026-12-05', 2027)).toBe('2026년 12월 5일');
    expect(updatedLabel(undefined, 2026)).toBe('');
  });

  it('화살표 키로 옆 칸과 위아래 줄의 가까운 칸으로 간다', () => {
    // 0 1 2 / 3 4
    const boxes = [{ left: 0, top: 0 }, { left: 100, top: 0 }, { left: 200, top: 0 }, { left: 0, top: 80 }, { left: 100, top: 80 }];
    expect(nextCard(boxes, 0, 'ArrowRight')).toBe(1);
    expect(nextCard(boxes, 0, 'ArrowLeft')).toBe(0);
    expect(nextCard(boxes, 4, 'ArrowRight')).toBe(4);
    expect(nextCard(boxes, 1, 'ArrowDown')).toBe(4);
    expect(nextCard(boxes, 2, 'ArrowDown')).toBe(4);
    expect(nextCard(boxes, 3, 'ArrowUp')).toBe(0);
    expect(nextCard(boxes, 4, 'ArrowDown')).toBe(4);
  });

  it('최근 씬은 맨 앞에 한 번만 남기고 깨진 기록은 버린다', () => {
    expect(withRecent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(withRecent(Array.from({ length: 20 }, (_, i) => `s${i}`), 'x')).toHaveLength(12);
    expect(parseRecent('["a",1,"b"]')).toEqual(['a', 'b']);
    expect(parseRecent('{')).toEqual([]);
    expect(parseRecent(null)).toEqual([]);
  });
});
