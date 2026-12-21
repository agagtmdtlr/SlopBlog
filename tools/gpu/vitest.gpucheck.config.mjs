import { defineConfig } from 'vitest/config';

/**
 * 실제 WebGPU 확인 (`npm run test:gpu`, tools/gpu/headless.ts). Dawn(npm `webgpu`)이 없으면 시험이 스스로 건너뛴다.
 * 보통 `npm test`에는 들지 않는다: 소프트웨어 렌더러라 느리고, CI에는 Dawn을 깔지 않는다.
 */
export default defineConfig({
  test: {
    include: ['tools/gpu/**/*.gpucheck.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // Dawn 장치는 한 프로세스에서 차례로 쓴다
    fileParallelism: false,
  },
});
