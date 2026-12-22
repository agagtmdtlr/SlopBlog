import { describe, expect, it } from 'vitest';
import { renderContent, type ContentCase } from './contentCompare';
import { loadDawn } from './headless';
import { fitKeyboardCamera, keyboardCamera, keyboardView } from '../../src/content/keyboard';
import { keyLayout, KEY_COUNT } from '../../src/content/keyboard/keys';
import { PianoState } from '../../src/content/keyboard/piano';
import { ballColor, BallField } from '../../src/content/keyboard/balls';

const WIDTH = 192;
const HEIGHT = 128;

/**
 * 전자 키보드 (docs/content/keyboard.md): 공에 맞은 건반과 날아오는 공이 있는 장면을 gpu 길로 그려 WGSL·검증 오류가 없고, 건반이 화면 가운데에 그려지는지 본다.
 * 기록값과 견주지 않는다. `GPU_DUMP=<폴더>`면 그림을 남긴다.
 */
describe('전자 키보드 (실제 WebGPU)', () => {
  it('누른 건반이 있는 장면을 오류 없이 그린다', async () => {
    if (!(await loadDawn())) return;
    const keys = keyLayout();
    const camera = keyboardCamera();
    fitKeyboardCamera(camera, keys, WIDTH / HEIGHT);
    const piano = new PianoState(KEY_COUNT);
    // 도·미·솔 화음과 검은 건반 하나가 맞았고, 공 둘이 날아오는 중
    for (const key of [0, 4, 7, 13]) piano.strike(key);
    for (let i = 0; i < 10; i++) piano.step(1 / 120);
    const field = new BallField();
    for (const key of [9, 20]) {
      const [x, y, z] = keys[key].hit;
      field.launch(key, [key < 12 ? -14 : 14, y + 2.5, z + 2.5], [x, y + 0.32, z], ballColor(key, KEY_COUNT, [1, 0.85, 0.5], 0.8));
    }
    field.step(0.3);
    const test: ContentCase = {
      name: 'keyboard',
      view: () => keyboardView(camera),
      async gpu(render) {
        const { KeyboardGpuScene } = await import('../../src/content/keyboard/graphics/gpu/keyboardGpuScene');
        const scene = new KeyboardGpuScene(render, keys);
        return { sync: () => scene.sync(piano, field) };
      },
    };
    const { pixels, errors, draws } = await renderContent(test, WIDTH, HEIGHT);
    expect(errors).toEqual([]);
    expect(draws).toBeGreaterThan(0);
    // 가운데 줄 어딘가는 배경이 아니라 밝은 흰 건반이다
    const row = Math.round(HEIGHT * 0.55);
    let bright = 0;
    for (let x = 0; x < WIDTH; x++) {
      const at = (row * WIDTH + x) * 4;
      if (pixels[at] + pixels[at + 1] + pixels[at + 2] > 500) bright++;
    }
    expect(bright).toBeGreaterThan(WIDTH / 10);
  });
});
