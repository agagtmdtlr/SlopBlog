import { describe, expect, it } from 'vitest';
import { DataTexture, ImageTexture } from '../../../../lib/texture';
import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { WEAR_PROFILES } from './homeMaterial';
import { HOME_WEAR_TEXTURE, homeRoomBoost, homeSceneMaterial, syncHomeSceneMaterial } from './homeSceneMaterial';

const canvas = { width: 4, height: 4 } as HTMLCanvasElement;

describe('소품 재질 → gpu 길 재질', () => {
  it('값은 공용 PBR 이름 그대로, 그림이 있으면 변형을 켠다', () => {
    const map = new ImageTexture(canvas);
    const material = homeSceneMaterial({ baseColor: [0.2, 0.3, 0.4], roughness: 0.4, metallic: 0.1, map, mapBump: 0.0002, surface: SURFACE_KINDS.plastic, wear: 'plasticMatte', doubleSided: true });
    expect(material.type).toBe('pbr');
    expect(material.get('baseColor')).toEqual([0.2, 0.3, 0.4]);
    expect(material.get('roughness')).toBe(0.4);
    expect(material.get('surface')).toBe(SURFACE_KINDS.plastic);
    expect(material.get('wearWeights')).toEqual(WEAR_PROFILES.plasticMatte.weights);
    expect(material.texture('map')).toBe(map);
    expect((material.texture('wear') as { label: string }).label).toBe(HOME_WEAR_TEXTURE);
    expect(material.defines().map(([name]) => name)).toEqual(['DOUBLE_SIDED', 'ENV_MAP', 'LIGHT_MASK', 'MAP', 'MAP_BUMP', 'SURFACE', 'WEAR']);
  });

  it('무늬 없는 슬롯 재질도 무늬 코드를 넣고, 값 그림은 금속성·거칠기 자리에 꽂는다', () => {
    const rough = new DataTexture(new Uint8Array(16), 2, 2, 'rgba8unorm');
    const material = homeSceneMaterial({ slotted: true, metalRoughMap: rough });
    expect(material.get('surface')).toBe(-1);
    expect(material.texture('metalRough')).toBe(rough);
    expect(material.defines().map(([name]) => name)).toEqual(['ENV_MAP', 'LIGHT_MASK', 'METAL_ROUGH_MAP', 'SURFACE']);
  });

  it('그리는 동안 바뀌는 색은 다시 넣을 때 따라간다', () => {
    const glow = { value: [0, 0, 0] };
    const material = homeSceneMaterial({ emissive: glow, roomBoost: { value: 2 } });
    glow.value[0] = 0.5;
    const before = material.version;
    syncHomeSceneMaterial(material);
    expect(material.get('emissive')).toEqual([0.5, 0, 0]);
    expect(material.version).toBe(before + 1);
    syncHomeSceneMaterial(material);
    expect(material.version).toBe(before + 1);
    expect(homeRoomBoost(material.userData.home as never)).toBe(2);
  });
});
