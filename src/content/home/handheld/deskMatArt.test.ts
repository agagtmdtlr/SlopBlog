import { describe, expect, it } from 'vitest';
import { DESK_MAT_ART, deskMatArt, type ArtShape } from './look/deskMatArt';

const W = 2048;
const H = 1038;
const art = deskMatArt(W, H);
const named = (name: string): ArtShape[] => art.filter((shape) => shape.name === name);

/** 도형이 차지하는 가로 범위 (0~1 몫) */
function spanU(shape: ArtShape): [number, number] {
  if (shape.kind === 'rect') return [shape.x / W, (shape.x + shape.w) / W];
  if (shape.kind === 'ellipse') return [(shape.x - shape.rx) / W, (shape.x + shape.rx) / W];
  const xs = shape.points.filter((_, i) => i % 2 === 0);
  return [Math.min(...xs) / W, Math.max(...xs) / W];
}

describe('장패드 노을 그림', () => {
  it('해와 고양이는 키보드(가로 0.12~0.72) 밖 오른쪽에 있다', () => {
    for (const shape of [...named('sun'), ...named('cat')]) expect(spanU(shape)[0]).toBeGreaterThan(0.72);
  });

  it('고양이는 앞 지붕 위, 지평선 아래에 앉는다', () => {
    const [body] = named('cat');
    expect(body.kind).toBe('ellipse');
    if (body.kind !== 'ellipse') return;
    expect(body.y + body.ry).toBeGreaterThan(H * DESK_MAT_ART.roof[1] - 4);
    expect(body.y).toBeGreaterThan(H * DESK_MAT_ART.horizon);
  });

  it('해의 줄무늬는 해 원 밖으로 삐져나가지 않는다', () => {
    const [sun] = named('sun');
    if (sun.kind !== 'ellipse') throw new Error('해는 원이다');
    for (const stripe of named('sun-stripe')) {
      if (stripe.kind !== 'rect') throw new Error('줄무늬는 네모다');
      for (const y of [stripe.y, stripe.y + stripe.h]) {
        const half = Math.sqrt(Math.max(0, sun.rx ** 2 - (y - sun.y) ** 2));
        expect(stripe.x).toBeGreaterThanOrEqual(sun.x - half - 0.5);
        expect(stripe.x + stripe.w).toBeLessThanOrEqual(sun.x + half + 0.5);
      }
    }
  });

  it('새는 뒤 띠의 전선 위에 앉는다', () => {
    const birds = named('bird').filter((shape) => shape.kind === 'ellipse' && shape.rx === 13);
    expect(birds).toHaveLength(DESK_MAT_ART.birds.length);
    for (const bird of birds) if (bird.kind === 'ellipse') expect(bird.y).toBeLessThan(H * 0.3);
  });

  it('모든 도형이 캔버스 안 좌표로 그려지고, 같은 크기면 늘 같은 그림이다', () => {
    for (const shape of art) {
      const [from, to] = spanU(shape);
      expect(Number.isFinite(from) && Number.isFinite(to)).toBe(true);
      expect(from).toBeGreaterThan(-0.2);
      expect(to).toBeLessThan(1.2);
    }
    expect(deskMatArt(W, H)).toEqual(art);
  });
});
