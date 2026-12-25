import { describe, expect, it } from 'vitest';
import { HALF_CELL_COLUMNS, PanelLayout, textColumns } from './panelLayout';
import type { PanelGroup, PanelRow } from './panelModel';

const row = (name: string, ms = 1): PanelRow => ({ name, amount: ms, average: ms.toFixed(1), worst: ms.toFixed(1), share: 0.5 });
const group = (id: string, part: Partial<PanelGroup>): PanelGroup => ({ id, title: id, summary: '', open: true, ...part });
const names = (g: PanelGroup) => g.rows!.map((r) => r.name);

describe('PanelLayout', () => {
  it('사라진 줄은 0으로 흐리게 자리를 지키고, 새 줄은 끝에 붙는다', () => {
    const layout = new PanelLayout();
    const settle = (rows: PanelRow[]) => layout.settle([group('cpu', { rows })])[0];
    settle([row('upd'), row('cloth'), row('send')]);
    const next = settle([row('new'), row('upd', 2), row('send')]);
    expect(names(next)).toEqual(['upd', 'cloth', 'send', 'new']);
    expect(next.rows![0]).toMatchObject({ average: '2.0' });
    expect(next.rows![1]).toMatchObject({ average: '0.0', share: 0, idle: true });
    expect(settle([row('upd'), row('cloth'), row('send')]).rows![1].idle).toBeUndefined();
  });

  it('잰 프레임이 없는 간격에는 마지막 값을 흐리게 둔다', () => {
    const layout = new PanelLayout();
    layout.settle([group('cpu', { rows: [row('upd', 3)] })]);
    expect(layout.settle([group('cpu', {})])[0].rows).toMatchObject([{ name: 'upd', average: '3.0', idle: true }]);
  });

  it('GPU 패스는 잇달아 나와야 줄을 얻고, 그 전에는 rare에 더한다', () => {
    const layout = new PanelLayout();
    const settle = (rows: PanelRow[]) => layout.settle([group('gpu', { rows, cells: [{ name: 'rare', value: '--' }] })])[0];
    expect(settle([row('scene', 2), row('bake 1', 3)])).toMatchObject({ rows: [], cells: [{ value: '5.0 ms' }] });
    settle([row('scene'), row('bake 2')]);
    settle([]); // 결과가 늦은 간격은 세지 않는다
    settle([row('scene'), row('bake 1')]);
    const steady = settle([row('scene'), row('bake 3', 0.5)]);
    expect(names(steady)).toEqual(['scene']);
    expect(steady.cells![0].value).toBe('0.5 ms');
  });

  it('DRAW 패스는 두 번째 나올 때 줄을 얻고, 다시 그리지 않는 동안 0으로 남는다. 한 번 굽고 마는 패스는 rare에 더한다', () => {
    const layout = new PanelLayout();
    const pass = (name: string, calls: number): PanelRow => ({ name, amount: calls, average: `${calls}`, worst: `${calls} tri`, zero: ['0', '0 tri'], share: 0.5 });
    const settle = (rows: PanelRow[]) => layout.settle([group('draw', { rows, cells: [{ name: 'rare', value: '--' }] })])[0];
    expect(settle([pass('shadow', 2), pass('scene', 142), pass('room face 0', 0.5), pass('room mip 1', 0.5)])).toMatchObject({ rows: [], cells: [{ value: '145' }] });
    expect(names(settle([pass('scene', 142)]))).toEqual(['scene']);
    // 그림자 지도처럼 가끔 다시 그리는 패스는 이어서 돌지 않아도 줄을 얻는다
    const again = settle([pass('shadow', 2), pass('scene', 142)]);
    expect(names(again)).toEqual(['scene', 'shadow']);
    expect(again.cells![0].value).toBe('0');
    expect(settle([pass('scene', 142)]).rows![1]).toMatchObject({ name: 'shadow', average: '0', worst: '0 tri', idle: true });
  });

  it('글이 반 칸을 넘는 칸은 한 줄을 다 쓰고, 값이 다시 짧아져도 그대로 둔다', () => {
    const layout = new PanelLayout();
    const wide = (value: string) => layout.settle([group('gpu', { cells: [{ name: 'upload max', value }, { name: 'upload', value: '0 B' }] })])[0].cells!.map((c) => c.wide === true);
    expect(wide('4.0 MB')).toEqual([false, false]);
    expect(wide('1234.5 MB')).toEqual([true, false]);
    expect(wide('4.0 MB')).toEqual([true, false]);
    expect(layout.settle([group('gpu', {})])[0].cells![0]).toMatchObject({ value: '--', wide: true });
    expect([textColumns('upload max'), textColumns('렌더러 a'), HALF_CELL_COLUMNS]).toEqual([10, 8, 17]);
  });

  it('콘텐츠의 구간 이름이 공용 줄과 같아도 서로 덮어쓰지 않는다', () => {
    const rows = [row('send', 3), { ...row('send', 1), section: true }];
    expect(new PanelLayout().settle([group('cpu', { rows })])[0].rows!.map((r) => r.average)).toEqual(['3.0', '1.0']);
  });

  it('칸과 글 줄 수는 줄지 않고, 내려간 묶음은 잊는다', () => {
    const layout = new PanelLayout();
    layout.settle([group('note:A', { text: 'a\nb', cells: [{ name: 'busy', value: '1', level: 'bad' }] })]);
    expect(layout.settle([group('note:A', {})])[0]).toMatchObject({ text: ' \n ', cells: [{ name: 'busy', value: '--', level: 'ok' }] });
    layout.settle([]);
    expect(layout.settle([group('note:A', {})])[0]).toMatchObject({ cells: [], rows: [] });
  });
});
