import {
  BufferUsage,
  GpuDataTexture,
  GpuImageTexture,
  SAMPLERS,
  TextureUsage,
  UniformBlock,
  type GpuBuffer,
  type GpuContext,
  type GpuTexture,
} from '../gpu';
import { TextureRef, type BufferRef, type Material, type MaterialDefine } from '../scene';
import type { DataTexture, ImageTexture } from '../texture';

/** 올릴 그림 (그림 파일·캔버스 또는 값 배열) */
type UploadTexture = ImageTexture | DataTexture;
import { materialState, stateKey, type MaterialState, type MaterialTypeEntry } from './materialType';

/** 재질 번호의 상한 (정렬 키 12비트) */
export const MAX_MATERIAL_ID = 0xfff;

/** 재질 하나의 GPU 짝: uniform 값, 버퍼, 바인드 그룹, 정렬 키에 드는 작은 번호 */
export class MaterialBinding {
  readonly block: UniformBlock;
  group: GPUBindGroup | null = null;
  paramsVersion = -1;
  layoutVersion = -1;
  /** 바인드 그룹을 만든 때의 버퍼·텍스처 판 */
  groupKey = '';
  defines: readonly (readonly [string, MaterialDefine])[] = [];
  definesKey = '';
  state!: MaterialState;
  stateKey = '';
  lastFrame = 0;

  constructor(
    readonly id: number,
    readonly entry: MaterialTypeEntry,
    readonly buffer: GpuBuffer,
  ) {
    this.block = new UniformBlock(entry.layout);
  }
}

/**
 * 재질 인스턴스(scene `Material`) → GPU 짝 (docs/lib/render.md "GPU 짝"). 값(`version`)이 바뀌면 바뀐 바이트만 올리고,
 * 텍스처·변형(`layoutVersion`)이나 버퍼가 바뀌면 바인드 그룹을 다시 만든다. 텍스처는 그림(`ImageTexture`)마다 하나 올리고,
 * 비운 자리는 흰 1×1 텍스처로 채운다. 스키마에 없는 값 이름은 오타로 보고 예외를 던진다.
 */
export class MaterialBindings {
  private readonly bindings = new Map<Material, MaterialBinding>();
  private readonly textures = new Map<UploadTexture, { gpu: GpuImageTexture | GpuDataTexture; lastFrame: number }>();
  private readonly freeIds: number[] = [];
  private nextId = 1;
  private white: GpuTexture | null = null;
  private frame = 0;
  /** 바인드 그룹 키에 넣을 그림 번호 */
  private readonly imageIds = new WeakMap<UploadTexture, number>();
  private nextImageId = 1;

  /** 기능이 만든 텍스처 (`TextureRef` → GPU 텍스처, `RenderContext.textures`) */
  private provided: ReadonlyMap<TextureRef, GpuTexture> = new Map();
  /** 기능이 채우는 저장 버퍼 (`BufferRef` → GPU 버퍼, `RenderContext.buffers`) */
  private providedBuffers: ReadonlyMap<BufferRef, GpuBuffer> = new Map();
  private emptyStorage: GpuBuffer | null = null;
  private blackCube: GpuTexture | null = null;

  constructor(private readonly gpu: GpuContext) {}

  /** `TextureRef`·`BufferRef`를 풀 곳 (render 층이 한 번 잇는다) */
  useProvided(textures: ReadonlyMap<TextureRef, GpuTexture>, buffers: ReadonlyMap<BufferRef, GpuBuffer>): void {
    this.provided = textures;
    this.providedBuffers = buffers;
  }

  beginFrame(frame: number): void {
    this.frame = frame;
  }

  /** 재질의 짝을 이번 프레임 값으로 맞춘다. 바인드 그룹은 타입의 그룹 2 레이아웃(공용 캐시)으로 만들어 파이프라인과 맞는다 */
  get(material: Material, entry: MaterialTypeEntry): MaterialBinding {
    let binding = this.bindings.get(material);
    if (binding && binding.entry !== entry) {
      this.release(material, binding);
      binding = undefined;
    }
    if (!binding) {
      const id = this.freeIds.pop() ?? this.nextId++;
      if (id > MAX_MATERIAL_ID) throw new Error(`재질이 ${MAX_MATERIAL_ID}개를 넘었습니다`);
      binding = new MaterialBinding(id, entry, this.gpu.buffer(BufferUsage.UNIFORM, entry.layout.size, `material ${material.label}`));
      this.bindings.set(material, binding);
    }
    binding.lastFrame = this.frame;
    const paramsChanged = binding.paramsVersion !== material.version;
    const layoutChanged = binding.layoutVersion !== material.layoutVersion;
    if (paramsChanged) {
      this.writeParams(material, binding);
      binding.paramsVersion = material.version;
    }
    if (layoutChanged) {
      binding.defines = material.defines();
      binding.definesKey = binding.defines.map(([n, v]) => `${n}=${v}`).join(',');
      binding.layoutVersion = material.layoutVersion;
    }
    // 상태는 값·변형에 따라 바뀔 수 있다 (반투명 켜기 따위). 바뀐 때만 다시 계산한다
    if (paramsChanged || layoutChanged) {
      binding.state = materialState(entry.type, material);
      binding.stateKey = stateKey(binding.state);
    }
    binding.block.flush(binding.buffer);
    this.updateGroup(material, binding);
    return binding;
  }

  /** 오래 쓰지 않은 짝을 놓는다 (`frames` 프레임) */
  sweep(frames: number): void {
    for (const [material, binding] of this.bindings) if (this.frame - binding.lastFrame > frames) this.release(material, binding);
    for (const [image, texture] of this.textures) {
      if (this.frame - texture.lastFrame <= frames) continue;
      texture.gpu.destroy();
      this.textures.delete(image);
    }
  }

  get size(): { readonly materials: number; readonly textures: number } {
    return { materials: this.bindings.size, textures: this.textures.size };
  }

  dispose(): void {
    for (const binding of this.bindings.values()) binding.buffer.destroy();
    for (const texture of this.textures.values()) texture.gpu.destroy();
    this.white?.destroy();
    this.emptyStorage?.destroy();
    this.emptyStorage = null;
    this.bindings.clear();
    this.textures.clear();
    this.white = null;
  }

  private writeParams(material: Material, binding: MaterialBinding): void {
    const layout = binding.entry.layout;
    for (const name of material.names()) {
      if (!layout.has(name)) throw new Error(`재질 ${material.label}: 타입 ${material.type}에 없는 값입니다: ${name}`);
    }
    for (const field of binding.entry.type.params) {
      const value = material.get(field.name) ?? field.default;
      if (value !== undefined) binding.block.set(field.name, value);
    }
  }

  private updateGroup(material: Material, binding: MaterialBinding): void {
    const slots = binding.entry.type.textures ?? [];
    const views: GPUTextureView[] = [];
    let key = `${binding.buffer.version}`;
    for (const slot of slots) {
      const image = material.texture(slot.name);
      if (image instanceof TextureRef) {
        if (image.dimension !== (slot.dimension ?? '2d')) throw new Error(`재질 ${material.label}: 자리 ${slot.name}은 ${slot.dimension ?? '2d'}인데 ${image.dimension} 이름표를 꽂았습니다`);
        const texture = this.provided.get(image);
        const cube = image.dimension === 'cube';
        views.push(texture ? (cube ? texture.cubeView() : texture.view) : cube ? this.blackCubeTexture().cubeView() : this.whiteTexture().view);
        key += texture ? `|r${texture.id}#${texture.version}` : '|r-';
      } else if (image) {
        const texture = this.texture(image);
        views.push(texture.texture.view);
        key += `|${this.idOf(image)}#${texture.version}`;
      } else if (slot.dimension === 'cube') {
        views.push(this.blackCubeTexture().cubeView());
        key += '|c-';
      } else {
        views.push(this.whiteTexture().view);
        key += '|-';
      }
    }
    const buffers = (binding.entry.type.buffers ?? []).map((name) => {
      const ref = material.buffer(name);
      const buffer = (ref && this.providedBuffers.get(ref)) ?? this.emptyStorageBuffer();
      key += `|b${buffer.id}#${buffer.version}`;
      return buffer;
    });
    if (binding.group && binding.groupKey === key) return;
    const layout = this.gpu.bindGroupLayouts.get(binding.entry.groupLayout);
    const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: { buffer: binding.buffer.gpu } }];
    slots.forEach((slot, i) => {
      entries.push({ binding: 1 + i * 2, resource: views[i] });
      entries.push({ binding: 2 + i * 2, resource: this.gpu.samplers.get(slot.sampler ?? SAMPLERS.linearRepeat) });
    });
    buffers.forEach((buffer, i) => entries.push({ binding: 1 + slots.length * 2 + i, resource: { buffer: buffer.gpu } }));
    binding.group = this.gpu.device.createBindGroup({ layout, entries, label: `material ${material.label}` });
    binding.groupKey = key;
  }

  private idOf(image: UploadTexture): number {
    let id = this.imageIds.get(image);
    if (id === undefined) this.imageIds.set(image, (id = this.nextImageId++));
    return id;
  }

  private texture(image: UploadTexture): GpuImageTexture | GpuDataTexture {
    let entry = this.textures.get(image);
    if (!entry) {
      entry = { gpu: 'data' in image ? new GpuDataTexture(this.gpu, image) : new GpuImageTexture(this.gpu, image), lastFrame: this.frame };
      this.textures.set(image, entry);
    }
    entry.gpu.update();
    entry.lastFrame = this.frame;
    return entry.gpu;
  }

  /** 큐브 자리의 기본값: 검정 1×1 면 여섯 (환경 맵이 아직 없을 때 반사가 없다) */
  private blackCubeTexture(): GpuTexture {
    if (!this.blackCube) {
      this.blackCube = this.gpu.texture({ width: 1, height: 1, layers: 6, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'black cube' });
      for (let face = 0; face < 6; face++) this.blackCube.write(new Uint8Array([0, 0, 0, 255]), 4, face);
    }
    return this.blackCube;
  }

  /** 저장 버퍼 자리의 기본값: 0으로 찬 `vec4f` 한 칸 */
  private emptyStorageBuffer(): GpuBuffer {
    return (this.emptyStorage ??= this.gpu.buffer(BufferUsage.STORAGE, 16, 'empty storage'));
  }

  private whiteTexture(): GpuTexture {
    if (!this.white) {
      this.white = this.gpu.texture({ width: 1, height: 1, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST, label: 'white' });
      this.white.write(new Uint8Array([255, 255, 255, 255]), 4);
    }
    return this.white;
  }

  private release(material: Material, binding: MaterialBinding): void {
    binding.buffer.destroy();
    this.freeIds.push(binding.id);
    this.bindings.delete(material);
  }
}
