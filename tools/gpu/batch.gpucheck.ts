import { describe, expect, it } from 'vitest';
import { boxGeometry, planeGeometry, sphereGeometry } from '../../src/lib/geometry';
import { RenderContext, ShadowFeature } from '../../src/lib/render';
import { Material, Mesh, Scene } from '../../src/lib/scene';
import { installShading, PBR_MATERIAL } from '../../src/lib/shading/wgsl';
import type { FrameView } from '../../src/runtime/frame';
import { compareImages, headlessGpu, loadDawn, readTexture } from './headless';

/**
 * 정적 묶음 픽셀 비교 (docs/lib/render/batching.md "확인"). 같은 장면을 묶음 끈 채·켠 채 실제 WebGPU(Dawn)로 그려 캔버스 픽셀을 견준다.
 * 표면 무늬(`SURFACE`)를 켠 공용 PBR 소품을 돌리고·늘리고·거울로 뒤집어 놓는다: 구운 물체 좌표가 틀리면 무늬가 어긋나고, 감김이 틀리면 면이 빠진다.
 * 메인 방은 Node에서 캔버스 그림을 못 그려 여기서 견주지 않는다 (가짜 GPU 세기는 `homeBatchCount.gpucheck.ts`).
 */
const VIEW: FrameView = {
  camera: { position: [3.2, 2.6, 4.2], target: [0, 0.4, 0], up: [0, 1, 0], fovY: 0.8, near: 0.1, far: 30 },
  environment: { lightDirection: [0.4, 0.8, 0.45], lightColor: [2.2, 2, 1.8], skyColor: [0.35, 0.4, 0.5], groundColor: [0.2, 0.18, 0.15], background: [0.55, 0.62, 0.7] },
};

const dawn = await loadDawn();

async function renderScene(batch: boolean) {
  const errors: string[] = [];
  const gpu = await headlessGpu(192, 128, errors);
  const render = new RenderContext(gpu, { onError: (e) => errors.push(String((e as Error).message ?? e)) });
  installShading(render);
  const scene = new Scene('batch check');
  const ground = new Mesh(planeGeometry({ width: 8, height: 8 }).rotateX(-Math.PI / 2), new Material(PBR_MATERIAL.name, { roughness: 0.8 }).define('SURFACE', true).set('surface', 7));
  ground.receiveShadow = true;
  scene.add(ground);
  // 무늬 재질 하나를 같이 쓰는 상자 여섯 (돌림·늘림·거울)
  const patterned = new Material(PBR_MATERIAL.name, { baseColor: [0.85, 0.6, 0.4], roughness: 0.5 }).define('SURFACE', true).set('surface', 3);
  for (let i = 0; i < 6; i++) {
    const box = new Mesh(boxGeometry({ width: 0.5, height: 0.5, depth: 0.5 }), patterned, `box ${i}`);
    box.setPosition(-1.5 + i * 0.6, 0.3 + (i % 2) * 0.2, (i % 3) * 0.4 - 0.4);
    box.setRotation(0, i * 0.4, 0);
    box.setScale(i === 4 ? -1.2 : 1 + i * 0.1, 1, 1);
    box.castShadow = box.receiveShadow = true;
    scene.add(box);
  }
  // 무늬 없는 공 둘 (다른 재질 하나를 같이 쓴다)
  const metal = new Material(PBR_MATERIAL.name, { roughness: 0.25, metallic: 0.8, baseColor: [0.9, 0.9, 1] });
  for (let i = 0; i < 2; i++) {
    const ball = new Mesh(sphereGeometry({ radius: 0.35 }), metal, `ball ${i}`);
    ball.setPosition(0.6 + i * 0.8, 0.35, 1);
    ball.castShadow = ball.receiveShadow = true;
    scene.add(ball);
  }
  render.addScene(scene, { batch });
  render.enable(new ShadowFeature({ area: { center: [0, 0, 0], radius: 5 } }));
  let stats = render.render(VIEW);
  // 묶음은 30프레임 멈춘 뒤, 구성이 30프레임 그대로여야 짓는다
  for (let i = 0; i < 400 && (stats.pending > 0 || stats.draws === 0 || i < 80); i++) {
    await gpu.idle();
    await new Promise((r) => setTimeout(r, 2));
    stats = render.render(VIEW);
  }
  await gpu.idle();
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  const batches = render.batching.stats;
  render.dispose();
  return { pixels, errors, stats, batches };
}

describe.skipIf(!dawn)('정적 묶음 픽셀 비교', () => {
  it('묶어 그린 그림이 따로 그린 그림과 같다 (무늬·그림자·거울 상자 포함)', async () => {
    const off = await renderScene(false);
    const on = await renderScene(true);
    expect(off.errors).toEqual([]);
    expect(on.errors).toEqual([]);
    console.log('따로', off.stats, '묶음', on.stats, on.batches);
    expect(on.batches.batches).toBe(2);
    expect(on.stats.draws).toBe(3);
    expect(off.stats.draws).toBe(9);
    const diff = compareImages(off.pixels, on.pixels);
    console.log('픽셀 차이', diff);
    expect(diff.mean).toBeLessThan(1);
    expect(diff.over).toBeLessThan(0.01);
  });
});
