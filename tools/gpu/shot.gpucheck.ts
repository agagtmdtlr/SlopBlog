import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDawn } from './headless';

/** 사진 도구(`npm run shot`, docs/dev/shot.md)가 리소스 없이 그리는 콘텐츠 한 장을 오류 없이 찍는다 */
const ready = (await loadDawn()) !== null && existsSync('node_modules/@napi-rs/canvas');

describe.skipIf(!ready)('사진 도구', () => {
  it('상자 쌓기를 고른 크기로 찍고, 하늘과 바닥이 보이며, 콘솔 오류가 없다', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'shot-'));
    try {
      const out = join(dir, 'box.png');
      const text = execFileSync(process.execPath, ['tools/gpu/shot.mjs', 'box-stack', '--size', '320x240', '--out', out], { encoding: 'utf8' });
      expect(text).toContain('320x240');
      expect(text).not.toContain('콘솔 오류');
      const name = '@napi-rs/canvas';
      const { loadImage, createCanvas } = (await import(/* @vite-ignore */ name)) as typeof import('@napi-rs/canvas');
      const image = await loadImage(readFileSync(out));
      const canvas = createCanvas(image.width, image.height);
      const g = canvas.getContext('2d');
      g.drawImage(image, 0, 0);
      const [skyRed, , skyBlue] = g.getImageData(160, 10, 1, 1).data;
      const [, groundGreen, groundBlue] = g.getImageData(160, 230, 1, 1).data;
      expect(skyBlue).toBeGreaterThan(skyRed);
      expect(groundGreen).toBeGreaterThan(groundBlue);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
