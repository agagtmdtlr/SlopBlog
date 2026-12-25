/**
 * 콘텐츠 하나를 사이트의 실행 틀(`src/runtime/app.ts`) 그대로 열어 그림 한 장을 찍는다 (docs/dev/shot.md).
 * 브라우저 자리는 `dom.ts`(문서·2D 캔버스)와 `webgpu.ts`(Dawn)가, 시각은 `clock.ts`가 맡는다. `../shot.mjs`가 Vite로 이 파일을 불러 부른다.
 */
import type * as Skia from '@napi-rs/canvas';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { loadDawn, readTexture } from '../headless';
import { moveCamera } from './camera';
import { VirtualClock, seededRandom } from './clock';
import { Page } from './dom';
import { ShotCanvasContext, installImageUpload } from './webgpu';
import type { Bounds } from '../../../src/lib/editable';
import type { CameraView, FrameView } from '../../../src/runtime/frame';

type Triple = [number, number, number];

export interface ShotOptions {
  readonly content: string;
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
  readonly touch: boolean;
  /** 페이지를 연 뒤 이만큼(초) 지난 모습 */
  readonly time: number;
  /** 페이지를 연 달력 시각 (ISO) */
  readonly date: string;
  readonly still: boolean;
  /** 시작 화면을 지나 놀이 중인 모습 */
  readonly play: boolean;
  readonly camera?: Triple;
  readonly look?: Triple;
  readonly fov?: number;
  /** 이 오브젝트(편집 이름)가 화면에 차게 카메라를 옮긴다 */
  readonly focus?: string;
  /** 메인 방 모니터에 띄울 콘텐츠 (없으면 사이트처럼 가장 최근 것) */
  readonly monitor?: string;
  /** 튜닝 값 갈아 끼우기 (`titleCard.opacity` → 0) */
  readonly tuning: Readonly<Record<string, unknown>>;
  /** 주소에 더할 쿼리 (`batch=off`) */
  readonly query: string;
  readonly load: (url: string) => Promise<Uint8Array>;
}

export interface ShotResult {
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
  readonly camera: CameraView;
  readonly objects: readonly string[];
  readonly draws: number;
  readonly frames: number;
  /** 콘솔 오류와 경고 */
  readonly problems: readonly string[];
}

/** 한 프레임에 미는 시각(ms, 실행 틀의 한 프레임 상한보다 짧다), 불러오기가 끝날 때까지 시계를 세워 두는 때(ms) */
const STEP_MS = 1000 / 15;
const HOLD_MS = 3000;
/** 불러오는 동안은 작게 그려 시간을 아끼고, 끝의 몇 프레임만 제 크기로 그린다 */
const DRAFT_WIDTH = 96;
const FULL_FRAMES = 3;
/** 이만큼(실제 ms) 지나도 준비가 안 되면 그만둔다 */
const GIVE_UP_MS = 240_000;

/** 실제 시간으로 한 차례 쉰다 (약속·그림 풀기·파이프라인 만들기가 나아가게) */
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

/** 오류의 글과 그 오류가 난 사이트 코드 자리 하나 */
function describe(value: unknown): string {
  if (!(value instanceof Error)) return String(value);
  const at = value.stack?.split('\n').find((line) => line.includes('/src/'));
  return `${value.message}${at ? ` (${at.trim().replace(/^at /, '').replace(/\/\S*?\/src\//, 'src/')})` : ''}`;
}

export async function shoot(skia: typeof Skia, options: ShotOptions): Promise<ShotResult> {
  const realNow = performance.now.bind(performance);
  const problems = new Set<string>();
  const report = (...args: unknown[]) => void problems.add(args.map(describe).join(' '));
  console.error = report;
  console.warn = report;
  console.info = () => {};
  process.on('unhandledRejection', (error) => report(error));

  const gpu = await loadDawn();
  if (!gpu) throw new Error('WebGPU(Dawn)를 열지 못했습니다. npm run shot:setup을 돌립니다');
  const clock = new VirtualClock(new Date(options.date).getTime());
  clock.install();
  Math.random = seededRandom(1);
  const contexts = new Map<HTMLCanvasElement, ShotCanvasContext>();
  const viewport = { width: options.width, height: options.height, ratio: options.ratio };
  const page = new Page({
    skia,
    clock,
    viewport,
    search: `?${[options.content === 'home' ? '' : `content=${options.content}`, options.query].filter(Boolean).join('&')}`,
    touch: options.touch,
    reducedMotion: options.still,
    load: options.load,
    webgpuContext: (canvas) => {
      if (!contexts.has(canvas)) contexts.set(canvas, new ShotCanvasContext(canvas));
      return contexts.get(canvas)!;
    },
  });
  page.install();
  // 기록장(`lib/save`)이 쓸 저장소. 메인 방에는 두지 않는다: 그림 캐시를 저장하느라 느려지기만 한다
  if (options.content !== 'home') Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });

  // index.html의 뼈대
  const add = (tag: string, id: string) => {
    const element = page.createElement(tag) as HTMLElement;
    element.id = id;
    page.body.append(element);
    return element;
  };
  add('main', 'home');
  const game = add('canvas', 'game') as HTMLCanvasElement;
  add('div', 'screen');
  for (const [tag, id] of [['h1', 'screen-title'], ['p', 'screen-message'], ['dl', 'screen-controls'], ['button', 'screen-action'], ['a', 'screen-home']]) add(tag, id);

  // 장치를 얻는 순간 그림 올리기를 채운다
  const adapterOf = gpu.requestAdapter.bind(gpu);
  gpu.requestAdapter = async (request) => {
    const adapter = await adapterOf(request);
    if (adapter) {
      const deviceOf = adapter.requestDevice.bind(adapter);
      adapter.requestDevice = async (descriptor) => {
        const device = await deviceOf(descriptor);
        installImageUpload(device, skia);
        return device;
      };
    }
    return adapter;
  };

  const [{ loadContent, CONTENT_IDS }, { App }, { findEditScene }, { findTuning }] = await Promise.all([
    import('../../../src/content'),
    import('../../../src/runtime/app'),
    import('../../../src/lib/editable'),
    import('../../../src/lib/tuning'),
  ]);
  if (!CONTENT_IDS.includes(options.content)) throw new Error(`콘텐츠 ${options.content}가 없습니다. 있는 것: ${CONTENT_IDS.join(', ')}`);
  const definition = await loadContent(options.content);
  for (const [name, value] of Object.entries(options.tuning)) {
    const tuning = findTuning(options.content);
    if (!tuning) throw new Error(`${options.content}에는 튜닝이 없습니다`);
    const [pageId, key] = name.split('.');
    tuning.set(pageId, key, value);
  }
  if (options.monitor) await pickOnMonitor(options.monitor);
  const canvas = options.content === 'home' ? (page.createElement('canvas') as HTMLCanvasElement) : game;
  const app = await App.create(canvas, definition);
  if (!app) throw new Error(`실행 틀을 열지 못했습니다\n${[...problems].join('\n')}`);
  const inside = app as unknown as { running: boolean; content: { camera?: unknown; render(alpha: number): FrameView }; session: { play(): boolean }; gpu: { renderContext: { render(view: FrameView): { pending: number; draws: number } } } };

  // 카메라 갈아 끼우기와 그리기 세기. 콘텐츠의 카메라도 함께 옮겨, 다음 프레임부터는 콘텐츠가 그 자리에서 셈한다
  let camera: CameraView | null = null;
  let override: ((base: CameraView) => CameraView) | null = null;
  const contentRender = inside.content.render.bind(inside.content);
  inside.content.render = (alpha) => {
    const view = contentRender(alpha);
    const next = { ...view, camera: override ? override(view.camera) : view.camera };
    camera = next.camera;
    if (override) moveCamera(inside.content.camera, camera);
    return next;
  };
  const renderer = inside.gpu.renderContext;
  const rendererRender = renderer.render.bind(renderer);
  let stats = { pending: 1, draws: 0 };
  renderer.render = (view) => (stats = rendererRender(view));

  app.start();
  if (options.play) inside.session.play();
  let frames = 0;
  const frame = async (ms: number) => {
    clock.step(ms);
    frames++;
    await breathe();
    if (!inside.running) throw new Error(`콘텐츠가 그리기를 멈췄습니다 (사이트라면 안내 화면이 뜹니다)\n${[...problems].join('\n')}`);
  };
  const idle = () => app.renderContext!.gpu.idle();

  // 1. 다 불러올 때까지: 작은 그림으로 돌린다
  const full = { width: options.width, height: options.height };
  const draft = Math.min(1, DRAFT_WIDTH / options.width);
  Object.assign(viewport, { width: Math.round(full.width * draft), height: Math.round(full.height * draft) });
  const started = realNow();
  let quiet = 0;
  let empty = 0;
  while (quiet < 5) {
    await frame(clock.now < HOLD_MS ? STEP_MS : 0);
    await idle();
    quiet = page.loading === 0 && stats.pending === 0 && stats.draws > 0 && clock.now >= HOLD_MS ? quiet + 1 : 0;
    empty = page.loading === 0 && stats.draws === 0 && clock.now >= HOLD_MS ? empty + 1 : 0;
    if (empty > 60) throw new Error(`아무것도 그리지 않습니다\n${[...problems].join('\n')}`);
    if (realNow() - started > GIVE_UP_MS) throw new Error(`준비가 끝나지 않습니다 (받는 중 ${page.loading}, 만드는 중인 파이프라인 ${stats.pending})\n${[...problems].join('\n')}`);
  }

  // 2. 고른 때까지 흘린다
  const objects = findEditScene(options.content)?.objects() ?? [];
  if (options.focus || options.camera || options.look || options.fov) {
    const target = options.focus ? objects.find((o) => o.id === options.focus) : undefined;
    if (options.focus && !target) throw new Error(`오브젝트 ${options.focus}가 없습니다. 있는 것: ${objects.map((o) => o.id).join(', ')}`);
    override = (base) => aim(base, options, target?.bounds() ?? null, full.width / full.height);
  }
  const end = Math.max(options.time * 1000, clock.now + (FULL_FRAMES + 1) * STEP_MS);
  while (clock.now < end - (FULL_FRAMES + 0.5) * STEP_MS) await frame(STEP_MS);

  // 3. 제 크기로 찍는다. 새 크기에서 파이프라인이 더 생기면 기다린다
  Object.assign(viewport, full);
  for (let i = 0; i < FULL_FRAMES; i++) {
    await frame(STEP_MS);
    await idle();
  }
  for (let i = 0; i < 50 && stats.pending > 0; i++) {
    await frame(0);
    await idle();
  }

  const device = app.renderContext!.gpu.device;
  const context = contexts.get(canvas)!;
  const pixels = await readTexture(device, context.getCurrentTexture());
  const scene = skia.createCanvas(canvas.width, canvas.height);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  scene.getContext('2d').putImageData(new skia.ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length), canvas.width, canvas.height), 0, 0);

  // 창 전체: 메인 페이지는 4:3 틀 밖이 어둡다 (`style.css`의 `.handheld-stage`)
  const ratio = Math.min(options.ratio, 2);
  const sheet = skia.createCanvas(Math.round(full.width * ratio), Math.round(full.height * ratio));
  const g = sheet.getContext('2d');
  g.fillStyle = '#0c0a0e';
  g.fillRect(0, 0, sheet.width, sheet.height);
  const box = canvas.getBoundingClientRect();
  g.drawImage(scene, Math.round(box.left * ratio), Math.round(box.top * ratio));
  return { png: await sheet.encode('png'), width: sheet.width, height: sheet.height, camera: camera!, objects: objects.map((o) => o.id), draws: stats.draws, frames, problems: [...problems] };
}

/** 메인 페이지가 마지막에 보던 콘텐츠를 기억하는 자리(`handheldPage.ts`)에 그 콘텐츠를 적어 둔다 */
async function pickOnMonitor(id: string): Promise<void> {
  const [{ loadContents, newestFirst }, { storageKey }, { default: data }] = await Promise.all([import('../../../src/lib/linkMap'), import('../../../src/lib/storage/namespace'), import('../../../src/content/home/contents.json')]);
  const ids = newestFirst(loadContents(data)).map(({ open }) => (open.kind === 'content' ? open.contentId : ''));
  if (!ids.includes(id)) throw new Error(`모니터에 띄울 콘텐츠 ${id}가 없습니다. 있는 것: ${ids.filter(Boolean).join(', ')}`);
  sessionStorage.setItem(storageKey('gameblog.handheldIndex'), String(ids.indexOf(id)));
}

/** 상자를 감싸는 월드 공. `matrix`(열 우선 4x4)는 상자가 놓인 좌표계다 */
function sphereOf({ min, max, matrix: m }: Bounds): { center: Triple; radius: number } {
  const [x, y, z] = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  const half = [0, 1, 2].map((i) => (max[i] - min[i]) / 2);
  if (!m) return { center: [x, y, z], radius: Math.hypot(...half) };
  const scale = (i: number) => Math.hypot(m[i * 4], m[i * 4 + 1], m[i * 4 + 2]);
  const world = (row: number) => m[row] * x + m[row + 4] * y + m[row + 8] * z + m[row + 12];
  return { center: [world(0), world(1), world(2)], radius: Math.hypot(half[0] * scale(0), half[1] * scale(1), half[2] * scale(2)) };
}

/** 고른 자리·보는 곳·시야각으로 바꾼 카메라. `bounds`가 있으면 지금 보는 방향 그대로 다가가 화면에 채운다 */
export function aim(base: CameraView, options: Pick<ShotOptions, 'camera' | 'look' | 'fov'>, bounds: Bounds | null, aspect: number): CameraView {
  const fovY = options.fov ? (options.fov * Math.PI) / 180 : base.fovY;
  let position = options.camera ?? (base.position as Triple);
  let target = options.look ?? (base.target as Triple);
  if (bounds) {
    const { center, radius } = sphereOf(bounds);
    const away: Triple = [position[0] - center[0], position[1] - center[1], position[2] - center[2]];
    const length = Math.hypot(...away) || 1;
    const half = Math.min(fovY / 2, Math.atan(Math.tan(fovY / 2) * aspect));
    const distance = options.camera ? length : (radius * 1.15) / Math.sin(half);
    position = [center[0] + (away[0] / length) * distance, center[1] + (away[1] / length) * distance, center[2] + (away[2] / length) * distance];
    target = center;
  }
  return { ...base, position, target, fovY };
}
