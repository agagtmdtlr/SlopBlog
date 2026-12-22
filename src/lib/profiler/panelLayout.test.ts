import { describe, expect, it } from 'vitest';
import { PanelLayout } from './panelLayout';
import type { PanelGroup, PanelRow } from './panelModel';

const row = (name: string, ms = 1): PanelRow => ({ name, ms, average: ms.toFixed(1), worst: ms.toFixed(1), share: 0.5 });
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

  it('칸과 글 줄 수는 줄지 않고, 내려간 묶음은 잊는다', () => {
    const layout = new PanelLayout();
    layout.settle([group('note:A', { text: 'a\nb', cells: [{ name: 'x', value: '1', level: 'bad' }] })]);
    expect(layout.settle([group('note:A', {})])[0]).toMatchObject({ text: ' \n ', cells: [{ name: 'x', value: '--', level: 'ok' }] });
    layout.settle([]);
    expect(layout.settle([group('note:A', {})])[0]).toMatchObject({ cells: [], rows: [] });
  });
});
