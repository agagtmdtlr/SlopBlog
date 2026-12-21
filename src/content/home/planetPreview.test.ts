import { describe, expect, it } from 'vitest';
import { insidePolygon, planetPicture } from './planetPreview';

describe('작은 행성 그린 미리 보기', () => {
  const picture = planetPicture(640, 480);
  const { planet } = picture;

  it('행성 원이 4:3 화면과 10:9 액정 자르기 안에 들고, 오른쪽 아래 플레이 버튼 자리를 비운다', () => {
    // 10:9로 가운데를 자르면 폭 533
    const cropLeft = (640 - 480 * (10 / 9)) / 2;
    expect(planet.x - planet.radius).toBeGreaterThan(cropLeft);
    expect(planet.x + planet.radius).toBeLessThan(640 - cropLeft);
    expect(planet.y - planet.radius).toBeGreaterThan(0);
    expect(planet.y + planet.radius).toBeLessThan(480);
    expect(planet.x).toBeLessThan(320);
  });

  it('대륙·나무·마을·구름이 있고, 나무와 집은 행성 원 안에 선다', () => {
    expect(picture.lands.length).toBeGreaterThanOrEqual(12);
    expect(picture.trees.length).toBeGreaterThan(40);
    expect(picture.houses).toHaveLength(3);
    expect(picture.clouds.length).toBeGreaterThanOrEqual(4);
    for (const thing of [...picture.trees, ...picture.houses]) {
      expect(Math.hypot(thing.x - planet.x, thing.y - planet.y)).toBeLessThan(planet.radius);
    }
  });

  it('같은 크기면 늘 같은 그림이다', () => {
    expect(planetPicture(640, 480)).toEqual(picture);
  });

  it('다각형 안 판정', () => {
    const square = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ] as const;
    expect(insidePolygon([5, 5], square)).toBe(true);
    expect(insidePolygon([15, 5], square)).toBe(false);
  });
});
