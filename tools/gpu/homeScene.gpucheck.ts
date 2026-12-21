/**
 * 메인 페이지 three 길 지문 (WebGPU 포팅 6단계 메인 페이지 이식, docs/plans/webgpuPort/homePort.md "확인").
 * Node에서 책상 장면(`createDeskScene`)을 짓고, 그림 그리기 호출·노드 트리·지오메트리 배열·PBR 재질 옵션을 해시로 떠서
 * `HOME_FP`(파일 경로)에 적는다. 같은 코드에서 뜬 지문이 같으면 three 길 화면이 바뀌지 않았다는 근거다 (GPU 없이 돈다).
 *
 *   HOME_FP=/tmp/main.json npx vitest run -c tools/gpu/vitest.gpucheck.config.mjs tools/gpu/homeScene.gpucheck.ts
 *   node tools/gpu/homeFingerprintDiff.mjs /tmp/main.json /tmp/branch.json
 *
 * 날짜는 고정한다 (달력·폰·시계 그림이 날짜를 그린다). 튜닝 값을 바꾸면 지문도 바뀌므로 CI 시험이 아니라 손으로 견주는 도구다.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';

// ---- 고정 시각 ----
vi.useFakeTimers({ now: new Date('2026-12-21T19:30:00+09:00'), toFake: ['Date', 'performance'] });

// ---- 그림 기록기 (2D 컨텍스트 흉내) ----
let canvasSerial = 0;
const canvasLog = new Map<object, string[]>();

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
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createConicGradient')
        return (...args: unknown[]) => gradient(String(key), args);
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

function fakeCanvas(width = 300, height = 150) {
  const canvas = {
    serial: canvasSerial++,
    log: [] as string[],
    width,
    height,
    style: {},
    getContext: () => ctx,
    addEventListener() {},
    removeEventListener() {},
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

vi.stubGlobal('document', {
  createElement: (tag: string) => (tag === 'canvas' ? fakeCanvas() : { style: {}, appendChild() {}, setAttribute() {} }),
  fonts: { load: async () => [], check: () => true, ready: Promise.resolve() },
  body: { appendChild() {} },
});
vi.stubGlobal('OffscreenCanvas', function (this: unknown, w: number, h: number) {
  return fakeCanvas(w, h);
} as unknown as typeof OffscreenCanvas);
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
vi.stubGlobal('window', globalThis);
vi.stubGlobal('Image', function (this: Record<string, unknown>) {
  this.addEventListener = () => {};
  this.decode = () => new Promise(() => {});
} as unknown as typeof Image);
vi.stubGlobal(
  'Path2D',
  function (this: object, from?: { toString(): string }) {
    const log: string[] = from ? [`from(${String(from)})`] : [];
    return new Proxy(this, {
      get(_t, key) {
        if (key === 'toString') return () => `path(${hash(log.join(';'))})`;
        if (typeof key === 'symbol') return undefined;
        return (...args: unknown[]) => log.push(`${String(key)}(${args.map(String).join(',')})`);
      },
    });
  } as unknown as typeof Path2D,
);
vi.stubGlobal('fetch', () => new Promise(() => {}));
vi.stubGlobal('ImageData', function (this: Record<string, unknown>, data: Uint8ClampedArray | number, w: number, h?: number) {
  if (typeof data === 'number') return { width: data, height: w, data: new Uint8ClampedArray(data * w * 4) };
  return { data, width: w, height: h ?? data.length / 4 / w };
} as unknown as typeof ImageData);

// ---- PBR 재질 옵션 기록 ----
// 옵션은 장면을 다 지은 뒤에 뜬다 (재질을 짓는 때가 달라도 다 지은 모습이 같으면 같다: 그림을 나중에 칠하는 달력 따위)
const materialOptions = new WeakMap<object, { options: object; extra?: object }>();
const materialRecords: { options: object; extra?: object }[] = [];
vi.mock('../../src/lib/shading/node', async (load) => {
  const real = await load<typeof import('../../src/lib/shading/node')>();
  return {
    ...real,
    createPbrNodeMaterial: (options: object, extra?: object) => {
      const material = real.createPbrNodeMaterial(options as never, extra as never);
      const record = { options, extra };
      materialOptions.set(material, record);
      materialRecords.push(record);
      return material;
    },
  };
});

function hash(value: string | ArrayBufferView): string {
  const h = createHash('sha1');
  if (typeof value === 'string') h.update(value);
  else h.update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  return h.digest('hex').slice(0, 12);
}

/** 재질 옵션을 순서 고정 문자열로 (텍스처는 그림 지문, 공유 uniform은 처음 본 차례 번호와 지금 값) */
const sharedIds = new WeakMap<object, number>();
let lastLights: object | null = null;
const lightsIds = new WeakMap<object, number>();
let lightsSerial = 0;
function lightsId(object: object): number {
  lastLights = object;
  let id = lightsIds.get(object);
  if (id === undefined) lightsIds.set(object, (id = lightsSerial++));
  return id;
}
let sharedSerial = 0;
function stable(value: unknown, depth = 0): string {
  if (depth > 8) return '…';
  if (value === null || value === undefined) return 'none';
  // GPU uniform은 float32(유효 숫자 7자리)라 7자리로 끊는다 (sRGB → 선형 식의 끝자리 차이는 화면에 닿지 않는다)
  if (typeof value === 'number') return Object.is(value, -0) ? '0' : String(Number(value.toPrecision(7)));
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'function') return `fn:${value.name || 'anon'}`;
  if (ArrayBuffer.isView(value)) return `buf:${hash(value as ArrayBufferView)}`;
  if (Array.isArray(value)) return `[${value.map((v) => stable(v, depth + 1)).join(',')}]`;
  const object = value as Record<string, unknown>;
  if (object.isTexture) {
    const image = object.image as { log?: string[]; width?: number; height?: number } | undefined;
    const pick = ['colorSpace', 'anisotropy', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'generateMipmaps', 'flipY', 'repeat', 'offset'];
    return `tex(${image?.log ? hash(image.log.join('\n')) : stable(image, depth + 1)};${pick.map((k) => stable(object[k], depth + 1)).join(';')})`;
  }
  if (object.isVector2 || object.isVector3 || object.isVector4 || object.isColor || object.isQuaternion) {
    return `v(${['x', 'y', 'z', 'w', 'r', 'g', 'b'].filter((k) => typeof object[k] === 'number').map((k) => stable(object[k])).join(',')})`;
  }
  if (object.isMatrix4 || object.isMatrix3) return `m(${(object.elements as number[]).join(',')})`;
  if (object.isNode) return `node:${String(object.nodeType ?? object.type ?? '?')}`;
  if ('value' in object && Object.keys(object).length <= 3) {
    let id = sharedIds.get(object);
    if (id === undefined) sharedIds.set(object, (id = sharedSerial++));
    return `u=${stable(object.value, depth + 1)}`;
  }
  if (object === lastLights || (depth > 0 && 'sun' in object && 'panels' in object)) return `lights#${lightsId(object)}`;
  const keys = Object.keys(object).filter((k) => object[k] !== undefined && object[k] !== null).sort();
  return `{${keys.map((k) => `${k}:${stable(object[k], depth + 1)}`).join(',')}}`;
}

interface ThreeLike {
  name: string;
  type: string;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  frustumCulled: boolean;
  layers: { mask: number };
  matrix: { elements: number[] };
  userData: Record<string, unknown>;
  children: ThreeLike[];
  geometry?: { attributes: Record<string, { itemSize: number; normalized: boolean; array: ArrayBufferView }>; index: { array: ArrayBufferView } | null; groups: unknown[]; drawRange: unknown };
  material?: object | object[];
  count?: number;
  instanceMatrix?: { array: ArrayBufferView };
  instanceColor?: { array: ArrayBufferView } | null;
}

/** 1e-5 단위로 반올림한 해시: `lib/geometry` 빌더가 three판과 float32 끝자리만 다를 때 같게 본다 (`~` 뒤) */
function quantized(array: ArrayBufferView): string {
  if (!(array instanceof Float32Array)) return hash(array);
  const rounded = new Int32Array(array.length);
  for (let i = 0; i < array.length; i++) rounded[i] = Math.round(array[i] * 1e5);
  return hash(rounded);
}

function geometryPrint(g: NonNullable<ThreeLike['geometry']>): string {
  const attrs = Object.keys(g.attributes)
    .sort()
    .map((name) => {
      const a = g.attributes[name];
      return `${name}/${a.itemSize}${a.normalized ? 'n' : ''}:${hash(a.array)}~${quantized(a.array)}`;
    });
  return `${attrs.join(' ')} idx:${g.index ? hash(g.index.array) : '-'} groups:${JSON.stringify(g.groups)} range:${JSON.stringify(g.drawRange)}`;
}

function materialPrint(m: object): string {
  const record = materialOptions.get(m);
  const known = record ? stable(record) : undefined;
  const material = m as Record<string, unknown>;
  const basics = ['type', 'name', 'side', 'transparent', 'opacity', 'depthWrite', 'depthTest', 'blending', 'colorWrite', 'alphaTest', 'toneMapped', 'polygonOffset', 'polygonOffsetFactor', 'visible']
    .map((k) => `${k}=${stable(material[k])}`)
    .join(' ');
  return known ? `pbr ${hash(known)} ${basics}` : `${basics} ${hash(stable(Object.fromEntries(Object.entries(material).filter(([k]) => !k.startsWith('_') && k !== 'uuid' && k !== 'id' && k !== 'version'))))}`;
}

function userDataPrint(data: Record<string, unknown>): string {
  return Object.keys(data)
    .sort()
    .map((k) => `${k}:${typeof data[k] === 'object' || typeof data[k] === 'function' ? typeof data[k] : stable(data[k])}`)
    .join(',');
}

function walk(object: ThreeLike, path: string, out: string[]): void {
  const line = [
    `${path}`,
    object.type,
    object.visible ? 'v' : 'h',
    object.castShadow ? 'cs' : '',
    object.receiveShadow ? 'rs' : '',
    `ro${object.renderOrder}`,
    object.frustumCulled ? '' : 'nfc',
    `L${object.layers.mask}`,
    `M${hash(new Float64Array(object.matrix.elements.map((v) => Math.round(v * 1e9) / 1e9 + 0)))}`, // 1e-9 아래 셈 차례 차이와 -0은 같게 본다
    `U{${userDataPrint(object.userData)}}`,
  ];
  if (object.geometry) line.push(`G{${geometryPrint(object.geometry)}}`);
  if (object.material) line.push(`R{${(Array.isArray(object.material) ? object.material : [object.material]).map(materialPrint).join(' | ')}}`);
  if (object.instanceMatrix) line.push(`I${object.count}:${hash(object.instanceMatrix.array)}:${object.instanceColor ? hash(object.instanceColor.array) : '-'}`);
  out.push(line.filter(Boolean).join(' '));
  object.children.forEach((child, i) => walk(child, `${path}/${child.name || child.type}#${i}`, out));
}

describe('메인 페이지 three 길 지문', () => {
  const result: Record<string, unknown> = {};
  let sceneForNodes: import('../../src/content/home/handheld/graphics/deskScene').DeskScene | null = null;

  afterAll(() => {
    const path = process.env.HOME_FP;
    if (path) writeFileSync(path, JSON.stringify(result, null, 1));
  });

  it('책상 장면을 짓고 지문을 뜬다', async () => {
    const { usePbrBackend } = await import('../../src/content/home/handheld/graphics/pbr');
    await usePbrBackend();
    const { createDeskScene } = await import('../../src/content/home/handheld/graphics/deskScene');
    const scene = createDeskScene({ lcdCanvas: fakeCanvas(160, 144) as never, titleCanvas: fakeCanvas(256, 64) as never, title: 'GameBlog' });
    scene.root.updateMatrixWorld(true);
    const lines: string[] = [];
    walk(scene.root as unknown as ThreeLike, 'root', lines);
    result.tree = lines;
    result.materials = materialRecords.map((record) => stable(record));
    result.canvases = [...canvasLog.values()].map((log) => hash(log.join('\n')));
    result.editables = scene.editables.map((e) => e.id);
    expect(lines.length).toBeGreaterThan(100);
    sceneForNodes = scene;
  });

  it('three 없는 장면 트리(`look/deskNodes.ts`)는 three 장면과 소품·책상·방 자리가 같다', async () => {
    const scene = sceneForNodes!;
    const { deskSceneNodes } = await import('../../src/content/home/handheld/look/deskNodes');
    const nodes = deskSceneNodes('GameBlog');
    nodes.root.updateWorld();
    const same = (label: string, three: { matrixWorld: { elements: number[] } }, node: { worldMatrix: { elements: ArrayLike<number> } }) => {
      Array.from(node.worldMatrix.elements).forEach((v, i) => expect(v, `${label} ${i}`).toBeCloseTo(three.matrixWorld.elements[i], 6));
    };
    same('desk', scene.desk, nodes.desk);
    same('room', scene.room.group, nodes.room.root);
    same('ceilingLight', scene.ceilingLight.group, nodes.ceilingLight.root);
    expect(nodes.objects.map((o) => o.id)).toEqual(scene.deskObjects.map((o) => o.id));
    for (const object of scene.deskObjects) {
      const node = nodes.object(object.id)!;
      // 디스크 무더기는 조각마다 자리를 쌓는다
      if (object.instance.kind === 'discs') {
        const pieces = (object.instance.prop.group as unknown as { children: { matrixWorld: { elements: number[] } }[] }).children;
        nodes.object(object.id)!.discs!.pieces.forEach((piece, i) => same(`${object.id} ${i}`, pieces[i], piece));
      }
      same(object.id, object.instance.prop.group, node.node);
    }
  });
});
