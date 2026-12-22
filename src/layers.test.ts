import { describe, expect, it } from 'vitest';

/**
 * 계층 규칙 (`docs/rules.md`의 "구조"):
 * - `runtime/`은 `content/`를 가져오지 않는다.
 * - 실행 틀의 상태 코드(놀이 상태, 프레임 진행, 조작 읽기, 고정 간격·박자)와 시뮬레이션 모듈(`lib/`의 수학·충돌·캐릭터·카메라·텔레비전 모양)은
 *   DOM과 three.js를 쓰지 않는다 (테스트에서 그대로 돈다).
 * - three.js는 `runtime/render/`, `runtime/app.ts`, 공용 셰이더 엔진(`lib/shading/`), 콘텐츠의 `graphics/` 폴더와 `*Graphics.ts` 파일에서만 가져온다.
 * - 콘텐츠끼리는 서로 가져오지 않는다. 함께 쓰는 것은 모듈(`lib/`)로 올린다 (`content/common/`은 2026-12-10에 없앴다).
 *   메인 페이지(`content/home/`, 진입 콘텐츠 `home`)도 콘텐츠 하나다: 다른 콘텐츠는 id로만 가리킨다. 등록부(`content/index.ts`)만 모두를 가져온다.
 * - 여러 곳이 함께 쓰는 기능과 모듈(`lib/`)은 실행 틀, 콘텐츠, 메인 페이지를 가져오지 않는다. 실행 틀에서는 실행 틀과의 약속 타입
 *   (`runtime/frame.ts`, `runtime/content.ts`)만 `import type`으로 가져올 수 있다. 누구나 `lib/`을 가져올 수 있다.
 * - 셰이더 편집기(`editor/`, 개발 전용)는 `lib/`만 가져오고, `main.ts`와 씬 목록 입구 `editorMain.ts` 말고는 아무도 편집기를 가져오지 않는다.
 *   패널 UI `lil-gui`(npm 패키지, 결정 N9)는 편집기만 가져오고, 편집기는 three.js를 가져오지 않는다 (WebGPU 포팅 단계 7).
 * - 순수 WebGPU 길(포팅 계획 docs/plans/webgpuPort.md): `navigator.gpu`는 gpu 층(`lib/gpu/`)만 만지고, gpu 층은 three.js를 가져오지 않는다.
 *   scene 데이터(`lib/math`·`lib/geometry`·`lib/texture`·`lib/scene`)와 gpu 층은 서로 가져오지 않고, render 층(`lib/render`)만 둘을 잇는다.
 *   scene 데이터는 render 층도 가져오지 않는다. `lib/geometry`·`lib/scene`(graphics/ 밖)은 DOM과 three.js를 쓰지 않고, render 층은 three.js를 쓰지 않는다.
 *   three 길의 `runtime/render/renderer.ts`(WebGPU가 있는지 보기)는 단계 8에 지울 때까지 예외다.
 *   gpu 길의 공용 셰이더(`lib/shading/wgsl/`)와 후처리 모듈(`lib/shading/post/gpu/`)은 three.js와 three 길 TSL 조각을 가져오지 않는다.
 * - 물리 엔진 Rapier(`@dimforge/rapier3d`)는 `lib/rapier/`에서만 가져온다 (`docs/rules.md` "컨셉"의 런타임 라이브러리 예외).
 * - 편집기의 추상화 보기(`layout/`, 개발 전용)는 `lib/`와 콘텐츠의 등록부 파일(`.../objects.ts`)만 가져오고 (결정 L7), `main.ts`만 추상화 보기를 가져온다.
 */
const SOURCES = import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true });

const imports = (source: string): string[] =>
  [...source.matchAll(/(?:from\s+|import\s+|import\()['"]([^'"]+)['"]/g)].map((m) => m[1]);

/** `./a/b.ts`에서 상대 경로 `spec`을 `./`로 시작하는 경로로 푼다. */
function resolve(file: string, spec: string): string {
  const parts = file.split('/').slice(0, -1);
  for (const part of spec.split('?')[0].split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

const THREE_ALLOWED = (file: string) =>
  file.startsWith('./runtime/render/') || file === './runtime/app.ts' || file.startsWith('./lib/shading/') || /\/(graphics|shaders)\//.test(file) || /Graphics\.ts$/.test(file);

/** `lib/`이 타입만 가져올 수 있는 실행 틀의 약속 파일 */
const CONTRACT_TYPES = ['./runtime/frame', './runtime/content'];

/** `import type { … } from '…'`로 가져오는 경로 */
const typeImports = (source: string): string[] =>
  [...source.matchAll(/import\s+type\s+[^;]*?from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

/** 파일이 속한 콘텐츠 (메인 페이지 `content/home/`도 콘텐츠 하나). 등록부 `content/index.ts`는 어느 콘텐츠에도 속하지 않는다 */
const sceneOf = (file: string) => /^\.\/content\/([^/]+)\//.exec(file)?.[1];

describe('계층 규칙', () => {
  const files = Object.entries(SOURCES).filter(([file]) => !file.endsWith('.test.ts'));

  it('소스 파일을 모두 읽는다', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('실행 틀은 콘텐츠를 가져오지 않는다', () => {
    for (const [file, source] of files.filter(([f]) => f.startsWith('./runtime/'))) {
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        expect(resolve(file, spec), `${file} → ${spec}`).not.toMatch(/^\.\/content(\/|$)/);
      }
    }
  });

  it('실행 틀의 상태 코드와 시뮬레이션 모듈은 DOM과 three.js를 쓰지 않는다', () => {
    const STATE_MODULES = ['./lib/math/', './lib/physics/', './lib/rapier/', './lib/character/', './lib/camera/', './lib/tv/tvShape.ts'];
    const stateFiles = files.filter(
      ([f]) =>
        ['./runtime/session.ts', './runtime/loop.ts', './runtime/controls/walkFly.ts'].includes(f) ||
        f.startsWith('./runtime/physics/') ||
        (f.startsWith('./lib/heightField/') && !f.includes('/graphics/')) ||
        (f.startsWith('./lib/geometry/') && !f.includes('/graphics/')) ||
        (f.startsWith('./lib/scene/') && !f.includes('/graphics/')) ||
        STATE_MODULES.some((m) => f.startsWith(m)),
    );
    expect(stateFiles.length).toBeGreaterThanOrEqual(20);
    for (const [file, source] of stateFiles) {
      const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(/\b(document|window|navigator|HTMLElement|requestAnimationFrame)\b/.test(code), `${file}: DOM`).toBe(false);
      expect(imports(source).some((s) => s === 'three' || s.startsWith('three/')), `${file}: three.js`).toBe(false);
    }
  });

  it('three.js는 정해진 그래픽 파일에서만 가져온다', () => {
    for (const [file, source] of files) {
      for (const spec of imports(source).filter((s) => s === 'three' || s.startsWith('three/'))) {
        expect(THREE_ALLOWED(file), `${file} → ${spec}`).toBe(true);
      }
    }
  });

  it('navigator.gpu는 gpu 층(lib/gpu/)만 만지고, gpu 층은 three.js를 가져오지 않는다', () => {
    const GPU_ALLOWED = (file: string) => file.startsWith('./lib/gpu/') || file === './runtime/render/renderer.ts';
    for (const [file, source] of files) {
      const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      if (/navigator\.gpu|'gpu'\s+in\s+navigator/.test(code)) expect(GPU_ALLOWED(file), `${file}: navigator.gpu`).toBe(true);
      if (file.startsWith('./lib/gpu/')) expect(imports(source).some((s) => s === 'three' || s.startsWith('three/')), `${file}: three.js`).toBe(false);
    }
  });

  it('렌더링 층: scene 데이터는 gpu·render 층을 모르고, gpu 층은 scene·render 층을 모르며, render 층만 둘을 잇는다 (three.js 없이)', () => {
    // 포팅 계획 docs/plans/webgpuPort.md "렌더링 계층 구조". 짝 맞추기 꼴(VertexStream·GpuImageSource)은 모양으로만 맞춘다
    const SCENE = ['./lib/math/', './lib/geometry/', './lib/texture/', './lib/scene/'];
    for (const [file, source] of files) {
      const targets = imports(source).filter((s) => s.startsWith('.')).map((s) => resolve(file, s));
      if (SCENE.some((d) => file.startsWith(d))) {
        for (const target of targets) expect(target, `${file} → ${target}`).not.toMatch(/^\.\/lib\/(gpu|render)(\/|$)/);
      }
      if (file.startsWith('./lib/gpu/')) {
        for (const target of targets) expect(target, `${file} → ${target}`).not.toMatch(/^\.\/lib\/(geometry|texture|scene|render)(\/|$)/);
      }
      if (file.startsWith('./lib/render/')) {
        expect(imports(source).some((s) => s === 'three' || s.startsWith('three/')), `${file}: three.js`).toBe(false);
        for (const target of targets) expect(target, `${file} → ${target}`).not.toMatch(/^\.\/lib\/(profiler|shading)(\/|$)/);
      }
    }
  });

  it('gpu 길의 공용 셰이더(lib/shading/wgsl, lib/shading/post/gpu)는 three.js와 three 길 TSL 조각을 가져오지 않는다', () => {
    // 포팅 단계 4·5: gpu 길 번들에 three가 들지 않게 한다. 튜닝 조각(passes/*/params.ts)·순서 규칙은 두 길이 함께 쓴다
    const GPU_SHADING = ['./lib/shading/wgsl/', './lib/shading/post/gpu/'];
    const files2 = files.filter(([f]) => GPU_SHADING.some((d) => f.startsWith(d)));
    expect(files2.length).toBeGreaterThan(10);
    for (const [file, source] of files2) {
      expect(imports(source).some((s) => s === 'three' || s.startsWith('three/')), `${file}: three.js`).toBe(false);
      for (const target of imports(source).filter((s) => s.startsWith('.')).map((s) => resolve(file, s)))
        expect(target, `${file} → ${target}`).not.toMatch(/^\.\/lib\/shading\/(node|post\/node)(\/|$)/);
    }
  });

  it('편집기와 추상화 보기는 three.js를 가져오지 않고, 패널 UI lil-gui는 편집기만 가져온다', () => {
    for (const [file, source] of files) {
      const specs = imports(source);
      if (file.startsWith('./editor/') || file.startsWith('./layout/'))
        expect(specs.some((s) => s === 'three' || s.startsWith('three/')), `${file}: three.js`).toBe(false);
      if (specs.includes('lil-gui')) expect(file.startsWith('./editor/'), `${file} → lil-gui`).toBe(true);
    }
  });

  it('Rapier는 lib/rapier/에서만 가져온다', () => {
    for (const [file, source] of files) {
      for (const spec of imports(source).filter((s) => s.startsWith('@dimforge/'))) {
        expect(file.startsWith('./lib/rapier/'), `${file} → ${spec}`).toBe(true);
      }
    }
  });

  it('콘텐츠끼리는 서로 가져오지 않는다', () => {
    for (const [file, source] of files) {
      const own = sceneOf(file);
      if (!own) continue;
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        const target = sceneOf(resolve(file, spec));
        if (target) expect(target, `${file} → ${spec}`).toBe(own);
      }
    }
  });

  it('등록부만 메인 페이지를 가져온다', () => {
    for (const [file, source] of files.filter(([f]) => !f.startsWith('./content/home/') && f !== './content/index.ts')) {
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        // 추상화 보기는 콘텐츠 등록부 파일(objects.ts)을 가져온다 (아래 규칙)
        if (file.startsWith('./layout/') || file === './main.ts' || file === './editorMain.ts') continue;
        expect(resolve(file, spec), `${file} → ${spec}`).not.toMatch(/^\.\/content\/home(\/|$)/);
      }
    }
  });

  it('공용 기능(lib/)은 실행 틀, 콘텐츠, 메인 페이지를 가져오지 않는다 (실행 틀의 약속 타입만 예외)', () => {
    for (const [file, source] of files.filter(([f]) => f.startsWith('./lib/'))) {
      const types = typeImports(source);
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        const target = resolve(file, spec);
        if (CONTRACT_TYPES.includes(target) && types.includes(spec)) continue;
        expect(target, `${file} → ${spec}`).not.toMatch(/^\.\/(runtime|content)\//);
      }
    }
  });

  it('공용 기능의 테스트도 실행 틀·콘텐츠를 가져오지 않는다', () => {
    const tests = Object.entries(SOURCES).filter(([f]) => f.startsWith('./lib/') && f.endsWith('.test.ts'));
    for (const [file, source] of tests) {
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        expect(resolve(file, spec), `${file} → ${spec}`).not.toMatch(/^\.\/(runtime|content)\//);
      }
    }
  });

  it('편집기는 lib/만 가져오고, main.ts와 씬 목록 입구 editorMain.ts만 편집기를 가져온다', () => {
    for (const [file, source] of files) {
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        const target = resolve(file, spec);
        if (file.startsWith('./editor/')) {
          expect(target, `${file} → ${spec}`).not.toMatch(/^\.\/(runtime|content|layout)(\/|$)/);
        } else if (file !== './main.ts' && file !== './editorMain.ts') {
          expect(target, `${file} → ${spec}`).not.toMatch(/^\.\/editor(\/|$)/);
        }
      }
    }
  });

  it('추상화 보기는 lib/, 콘텐츠 등록부(objects.ts)만 가져오고, main.ts만 추상화 보기를 가져온다', () => {
    for (const [file, source] of files) {
      for (const spec of imports(source).filter((s) => s.startsWith('.'))) {
        const target = resolve(file, spec);
        if (file.startsWith('./layout/')) {
          const ok = /^\.\/(lib|layout)(\/|$)/.test(target) || /^\.\/content\/.+\/objects$/.test(target);
          expect(ok, `${file} → ${spec}`).toBe(true);
        } else if (file !== './main.ts') {
          expect(target, `${file} → ${spec}`).not.toMatch(/^\.\/layout(\/|$)/);
        }
      }
    }
  });
});
