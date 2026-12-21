import { describe, expect, it } from 'vitest';
import { BUILT_IN_IDS, CONTENT_IDS, CONTENT_LOADERS, FALLBACK_CONTENT, SCENE_IDS, loadContent, sceneIdOf } from '.';
import { HOME_CONTENT_ID } from '../lib/contentFrame';
import { findTuning, LOOK_MAX } from '../lib/tuning';

describe('콘텐츠 등록부', () => {
  it('id는 주소에 그대로 쓸 수 있는 꼴이다 (?content=<id>)', () => {
    for (const id of CONTENT_IDS) expect(id, id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('키와 내려받은 정의의 id가 같다 (객체 키라 겹치지 않는다)', async () => {
    for (const id of CONTENT_IDS) expect((await CONTENT_LOADERS[id]()).id).toBe(id);
  });

  it('모든 콘텐츠가 핵심 룩 목록을 둔다 (docs/tools/lookPanel.md, 2026-12-21 사용자 요청 "모든 씬에")', async () => {
    for (const id of CONTENT_IDS) {
      await CONTENT_LOADERS[id]();
      const look = findTuning(id)?.look ?? [];
      expect(look.length, id).toBeGreaterThan(0);
      expect(look.length, id).toBeLessThanOrEqual(LOOK_MAX);
    }
  });

  it('편집기에서 만든 씬은 코드로 만든 콘텐츠와 id가 겹치지 않는다 (docs/content/scenes.md)', () => {
    expect(sceneIdOf('./scenes/tiny-garden/scene.json')).toBe('tiny-garden');
    for (const id of SCENE_IDS) expect(BUILT_IN_IDS, id).not.toContain(id);
    expect(CONTENT_IDS).toEqual([...BUILT_IN_IDS, ...SCENE_IDS]);
  });

  it('메인 페이지(진입 콘텐츠)가 등록되어 있다', () => {
    expect(CONTENT_IDS).toContain(HOME_CONTENT_ID);
  });

  it('모르는 id는 기본 콘텐츠로 연다', async () => {
    expect((await loadContent('없는-콘텐츠')).id).toBe(FALLBACK_CONTENT);
    expect((await loadContent('constructor')).id).toBe(FALLBACK_CONTENT);
    expect((await loadContent('spheres')).id).toBe('spheres');
  });
});
