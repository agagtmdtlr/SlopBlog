// WebGPU 포팅의 번들 크기 표 (docs/plans/webgpuPort.md "확인"): 한 콘텐츠를 두 길(three·gpu)로 열 때 받는 JS·CSS·WASM 크기.
// 빌드의 manifest에서 길마다 실제로 부르는 모듈(뿌리)의 정적 가져오기를 모두 따라가 더한다. 크기는 원본과 gzip(9단계, Pages 전송과 비슷).
//   npx vite build --manifest --outDir <폴더> --emptyOutDir
//   node tools/gpu/bundleSize.mjs <폴더> [--json]
// 뿌리는 `main.ts` → `content/index.ts`·`runtime/app.ts`·룩 패널 → 콘텐츠 → 고른 길의 그림 코드다 (실행 틀이 부르는 차례, `src/runtime/app.ts`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** 두 길이 같이 받는 뿌리 (진입 + 실행 틀 + 등록부 + 배포의 룩 패널) */
const COMMON = ['index.html', 'src/content/index.ts', 'src/runtime/app.ts', 'src/lib/lookPanel/index.ts'];

/** 콘텐츠별 길의 뿌리. 단계마다 옮긴 콘텐츠를 더한다 */
export const PATHS = {
  'box-stack': {
    three: [
      'src/content/box-stack/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/lib/shading/post/node/chain.ts',
      'src/content/box-stack/graphics/boxStackLayer.ts',
    ],
    gpu: ['src/lib/gpu/index.ts', 'src/runtime/render/gpuGraphics.ts', 'src/content/box-stack/index.ts', 'src/content/box-stack/graphics/gpu/boxStackGpuScene.ts'],
  },
  train: {
    three: [
      'src/content/train/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/lib/shading/post/node/chain.ts',
      'src/content/train/graphics/trainLayer.ts',
    ],
    gpu: ['src/lib/gpu/index.ts', 'src/runtime/render/gpuGraphics.ts', 'src/content/train/index.ts', 'src/content/train/graphics/gpu/trainGpuScene.ts'],
  },
  'giant-hand': {
    three: [
      'src/content/giant-hand/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/lib/shading/post/node/chain.ts',
      'src/content/giant-hand/graphics/blockoutLayer.ts',
    ],
    gpu: ['src/lib/gpu/index.ts', 'src/runtime/render/gpuGraphics.ts', 'src/content/giant-hand/index.ts', 'src/content/giant-hand/graphics/gpu/blockoutGpuScene.ts'],
  },
  materials: {
    three: [
      'src/content/materials/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/lib/shading/post/node/chain.ts',
      'src/content/materials/graphics/materialsLayer.ts',
      'src/lib/shading/post/node.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/materials/index.ts',
      'src/content/materials/graphics/gpu/materialsGpuScene.ts',
      'src/lib/shading/post/gpu/index.ts',
    ],
  },
  spheres: {
    three: [
      'src/content/spheres/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/lib/shading/post/node/chain.ts',
      'src/content/spheres/graphics/sphereLayer.ts',
      'src/content/spheres/graphics/shapeLayer.ts',
    ],
    gpu: ['src/lib/gpu/index.ts', 'src/runtime/render/gpuGraphics.ts', 'src/content/spheres/index.ts', 'src/content/spheres/graphics/gpu/spheresGpuScene.ts'],
  },
  planet: {
    three: [
      'src/content/planet/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/planet/graphics/planetLayer.ts',
      'src/lib/shading/post/node.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/planet/index.ts',
      'src/content/planet/graphics/gpu/planetGpuScene.ts',
      'src/lib/shading/post/gpu/index.ts',
    ],
  },
  overgrown: {
    three: [
      'src/content/overgrown/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/overgrown/graphics/overgrownLayer.ts',
      'src/lib/shading/post/node.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/overgrown/index.ts',
      'src/content/overgrown/graphics/gpu/overgrownGpuScene.ts',
      'src/lib/shading/post/gpu/index.ts',
    ],
  },
  sponza: {
    three: [
      'src/content/sponza/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/sponza/graphics/sponzaLayer.ts',
      'src/content/sponza/graphics/skyDome.ts',
      'src/lib/shading/post/node.ts',
      'src/lib/shading/index.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/sponza/index.ts',
      'src/content/sponza/graphics/gpu/sponzaGpuScene.ts',
      'src/lib/shading/post/gpu/index.ts',
    ],
  },
  sausage: {
    three: [
      'src/content/sausage/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/sausage/graphics/sausageLayer.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/sausage/index.ts',
      'src/content/sausage/graphics/gpu/sausageGpuScene.ts',
    ],
  },
  scenes: {
    three: [
      'src/content/scenes/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/scenes/graphics/sceneLayer.ts',
    ],
    gpu: ['src/lib/gpu/index.ts', 'src/runtime/render/gpuGraphics.ts', 'src/content/scenes/index.ts', 'src/content/scenes/graphics/gpu/sceneGpuScene.ts'],
  },
  meadow: {
    three: [
      'src/content/meadow/index.ts',
      'node_modules/three/examples/jsm/capabilities/WebGL.js',
      'src/runtime/render/renderer.ts',
      'node_modules/three/build/three.webgpu.js',
      'src/content/meadow/graphics/meadowLayers.ts',
      'src/lib/shading/post/node.ts',
    ],
    gpu: [
      'src/lib/gpu/index.ts',
      'src/runtime/render/gpuGraphics.ts',
      'src/content/meadow/index.ts',
      'src/content/meadow/graphics/gpu/meadowGpuScene.ts',
      'src/content/meadow/graphics/gpu/camcorderHud.ts',
      'src/content/meadow/graphics/hudAtlas.ts',
      'src/lib/shading/post/gpu/index.ts',
    ],
  },
};

/** manifest에서 `roots`가 정적으로 가져오는 파일을 모두 모은다 (JS, CSS, 딸린 WASM 같은 자산) */
export function closure(manifest, roots) {
  const files = new Set();
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) throw new Error(`manifest에 없는 모듈: ${key}`);
    files.add(chunk.file);
    for (const css of chunk.css ?? []) files.add(css);
    for (const asset of chunk.assets ?? []) files.add(asset);
    for (const next of chunk.imports ?? []) visit(next);
  };
  for (const root of roots) visit(root);
  return [...files].sort();
}

/** 파일 목록의 크기 (바이트): JS·CSS와 WASM(물리 엔진, 두 길이 같다)을 나눠 원본·gzip */
export function measure(dir, files) {
  const size = { raw: 0, gzip: 0, wasmRaw: 0, wasmGzip: 0, files: files.length };
  for (const file of files) {
    const bytes = readFileSync(join(dir, file));
    const gzip = gzipSync(bytes, { level: 9 }).length;
    if (file.endsWith('.wasm')) {
      size.wasmRaw += bytes.length;
      size.wasmGzip += gzip;
    } else {
      size.raw += bytes.length;
      size.gzip += gzip;
    }
  }
  return size;
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;

function main(argv) {
  const dir = argv[0];
  if (!dir) {
    console.error('쓰는 법: node tools/gpu/bundleSize.mjs <빌드 폴더> [--json]');
    return 1;
  }
  const manifest = JSON.parse(readFileSync(join(dir, '.vite', 'manifest.json'), 'utf8'));
  const rows = [];
  for (const [content, paths] of Object.entries(PATHS)) {
    for (const [engine, roots] of Object.entries(paths)) {
      const files = closure(manifest, [...COMMON, ...roots]);
      rows.push({ content, engine, ...measure(dir, files), list: files });
    }
  }
  if (argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
  else
    for (const r of rows)
      console.log(`${r.content} ${r.engine}: 파일 ${r.files}개, JS·CSS 원본 ${kb(r.raw)} gzip ${kb(r.gzip)}, WASM 원본 ${kb(r.wasmRaw)} gzip ${kb(r.wasmGzip)}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
