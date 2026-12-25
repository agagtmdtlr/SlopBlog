import { describe, expect, it, vi } from 'vitest';
import { VirtualClock, seededRandom } from './clock.ts';
import { Page } from './dom.ts';
import { pixelsOf } from './webgpu.ts';

/** Skia 없이 요소만 보는 캔버스 흉내 (`data()`는 Skia에만 있는 메서드) */
class FakeCanvas {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
  data() {}
  getContext(kind) {
    return kind === '2d' ? { canvas: this } : null;
  }
}
const page = (viewport = { width: 800, height: 400, ratio: 1 }) =>
  new Page({ skia: { createCanvas: (w, h) => new FakeCanvas(w, h) }, clock: new VirtualClock(0), viewport, search: '', touch: false, reducedMotion: false, load: async () => new Uint8Array(), webgpuContext: () => 'gpu' });

describe('사진 도구 시계', () => {
  it('민 만큼만 흐르고, 때가 된 타이머를 차례로 부른 뒤 프레임을 돌린다', () => {
    const clock = new VirtualClock(1000);
    const seen = [];
    clock.setTimeout(() => seen.push(`한 번 ${clock.now}`), 25);
    const every = clock.setInterval(() => seen.push(`되풀이 ${clock.now}`), 10);
    clock.requestFrame((now) => seen.push(`프레임 ${now}`));
    clock.step(30);
    expect(seen).toEqual(['되풀이 10', '되풀이 20', '한 번 25', '되풀이 30', '프레임 30']);
    clock.clearTimer(every);
    clock.step(100);
    expect(seen).toHaveLength(5);
  });

  it('같은 씨앗은 같은 난수 줄을 낸다', () => {
    const [a, b] = [seededRandom(1), seededRandom(1)];
    const values = Array.from({ length: 5 }, a);
    expect(values).toEqual(Array.from({ length: 5 }, b));
    expect(new Set(values).size).toBe(5);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
  });
});

describe('사진 도구 문서', () => {
  it('요소를 붙이고 옮기고 찾는다', () => {
    const { document, body } = page();
    const [list, a, b, c] = ['ul', 'li', 'li', 'li'].map((tag) => document.createElement(tag));
    a.id = 'first';
    b.className = 'item last';
    list.append(a, b);
    body.append(list);
    expect(document.getElementById('first')).toBe(a);
    expect(document.querySelector('.last')).toBe(b);
    expect(a.isConnected).toBe(true);
    b.before(c);
    expect(list.children).toEqual([a, c, b]);
    a.after(b);
    expect(list.children).toEqual([a, b, c]);
    c.replaceWith('글', a);
    expect(list.children).toEqual([b, a]);
    expect(c.isConnected).toBe(false);
    expect(b.closest('ul')).toBe(list);
    b.textContent = '둘';
    expect(list.textContent).toBe('글둘');
  });

  it('캔버스는 그리는 객체 그대로면서 요소 노릇도 한다', () => {
    const { document, body } = page();
    const canvas = document.createElement('canvas');
    expect(canvas).toBeInstanceOf(FakeCanvas);
    // 사이트는 바이트 그림과 캔버스를 `'data' in image`로 가린다
    expect('data' in canvas).toBe(false);
    body.append(canvas);
    canvas.classList.add('big');
    expect(document.querySelector('.big')).toBe(canvas);
    expect(canvas.getContext('webgpu')).toBe('gpu');
    const heard = vi.fn();
    canvas.addEventListener('ping', heard);
    canvas.dispatchEvent(new Event('ping'));
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('메인 방 캔버스는 창 안의 4:3 틀, 나머지는 창 전체다', () => {
    const { document } = page({ width: 800, height: 300, ratio: 1 });
    const canvas = document.createElement('canvas');
    expect([canvas.clientWidth, canvas.clientHeight]).toEqual([800, 300]);
    canvas.classList.add('handheld-canvas');
    expect(canvas.getBoundingClientRect()).toMatchObject({ left: 200, top: 0, width: 400, height: 300 });
  });
});

it('그림 올리기는 flipY면 아랫줄부터 준다', () => {
  const data = Uint8ClampedArray.from([1, 1, 1, 1, 2, 2, 2, 2]);
  const canvas = { width: 1, height: 2, getContext: () => ({ getImageData: () => ({ data }) }) };
  expect([...pixelsOf({}, canvas, 1, 2, false)]).toEqual([1, 1, 1, 1, 2, 2, 2, 2]);
  expect([...pixelsOf({}, canvas, 1, 2, true)]).toEqual([2, 2, 2, 2, 1, 1, 1, 1]);
});
