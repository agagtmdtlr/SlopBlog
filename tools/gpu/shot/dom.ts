/**
 * 사진용 작은 브라우저 (docs/dev/shot.md "구조"): 사이트 코드가 Node에서 고치지 않은 채 돌 만큼의 DOM.
 * 화면에 보이는 것은 캔버스뿐이다. 2D 캔버스와 이미지는 진짜로 그리고(@napi-rs/canvas, 크롬과 같은 Skia), WebGPU 캔버스는 Dawn이 그린다.
 * 요소·스타일은 값만 담고 배치하지 않는다: HTML로 덮는 글자(시작 카드, 디버그 패널, 말풍선)는 사진에 나오지 않는다.
 */
import type * as Skia from '@napi-rs/canvas';
import type { VirtualClock } from './clock';

export interface Viewport {
  /** 창 크기 (CSS 픽셀)와 기기 픽셀 비율 */
  width: number;
  height: number;
  ratio: number;
}

export interface PageOptions {
  readonly skia: typeof Skia;
  readonly clock: VirtualClock;
  readonly viewport: Viewport;
  readonly search: string;
  readonly touch: boolean;
  readonly reducedMotion: boolean;
  /** 페이지가 부른 주소의 내용. 없으면 예외 */
  readonly load: (url: string) => Promise<Uint8Array>;
  /** `getContext('webgpu')` */
  readonly webgpuContext: (canvas: HTMLCanvasElement) => unknown;
}

const CORE = Symbol('core');
type NodeLike = object;

/** 요소의 알맹이. 캔버스·이미지는 Skia 객체가 겉(`self`)이고 이 알맹이를 달고 다닌다 */
class Core extends EventTarget {
  readonly tagName: string;
  readonly nodeType = 1;
  readonly attributes = new Map<string, string>();
  readonly style: Record<string, unknown>;
  readonly dataset: Record<string, string> = {};
  readonly classes = new Set<string>();
  childNodes: NodeLike[] = [];
  parentNode: NodeLike | null = null;
  self: NodeLike = this;
  private text = '';

  constructor(
    tag: string,
    private readonly page: Page,
  ) {
    super();
    this.tagName = tag.toUpperCase();
    this.style = styleObject();
  }

  get [CORE](): Core {
    return this;
  }
  get id(): string {
    return this.attributes.get('id') ?? '';
  }
  set id(value: string) {
    this.attributes.set('id', value);
  }
  get className(): string {
    return [...this.classes].join(' ');
  }
  set className(value: string) {
    this.classes.clear();
    for (const name of value.split(/\s+/)) if (name) this.classes.add(name);
  }
  get classList() {
    const { classes } = this;
    return {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      contains: (name: string) => classes.has(name),
      toggle: (name: string, on = !classes.has(name)) => (on ? classes.add(name) : classes.delete(name), on),
    };
  }
  get children(): NodeLike[] {
    return this.childNodes;
  }
  get firstChild(): NodeLike | null {
    return this.childNodes[0] ?? null;
  }
  get firstElementChild(): NodeLike | null {
    return this.firstChild;
  }
  get lastElementChild(): NodeLike | null {
    return this.childNodes.at(-1) ?? null;
  }
  get parentElement(): NodeLike | null {
    return this.parentNode;
  }
  get ownerDocument(): unknown {
    return this.page.document;
  }
  get isConnected(): boolean {
    for (let node: NodeLike | null = this.self; node; node = coreOf(node)!.parentNode) if (node === this.page.root.self) return true;
    return false;
  }
  get textContent(): string {
    return this.text + this.childNodes.map((n) => coreOf(n)!.textContent).join('');
  }
  set textContent(value: string) {
    this.replaceChildren();
    this.text = String(value ?? '');
  }
  get innerHTML(): string {
    return this.text;
  }
  set innerHTML(value: string) {
    this.textContent = value.replace(/<[^>]*>/g, '');
  }

  append(...nodes: (NodeLike | string)[]): void {
    for (const node of nodes) {
      if (typeof node === 'string') {
        this.text += node;
        continue;
      }
      const core = coreOf(node);
      if (!core) continue;
      core.remove();
      core.parentNode = this.self;
      this.childNodes.push(node);
    }
  }
  prepend(...nodes: (NodeLike | string)[]): void {
    const before = this.childNodes;
    this.childNodes = [];
    this.append(...nodes);
    this.childNodes.push(...before.filter((n) => !this.childNodes.includes(n)));
  }
  appendChild<T extends NodeLike>(node: T): T {
    this.append(node);
    return node;
  }
  insertBefore<T extends NodeLike>(node: T, at: NodeLike | null): T {
    this.append(node);
    const index = at ? this.childNodes.indexOf(at) : -1;
    if (index >= 0) this.childNodes.splice(index, 0, this.childNodes.pop()!);
    return node;
  }
  removeChild<T extends NodeLike>(node: T): T {
    coreOf(node)?.remove();
    return node;
  }
  remove(): void {
    const parent = this.parentNode && coreOf(this.parentNode);
    if (parent) parent.childNodes = parent.childNodes.filter((n) => n !== this.self);
    this.parentNode = null;
  }
  replaceChildren(...nodes: (NodeLike | string)[]): void {
    for (const node of this.childNodes) coreOf(node)!.parentNode = null;
    this.childNodes = [];
    this.text = '';
    this.append(...nodes);
  }
  before(...nodes: (NodeLike | string)[]): void {
    this.beside(0, nodes);
  }
  after(...nodes: (NodeLike | string)[]): void {
    this.beside(1, nodes);
  }
  replaceWith(...nodes: (NodeLike | string)[]): void {
    this.beside(0, nodes);
    this.remove();
  }
  /** 내 자리(`offset` 0이면 앞, 1이면 뒤)에 형제를 끼운다 */
  private beside(offset: number, nodes: (NodeLike | string)[]): void {
    const parent = this.parentNode && coreOf(this.parentNode);
    if (!parent) return;
    for (const node of nodes) if (typeof node !== 'string' && node !== this.self) coreOf(node)?.remove();
    const rest = parent.childNodes.splice(parent.childNodes.indexOf(this.self) + offset);
    parent.append(...nodes);
    parent.childNodes.push(...rest);
  }
  contains(node: NodeLike | null): boolean {
    for (let at = node; at; at = coreOf(at)?.parentNode ?? null) if (at === this.self) return true;
    return false;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    if (name === 'class') this.className = value;
    else this.attributes.set(name, String(value));
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  toggleAttribute(name: string, on = !this.attributes.has(name)): boolean {
    if (on) this.attributes.set(name, '');
    else this.attributes.delete(name);
    return on;
  }

  /** 홑 선택자(`#id`, `.class`, `tag`)와 쉼표만 안다 */
  matches(selector: string): boolean {
    return selector.split(',').some((part) => {
      const pieces = part.trim().match(/[#.]?[\w-]+/g);
      return pieces !== null && pieces.join('') === part.trim() && pieces.every((p) => (p[0] === '#' ? this.id === p.slice(1) : p[0] === '.' ? this.classes.has(p.slice(1)) : this.tagName === p.toUpperCase()));
    });
  }
  querySelectorAll(selector: string): NodeLike[] {
    return this.childNodes.flatMap((node) => {
      const core = coreOf(node)!;
      return [...(core.matches(selector) ? [node] : []), ...core.querySelectorAll(selector)];
    });
  }
  querySelector(selector: string): NodeLike | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  closest(selector: string): NodeLike | null {
    for (let at: NodeLike | null = this.self; at; at = coreOf(at)!.parentNode) if (coreOf(at)!.matches(selector)) return at;
    return null;
  }

  // 배치: 사이트의 CSS 가운데 그림 크기를 정하는 것 하나만 흉내 낸다 (`page.boxOf`)
  getBoundingClientRect() {
    const box = this.page.boxOf(this);
    return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height };
  }
  get clientWidth(): number {
    return this.page.boxOf(this).width;
  }
  get clientHeight(): number {
    return this.page.boxOf(this).height;
  }
  get offsetWidth(): number {
    return this.clientWidth;
  }
  get offsetHeight(): number {
    return this.clientHeight;
  }

  focus(): void {}
  blur(): void {}
  click(): void {
    this.dispatchEvent(new Event('click'));
  }
  setPointerCapture(): void {}
  releasePointerCapture(): void {}
  hasPointerCapture(): boolean {
    return false;
  }
  requestPointerLock(): Promise<void> {
    return Promise.resolve();
  }
  // 소리·영상: 틀지 않는다
  play(): Promise<void> {
    return Promise.resolve();
  }
  pause(): void {}
}

const coreOf = (node: NodeLike): Core | undefined => (node as { [CORE]?: Core })[CORE];

/** 아무 속성이나 받는 `style` */
function styleObject(): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  Object.defineProperties(values, {
    setProperty: { value: (name: string, value: string) => void (values[name] = value) },
    removeProperty: { value: (name: string) => void delete values[name] },
    getPropertyValue: { value: (name: string) => values[name] ?? '' },
  });
  return values;
}

/** Skia 캔버스에만 있는 `data()`를 지운다. 사이트는 `'data' in image`로 바이트 그림과 캔버스를 가린다 */
function hideData(canvas: object): void {
  for (let proto = Object.getPrototypeOf(canvas) as object | null; proto; proto = Object.getPrototypeOf(proto) as object | null) delete (proto as { data?: unknown }).data;
}

/** Skia 객체(`target`)에 요소의 속성과 메서드를 얹는다. Skia에 있는 이름은 그대로 둔다 */
function graft(target: object, core: Core): void {
  core.self = target;
  Object.defineProperty(target, CORE, { value: core });
  for (let proto = Object.getPrototypeOf(core) as object; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
    for (const key of Object.getOwnPropertyNames(proto)) if (key !== 'constructor' && !(key in target)) forward(target, core, key);
  for (const key of ['tagName', 'nodeType', 'attributes', 'style', 'dataset', 'childNodes', 'parentNode']) if (!(key in target)) forward(target, core, key);
}

function forward(target: object, core: Core, key: string): void {
  const bag = core as unknown as Record<string, unknown>;
  Object.defineProperty(target, key, {
    configurable: true,
    get: () => (typeof bag[key] === 'function' ? (bag[key] as (...a: unknown[]) => unknown).bind(core) : bag[key]),
    set: (value) => void (bag[key] = value),
  });
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** 페이지 하나: 문서, 창, 이미지와 글꼴 */
export class Page {
  readonly root: Core;
  readonly body: Core;
  readonly document: Record<string, unknown>;
  readonly viewport: Viewport;
  /** 받는 중인 것의 수 (다 받을 때까지 사진을 찍지 않는다) */
  loading = 0;

  constructor(private readonly options: PageOptions) {
    this.viewport = options.viewport;
    hideData(options.skia.createCanvas(1, 1));
    this.root = new Core('html', this);
    this.body = new Core('body', this);
    this.root.append(this.body);
    const events = new EventTarget();
    const fonts = Object.assign(new Set<unknown>(), { ready: Promise.resolve(), load: async () => [], check: () => true });
    this.document = {
      documentElement: this.root,
      body: this.body,
      head: new Core('head', this),
      baseURI: 'http://shot.local/',
      hidden: false,
      visibilityState: 'visible',
      pointerLockElement: null,
      activeElement: this.body,
      title: '',
      fonts,
      exitPointerLock: () => {},
      createElement: (tag: string) => this.createElement(tag),
      createElementNS: (_: string, tag: string) => this.createElement(tag),
      createTextNode: (text: string) => Object.assign(this.createElement('span'), { textContent: text }),
      getElementById: (id: string) => this.root.querySelector(`#${id}`),
      querySelector: (selector: string) => this.root.querySelector(selector),
      querySelectorAll: (selector: string) => this.root.querySelectorAll(selector),
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
    };
  }

  createElement(tag: string): NodeLike {
    const core = new Core(tag, this);
    if (tag === 'canvas') return this.canvas(300, 150, core);
    if (tag === 'img') return this.image();
    return core;
  }

  canvas(width: number, height: number, core = new Core('canvas', this)): NodeLike {
    const canvas = this.options.skia.createCanvas(width, height) as unknown as HTMLCanvasElement;
    const getContext = canvas.getContext.bind(canvas) as (kind: string, options?: unknown) => unknown;
    Object.defineProperty(canvas, 'getContext', { value: (kind: string, options?: unknown) => (kind === 'webgpu' ? this.options.webgpuContext(canvas) : getContext(kind, options)) });
    Object.defineProperty(canvas, 'close', { value: () => {} });
    graft(canvas, core);
    return canvas;
  }

  /** `new Image()`: 주소를 페이지 창구로 받아 Skia에 바이트로 넘긴다 */
  image(): NodeLike {
    const image = new this.options.skia.Image();
    const core = new Core('img', this);
    const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(image), 'src')!;
    let src = '';
    let ready: Promise<void> = Promise.resolve();
    Object.defineProperty(image, 'src', {
      get: () => src,
      set: (url: string) => {
        src = url;
        ready = this.fetchBytes(url).then(async (bytes) => {
          native.set!.call(image, Buffer.from(bytes));
          await Promise.resolve(Object.getPrototypeOf(image).decode?.call(image));
        });
        ready.then(
          () => core.dispatchEvent(new Event('load')),
          () => core.dispatchEvent(new Event('error')),
        );
      },
    });
    Object.defineProperty(image, 'decode', { value: () => ready });
    for (const type of ['load', 'error'] as const) {
      Object.defineProperty(image, `on${type}`, { set: (run: (e: Event) => void) => core.addEventListener(type, run) });
    }
    graft(image, core);
    return image;
  }

  /** 그림 바이트나 그림을 캔버스 한 장으로 (`createImageBitmap`) */
  async imageBitmap(source: Blob | CanvasImageSource): Promise<NodeLike> {
    let picture = source as unknown as Skia.Image;
    if (source instanceof Blob) picture = await this.options.skia.loadImage(Buffer.from(await source.arrayBuffer()));
    const canvas = this.canvas(picture.width, picture.height) as unknown as HTMLCanvasElement;
    canvas.getContext('2d')!.drawImage(picture as unknown as CanvasImageSource, 0, 0);
    return canvas;
  }

  async fetchBytes(url: string): Promise<Uint8Array> {
    this.loading++;
    try {
      return await this.options.load(url);
    } finally {
      this.loading--;
    }
  }

  /** 그림 크기를 정하는 배치: 메인 페이지는 창 안의 4:3 틀(`style.css`의 `.handheld-frame`), 나머지는 창 전체 */
  boxOf(element: Core): Box {
    const { width, height } = this.viewport;
    if (!element.classes.has('handheld-frame') && !element.classes.has('handheld-canvas')) return { left: 0, top: 0, width, height };
    const w = Math.min(width, (height * 4) / 3);
    const h = Math.min(height, (width * 3) / 4);
    return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h };
  }

  /** 전역에 창과 문서를 단다 */
  install(): void {
    const { options, viewport } = this;
    const { clock, skia } = options;
    const page = this;
    const events = new EventTarget();
    const matchMedia = (query: string) => ({
      matches: (/reduced-motion:\s*reduce/.test(query) && options.reducedMotion) || (/(pointer:\s*coarse|hover:\s*none)/.test(query) && options.touch) || (/(pointer:\s*fine|hover:\s*hover)/.test(query) && !options.touch),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    });
    const url = new URL(options.search || '', 'http://shot.local/');
    const shared: Record<string, unknown> = {
      document: this.document,
      location: { href: url.href, search: url.search, origin: url.origin, pathname: '/', hash: '', hostname: url.hostname, assign() {}, reload() {}, replace() {} },
      history: { state: null, replaceState() {}, pushState() {} },
      localStorage: storage(),
      sessionStorage: storage(),
      matchMedia,
      requestAnimationFrame: clock.requestFrame,
      cancelAnimationFrame: clock.cancelFrame,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
      Image: function () {
        return page.image();
      },
      Audio: function () {
        return new Core('audio', page);
      },
      OffscreenCanvas: function (width: number, height: number) {
        return page.canvas(width, height);
      },
      ImageData: skia.ImageData,
      Path2D: skia.Path2D,
      DOMMatrix: skia.DOMMatrix,
      createImageBitmap: (source: Blob) => page.imageBitmap(source),
      FontFace: class {
        constructor(
          readonly family: string,
          readonly source: string,
        ) {}
        async load() {
          const address = /url\(["']?([^"')]+)["']?\)/.exec(this.source)?.[1] ?? '';
          const bytes = await page.fetchBytes(address);
          if (!skia.GlobalFonts.register(Buffer.from(bytes), this.family)) throw new Error(`글꼴을 읽지 못했습니다: ${address}`);
          return this;
        }
      },
      fetch: async (input: string | URL) => {
        const bytes = await page.fetchBytes(String(input));
        return new Response(bytes as Uint8Array<ArrayBuffer>);
      },
      Element: Core,
      HTMLElement: Core,
      HTMLCanvasElement: tagClass('CANVAS'),
      HTMLImageElement: tagClass('IMG'),
      HTMLVideoElement: tagClass('VIDEO'),
      HTMLAnchorElement: tagClass('A'),
      HTMLButtonElement: tagClass('BUTTON'),
      HTMLInputElement: tagClass('INPUT'),
    };
    for (const [name, value] of Object.entries(shared)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    const own: Record<string | symbol, unknown> = {
      setTimeout: clock.setTimeout,
      setInterval: clock.setInterval,
      clearTimeout: clock.clearTimer,
      clearInterval: clock.clearTimer,
    };
    const window: object = new Proxy(globalThis, {
      get(target, key) {
        if (key === 'innerWidth') return viewport.width;
        if (key === 'innerHeight') return viewport.height;
        if (key === 'devicePixelRatio') return viewport.ratio;
        if (key === 'parent' || key === 'top' || key === 'self' || key === 'window') return window;
        if (key === 'frameElement') return null;
        return key in own ? own[key] : Reflect.get(target, key);
      },
    });
    Object.defineProperty(globalThis, 'window', { value: window, configurable: true });
  }
}

/** 태그 이름으로 가리는 `instanceof` 짝 */
function tagClass(tag: string): unknown {
  return class {
    static [Symbol.hasInstance](value: unknown): boolean {
      return typeof value === 'object' && value !== null && coreOf(value)?.tagName === tag;
    }
  };
}

function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'clear'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, String(value)),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}
