import { describe, expect, it } from 'vitest';
import {
  autoStep,
  clampHierarchyWidth,
  clampPanelWidth,
  clampSplitRatio,
  COLLAPSED_PANEL_WIDTH,
  contentIdOf,
  displayColor,
  editorWidths,
  groupObjects,
  initialPage,
  insertWhereValid,
  linearToSrgb,
  matchesAll,
  moveItem,
  readEditorState,
  sceneChoices,
  searchTokens,
  shownPanelWidth,
  sceneEditHref,
  srgbToLinear,
  stepPage,
  storedColor,
  writeEditorState,
} from './state';

describe('씬 메뉴', () => {
  it('메인 페이지, 목록에 있는 콘텐츠(목록 차례), 목록에 없는 등록 콘텐츠 차례로 한 번씩 보인다', () => {
    const listed = [{ title: '들판', open: { content: 'spheres' } }, { title: '초원', open: { content: 'meadow' } }, { title: '바깥 링크', open: {} }, { title: '지운 것', open: { content: 'gone' } }];
    expect(sceneChoices(['home', 'meadow', 'spheres', 'materials'], listed)).toEqual([
      { id: 'home', title: '메인 페이지' },
      { id: 'spheres', title: '들판' },
      { id: 'meadow', title: '초원' },
      { id: 'materials', title: 'materials', unlisted: true },
    ]);
    expect(sceneChoices(['tiny-garden'], [], { 'tiny-garden': '작은 정원' })[1]).toEqual({ id: 'tiny-garden', title: '작은 정원', unlisted: true });
  });

  it('고른 씬의 편집기 주소를 만든다', () => {
    expect(sceneEditHref('/', 'home')).toBe('/?edit');
    expect(sceneEditHref('/', 'box-stack')).toBe('/?content=box-stack&edit');
    expect(readEditorState(new URL(sceneEditHref('/', 'meadow'), 'http://x').search).open).toBe(true);
  });
});

describe('편집기 주소 상태', () => {
  it('&edit는 값이 없어도 켜짐이고, &shader로 페이지를 기억한다', () => {
    expect(readEditorState('?content=meadow&edit')).toEqual({ open: true, shader: null });
    expect(readEditorState('?content=meadow&edit&shader=grass')).toEqual({ open: true, shader: 'grass' });
    expect(readEditorState('?content=meadow&edit=0')).toEqual({ open: false, shader: null });
    expect(readEditorState('?content=meadow')).toEqual({ open: false, shader: null });
  });

  it('주소에 쓰고 지우며 다른 값은 그대로 둔다', () => {
    const base = 'http://localhost:5173/?content=meadow#x';
    const opened = writeEditorState(base, { open: true, shader: 'grass' });
    expect(opened).toBe('http://localhost:5173/?content=meadow&edit&shader=grass#x');
    expect(readEditorState(new URL(opened).search)).toEqual({ open: true, shader: 'grass' });
    expect(writeEditorState(opened, { open: false, shader: 'grass' })).toBe(base);
    expect(writeEditorState(base, { open: true, shader: null })).toBe('http://localhost:5173/?content=meadow&edit#x');
  });

  it('씬 화면의 도구와 고른 오브젝트를 주소에 남긴다', () => {
    expect(readEditorState('?edit&mode=objects&object=magazine')).toEqual({ open: true, shader: null, mode: 'objects', object: 'magazine' });
    expect(readEditorState('?edit&mode=other')).toEqual({ open: true, shader: null });
    expect(readEditorState('?edit&mode=play')).toEqual({ open: true, shader: null, mode: 'play' });
    expect(readEditorState('?content=planet&edit&mode=sculpt')).toEqual({ open: true, shader: null, mode: 'sculpt' });
    const base = 'http://localhost:5173/';
    const url = writeEditorState(base, { open: true, shader: 'post', mode: 'play', object: 'magazine' });
    expect(url).toBe('http://localhost:5173/?edit&shader=post&mode=play&object=magazine');
    expect(writeEditorState(url, { open: true, shader: 'post', mode: 'objects' })).toBe('http://localhost:5173/?edit&shader=post');
    expect(writeEditorState(url, { open: true, shader: 'post' })).toBe('http://localhost:5173/?edit&shader=post');
    expect(writeEditorState(url, { open: false, shader: null })).toBe(base);
  });

  it('콘텐츠 id는 ?content=이다 (옛 ?scene=도 읽고, 걷은 미니 게임의 옛 ?game=은 보지 않는다)', () => {
    expect(contentIdOf('?game=snake&edit')).toBeNull();
    expect(contentIdOf('?content=meadow&edit')).toBe('meadow');
    expect(contentIdOf('?scene=meadow')).toBe('meadow');
    expect(contentIdOf('')).toBeNull();
  });
});

describe('페이지 넘기기', () => {
  const ids = ['environment', 'grass', 'rain'];

  it('앞뒤로 넘기고 끝에서 돈다', () => {
    expect(stepPage(ids, 'grass', 1)).toBe('rain');
    expect(stepPage(ids, 'rain', 1)).toBe('environment');
    expect(stepPage(ids, 'environment', -1)).toBe('rain');
    expect(stepPage(ids, 'nope', 1)).toBe('environment');
    expect(stepPage([], null, 1)).toBeNull();
  });

  it('처음 페이지는 주소의 페이지, 없으면 첫 페이지', () => {
    expect(initialPage(ids, 'rain')).toBe('rain');
    expect(initialPage(ids, 'nope')).toBe('environment');
    expect(initialPage([], 'rain')).toBeNull();
  });
});

describe('패널 값', () => {
  it('패널 폭은 최소 280, 화면의 60%까지', () => {
    expect(clampPanelWidth(Number.NaN, 1600)).toBe(360);
    expect(clampPanelWidth(100, 1600)).toBe(280);
    expect(clampPanelWidth(1200, 1600)).toBe(960);
    expect(clampPanelWidth(500, 400)).toBe(280);
  });

  it('접은 패널은 고른 폭과 상관없이 좁은 띠다', () => {
    expect(shownPanelWidth(420, false)).toBe(420);
    expect(shownPanelWidth(420, true)).toBe(COLLAPSED_PANEL_WIDTH);
    expect(COLLAPSED_PANEL_WIDTH).toBeLessThan(80);
  });

  it('하이라키 폭은 160부터 화면의 30%까지이고 처음은 220', () => {
    expect(clampHierarchyWidth(Number.NaN, 1600)).toBe(220);
    expect(clampHierarchyWidth(50, 1600)).toBe(160);
    expect(clampHierarchyWidth(900, 1600)).toBe(480);
    expect(clampHierarchyWidth(300, 400)).toBe(160);
  });

  it('두 창을 합쳐 화면의 60%를 넘으면 패널을 줄이되 최소 폭은 지킨다', () => {
    const open = (width: number) => ({ width, collapsed: false });
    expect(editorWidths(open(360), open(220), 1600)).toEqual({ left: 220, right: 360 });
    expect(editorWidths(open(960), open(220), 1600)).toEqual({ left: 220, right: 740 });
    expect(editorWidths(open(360), open(220), 700)).toEqual({ left: 220, right: 280 });
  });

  it('오브젝트 창의 몫은 처음 40%이고 20~80% 안에 있다', () => {
    expect(clampSplitRatio(Number.NaN)).toBe(0.4);
    expect(clampSplitRatio(0.55)).toBe(0.55);
    expect(clampSplitRatio(-1)).toBe(0.2);
    expect(clampSplitRatio(0.95)).toBe(0.8);
  });

  it('접은 창은 좁은 띠만큼만 자리를 쓴다', () => {
    expect(editorWidths({ width: 960, collapsed: false }, { width: 300, collapsed: true }, 1600)).toEqual({ left: COLLAPSED_PANEL_WIDTH, right: 960 - COLLAPSED_PANEL_WIDTH });
    expect(editorWidths({ width: 360, collapsed: true }, { width: 220, collapsed: false }, 1600)).toEqual({ left: 220, right: COLLAPSED_PANEL_WIDTH });
  });

  it('선형 색은 sRGB로 보여 주고 되돌린다', () => {
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBeCloseTo(1);
    expect(linearToSrgb(0.214)).toBeCloseTo(0.5, 2);
    for (const c of [0, 0.001, 0.05, 0.3, 0.9]) expect(srgbToLinear(linearToSrgb(c))).toBeCloseTo(c, 6);
    expect(displayColor([0.214, 0, 1], 'linear')[0]).toBeCloseTo(0.5, 2);
    expect(displayColor([0.5, 0, 1], 'srgb')).toEqual([0.5, 0, 1]);
    expect(storedColor(displayColor([0.2, 0.4, 0.6], 'linear'), 'linear').map((c) => +c.toFixed(6))).toEqual([0.2, 0.4, 0.6]);
  });

  it('슬라이더 한 칸은 범위의 1/1000쯤인 보기 좋은 수', () => {
    expect(autoStep(0, 1)).toBe(0.001);
    expect(autoStep(0, 500)).toBe(0.5);
    expect(autoStep(-2, 2)).toBeCloseTo(0.005);
    expect(autoStep(1, 1)).toBe(0.001);
  });
});

describe('하이라키 무리', () => {
  it('처음 나온 차례로 묶고, 떨어져 있어도 같은 무리는 한데 모은다', () => {
    const list = [{ id: 'mug', group: '책상 소품' }, { id: 'desk', group: '바닥' }, { id: 'cat' }, { id: 'clock', group: '책상 소품' }];
    expect(groupObjects(list).map(({ name, objects }) => [name, objects.map((o) => o.id)])).toEqual([
      ['책상 소품', ['mug', 'clock']],
      ['바닥', ['desk']],
      ['', ['cat']],
    ]);
    expect(groupObjects([])).toEqual([]);
  });
});

describe('목록 고치기', () => {
  it('항목을 다른 자리로 옮긴다', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });

  it('규칙에 맞는 가장 뒤 자리에 더한다', () => {
    // 'z'는 늘 맨 뒤여야 한다
    const zLast = (list: readonly string[]) => (list.includes('z') && list[list.length - 1] !== 'z' ? 'z는 맨 뒤' : null);
    expect(insertWhereValid(['a', 'z'], 'b', zLast)).toEqual(['a', 'b', 'z']);
    expect(insertWhereValid(['a'], 'b', zLast)).toEqual(['a', 'b']);
    expect(insertWhereValid(['a'], 'b', () => '안 됨')).toBeNull();
  });
});

describe('그리는 방식 주소 (그래픽스·추상화)', () => {
  it('추상화일 때만 적고, 읽을 때는 둘 다 받는다', () => {
    const base = 'http://localhost:25180/?edit';
    const abstract = writeEditorState(base, { open: true, shader: null, view: 'abstract' });
    expect(new URL(abstract).searchParams.get('view')).toBe('abstract');
    expect(readEditorState(new URL(abstract).search).view).toBe('abstract');
    expect(writeEditorState(abstract, { open: true, shader: null, view: 'graphics' })).toBe(base);
    expect(writeEditorState(abstract, { open: false, shader: null, view: 'abstract' })).not.toContain('view=');
    expect(readEditorState('?edit&view=graphics').view).toBe('graphics');
    expect(readEditorState('?edit&view=nope').view).toBeUndefined();
  });

  it('렌더 모드는 실제 화면이 아닐 때만 주소에 적는다', () => {
    const base = 'https://x.test/?content=home&edit';
    const lit = writeEditorState(base, { open: true, shader: null, render: 'normals' });
    expect(new URL(lit).searchParams.get('render')).toBe('normals');
    expect(readEditorState(new URL(lit).search).render).toBe('normals');
    expect(writeEditorState(lit, { open: true, shader: null })).toBe(base);
    expect(writeEditorState(lit, { open: false, shader: null, render: 'normals' })).not.toContain('render=');
    expect(readEditorState('?edit&render=lit').render).toBeUndefined();
    expect(readEditorState('?edit&render=xray').render).toBeUndefined();
  });
});

describe('검색 칸', () => {
  it('띄어 쓴 낱말이 모두 들어야 맞고, 대소문자는 가리지 않는다', () => {
    const tokens = searchTokens('  창빛  세기 ');
    expect(tokens).toEqual(['창빛', '세기']);
    expect(matchesAll(tokens, '노을 창빛', '세기', 'strength')).toBe(true);
    expect(matchesAll(tokens, '노을 창빛', '색')).toBe(false);
    expect(matchesAll(searchTokens('AgX'), '톤 매핑', 'agxExposure')).toBe(true);
    expect(matchesAll([], undefined)).toBe(true);
  });
});

