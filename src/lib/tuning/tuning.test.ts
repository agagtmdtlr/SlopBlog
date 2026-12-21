import { describe, expect, it, vi } from 'vitest';
import { defineTuning, findTuning, listTunings, onTuningsChanged, Tuning, type ShaderPages } from './index';

const PAGES = {
  environment: {
    label: '환경',
    params: {
      fogNear: { type: 'number', default: 40, min: 0, max: 500 },
      sunColor: { type: 'color', default: [1, 0.9, 0.8], space: 'linear' },
    },
  },
  grass: {
    label: '잔디',
    files: ['shaders/grass.vert', 'shaders/grass.frag'],
    shared: ['environment.fogNear'],
    params: {
      saturation: { type: 'number', default: 0.7, min: 0, max: 1, group: '잎' },
      rings: { type: 'int', default: 3, min: 1, max: 6, apply: 'rebuild' },
      flowers: { type: 'bool', default: true },
      wind: { type: 'vec2', default: [1, 0], min: -1, max: 1 },
      mode: { type: 'select', default: 'soft', options: ['soft', 'hard'], apply: 'reload' },
    },
  },
} as const satisfies ShaderPages;

const FULL = {
  environment: { fogNear: 40, sunColor: [1, 0.9, 0.8] },
  grass: { saturation: 0.7, rings: 3, flowers: true, wind: [1, 0], mode: 'soft' },
};

const make = (saved: unknown = FULL) => new Tuning('test', 'src/content/test/tuning.json', PAGES, saved);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('튜닝 값', () => {
  it('저장 파일의 값을 읽고, 문제가 없으면 problems가 비어 있다', () => {
    const saved = clone(FULL);
    saved.grass.saturation = 0.5;
    const t = make(saved);
    expect(t.problems).toEqual([]);
    expect(t.values.grass.saturation).toBe(0.5);
    expect(t.values.environment.sunColor).toEqual([1, 0.9, 0.8]);
    expect(t.pageIds()).toEqual(['environment', 'grass']);
  });

  it('빠진 값은 기본값, 범위 밖은 자르고, 틀린 종류·모르는 키는 알린다', () => {
    const t = make({
      environment: { fogNear: 900, extra: 1 },
      grass: { saturation: 'x', rings: 2.6, flowers: false, wind: [2, 0], mode: 'soft' },
      unknown: {},
    });
    expect(t.values.environment.fogNear).toBe(500);
    expect(t.values.environment.sunColor).toEqual([1, 0.9, 0.8]);
    expect(t.values.grass.saturation).toBe(0.7);
    expect(t.values.grass.rings).toBe(3);
    expect(t.values.grass.flowers).toBe(false);
    expect(t.values.grass.wind).toEqual([1, 0]);
    expect(t.problems).toEqual(
      expect.arrayContaining([
        '모르는 페이지 unknown',
        'environment.extra: 모르는 키',
        'environment.sunColor: 저장된 값이 없어 기본값을 쓴다',
        expect.stringContaining('environment.fogNear: 900 → 500'),
        'grass.saturation: 수가 아니다',
        expect.stringContaining('grass.rings'),
        expect.stringContaining('grass.wind'),
      ]),
    );
  });

  it('저장 파일이 객체가 아니면 모두 기본값이다', () => {
    const t = make(null);
    expect(t.problems).toEqual(['저장 파일이 객체가 아니다']);
    expect(t.toJSON()).toEqual(FULL);
  });

  it('스키마가 틀리면 만들 때 예외', () => {
    const bad = (params: ShaderPages[string]['params']) => () => new Tuning('t', 'f', { p: { label: 'p', params } }, {});
    expect(bad({ a: { type: 'number', default: 2, min: 0, max: 1 } })).toThrow(/범위 밖/);
    expect(bad({ a: { type: 'int', default: 1, min: 0.5, max: 3 } })).toThrow(/정수/);
    expect(bad({ a: { type: 'vec3', default: [0, 0] } })).toThrow(/수 3개/);
    expect(bad({ a: { type: 'select', default: 'c', options: ['a', 'b'] } })).toThrow(/고를 것/);
    expect(bad({ a: { type: 'color', default: [-1, 0, 0], space: 'linear' } })).toThrow(/0보다/);
  });

  it('set은 자르고, 종류가 틀리면 예외, 같은 값이면 알리지 않는다', () => {
    const t = make();
    const listener = vi.fn();
    t.onChange(listener);
    expect(t.set('grass', 'saturation', 3)).toBe(1);
    expect(t.set('grass', 'rings', 4.4)).toBe(4);
    expect(() => t.set('grass', 'flowers', 1)).toThrow();
    expect(() => t.set('grass', 'nope', 1)).toThrow(/모르는 키/);
    t.set('grass', 'rings', 4);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls[0][0]).toMatchObject({ page: 'grass', key: 'saturation', value: 1 });
  });

  it('배열 값은 같은 배열을 고쳐 쓴다', () => {
    const t = make();
    const wind = t.values.grass.wind;
    t.set('grass', 'wind', [0, 1]);
    expect(t.values.grass.wind).toBe(wind);
    expect(wind).toEqual([0, 1]);
  });

  it('onChange는 페이지·키로 좁히고 끊을 수 있다', () => {
    const t = make();
    const page = vi.fn();
    const key = vi.fn();
    const off = t.onChange(page, 'grass');
    t.onChange(key, 'grass', 'rings');
    t.set('environment', 'fogNear', 10);
    t.set('grass', 'saturation', 0.2);
    t.set('grass', 'rings', 5);
    expect(page).toHaveBeenCalledTimes(2);
    expect(key).toHaveBeenCalledTimes(1);
    off();
    t.set('grass', 'saturation', 0.3);
    expect(page).toHaveBeenCalledTimes(2);
    expect(() => t.onChange(page, 'nope')).toThrow();
  });

  it('uniform은 같은 객체를 주고 값을 따라간다', () => {
    const t = make();
    const u = t.uniform('grass', 'saturation');
    expect(t.uniform('grass', 'saturation')).toBe(u);
    expect(u.value).toBe(0.7);
    t.set('grass', 'saturation', 0.4);
    expect(u.value).toBe(0.4);
    const w = t.uniform('grass', 'wind');
    t.set('grass', 'wind', [0.5, 0.5]);
    expect(w.value).toBe(t.values.grass.wind);
  });

  it('바뀐 값, 되돌리기, 저장 표시', () => {
    const t = make();
    expect(t.dirtyPages()).toEqual([]);
    t.set('grass', 'saturation', 0.1);
    t.set('environment', 'sunColor', [0.5, 0.5, 0.5]);
    expect(t.isDirty('grass', 'saturation')).toBe(true);
    expect(t.isDirty('grass', 'rings')).toBe(false);
    expect(t.dirtyPages()).toEqual(['environment', 'grass']);
    t.resetToSaved('environment');
    expect(t.values.environment.sunColor).toEqual([1, 0.9, 0.8]);
    t.markSaved();
    expect(t.dirtyPages()).toEqual([]);
    expect(t.savedOf('grass', 'saturation')).toBe(0.1);
    t.resetToDefault('grass', 'saturation');
    expect(t.values.grass.saturation).toBe(0.7);
    expect(t.isDirty('grass')).toBe(true);
  });

  it('toJSON은 스키마 순서의 복사본이다', () => {
    const t = make();
    const json = t.toJSON();
    expect(Object.keys(json.grass)).toEqual(['saturation', 'rings', 'flowers', 'wind', 'mode']);
    (json.grass.wind as number[])[0] = 9;
    expect(t.values.grass.wind[0]).toBe(1);
  });

  it('쓰이는 셰이더 표시와 다시 불러오기 값', () => {
    const t = make();
    expect(t.isActive('grass')).toBe(true);
    t.setActive('grass', false);
    expect(t.isActive('grass')).toBe(false);
    expect(t.needsReload('grass', 'mode')).toBe(true);
    expect(t.needsReload('grass', 'rings')).toBe(false);
  });
});

describe('튜닝 등록부', () => {
  it('defineTuning은 콘텐츠 id로 등록하고, 다시 만들면 바꾼다', () => {
    const changed = vi.fn();
    const off = onTuningsChanged(changed);
    const a = defineTuning('registry-test', 'src/content/x/tuning.json', PAGES, FULL);
    expect(findTuning('registry-test')).toBe(a);
    const b = defineTuning('registry-test', 'src/content/x/tuning.json', PAGES, FULL);
    expect(findTuning('registry-test')).toBe(b);
    expect(listTunings().filter((t) => t.content === 'registry-test')).toHaveLength(1);
    expect(changed).toHaveBeenCalledTimes(2);
    off();
  });

  it('문제가 있으면 콘솔에 알린다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    defineTuning('registry-warn', 'f', PAGES, {});
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe('목록 값', () => {
  const noLensBeforeDepth = (list: readonly string[]) =>
    list.indexOf('lens') >= 0 && list.indexOf('depth') > list.indexOf('lens') ? 'depth는 lens 앞에' : null;
  const pages = {
    post: {
      label: '후처리',
      params: {
        chain: { type: 'list', default: ['depth', 'lens'], options: ['depth', 'lens', 'film'], check: noLensBeforeDepth },
      },
    },
  } as const satisfies ShaderPages;

  it('저장된 목록을 읽고, 같은 배열 객체를 고쳐 쓴다 (길이가 바뀌어도)', () => {
    const tuning = new Tuning('t-list', 'x.json', pages, { post: { chain: ['lens'] } });
    expect(tuning.problems).toEqual([]);
    const list = tuning.values.post.chain;
    expect(list).toEqual(['lens']);
    tuning.set('post', 'chain', ['depth', 'lens', 'film']);
    expect(tuning.values.post.chain).toBe(list);
    expect(list).toEqual(['depth', 'lens', 'film']);
    expect(tuning.isDirty('post', 'chain')).toBe(true);
    tuning.resetToSaved();
    expect(list).toEqual(['lens']);
    expect(tuning.toJSON().post.chain).toEqual(['lens']);
  });

  it('모르는 것·겹침·규칙 위반은 받지 않는다', () => {
    const tuning = new Tuning('t-list2', 'x.json', pages, { post: { chain: ['lens', 'depth'] } });
    expect(tuning.problems).toEqual(['post.chain: depth는 lens 앞에']);
    expect(tuning.values.post.chain).toEqual(['depth', 'lens']);
    expect(() => tuning.set('post', 'chain', ['nope'])).toThrow();
    expect(() => tuning.set('post', 'chain', ['film', 'film'])).toThrow();
    expect(() => tuning.set('post', 'chain', 'depth')).toThrow();
    tuning.set('post', 'chain', []);
    expect(tuning.values.post.chain).toEqual([]);
  });

  it('기본값이 규칙을 어기면 스키마 잘못이다', () => {
    expect(
      () => new Tuning('t-list3', 'x.json', { p: { label: 'p', params: { c: { type: 'list', default: ['b'], options: ['a'] } } } }, {}),
    ).toThrow(/기본값/);
  });
});

describe('기준 자리 값', () => {
  const pages = {
    objects: {
      label: '배치',
      kind: 'objects',
      params: {
        box: { type: 'transform', space: 'plane', default: [1, 2, 0.5, 1, 0], extent: 5 },
        pile: { type: 'transform', space: 'plane', default: [0, 0, 0, 1, 0], extent: 5, axes: ['x', 'y', 'turn'] },
      },
    },
  } as const satisfies ShaderPages;

  it('수 넷을 읽고 범위에 맞추며, 바꿀 수 없는 축은 기본값으로 둔다', () => {
    const tuning = new Tuning('t-transform', 'x.json', pages, { objects: { box: [9, -1, 7, 0.1, 0], pile: [1, 1, 0.2, 3, 0] } });
    expect(tuning.values.objects.box).toEqual([5, -1, 2 * Math.PI, 0.25, 0]);
    expect(tuning.values.objects.pile).toEqual([1, 1, 0.2, 1, 0]);
    expect(tuning.problems).toHaveLength(2);
    tuning.set('objects', 'box', [2, 3, 0.1, 1.5, 0]);
    expect(tuning.values.objects.box).toEqual([2, 3, 0.1, 1.5, 0]);
    expect(tuning.toJSON().objects.box).toEqual([2, 3, 0.1, 1.5, 0]);
  });

  it('틀린 꼴은 받지 않는다', () => {
    const tuning = new Tuning('t-transform-bad', 'x.json', pages, { objects: { box: [1, 2, 3] } });
    expect(tuning.values.objects.box).toEqual([1, 2, 0.5, 1, 0]);
    expect(tuning.problems[0]).toContain('수 5개');
    expect(
      () =>
        new Tuning('t-transform-schema', 'x.json', {
          objects: { label: '배치', params: { a: { type: 'transform', space: 'plane', default: [9, 0, 0, 1, 0], extent: 5 } } },
        }, {}),
    ).toThrow('범위 밖');
  });
});

describe('재질 슬롯 값', () => {
  const pages = {
    objects: {
      label: '배치',
      kind: 'objects',
      params: { cover: { type: 'material', style: 'pbr', default: 'original', options: ['original', 'paper.glossy', 'metal.gold'] } },
    },
  } as const satisfies ShaderPages;

  it('고를 것 중 하나만 받는다', () => {
    const tuning = new Tuning('t-material', 'x.json', pages, { objects: { cover: 'metal.gold' } });
    expect(tuning.values.objects.cover).toBe('metal.gold');
    expect(tuning.problems).toEqual([]);
    const bad = new Tuning('t-material-bad', 'x.json', pages, { objects: { cover: 'wood.dark' } });
    expect(bad.values.objects.cover).toBe('original');
    expect(bad.problems).toHaveLength(1);
  });
});

describe('구 표면 자리와 따로 두는 페이지', () => {
  const written: unknown[] = [];
  const pages = {
    environment: { label: '환경', params: { fog: { type: 'number', default: 1, min: 0, max: 2 } } },
    objects: {
      label: '표면 객체',
      kind: 'objects',
      store: {
        file: 'src/content/t/layout.json',
        saved: { tv: [66, 180, 0, 1, 0] },
        write: (values: Readonly<Record<string, unknown>>) => {
          written.push(values);
          return { objects: [{ id: 'tv', at: values.tv }] };
        },
      },
      params: { tv: { type: 'transform', space: 'sphere', default: [10, 20, 0, 1, 0], axes: ['x', 'y', 'turn'] } },
    },
  } as const satisfies ShaderPages;

  it('구 표면 값은 위도 ±90·경도 ±180으로 맞추고 extent가 없어도 된다', () => {
    const tuning = new Tuning('t-sphere', 'x.json', pages, { environment: { fog: 1 } });
    tuning.set('objects', 'tv', [95, -200, 0.5, 1, 0]);
    expect(tuning.values.objects.tv).toEqual([90, -180, 0.5, 1, 0]);
    expect(() => new Tuning('t-plane-extent', 'x.json', { o: { label: 'o', params: { a: { type: 'transform', space: 'plane', default: [0, 0, 0, 1, 0] } } } }, {})).toThrow(
      'extent',
    );
  });

  it('따로 두는 페이지는 그 파일의 값을 읽고, 바뀌었을 때만 그 파일 내용을 저장 목록에 더한다', () => {
    written.length = 0;
    const tuning = new Tuning('t-store', 'src/content/t/tuning.json', pages, { environment: { fog: 1 } });
    expect(tuning.problems).toEqual([]);
    expect(tuning.values.objects.tv).toEqual([66, 180, 0, 1, 0]);
    expect(tuning.saveFiles()).toEqual([{ file: 'src/content/t/tuning.json', values: { environment: { fog: 1 } } }]);
    tuning.set('objects', 'tv', [60, 170, 0.25, 1, 0]);
    expect(tuning.saveFiles()).toEqual([
      { file: 'src/content/t/tuning.json', values: { environment: { fog: 1 } } },
      { file: 'src/content/t/layout.json', values: { objects: [{ id: 'tv', at: [60, 170, 0.25, 1, 0] }] } },
    ]);
    // 저장할 때 함께 보내는 바탕: 같은 파일들의 저장된 값
    expect(tuning.savedFiles()).toEqual([
      { file: 'src/content/t/tuning.json', values: { environment: { fog: 1 } } },
      { file: 'src/content/t/layout.json', values: { objects: [{ id: 'tv', at: [66, 180, 0, 1, 0] }] } },
    ]);
    tuning.markSaved();
    expect(tuning.saveFiles()).toHaveLength(1);
    expect(tuning.toJSON().objects.tv).toEqual([60, 170, 0.25, 1, 0]);
  });

  it('따로 두는 파일만 저장할 수 있고, 저장하는 동안 더 바뀐 값은 안 저장된 것으로 남긴다', () => {
    const tuning = new Tuning('t-store-auto', 'src/content/t/tuning.json', pages, { environment: { fog: 1 } });
    tuning.set('environment', 'fog', 0.5);
    tuning.set('objects', 'tv', [60, 170, 0.25, 1, 0]);
    expect(tuning.hasStore('objects')).toBe(true);
    expect(tuning.hasStore('environment')).toBe(false);
    expect(tuning.saveFiles('stored').map((f) => f.file)).toEqual(['src/content/t/layout.json']);
    const saving = tuning.toJSON();
    tuning.markSaved('stored', saving);
    expect(tuning.dirtyPages()).toEqual(['environment']);
    expect(tuning.saveFiles('stored')).toEqual([]);
    tuning.set('objects', 'tv', [61, 170, 0.25, 1, 0]);
    tuning.markSaved('stored', saving);
    expect(tuning.dirtyPages()).toEqual(['environment', 'objects']);
  });

  it('같은 파일을 쓰는 페이지들은 하나만 바뀌어도 모든 페이지의 지금 값을 한 내용에 넣는다', () => {
    const file = 'src/content/t/layout.json';
    const shared = {
      objects: {
        label: '배치',
        kind: 'objects',
        store: { file, saved: { tv: [1, 2, 0, 1, 0] }, write: (values: object, base?: unknown) => ({ ...(base as object), objects: values }) },
        params: { tv: { type: 'transform', space: 'plane', extent: 5, default: [0, 0, 0, 1, 0] } },
      },
      camera: {
        label: '카메라',
        store: { file, saved: { fov: 26 }, write: (values: object, base?: unknown) => ({ ...(base as object), camera: values }) },
        params: { fov: { type: 'number', default: 30, min: 10, max: 60 } },
      },
    } as const satisfies ShaderPages;
    const tuning = new Tuning('t-store-shared', 'src/content/t/tuning.json', shared, {});
    expect(tuning.saveFiles()).toHaveLength(1);
    tuning.set('camera', 'fov', 40);
    expect(tuning.saveFiles()[1]).toEqual({ file, values: { objects: { tv: [1, 2, 0, 1, 0] }, camera: { fov: 40 } } });
  });

  it('tuning.json에 따로 두는 페이지가 있으면 문제로 적는다', () => {
    const tuning = new Tuning('t-store-dup', 'x.json', pages, { environment: { fog: 1 }, objects: { tv: [0, 0, 0, 1, 0] } });
    expect(tuning.problems).toEqual(['objects: 값은 src/content/t/layout.json에 둔다']);
    expect(tuning.values.objects.tv).toEqual([66, 180, 0, 1, 0]);
  });
});
