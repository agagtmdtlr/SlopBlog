import { describe, expect, it } from 'vitest';
import { PostProgram, PostRunner, RenderGraph, ShaderLibrary } from '../../src/lib/render';
import { Camera } from '../../src/lib/scene';
import { createDepthOfFieldGpu } from '../../src/lib/shading/post/gpu/depthOfField';
import { headlessGpu, loadDawn, readTexture } from './headless';

/**
 * 피사계 심도의 부드러운 길을 식으로 만든 장면에 그려 성질을 본다 (docs/lib/screenPass.md "피사계 심도의 부드러운 길").
 * 장면: 왼쪽 반은 앞의 초록 판(거리 FRONT), 오른쪽 반은 뒤의 빨강·검정 줄무늬(거리 BACK). 둘의 색이 달라 어느 쪽이 번졌는지 보인다.
 */
const WIDTH = 256;
const HEIGHT = 160;
const NEAR = 0.1;
const FAR = 40;
const FRONT = 2;
const BACK = 6;
const ndc = (distance: number) => (FAR / (FAR - NEAR)) * (1 - NEAR / distance);

const COLOR = new PostProgram({
  label: 'check.color',
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let stripe = f32((u32(p.position.x) / 2u) % 2u);
  return vec4f(select(vec3f(stripe, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), p.position.x < ${WIDTH / 2}.0), 0.5);
}`,
});
const DEPTH = new PostProgram({
  label: 'check.depth',
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  return vec4f(select(${ndc(BACK)}, ${ndc(FRONT)}, p.position.x < ${WIDTH / 2}.0), 0.0, 0.0, 1.0);
}`,
});
const COPY = new PostProgram({ label: 'check.copy', textures: [{ name: 'input' }], shader: `@fragment\nfn fs(p: PostIn) -> @location(0) vec4f {\n  return postOutput(inputAt(postUv(p)));\n}` });

const dawn = await loadDawn();

/** `focus` 구간에 맞춰 그린 캔버스. `null`이면 흐림 없이 그대로 */
async function draw(focus: [near: number, far: number] | null, edgeBlur = 0): Promise<(x: number, y: number) => number[]> {
  const errors: string[] = [];
  const gpu = await headlessGpu(WIDTH, HEIGHT, errors);
  const runner = new PostRunner(gpu, new ShaderLibrary(), (error) => errors.push(String(error)));
  const graph = new RenderGraph(gpu);
  const camera = new Camera();
  Object.assign(camera, { near: NEAR, far: FAR });
  camera.update(WIDTH / HEIGHT);
  const pass = createDepthOfFieldGpu({ enabled: true, aperture: 2, maxRadius: 0.06, samples: 32, edgeBlur, edgeStart: 0.3, edgeWidth: 0.6 }, { soft: true });
  if (focus) pass.setFocus(...focus);
  for (let tries = 0; tries < 200; tries++) {
    runner.beginFrame();
    const input = graph.createTexture({ label: 'check input', format: 'rgba16float' });
    const depth = graph.createTexture({ label: 'check depth', format: 'r32float' });
    const size: [number, number] = [WIDTH, HEIGHT];
    runner.draw(graph, { program: COLOR, output: input, size });
    runner.draw(graph, { program: DEPTH, output: depth, size });
    if (focus) pass.record({ gpu, graph, post: runner, size, depth, camera }, { input, output: graph.canvasTexture() });
    else runner.draw(graph, { program: COPY, output: graph.canvasTexture(), size, textures: { input } });
    const frame = gpu.beginFrame();
    graph.execute(frame);
    frame.submit();
    await gpu.idle();
    if (runner.pending === 0) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  const pixels = await readTexture(gpu.device, gpu.currentTexture());
  runner.dispose();
  graph.dispose();
  expect(errors).toEqual([]);
  return (x, y) => [...pixels.slice((y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 4)];
}

const MIDDLE = WIDTH / 2;
const ROW = HEIGHT / 2;
const row = Array.from({ length: WIDTH }, (_, x) => x);

describe.skipIf(!dawn)('피사계 심도 부드러운 길', () => {
  it('모두 초점 안이면 입력 그대로다 (알파도)', async () => {
    const [plain, focused] = [await draw(null), await draw([1, 20])];
    for (const x of row) expect(focused(x, ROW)).toEqual(plain(x, ROW));
  });

  it('앞에 맞추면 뒤 줄무늬가 뭉개지고, 선명한 앞 판은 번지지도 물들지도 않는다', async () => {
    const at = await draw([1.9, 2.1]);
    for (const x of row.filter((v) => v < MIDDLE - 1)) expect(at(x, ROW).slice(0, 3)).toEqual([0, 255, 0]);
    // 줄무늬 네 픽셀이 고른 빨강이 된다 (무늬·잡티 없음)
    const reds = row.filter((v) => v > MIDDLE + 24 && v < WIDTH - 16).map((x) => at(x, ROW)[0]);
    expect(Math.max(...reds) - Math.min(...reds)).toBeLessThan(24);
    // 선명한 초록이 뒤로 새지 않는다 (둘레에 테가 없다)
    for (const x of row.filter((v) => v > MIDDLE + 3)) expect(at(x, ROW)[1]).toBeLessThan(40);
  });

  it('뒤에 맞추면 앞 판이 선명한 줄무늬 위로 번지고, 경계에서 뚝 끊기지 않는다', async () => {
    const at = await draw([5.5, 6.5]);
    expect(at(MIDDLE + 3, ROW)[1]).toBeGreaterThan(40);
    const greens = row.filter((v) => Math.abs(v - MIDDLE) < 20).map((x) => at(x, ROW)[1]);
    for (let i = 1; i < greens.length; i++) expect(Math.abs(greens[i] - greens[i - 1])).toBeLessThan(48);
    // 멀리 떨어진 줄무늬는 선명하다
    const far = row.filter((v) => v > MIDDLE + 40).map((x) => at(x, ROW)[0]);
    expect(Math.max(...far) - Math.min(...far)).toBe(255);
  });

  it('가장자리 흐림은 거리와 상관없이 가운데를 남기고 화면 끝만 흐린다', async () => {
    const at = await draw([1, 20], 0.05);
    const reds = (from: number, to: number) => row.filter((v) => v >= from && v < to).map((x) => at(x, ROW)[0]);
    expect(Math.max(...reds(MIDDLE, MIDDLE + 16)) - Math.min(...reds(MIDDLE, MIDDLE + 16))).toBe(255);
    const edge = reds(WIDTH - 24, WIDTH - 12);
    expect(Math.max(...edge) - Math.min(...edge)).toBeLessThan(24);
  });
});
