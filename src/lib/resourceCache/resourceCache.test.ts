import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createMemoryBackend, openIndexedDbBackend } from './backend';
import { cacheModeOf } from './index';
import { resourceKey } from './key';
import { ResourceCache } from './resourceCache';
import type { CacheBackend, ImageCodec } from './types';

/** 캔버스 대신 `{ pixels }` 객체를 쓰는 가짜 부호기 */
interface FakeCanvas {
  pixels: number[];
}
const codec = {
  encode: async (canvas: FakeCanvas) => new Blob([JSON.stringify(canvas.pixels)]),
  decode: async (blob: Blob) => JSON.parse(await blob.text()) as number[],
  toCanvas: (decoded: unknown) => ({ pixels: decoded as number[] }),
  release: () => {},
} as unknown as ImageCodec;

const makeCache = (backend: CacheBackend | null, extra: { maxBytes?: number; now?: () => number } = {}) => new ResourceCache({ backend, codec, ...extra });
const draw = (value: number) => () => ({ pixels: [value, value] }) as unknown as HTMLCanvasElement;

describe('ResourceCache', () => {
  it('첫 방문은 만들고 저장하며, 다음 방문은 만들지 않고 저장본을 쓴다', async () => {
    const backend = createMemoryBackend();
    const first = makeCache(backend);
    await first.preload('home');
    let drawn = 0;
    const spec = { id: 'home/a', key: 'k1' };
    const canvas = first.canvas(spec, 2, () => (drawn++, draw(7)()));
    expect(drawn).toBe(1);
    expect(first.misses).toBe(1);
    await first.settle('home');

    const second = makeCache(backend);
    await second.preload('home');
    const again = second.canvas(spec, 2, () => (drawn++, draw(0)()));
    expect(drawn).toBe(1);
    expect(second.hits).toBe(1);
    expect((again as unknown as FakeCanvas).pixels).toEqual((canvas as unknown as FakeCanvas).pixels);
  });

  it('워커가 미리 만든 바이트를 쓰면 만들지 않고, 저장은 새로 만든 것과 같다', async () => {
    const backend = createMemoryBackend();
    const first = makeCache(backend);
    await first.preload('home');
    const spec = { id: 'home/a', key: 'k1' };
    expect(first.has(spec)).toBe(false);
    first.provide(spec, new Uint8Array([1, 2]).buffer);
    expect(first.takeMade({ id: 'home/a', key: 'old' }, Uint8Array)).toBeUndefined();
    const build = () => first.takeMade(spec, Uint8Array) ?? new Uint8Array([9]);
    expect(first.bytes(spec, build)).toEqual(new Uint8Array([1, 2]));
    expect(first.takeMade(spec, Uint8Array)).toBeUndefined();
    await first.settle('home');

    const second = makeCache(backend);
    await second.preload('home');
    expect(second.has(spec)).toBe(true);
    expect(second.has({ id: 'home/a', key: 'k2' })).toBe(false);
    expect(second.bytes(spec, () => new Uint8Array([9]))).toEqual(new Uint8Array([1, 2]));
  });

  it('키가 바뀌면 다시 만들고 같은 자리를 덮어쓴다 (항목이 늘지 않는다)', async () => {
    const backend = createMemoryBackend();
    for (const key of ['k1', 'k2', 'k3']) {
      const cache = makeCache(backend);
      await cache.preload('home');
      cache.bytes({ id: 'home/b', key }, () => new Uint8Array([1, 2, 3]));
      await cache.settle('home');
    }
    const metas = await backend.listMeta();
    expect(metas).toHaveLength(1);
    expect(metas[0].key).toBe('k3');
  });

  it('이번 방문에 부르지 않은 같은 범위의 항목은 지우고, 다른 범위는 건드리지 않는다', async () => {
    const backend = createMemoryBackend();
    const old = makeCache(backend);
    await old.preload('home');
    old.bytes({ id: 'home/gone', key: 'k' }, () => new Uint8Array(4));
    old.bytes({ id: 'home/stay', key: 'k' }, () => new Uint8Array(4));
    old.bytes({ id: 'other/x', key: 'k' }, () => new Uint8Array(4));
    await old.settle('home');
    await old.settle('other');
    expect((await backend.listMeta()).map((m) => m.id).sort()).toEqual(['home/gone', 'home/stay', 'other/x']);

    const next = makeCache(backend);
    await next.preload('home');
    next.bytes({ id: 'home/stay', key: 'k' }, () => new Uint8Array(4));
    const report = await next.settle('home');
    expect(report.removed).toBe(1);
    expect((await backend.listMeta()).map((m) => m.id).sort()).toEqual(['home/stay', 'other/x']);
  });

  it('합이 상한을 넘으면 오래 안 쓴 것부터 지운다', async () => {
    const backend = createMemoryBackend();
    let clock = 1000;
    const fill = async (id: string) => {
      const cache = makeCache(backend, { maxBytes: 100, now: () => clock });
      await cache.preload('home');
      for (const have of (await backend.listMeta()).map((m) => m.id)) cache.bytes({ id: have, key: 'k' }, () => new Uint8Array(40));
      cache.bytes({ id, key: 'k' }, () => new Uint8Array(40));
      await cache.settle('home');
      clock += 1000;
    };
    await fill('home/a');
    await fill('home/b');
    await fill('home/c');
    const ids = (await backend.listMeta()).map((m) => m.id).sort();
    expect(ids).toEqual(['home/b', 'home/c']);
  });

  it('상한의 절반이 넘는 항목은 저장하지 않는다', async () => {
    const backend = createMemoryBackend();
    const cache = makeCache(backend, { maxBytes: 100 });
    await cache.preload('home');
    cache.bytes({ id: 'home/big', key: 'k' }, () => new Uint8Array(80));
    await cache.settle('home');
    expect(await backend.listMeta()).toHaveLength(0);
  });

  it('형식 배열 묶음을 그대로 돌려준다', async () => {
    const backend = createMemoryBackend();
    const spec = { id: 'home/mesh', key: 'k' };
    const first = makeCache(backend);
    await first.preload('home');
    first.arrays(spec, () => ({ position: new Float32Array([1, 2, 3]), index: new Uint16Array([0, 1, 2]) }));
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    const hit = second.arrays(spec, () => ({ position: new Float32Array(0), index: new Uint16Array(0) }));
    expect(second.hits).toBe(1);
    expect(hit.position).toBeInstanceOf(Float32Array);
    expect([...hit.position]).toEqual([1, 2, 3]);
    expect(hit.index).toBeInstanceOf(Uint16Array);
  });

  it('같은 항목을 한 방문에 여러 번 불러도 맞고, 서로 값을 공유하지 않는다', async () => {
    const backend = createMemoryBackend();
    const first = makeCache(backend);
    await first.preload('home');
    first.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array([1, 2]));
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    const one = second.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array(0));
    const two = second.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array(0));
    expect(second.hits).toBe(2);
    one[0] = 9;
    expect(two[0]).toBe(1);
  });

  it('첫 방문에 받은 바이트를 저장 전에 고쳐도 저장본은 만든 그대로다', async () => {
    const backend = createMemoryBackend();
    const first = makeCache(backend);
    await first.preload('home');
    first.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array([1, 2]))[0] = 9;
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    expect([...second.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array(0))]).toEqual([1, 2]);
  });

  it('저장 자리가 없으면 늘 만들고 아무것도 저장하지 않는다', async () => {
    const cache = makeCache(null);
    await cache.preload('home');
    let built = 0;
    cache.bytes({ id: 'home/a', key: 'k' }, () => (built++, new Uint8Array(1)));
    cache.bytes({ id: 'home/a', key: 'k' }, () => (built++, new Uint8Array(1)));
    expect(built).toBe(2);
    expect(cache.enabled).toBe(false);
    expect(await cache.settle('home')).toEqual({ written: 0, removed: 0, bytes: 0 });
  });

  it('저장본의 종류가 다르면 쓰지 않는다', async () => {
    const backend = createMemoryBackend();
    const first = makeCache(backend);
    await first.preload('home');
    first.bytes({ id: 'home/a', key: 'k' }, () => new Uint8Array(2));
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    let drawn = 0;
    second.canvas({ id: 'home/a', key: 'k' }, 2, () => (drawn++, draw(1)()));
    expect(drawn).toBe(1);
  });
});

describe('IndexedDB 저장 자리', () => {
  it('값을 쓰고 읽고 지운다', async () => {
    const backend = await openIndexedDbBackend(new IDBFactory(), 'test-cache');
    expect(backend).not.toBeNull();
    const b = backend!;
    await b.put({ id: 'home/a', scope: 'home', key: 'k', kind: 'bytes', size: 3, usedAt: 1, value: new Uint8Array([1, 2, 3]).buffer });
    await b.put({ id: 'other/b', scope: 'other', key: 'k', kind: 'bytes', size: 1, usedAt: 1, value: new Uint8Array([9]).buffer });
    const home = await b.loadScope('home');
    expect(home.map((e) => e.id)).toEqual(['home/a']);
    expect([...new Uint8Array(home[0].value as ArrayBuffer)]).toEqual([1, 2, 3]);
    await b.touch(['home/a'], 99);
    expect((await b.listMeta()).find((m) => m.id === 'home/a')?.usedAt).toBe(99);
    await b.remove(['home/a']);
    expect((await b.listMeta()).map((m) => m.id)).toEqual(['other/b']);
    await b.clear();
    expect(await b.listMeta()).toEqual([]);
  });

  it('IndexedDB가 없으면 null이다', async () => {
    expect(await openIndexedDbBackend(null, 'x')).toBeNull();
  });
});

describe('주소와 키', () => {
  it('?cache= 가 없으면 개발 서버는 끄고 배포본은 켠다', () => {
    expect(cacheModeOf('', true)).toBe('off');
    expect(cacheModeOf('', false)).toBe('on');
    expect(cacheModeOf('?cache=on', true)).toBe('on');
    expect(cacheModeOf('?x=1&cache=off', false)).toBe('off');
    expect(cacheModeOf('?cache=clear', false)).toBe('clear');
    expect(cacheModeOf('?cache=nope', false)).toBe('on');
  });

  it('인자가 하나라도 다르면 키가 다르다', () => {
    expect(resourceKey(1, [2, 3])).toBe(resourceKey(1, [2, 3]));
    expect(resourceKey(1, [2, 3])).not.toBe(resourceKey(1, [2, 4]));
  });
});

describe('cachedSceneGeometry', () => {
  it('저장본으로 만든 지오메트리가 원래와 같다', async () => {
    const { boxGeometry } = await import('../geometry');
    const { cachedSceneGeometry } = await import('./geometry');
    const backend = createMemoryBackend();
    const spec = { id: 'home/box', key: 'k' };
    const first = makeCache(backend);
    await first.preload('home');
    const made = cachedSceneGeometry(first, spec, () => boxGeometry({ width: 1, height: 2, depth: 3 }));
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    const read = cachedSceneGeometry(second, spec, () => {
      throw new Error('다시 만들면 안 된다');
    });
    expect(second.hits).toBe(1);
    for (const name of ['position', 'normal', 'uv'] as const) expect([...read.attribute(name).array]).toEqual([...made.attribute(name).array]);
    expect([...read.index!]).toEqual([...made.index!]);
    read.translate(1, 1, 1); // 저장본과 따로 복사본이라 변형해도 된다
  });

  it('첫 방문에 받은 지오메트리를 저장 전에 변형해도 저장본은 만든 그대로다', async () => {
    const { boxGeometry } = await import('../geometry');
    const { cachedSceneGeometry } = await import('./geometry');
    const backend = createMemoryBackend();
    const spec = { id: 'home/box', key: 'k' };
    const build = () => boxGeometry({ width: 1, height: 2, depth: 3 });
    const first = makeCache(backend);
    await first.preload('home');
    // 받자마자 자리를 옮긴다. 저장(`settle`)은 첫 화면 뒤다
    cachedSceneGeometry(first, spec, build).translate(0, 0, 5);
    await first.settle('home');
    const second = makeCache(backend);
    await second.preload('home');
    const read = cachedSceneGeometry(second, spec, build);
    expect(second.hits).toBe(1);
    expect([...read.attribute('position').array]).toEqual([...build().attribute('position').array]);
  });
});
