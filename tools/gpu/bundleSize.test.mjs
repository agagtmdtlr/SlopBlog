import { describe, expect, it } from 'vitest';
import { closure } from './bundleSize.mjs';

describe('번들 크기 표', () => {
  const manifest = {
    'index.html': { file: 'assets/index.js', imports: ['_shared.js'], css: ['assets/index.css'] },
    'src/a.ts': { file: 'assets/a.js', imports: ['_shared.js', '_wasm.js'], dynamicImports: ['src/b.ts'] },
    'src/b.ts': { file: 'assets/b.js' },
    '_shared.js': { file: 'assets/shared.js' },
    '_wasm.js': { file: 'assets/wasm.js', assets: ['assets/x.wasm'] },
  };

  it('정적 가져오기를 따라가고 동적 가져오기는 뿌리로 준 것만 넣는다', () => {
    expect(closure(manifest, ['index.html', 'src/a.ts'])).toEqual([
      'assets/a.js',
      'assets/index.css',
      'assets/index.js',
      'assets/shared.js',
      'assets/wasm.js',
      'assets/x.wasm',
    ]);
  });

  it('manifest에 없는 뿌리는 알린다', () => {
    expect(() => closure(manifest, ['src/none.ts'])).toThrow('src/none.ts');
  });
});
