import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { VertexBufferDesc } from '../../src/lib/gpu';
import { assembleShader, MaterialRegistry, ShaderLibrary, UNLIT_MATERIAL, type ShaderFlavor } from '../../src/lib/render';
import { SHARED_CHUNKS } from '../../src/lib/shading/wgsl/install';
import { SHARED_MATERIALS } from '../../src/lib/shading/wgsl/materials';
import { headlessGpu, loadDawn } from './headless';

const GEOMETRY: VertexBufferDesc = {
  stride: 48,
  attributes: [
    { semantic: 'position', format: 'float32x3', offset: 0 },
    { semantic: 'normal', format: 'float32x3', offset: 12 },
    { semantic: 'uv', format: 'float32x2', offset: 24 },
    { semantic: 'color', format: 'float32x4', offset: 32 },
  ],
};
const POSITION_ONLY: VertexBufferDesc = { stride: 12, attributes: [{ semantic: 'position', format: 'float32x3', offset: 0 }] };
const INSTANCES: VertexBufferDesc = {
  stepMode: 'instance',
  stride: 76,
  attributes: [
    { semantic: 'instanceMatrix', format: 'float32x4', offset: 0 },
    { semantic: 'instanceColor', format: 'float32x3', offset: 64 },
  ],
};

const dawn = await loadDawn();

/**
 * 공용 재질 타입(툰·외곽선·PBR·unlit)의 변형·꼭짓점 흐름·맛 조합을 실제 WGSL 컴파일러(Dawn의 Tint)로 컴파일한다.
 * `src/lib/shading/wgsl/wgsl.test.ts`의 GPU 없는 검사가 보지 못하는 형 검사와 uniformity까지 본다.
 */
describe.skipIf(!dawn)('공용 재질 WGSL을 실제로 컴파일한다', () => {
  it('변형·흐름·맛 조합마다 오류가 없다', async () => {
    const gpu = await headlessGpu(4, 4);
    const library = new ShaderLibrary();
    for (const chunk of SHARED_CHUNKS) library.register(chunk, true);
    const registry = new MaterialRegistry();
    const failures: string[] = [];
    let count = 0;
    for (const type of [...SHARED_MATERIALS, UNLIT_MATERIAL]) {
      const entry = registry.register(type);
      const sets: string[][] = [[], ...(type.defines ?? []).map((d) => [d]), type.defines ? [...type.defines] : []];
      for (const defines of sets)
        for (const streams of [[GEOMETRY], [POSITION_ONLY], [GEOMETRY, INSTANCES]])
          for (const flavor of ['color', 'depth'] as ShaderFlavor[]) {
            const code = assembleShader({ entry, streams, defines: defines.map((d) => [d, true] as const), library, flavor });
            // GPU_DUMP=폴더면 조립한 WGSL을 적는다 (naga 같은 다른 검사기로 한 번 더 볼 때)
            if (process.env.GPU_DUMP) dump(`${type.name}-${defines.join('+') || 'base'}-${streams.length}${streams[0] === POSITION_ONLY ? 'p' : ''}-${flavor}.wgsl`, code);
            const info = await gpu.device.createShaderModule({ code }).getCompilationInfo();
            for (const m of info.messages) if (m.type === 'error') failures.push(`${type.name} [${defines.join(',') || '-'}] ${flavor}: ${m.lineNum}:${m.linePos} ${m.message}`);
            count++;
          }
    }
    console.log(`공용 재질 셰이더 ${count}벌 컴파일`);
    expect(failures).toEqual([]);
    expect(count).toBeGreaterThan(90);
  });
});

function dump(name: string, code: string): void {
  const dir = process.env.GPU_DUMP!;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}`, code);
}
