import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DoubleSide } from 'three';
import { ImageTexture } from '../../../../lib/texture';
import { linkThreeTexture } from '../../../../lib/texture/graphics/three';
import { usePbrBackend } from './pbr';
import { homeMaterial, homeThreeTexture } from './homeMaterial';

// 메인 방 광원 묶음은 창 가림 그림(캔버스)을 그리므로 시험에서는 해·반구 앰비언트만 둔다
vi.mock('./materials', () => ({ HOME_LIGHTS: { sun: { direction: [0, 1, 0], color: [1, 1, 1] }, ambient: { sky: [0.1, 0.1, 0.1], ground: [0, 0, 0] } } }));

describe('소품 재질 → three 길 재질', () => {
  beforeAll(() => usePbrBackend());

  it('그림은 한 짝을 함께 쓰고, 다시 그리면 따라간다', () => {
    const image = new ImageTexture({ width: 4, height: 4 } as HTMLCanvasElement, { anisotropy: 8, repeat: true });
    const three = homeThreeTexture(image);
    expect(three).toBe(linkThreeTexture(image));
    const version = three.version;
    image.needsUpdate();
    expect(three.version).toBeGreaterThan(version);
  });

  it('깊이 쓰기·당기기·양면·이름을 재질에 넣는다', () => {
    const material = homeMaterial({ roughness: 0.5, opacity: 0.2, depthWrite: true, depthOffset: -2, doubleSided: true, label: 'ice' });
    expect(material.name).toBe('ice');
    expect(material.depthWrite).toBe(true);
    expect([material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits]).toEqual([true, -2, -2]);
    expect(material.side).toBe(DoubleSide);
  });
});
