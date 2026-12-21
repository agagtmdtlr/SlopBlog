import { hashString } from './hash';

/** 컴파일 오류 하나 (`getCompilationInfo`의 줄을 줄인 것) */
export interface ShaderMessage {
  readonly type: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly line: number;
  readonly column: number;
}

/** 오류 메시지를 사람이 읽을 줄로 (`label:줄:칸 메시지`) */
export const formatShaderMessages = (label: string, messages: readonly ShaderMessage[]): string =>
  messages.map((m) => `${label}:${m.line}:${m.column} ${m.type} ${m.message}`).join('\n');

/**
 * WGSL 텍스트 → 셰이더 모듈 (docs/lib/gpu.md "캐시"). 같은 텍스트는 모듈 하나를 나눠 쓴다.
 * 조립기(단계 4)가 낸 문자열이 그대로 키다 (변환 단계가 없다, 결정 N3). 컴파일 오류는 모듈을 만든 뒤 비동기로 받아 `onError`로 알린다.
 */
export class ShaderModuleCache {
  private readonly modules = new Map<string, GPUShaderModule>();

  constructor(
    private readonly device: GPUDevice,
    private readonly onError: (text: string) => void = (text) => console.error(text),
  ) {}

  get(code: string, label = `wgsl-${hashString(code)}`): GPUShaderModule {
    let module = this.modules.get(code);
    if (module) return module;
    module = this.device.createShaderModule({ code, label });
    this.modules.set(code, module);
    // 오류는 장치 오류로도 오지만, 줄·칸을 알려면 컴파일 정보를 읽어야 한다
    void module
      .getCompilationInfo?.()
      .then((info) => {
        const errors: ShaderMessage[] = info.messages
          .filter((m) => m.type === 'error')
          .map((m) => ({ type: m.type, message: m.message, line: m.lineNum, column: m.linePos }));
        if (errors.length > 0) this.onError(formatShaderMessages(label, errors));
      })
      .catch(() => {});
    return module;
  }

  get size(): number {
    return this.modules.size;
  }

  clear(): void {
    this.modules.clear();
  }
}
