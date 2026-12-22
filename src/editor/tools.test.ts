import { describe, expect, it } from 'vitest';
import { Tuning, type ShaderPages } from '../lib/tuning';
import {
  applySnapshot,
  coverCrop,
  flashableColors,
  joinPath,
  openInEditorUrl,
  previewImageOf,
  readPresets,
  savedSnapshot,
  shotName,
  sourcePath,
  writePresets,
  type KeyValueStore,
} from './tools';

const PAGES = {
  environment: {
    label: '환경',
    params: {
      paper: { type: 'color', default: [1, 1, 1], space: 'srgb', apply: 'reload' },
      sun: { type: 'color', default: [1, 0.9, 0.8], space: 'linear' },
      fog: { type: 'number', default: 40, min: 0, max: 100 },
    },
  },
  grass: {
    label: '잔디',
    params: { tip: { type: 'color', default: [0.2, 0.8, 0.2], space: 'linear' }, rings: { type: 'int', default: 3, min: 1, max: 6 } },
  },
} as const satisfies ShaderPages;

const make = () => new Tuning('test', 'src/content/test/tuning.json', PAGES, {});

describe('원문 파일 경로', () => {
  it('튜닝 파일 폴더에 상대 경로를 잇고 ..을 푼다', () => {
    expect(sourcePath('src/content/meadow/tuning.json', 'shaders/grass.ts')).toBe('src/content/meadow/shaders/grass.ts');
    expect(sourcePath('src/games/snake/tuning.json', '../../lib/shading/styles/toon/toonMaterial.ts')).toBe(
      'src/lib/shading/styles/toon/toonMaterial.ts',
    );
    expect(joinPath('src', './a//b')).toBe('src/a/b');
  });

  it('저장소 밖으로 나가면 null', () => {
    expect(joinPath('src', '../../etc/passwd')).toBeNull();
  });

  it('Vite의 /__open-in-editor 주소', () => {
    expect(openInEditorUrl('src/a b.ts')).toBe('/__open-in-editor?file=src%2Fa%20b.ts');
  });
});

describe('값 묶음', () => {
  it('저장된 값 묶음을 넣으면 바꾼 값이 되돌아가고, 모르는 키·틀린 값은 건너뛴다', () => {
    const t = make();
    t.set('environment', 'fog', 70);
    const edited = t.toJSON();
    const saved = savedSnapshot(t);
    expect(saved.environment.fog).toBe(40);
    expect(applySnapshot(t, saved)).toBe(0);
    expect(t.isDirty('environment')).toBe(false);
    expect(applySnapshot(t, edited)).toBe(0);
    expect(t.values.environment.fog).toBe(70);
    expect(applySnapshot(t, { nope: { a: 1 }, grass: { rings: 'x', gone: 1 } })).toBe(3);
  });

  it('only를 주면 그 페이지만 넣는다', () => {
    const t = make();
    applySnapshot(t, { environment: { fog: 10 }, grass: { rings: 5 } }, 'grass');
    expect(t.values.environment.fog).toBe(40);
    expect(t.values.grass.rings).toBe(5);
  });

  it('깜빡일 색은 다시 불러오지 않아도 보이는 색 칸', () => {
    expect(flashableColors(make(), 'environment')).toEqual(['sun']);
    expect(flashableColors(make(), 'grass')).toEqual(['tip']);
  });
});

describe('프리셋 저장소', () => {
  const memory = (): KeyValueStore & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };

  it('콘텐츠마다 따로 쓰고 읽는다', () => {
    const store = memory();
    const book = { 밝게: { savedAt: '2026-11-29T10:00:00.000Z', values: { grass: { rings: 4 } } } };
    expect(writePresets(store, 'meadow', book)).toBe(true);
    expect(readPresets(store, 'meadow')).toEqual(book);
    expect(readPresets(store, 'planet')).toEqual({});
    expect([...store.data.keys()]).toEqual(['gameblog.tuningEditor.presets.meadow']);
  });

  it('깨졌거나 저장소가 없으면 빈 목록', () => {
    const store = memory();
    store.setItem('gameblog.tuningEditor.presets.x', '{oops');
    expect(readPresets(store, 'x')).toEqual({});
    store.setItem('gameblog.tuningEditor.presets.x', JSON.stringify({ a: 1, b: { values: {} } }));
    expect(readPresets(store, 'x')).toEqual({ b: { savedAt: '', values: {} } });
    expect(readPresets(null, 'x')).toEqual({});
    expect(writePresets(null, 'x', {})).toBe(false);
  });
});

describe('화면 찍기', () => {
  it('가운데를 목표 비율로 자른다', () => {
    expect(coverCrop(1600, 900, 900, 600)).toEqual({ sx: 125, sy: 0, sw: 1350, sh: 900 });
    expect(coverCrop(600, 900, 900, 600)).toEqual({ sx: 0, sy: 250, sw: 600, sh: 400 });
  });

  it('파일 이름은 미리 보기 리소스 이름의 끝 + .jpg, 없으면 콘텐츠 id', () => {
    const contents = {
      contents: [
        { preview: { image: 'preview/planet' }, open: { content: 'planet' } },
        { preview: { image: 'preview/2048' }, open: { content: '2048' } },
      ],
    };
    expect(previewImageOf(contents, 'planet')).toBe('preview/planet');
    expect(shotName('planet', previewImageOf(contents, 'planet'))).toBe('planet.jpg');
    expect(shotName('2048', previewImageOf(contents, '2048'))).toBe('2048.jpg');
    expect(shotName('meadow', null)).toBe('meadow.jpg');
  });
});
