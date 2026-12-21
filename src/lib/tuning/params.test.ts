import { describe, expect, it } from 'vitest';
import { Tuning } from './tuning';
import { assertParam, coerce, type PoseParam, type TextParam } from './schema';

const pose = (x = 0): PoseParam => ({ type: 'pose', default: [x, 0, 0, 0, 0, 0, 1, 1, 1], extent: 10, scale: [0.1, 10], label: 'p' });

const make = () => {
  const saved: Record<string, unknown> = { a: [1, 0, 0, 0, 0, 0, 1, 1, 1] };
  const written: unknown[] = [];
  const tuning = new Tuning(
    'params-test',
    'src/content/x/tuning.json',
    {
      objects: {
        label: '오브젝트',
        kind: 'objects',
        store: { file: 'src/content/x/scene.json', saved, write: (values) => (written.push(values), { objects: values }) },
        params: { a: pose() },
      },
    },
    {},
  );
  return { tuning, written };
};

describe('값 칸 더하기·빼기 (편집기에서 만든 씬의 오브젝트)', () => {
  it('자세 값은 범위에 맞추고 각을 감는다', () => {
    const { tuning } = make();
    expect(tuning.set('objects', 'a', [20, 0, 0, 270, 0, 0, 0, 1, 1])).toEqual([10, 0, 0, -90, 0, 0, 0.1, 1, 1]);
    expect(() => tuning.set('objects', 'a', [1, 2, 3])).toThrow();
  });

  it('더한 칸은 바뀐 것으로 보이고 저장에 들어간다. 값 알림 대신 모양 알림을 한다', () => {
    const { tuning } = make();
    const changes: string[] = [];
    tuning.onChange(({ key }) => changes.push(`value ${key}`));
    tuning.onParamsChanged(({ key, added }) => changes.push(`${added ? 'add' : 'remove'} ${key}`));
    expect(tuning.isDirty('objects')).toBe(false);
    tuning.addParam('objects', 'b', pose(2));
    expect(changes).toEqual(['add b']);
    expect(tuning.isDirty('objects')).toBe(true);
    expect(tuning.isDirty('objects', 'b')).toBe(true);
    const [file] = tuning.saveFiles('stored');
    expect(Object.keys((file.values as { objects: object }).objects)).toEqual(['a', 'b']);
    tuning.markSaved('stored');
    expect(tuning.isDirty('objects')).toBe(false);
    expect(() => tuning.addParam('objects', 'b', pose())).toThrow(/이미 있는/);
  });

  it('뺀 칸은 저장된 값이 다음 저장까지 남아 페이지가 바뀐 것으로 보인다', () => {
    const { tuning } = make();
    tuning.removeParam('objects', 'a');
    expect(Object.keys(tuning.page('objects').params)).toEqual([]);
    expect(tuning.isDirty('objects')).toBe(true);
    // 저장된 값(뺀 칸 포함)으로 만든 파일과 지금 파일이 다르다
    expect(Object.keys((tuning.savedFiles('stored')[0].values as { objects: object }).objects)).toEqual(['a']);
    expect((tuning.saveFiles('stored')[0].values as { objects: object }).objects).toEqual({});
    tuning.markSaved('stored');
    expect(tuning.isDirty('objects')).toBe(false);
    // 저장된 적 없는 칸은 되돌리기에서 그대로 둔다
    tuning.addParam('objects', 'c', pose());
    expect(() => tuning.resetToSaved()).not.toThrow();
    expect(tuning.page('objects').params.c).toBeDefined();
  });
});

describe('글 칸', () => {
  it('글만 받고 길이를 넘으면 잘라 문제로 적는다', () => {
    const param: TextParam = { type: 'text', default: '', maxLength: 4 };
    expect(() => assertParam('t', param)).not.toThrow();
    expect(() => assertParam('t', { ...param, default: '다섯 글자' })).toThrow(/maxLength/);
    expect(coerce(param, '공 ')).toEqual({ value: '공 ' });
    expect(coerce(param, '긴 이름이다')).toEqual({ value: '긴 이름', problem: '4자를 넘어 잘랐다' });
    expect(coerce(param, 3).value).toBeUndefined();
  });
});
