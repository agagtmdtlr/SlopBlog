import { ShaderStage } from './flags';

/**
 * 바인드 그룹 넷의 자리 (docs/plans/webgpuPort.md "데이터 구조"). 바뀌는 빈도대로 묶는다:
 * 프레임(카메라·시간·빛·환경), 패스(그림자 맵 따위), 재질(파라미터·텍스처), 객체(월드 행렬 저장 버퍼).
 * 셰이더는 이 번호로 `@group(n)`을 적는다. 쓰지 않는 자리도 비운 그룹을 꽂아 번호를 지킨다.
 */
export const BIND_GROUP = { frame: 0, pass: 1, material: 2, object: 3 } as const;

/** 바인드 그룹 항목 하나의 종류 */
export type BindingKind =
  | 'uniform'
  | 'storage'
  | 'read-only-storage'
  | 'texture'
  | 'texture-depth'
  | 'texture-depth-array'
  | 'texture-cube'
  | 'texture-unfilterable'
  | 'texture-multisampled'
  | 'texture-depth-multisampled'
  | 'sampler'
  | 'sampler-comparison';

export interface BindingDesc {
  readonly kind: BindingKind;
  /** 볼 단계. 기본 정점+조각 */
  readonly visibility?: GPUShaderStageFlags;
  /** uniform·저장 버퍼를 동적 오프셋으로 묶는다 */
  readonly dynamic?: boolean;
}

/** 바인드 그룹 레이아웃 = 항목 목록 (배열 순서가 `@binding` 번호) */
export type BindGroupLayoutDesc = readonly BindingDesc[];

/** 아무것도 없는 그룹 (쓰지 않는 자리) */
export const EMPTY_GROUP: BindGroupLayoutDesc = [];

const VISIBLE_DEFAULT = ShaderStage.VERTEX | ShaderStage.FRAGMENT;

/** 레이아웃을 키 문자열로 */
export const bindGroupLayoutKey = (desc: BindGroupLayoutDesc): string =>
  desc.map((b) => `${b.kind}${b.dynamic ? '+d' : ''}@${b.visibility ?? VISIBLE_DEFAULT}`).join(',');

/** 항목 하나를 WebGPU 서술자로 */
export function bindGroupLayoutEntry(binding: number, desc: BindingDesc): GPUBindGroupLayoutEntry {
  const entry: GPUBindGroupLayoutEntry = { binding, visibility: desc.visibility ?? VISIBLE_DEFAULT };
  switch (desc.kind) {
    case 'uniform':
    case 'storage':
    case 'read-only-storage':
      entry.buffer = { type: desc.kind, hasDynamicOffset: desc.dynamic ?? false };
      break;
    case 'texture':
      entry.texture = { sampleType: 'float' };
      break;
    case 'texture-depth':
      entry.texture = { sampleType: 'depth' };
      break;
    case 'texture-depth-array':
      entry.texture = { sampleType: 'depth', viewDimension: '2d-array' };
      break;
    case 'texture-cube':
      entry.texture = { sampleType: 'float', viewDimension: 'cube' };
      break;
    case 'texture-unfilterable':
      entry.texture = { sampleType: 'unfilterable-float' };
      break;
    case 'texture-multisampled':
      entry.texture = { sampleType: 'unfilterable-float', multisampled: true };
      break;
    case 'texture-depth-multisampled':
      entry.texture = { sampleType: 'depth', multisampled: true };
      break;
    case 'sampler':
      entry.sampler = { type: 'filtering' };
      break;
    case 'sampler-comparison':
      entry.sampler = { type: 'comparison' };
      break;
  }
  return entry;
}

/**
 * 바인드 그룹 레이아웃을 키로 나눠 쓴다. 파이프라인이 `layout: 'auto'`를 쓰면 그 파이프라인 전용 레이아웃이 되어
 * 프레임 그룹 같은 공용 그룹을 다른 파이프라인에 꽂을 수 없다. 그래서 레이아웃은 늘 여기서 만든다.
 */
export class BindGroupLayoutCache {
  private readonly layouts = new Map<string, GPUBindGroupLayout>();
  private readonly empty = new Map<GPUBindGroupLayout, GPUBindGroup>();

  constructor(private readonly device: GPUDevice) {}

  get(desc: BindGroupLayoutDesc): GPUBindGroupLayout {
    const key = bindGroupLayoutKey(desc);
    let layout = this.layouts.get(key);
    if (!layout) {
      layout = this.device.createBindGroupLayout({ entries: desc.map((b, i) => bindGroupLayoutEntry(i, b)), label: `bgl ${key || 'empty'}` });
      this.layouts.set(key, layout);
    }
    return layout;
  }

  /** 비운 그룹 (쓰지 않는 자리에 꽂는다) */
  emptyGroup(): GPUBindGroup {
    const layout = this.get(EMPTY_GROUP);
    let group = this.empty.get(layout);
    if (!group) {
      group = this.device.createBindGroup({ layout, entries: [], label: 'empty group' });
      this.empty.set(layout, group);
    }
    return group;
  }

  get size(): number {
    return this.layouts.size;
  }

  clear(): void {
    this.layouts.clear();
    this.empty.clear();
  }
}
