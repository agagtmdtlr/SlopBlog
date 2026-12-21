import { describe, expect, it } from 'vitest';
import { LENS_DISTORTION_PARAMS } from '../../src/lib/shading/post/passes/lensDistortion/params';
import { FILM_LOOK_PARAMS } from '../../src/lib/shading/post/passes/filmLook/params';
import { RETRO_PARAMS } from '../../src/lib/shading/post/passes/retro/params';
import { DEPTH_OF_FIELD_PARAMS } from '../../src/lib/shading/post/passes/depthOfField/params';
import { WATERCOLOR_PARAMS } from '../../src/lib/shading/post/passes/watercolor/params';
import { createLensDistortionNode } from '../../src/lib/shading/post/node/passes/lensDistortion';
import { createFilmLookNode } from '../../src/lib/shading/post/node/passes/filmLook';
import { createRetroNode } from '../../src/lib/shading/post/node/passes/retro';
import { createDepthOfFieldNode } from '../../src/lib/shading/post/node/passes/depthOfField';
import { createWatercolorNode } from '../../src/lib/shading/post/node/passes/watercolor';
import { createLensDistortionGpu } from '../../src/lib/shading/post/gpu/lensDistortion';
import { createFilmLookGpu } from '../../src/lib/shading/post/gpu/filmLook';
import { createRetroGpu } from '../../src/lib/shading/post/gpu/retro';
import { createDepthOfFieldGpu } from '../../src/lib/shading/post/gpu/depthOfField';
import { createWatercolorGpu } from '../../src/lib/shading/post/gpu/watercolor';
import { BLOOM_PARAMS } from '../../src/lib/shading/post/passes/bloom/params';
import { LENS_FLARE_PARAMS } from '../../src/lib/shading/post/passes/lensFlare/params';
import { createBloomNode } from '../../src/lib/shading/post/node/passes/bloom';
import { createLensFlareNode } from '../../src/lib/shading/post/node/passes/lensFlare';
import { createBloomGpu } from '../../src/lib/shading/post/gpu/bloom';
import { createLensFlareGpu } from '../../src/lib/shading/post/gpu/lensFlare';
import { SSAO_PARAMS } from '../../src/lib/shading/post/passes/ssao/params';
import { HDR_CAMERA_PARAMS } from '../../src/lib/shading/post/passes/hdrCamera/params';
import { WET_LENS_PARAMS } from '../../src/lib/shading/post/passes/wetLens/params';
import { LIGHT_SHAFTS_PARAMS } from '../../src/lib/shading/post/passes/lightShafts/params';
import { createSsaoNode } from '../../src/lib/shading/post/node/passes/ssao';
import { createHdrCameraNode } from '../../src/lib/shading/post/node/passes/hdrCamera';
import { createWetLensNode } from '../../src/lib/shading/post/node/passes/wetLens';
import { createLightShaftsNode } from '../../src/lib/shading/post/node/passes/lightShafts';
import { createSsaoGpu } from '../../src/lib/shading/post/gpu/ssao';
import { createHdrCameraGpu } from '../../src/lib/shading/post/gpu/hdrCamera';
import { createWetLensGpu } from '../../src/lib/shading/post/gpu/wetLens';
import { createLightShaftsGpu } from '../../src/lib/shading/post/gpu/lightShafts';
import { Matrix4 } from '../../src/lib/math';
import { Node } from '../../src/lib/scene';
import { TextureUsage } from '../../src/lib/gpu';
import { TITLE_CARD_DEPTH_PROGRAM, TITLE_CARD_PROGRAM } from '../../src/lib/shading/post/gpu/titleCard';
import { PostProgram, PostRunner, RenderGraph, ShaderLibrary } from '../../src/lib/render';
import { installShading } from '../../src/lib/shading/wgsl';
import { createCamcorderHud } from '../../src/content/meadow/graphics/gpu/camcorderHud';
import { headlessGpu, readTexture } from './headless';
import { writeFileSync, mkdirSync } from 'node:fs';
import { loadDawn } from './headless';
import { comparePass, type CompareCase, type CompareResult } from './postCompare';

/** 튜닝 조각의 기본값 */
const defaults = <T extends Record<string, { default: unknown }>>(params: T) =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, structuredClone(p.default)])) as { -readonly [K in keyof T]: T[K]['default'] extends readonly (infer E)[] ? E[] : T[K]['default'] };

const dawn = await loadDawn();

// GPU_DUMP=폴더면 조립한 후처리 WGSL을 모두 그 폴더에 적는다 (naga 같은 다른 검사기로 한 번 더 볼 때)
const dump = process.env.GPU_DUMP;
if (dump) {
  mkdirSync(dump, { recursive: true });
  const code = PostProgram.prototype.code;
  let n = 0;
  PostProgram.prototype.code = function (...args: Parameters<typeof code>) {
    const text = code.apply(this, args);
    writeFileSync(`${dump}/${String(n++).padStart(3, '0')}-${this.label}.wgsl`, text);
    return text;
  };
}
const results: Record<string, CompareResult> = {};
/** 시험 중인 gpu 길 장치 (모듈이 지키는 텍스처를 만들 때) */
let currentGpu: import('../../src/lib/gpu').GpuContext | null = null;

/** 견주고 결과를 남긴다. 기준(결정 N8): 평균 차이 1/255 아래, 8/255를 넘는 픽셀 1% 아래 */
async function check(name: string, test: CompareCase, limits = { mean: 1, over: 0.01 }): Promise<void> {
  const r = await comparePass({ ...test, onGpu: (gpu) => (currentGpu = gpu) });
  results[name] = r;
  console.log(`${name}: 평균 ${r.mean.toFixed(3)}, 최대 ${r.max}, 8 넘는 픽셀 ${(r.over * 100).toFixed(2)}%, 밝기 ${r.level.toFixed(1)}`);
  expect(r.errors).toEqual([]);
  expect(r.level).toBeGreaterThan(5);
  expect(r.mean).toBeLessThan(limits.mean);
  expect(r.over).toBeLessThan(limits.over);
}

describe.skipIf(!dawn)('후처리 모듈: three 길과 gpu 길의 픽셀 (결정 N8)', () => {
  it('렌즈 왜곡', async () => {
    const values = { ...defaults(LENS_DISTORTION_PARAMS), edge: 0.3, chroma: 0.03 };
    await check('lensDistortion', { three: () => createLensDistortionNode(values), gpu: () => createLensDistortionGpu(values) });
  });

  it('필름 룩 (시각 둘)', async () => {
    const values = defaults(FILM_LOOK_PARAMS);
    for (const clock of [0.37, 5.2]) {
      await check(`filmLook@${clock}`, {
        three: () => createFilmLookNode(values),
        gpu: () => createFilmLookGpu(values),
        tick: (_f, p) => {
          (p.three as unknown as { setClock(s: number): void }).setClock(clock);
          (p.gpu as unknown as { setClock(s: number): void }).setClock(clock);
        },
      });
    }
  });

  it('레트로 열화', async () => {
    const values = { ...defaults(RETRO_PARAMS), jitter: 2 };
    await check('retro', {
      three: () => createRetroNode(values),
      gpu: () => createRetroGpu(values),
      tick: (_f, p) => {
        (p.three as unknown as { setClock(s: number): void }).setClock(1.7);
        (p.gpu as unknown as { setClock(s: number): void }).setClock(1.7);
      },
    });
  });

  it('피사계 심도', async () => {
    const values = { ...defaults(DEPTH_OF_FIELD_PARAMS), samples: 32 };
    const focus = (p: { setFocus(n: number, f: number): void }) => p.setFocus(2.5, 4);
    await check('depthOfField', {
      three: () => createDepthOfFieldNode(values),
      gpu: () => createDepthOfFieldGpu(values),
      tick: (_f, p) => {
        focus(p.three as unknown as { setFocus(n: number, f: number): void });
        focus(p.gpu as unknown as { setFocus(n: number, f: number): void });
      },
    });
  });

  it('수채화 (종이 결은 배경에만, 모든 곳)', async () => {
    for (const grainBackgroundOnly of [true, false]) {
      const values = { ...defaults(WATERCOLOR_PARAMS), grainBackgroundOnly };
      await check(`watercolor bg=${grainBackgroundOnly}`, { three: () => createWatercolorNode(values), gpu: () => createWatercolorGpu(values) });
    }
  });

  it('블룸', async () => {
    const values = { ...defaults(BLOOM_PARAMS), threshold: 0.8 };
    await check('bloom', { three: () => createBloomNode(values), gpu: () => createBloomGpu(values) });
  });

  it('렌즈 플레어', async () => {
    const values = { ...defaults(LENS_FLARE_PARAMS), threshold: 0.9 };
    await check('lensFlare', { three: () => createLensFlareNode(values), gpu: () => createLensFlareGpu(values) });
  });

  it('SSAO', async () => {
    const values = { ...defaults(SSAO_PARAMS), radius: 0.4, samples: 16 };
    await check('ssao', { three: () => createSsaoNode(values), gpu: () => createSsaoGpu(values) });
  });

  it('HDR 카메라 (자동 노출 세 프레임, 끈 것, ACES)', async () => {
    const cases = [
      { name: 'manual', values: { ...defaults(HDR_CAMERA_PARAMS), auto: false, compensation: -0.5 } },
      { name: 'auto agx', values: { ...defaults(HDR_CAMERA_PARAMS) } },
      { name: 'aces', values: { ...defaults(HDR_CAMERA_PARAMS), mapping: 'aces' as const } },
    ];
    for (const c of cases) {
      await check(`hdrCamera ${c.name}`, {
        three: () => createHdrCameraNode(c.values),
        gpu: () => createHdrCameraGpu(c.values),
        frames: 3,
        tick: (f, p) => {
          (p.three as unknown as { setClock(s: number): void }).setClock(f * 0.1);
          (p.gpu as unknown as { setClock(s: number): void }).setClock(f * 0.1);
        },
      });
    }
  });

  it('젖은 렌즈 (입력 밉맵)', async () => {
    const values = { ...defaults(WET_LENS_PARAMS), density: 0.04, chance: 0.2 };
    await check('wetLens', {
      three: () => createWetLensNode(values),
      gpu: () => createWetLensGpu(values),
      inputMips: true,
      tick: (_f, p) => {
        (p.three as unknown as { setTime(s: number): void }).setTime(1.3);
        (p.gpu as unknown as { setTime(s: number): void }).setTime(1.3);
      },
    });
  });

  it('부피 빛줄기', async () => {
    const values = { ...defaults(LIGHT_SHAFTS_PARAMS), density: 0.3, steps: 24 };
    // 빛 상자: 카메라 앞 -1~-8, 가로 -3~3. 가림 그림은 상자 위에서 본 xz 줄무늬 (월드 → 그림 좌표)
    const maskData = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) maskData[(y * 64 + x) * 4] = ((x >> 3) + (y >> 4)) % 2 ? 255 : 40;
    const boxMin: [number, number, number] = [-3, -2, -8];
    const boxMax: [number, number, number] = [3, 2, -1];
    const maskMatrix = new Matrix4().set(1 / 6, 0, 0, 0.5, 0, 0, 1 / 7, 8 / 7, 0, 1, 0, 0, 0, 0, 0, 1);
    await check('lightShafts', {
      three: (THREE) => {
        const mask = new THREE.DataTexture(maskData, 64, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
        mask.minFilter = THREE.LinearFilter;
        mask.magFilter = THREE.LinearFilter;
        mask.needsUpdate = true;
        const m = new THREE.Matrix4().fromArray(maskMatrix.elements);
        return createLightShaftsNode(values, { box: new THREE.Object3D(), min: new THREE.Vector3(...boxMin), max: new THREE.Vector3(...boxMax), mask: { texture: mask, matrix: m }, color: [1, 0.8, 0.6] });
      },
      gpu: () => {
        let texture: import('../../src/lib/gpu').GpuTexture | null = null;
        return createLightShaftsGpu(values, {
          box: new Node(),
          min: boxMin,
          max: boxMax,
          mask: {
            matrix: maskMatrix,
            texture: () => {
              if (!texture) {
                texture = currentGpu!.texture({ width: 64, height: 64, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
                texture.write(maskData, 256);
              }
              return texture;
            },
          },
          color: [1, 0.8, 0.6],
        });
      },
    });
  });

  it('제목 카드 셰이더 (그림 텍스처는 캔버스가 있어야 올라가 셰이더만 그려 본다)', async () => {
    const errors: string[] = [];
    const gpu = await headlessGpu(64, 32, errors);
    const library = new ShaderLibrary();
    installShading({ shaders: library, materials: { register() {} } } as unknown as Parameters<typeof installShading>[0]);
    const runner = new PostRunner(gpu, library, (e) => errors.push(String(e)));
    const graph = new RenderGraph(gpu);
    const white = gpu.texture({ width: 4, height: 4, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
    white.write(new Uint8Array(64).fill(255), 16);
    for (let tries = 0; tries < 200; tries++) {
      runner.beginFrame();
      runner.draw(graph, { program: TITLE_CARD_PROGRAM, output: graph.canvasTexture(), size: [64, 32], textures: { input: white, title: white, mask: white }, values: { rect: [0.25, 0.25, 0.5, 0.5], opacity: 1, sceneLight: 0, hasMask: 0 } });
      const frame = gpu.beginFrame();
      graph.execute(frame);
      frame.submit();
      await gpu.idle();
      if (runner.pending === 0) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    const pixels = await readTexture(gpu.device, gpu.currentTexture());
    expect(errors).toEqual([]);
    expect(pixels[(16 * 64 + 32) * 4]).toBe(255);
  });

  it('제목 카드 깊이 가림: 고른 메시를 그린 깊이(1보다 작은 곳)가 글자를 지운다', async () => {
    const errors: string[] = [];
    const gpu = await headlessGpu(64, 32, errors);
    const library = new ShaderLibrary();
    installShading({ shaders: library, materials: { register() {} } } as unknown as Parameters<typeof installShading>[0]);
    const runner = new PostRunner(gpu, library, (e) => errors.push(String(e)));
    const graph = new RenderGraph(gpu);
    const white = gpu.texture({ width: 4, height: 4, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
    white.write(new Uint8Array(64).fill(255), 16);
    const black = gpu.texture({ width: 4, height: 4, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
    black.write(new Uint8Array(64).map((_, i) => (i % 4 === 3 ? 255 : 0)), 16);
    // 왼쪽 반은 비고(1), 오른쪽 반은 가리는 메시가 있다(0.5): 두 번 지워 그린다
    const depth = gpu.texture({ width: 64, height: 32, format: 'depth32float', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT });
    const encoder = gpu.device.createCommandEncoder();
    const clear = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: depth.layerView(0), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    clear.end();
    gpu.device.queue.submit([encoder.finish()]);
    const half = gpu.texture({ width: 64, height: 32, format: 'depth32float', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.RENDER_ATTACHMENT });
    const encoder2 = gpu.device.createCommandEncoder();
    const fill = encoder2.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: half.layerView(0), depthClearValue: 0.5, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    fill.end();
    gpu.device.queue.submit([encoder2.finish()]);
    const draw = async (mask: typeof depth) => {
      for (let tries = 0; tries < 200; tries++) {
        runner.beginFrame();
        runner.draw(graph, { program: TITLE_CARD_DEPTH_PROGRAM, output: graph.canvasTexture(), size: [64, 32], textures: { input: black, title: white, mask }, values: { rect: [0, 0, 1, 1], opacity: 1, sceneLight: 0, hasMask: 1 } });
        const frame = gpu.beginFrame();
        graph.execute(frame);
        frame.submit();
        await gpu.idle();
        if (runner.pending === 0) break;
        await new Promise((r) => setTimeout(r, 5));
      }
      return readTexture(gpu.device, gpu.currentTexture());
    };
    const open = await draw(depth);
    expect(errors).toEqual([]);
    expect(open[(16 * 64 + 32) * 4]).toBe(255);
    const covered = await draw(half);
    expect(errors).toEqual([]);
    expect(covered[(16 * 64 + 32) * 4]).toBe(0);
  });

  it('초원 캠코더 HUD (덧입히기 모듈, 글자 없이): 검은 화면 위에 흰 테·눈금과 빨간 REC 점만 덮는다', async () => {
    const errors: string[] = [];
    const [w, h] = [1280, 720];
    const gpu = await headlessGpu(w, h, errors);
    const library = new ShaderLibrary();
    installShading({ shaders: library, materials: { register() {} } } as unknown as Parameters<typeof installShading>[0]);
    const runner = new PostRunner(gpu, library, (e) => errors.push(String(e)));
    const graph = new RenderGraph(gpu);
    const black = gpu.texture({ width: 4, height: 4, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
    black.write(new Uint8Array(64).fill(0).map((_, i) => (i % 4 === 3 ? 255 : 0)), 16);
    const hud = createCamcorderHud(null);
    hud.set(0.1, 0);
    for (let tries = 0; tries < 200; tries++) {
      runner.beginFrame();
      const context = { gpu, graph, post: runner, size: [w, h] as const, depth: null, camera: null as never };
      hud.record(context, { input: black as never, output: graph.canvasTexture() });
      const frame = gpu.beginFrame();
      graph.execute(frame);
      frame.submit();
      await gpu.idle();
      if (runner.pending === 0) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    const pixels = await readTexture(gpu.device, gpu.currentTexture());
    hud.dispose();
    if (process.env.GPU_DUMP) {
      const { writeFileSync } = await import('node:fs');
      const rgb = new Uint8Array(w * h * 3);
      for (let i = 0; i < w * h; i++) rgb.set(pixels.subarray(i * 4, i * 4 + 3), i * 3);
      writeFileSync(`${process.env.GPU_DUMP}/meadow-hud.ppm`, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), Buffer.from(rgb)]));
    }
    expect(errors).toEqual([]);
    let white = 0;
    let red = 0;
    for (let i = 0; i < w * h; i++) {
      const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
      if (r > 200 && g > 200 && b > 200) white++;
      if (r > 200 && g < 80 && b < 80) red++;
    }
    expect(white).toBeGreaterThan(200);
    expect(white).toBeLessThan(w * h * 0.05);
    expect(red).toBeGreaterThan(20);
    // 가운데 조준 십자의 가로줄 (화면 가운데)
    const center = ((h / 2) * w + w / 2) * 4;
    expect(pixels[center]).toBeGreaterThan(200);
  });
});
