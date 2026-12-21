import { describe, expect, it } from 'vitest';
import { mapLines } from './map.mjs';

const code = [
  "import { x } from './x';",
  'const LIMIT = 3;',
  'export interface Row {',
  '  name: string;',
  '}',
  'export class Panel {',
  '  private rows: Row[] = [];',
  '  constructor(private host: HTMLElement) {}',
  '  async load(id: string): Promise<void> {',
  '    if (id) return;',
  '  }',
  '  get size(): number {',
  '    return 1;',
  '  }',
  '}',
  'function helper() {',
  '  if (LIMIT) {}',
  '}',
].join('\n');

describe('코드 지도 (npm run map)', () => {
  it('최상위 선언과 클래스 메서드의 줄 번호를 낸다', () => {
    expect(mapLines(code).map(({ line, method }) => [line, method])).toEqual([
      [2, false],
      [3, false],
      [6, false],
      [8, true],
      [9, true],
      [12, true],
      [16, false],
    ]);
  });

  it('클래스 밖 함수 안의 if는 메서드로 세지 않는다', () => {
    expect(mapLines(code).some(({ text }) => text.startsWith('if'))).toBe(false);
  });
});
