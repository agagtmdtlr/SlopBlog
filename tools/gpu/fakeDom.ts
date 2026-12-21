import { createHash } from 'node:crypto';
import { vi } from 'vitest';

/**
 * Node에서 메인 페이지 그림 코드를 돌리는 DOM 흉내 (확인 도구 `homeScene.gpucheck.ts`·`homeGpu.gpucheck.ts`가 함께 쓴다).
 * 2D 캔버스는 그리기 호출을 글로 적는 기록기이고(`canvasLog`), 문서·이미지·글꼴·`fetch`는 아무것도 하지 않는다 (그림 받기는 끝나지 않는다).
 */
export function hash(value: string | ArrayBufferView): string {
  const h = createHash('sha1');
  if (typeof value === 'string') h.update(value);
  else h.update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  return h.digest('hex').slice(0, 12);
}

let canvasSerial = 0;
export const canvasLog = new Map<object, string[]>();

function recordingContext(canvas: { width: number; height: number; log: string[] }) {
  const log = canvas.log;
  const state: Record<string, unknown> = { font: '10px sans-serif', fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1 };
  const gradient = (kind: string, args: unknown[]) => {
    const id = `${kind}(${args.join(',')})`;
    const stops: string[] = [];
    return { addColorStop: (o: number, c: string) => stops.push(`${o}:${c}`), toString: () => `${id}[${stops.join(' ')}]` };
  };
  return new Proxy(state, {
    get(target, key) {
      if (key === 'canvas') return canvas;
      if (key === 'measureText') return (text: string) => ({ width: String(text).length * 7, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createConicGradient') return (...args: unknown[]) => gradient(String(key), args);
      if (key === 'createPattern') return (image: { log?: string[] }) => ({ toString: () => `pattern(${image?.log ? hash(image.log.join('\n')) : '?'})` });
      if (key === 'getImageData' || key === 'createImageData') {
        return (...args: number[]) => {
          const w = key === 'getImageData' ? args[2] : args[0];
          const h = key === 'getImageData' ? args[3] : args[1];
          log.push(`${String(key)}(${args.join(',')})`);
          return { width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) };
        };
      }
      if (key === 'putImageData') return (data: { data: Uint8ClampedArray }, ...rest: number[]) => log.push(`putImageData(${hash(data.data)},${rest.join(',')})`);
      if (key === 'drawImage') return (image: { log?: string[] }, ...rest: number[]) => log.push(`drawImage(${image?.log ? hash(image.log.join('\n')) : '?'},${rest.join(',')})`);
      if (key === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (key === 'isPointInPath') return () => false;
      if (typeof key === 'string' && key in target) return target[key];
      if (typeof key === 'symbol') return undefined;
      return (...args: unknown[]) => {
        log.push(`${key}(${args.map(String).join(',')})`);
      };
    },
    set(target, key, value) {
      target[key as string] = value;
      log.push(`${String(key)}=${String(value)}`);
      return true;
    },
  });
}

export function fakeCanvas(width = 300, height = 150) {
  const canvas = {
    serial: canvasSerial++,
    log: [] as string[],
    width,
    height,
    style: {},
    getContext: () => ctx,
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    toDataURL: () => 'data:,',
    transferToImageBitmap: () => ({}),
  };
  // 크기 고침도 그림을 지운다
  const sized = new Proxy(canvas, {
    set(target, key, value) {
      (target as Record<string, unknown>)[key as string] = value;
      if (key === 'width' || key === 'height') target.log.push(`${String(key)}=${value}`);
      return true;
    },
  });
  const ctx = recordingContext(sized);
  canvasLog.set(sized, canvas.log);
  return sized;
}

/** 사건을 달고 보낼 수 있는 요소 흉내 (`width`×`height` 자리, 왼쪽 위 0, 0). `dispatch`로 포인터 사건을 보낸다 */
export function fakeElement(width = 320, height = 240) {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const element = {
    style: {} as Record<string, string>,
    children: [] as unknown[],
    classList: { add() {}, remove() {}, toggle() {} },
    append(...nodes: unknown[]) {
      element.children.push(...nodes);
    },
    appendChild(node: unknown) {
      element.children.push(node);
    },
    remove() {},
    setAttribute() {},
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener(type: string, listener: (event: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: (event: unknown) => void) {
      listeners.get(type)?.delete(listener);
    },
    /** 포인터 사건 하나 (마우스 주 단추, 포인터 1) */
    dispatch(type: string, clientX: number, clientY: number) {
      const event = { type, clientX, clientY, pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', cancelable: true, preventDefault() {} };
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
    /** 달린 사건 수 (뗀 뒤 0인지 본다) */
    listenerCount: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  };
  return element;
}

/** 전역에 DOM 흉내를 단다 (테스트 파일 맨 위에서 한 번) */
export function installFakeDom(): { canvasLog: typeof canvasLog; fakeCanvas: typeof fakeCanvas; hash: typeof hash } {
  vi.stubGlobal('document', {
    createElement: (tag: string) => (tag === 'canvas' ? fakeCanvas() : fakeElement(0, 0)),
    documentElement: { addEventListener() {}, removeEventListener() {} },
    fonts: { load: async () => [], check: () => true, ready: Promise.resolve() },
    body: { appendChild() {} },
  });
  vi.stubGlobal('OffscreenCanvas', function (this: unknown, w: number, h: number) {
    return fakeCanvas(w, h);
  } as unknown as typeof OffscreenCanvas);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('window', globalThis);
  if (typeof globalThis.requestAnimationFrame !== 'function') vi.stubGlobal('requestAnimationFrame', () => 0);
  if (typeof globalThis.cancelAnimationFrame !== 'function') vi.stubGlobal('cancelAnimationFrame', () => {});
  // 요소 종류 검사 (`instanceof`): 흉내 요소는 어느 것도 아니다
  for (const name of ['HTMLVideoElement', 'HTMLImageElement', 'HTMLCanvasElement'] as const) if (!(name in globalThis)) vi.stubGlobal(name, class {});
  // 창 입력 (포인터를 따라 고개를 돌리는 카메라 따위): 테스트는 보내지 않으니 달고 떼기만 한다
  if (typeof globalThis.addEventListener !== 'function') vi.stubGlobal('addEventListener', () => {});
  if (typeof globalThis.removeEventListener !== 'function') vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('Image', function (this: Record<string, unknown>) {
    this.addEventListener = () => {};
    this.decode = () => new Promise(() => {});
  } as unknown as typeof Image);
  vi.stubGlobal('Path2D', function (this: object, from?: { toString(): string }) {
    const log: string[] = from ? [`from(${String(from)})`] : [];
    return new Proxy(this, {
      get(_t, key) {
        if (key === 'toString') return () => `path(${hash(log.join(';'))})`;
        if (typeof key === 'symbol') return undefined;
        return (...args: unknown[]) => log.push(`${String(key)}(${args.map(String).join(',')})`);
      },
    });
  } as unknown as typeof Path2D);
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  vi.stubGlobal('ImageData', function (this: Record<string, unknown>, data: Uint8ClampedArray | number, w: number, h?: number) {
    if (typeof data === 'number') return { width: data, height: w, data: new Uint8ClampedArray(data * w * 4) };
    return { data, width: w, height: h ?? data.length / 4 / w };
  } as unknown as typeof ImageData);
  return { canvasLog, fakeCanvas, hash };
}
