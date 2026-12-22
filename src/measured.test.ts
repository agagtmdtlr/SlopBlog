import { describe, expect, it } from 'vitest';

/**
 * 프로파일러가 재는 길을 벗어나지 않는지 본다 (docs/lib/profiler/coverage.md).
 * 공용 지표는 "모든 GPU 일이 gpu 층의 정해진 함수를 지난다"는 데 기댄다. 구조가 바뀌어 다른 길로 그리거나 올리면
 * 값이 조용히 작아지므로, 그 길이 생기는 순간 여기서 멈춘다. 새 길이 꼭 필요하면 먼저 그 길을 재게 하고 아래 목록에 더한다.
 */
const SOURCES = import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true });

/** WebGPU를 바로 부르는 글과, 불러도 되는 파일 (재는 곳) */
const GATES: readonly { readonly call: RegExp; readonly allowed: readonly string[]; readonly metric: string }[] = [
  { call: /\brequestDevice\s*\(/, allowed: ['./lib/gpu/device.ts'], metric: '장치 (모든 GPU 지표)' },
  { call: /\bcreateCommandEncoder\s*\(|\bqueue\s*\.\s*submit\s*\(/, allowed: ['./lib/gpu/frame.ts'], metric: 'GPU 시간·패스' },
  { call: /\bencoder\s*\.\s*beginComputePass\s*\(/, allowed: ['./lib/gpu/frame.ts'], metric: 'GPU 시간 (계산 패스는 `GpuFrame.beginComputePass`로 연다)' },
  { call: /\bcreateRenderBundleEncoder\s*\(|\bexecuteBundles\s*\(|\bdraw(Indexed)?Indirect\s*\(/, allowed: [], metric: 'DRAW (그린 수를 셀 수 없다)' },
  { call: /\bencoder\s*\.\s*draw(Indexed)?\s*\(/, allowed: ['./lib/gpu/renderPass.ts'], metric: 'DRAW' },
  { call: /\bdevice\s*\.\s*createTexture\s*\(/, allowed: ['./lib/gpu/texture.ts'], metric: 'MEM gpu' },
  // 타임스탬프를 읽는 몇 KB 버퍼는 측정 자신의 것이다
  { call: /\bdevice\s*\.\s*createBuffer\s*\(/, allowed: ['./lib/gpu/buffer.ts', './lib/gpu/timestamps.ts'], metric: 'MEM gpu' },
  { call: /\bmappedAtCreation\b|\bMAP_WRITE\b\s*[|,)]/, allowed: [], metric: 'GPU upload' },
];

/** 테스트와 가짜 장치, 재는 모듈 자신은 보지 않는다 */
const files = Object.entries(SOURCES).filter(([file]) => !file.endsWith('.test.ts') && !file.includes('/testing/') && !file.startsWith('./lib/profiler/'));

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('프로파일러가 재는 길', () => {
  it('WebGPU는 재는 곳에서만 바로 부른다', () => {
    const escaped: string[] = [];
    for (const [file, source] of files) {
      const code = withoutComments(source);
      for (const { call, allowed, metric } of GATES) {
        if (!allowed.includes(file) && call.test(code)) escaped.push(`${file}: ${call.exec(code)![0]} → ${metric}이(가) 빠진다`);
      }
    }
    expect(escaped).toEqual([]);
  });

  it('검사가 헛돌지 않게, 재는 곳에는 그 부르기가 실제로 있다', () => {
    const sources = new Map(files);
    for (const { call, allowed } of GATES) {
      for (const file of allowed) expect(call.test(withoutComments(sources.get(file) ?? '')), `${file} ${call}`).toBe(true);
    }
  });

  it('렌더 패스를 열 때 이름표를 준다 (패스별 GPU 시간의 이름)', () => {
    const unnamed: string[] = [];
    for (const [file, source] of files) {
      for (const match of withoutComments(source).matchAll(/\.beginRenderPass\(\{\s*(\w+)/g)) if (match[1] !== 'label') unnamed.push(file);
    }
    expect(unnamed).toEqual([]);
  });

  it('실행 틀은 콘텐츠 갱신과 그리기를 모두 프로파일러 프레임 안에서 부른다', () => {
    const app = withoutComments(SOURCES['./runtime/app.ts']);
    const frame = app.slice(app.indexOf('private frame('));
    const at = (text: string) => {
      const index = frame.indexOf(text);
      expect(index, text).toBeGreaterThanOrEqual(0);
      return index;
    };
    const begin = at('profiler.beginFrame()');
    for (const work of ['this.loop.advance(', 'content.render(', 'renderContext.render(']) expect(at(work), work).toBeGreaterThan(begin);
    expect(frame).toMatch(/finally\s*\{\s*profiler\.endFrame\(\)/);
  });
});
