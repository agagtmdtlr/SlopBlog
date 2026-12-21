/** 셰이더 조각 하나: 이름과 WGSL 글. 글 안에서 `#import 이름, 이름` 줄로 다른 조각을 부른다 */
export interface ShaderChunk {
  /** 등록 이름 (`hash`, `pbr` 따위). 콘텐츠만의 조각은 `<콘텐츠>.<이름>` */
  readonly name: string;
  readonly source: string;
}

const NAME = /^[a-z][a-zA-Z0-9-]*(\.[a-z][a-zA-Z0-9-]*)?$/;
/** 한 줄 전체가 `#import a, b` */
const IMPORT_LINE = /^[ \t]*#import[ \t]+([^\n]*?)[ \t]*$/gm;

/**
 * 셰이더 조각 모음 (docs/lib/render.md "셰이더 조립", 결정 N3: `*.wgsl` 글 + 작은 조립기). 공용 조각(`lib/shading/wgsl/`)과 콘텐츠 조각을 이름으로 등록하고,
 * 재질 템플릿과 조각의 `#import 이름` 줄을 그 조각 글로 바꾼다. 조각은 한 셰이더에 한 번만 들어가고(먼저 부른 자리), 조각이 부르는 조각이 먼저 온다.
 * 변환 단계가 없으니 펼친 글이 그대로 셰이더·파이프라인 캐시 키다.
 */
export class ShaderLibrary {
  private readonly chunks = new Map<string, { chunk: ShaderChunk; builtIn: boolean }>();

  /** 조각을 등록한다. 같은 이름에 같은 글이면 그대로, 다른 글이면 예외 (콘텐츠가 열릴 때마다 등록해도 된다) */
  register(chunk: ShaderChunk, builtIn = false): void {
    if (!NAME.test(chunk.name)) throw new Error(`셰이더 조각 이름은 소문자로 시작하고 '<콘텐츠>.<이름>' 꼴입니다: ${chunk.name}`);
    const existing = this.chunks.get(chunk.name);
    if (existing) {
      if (existing.chunk.source === chunk.source) return;
      throw new Error(`셰이더 조각 ${chunk.name}이 이미 다른 글로 등록돼 있습니다`);
    }
    this.chunks.set(chunk.name, { chunk, builtIn });
  }

  has(name: string): boolean {
    return this.chunks.has(name);
  }

  get names(): string[] {
    return [...this.chunks.keys()];
  }

  /** 콘텐츠를 바꿀 때: 콘텐츠가 등록한 조각을 지운다 */
  resetContent(): void {
    for (const [name, entry] of this.chunks) if (!entry.builtIn) this.chunks.delete(name);
  }

  /**
   * `#import` 줄을 펼친다. `included`에 이미 넣은 조각 이름을 모은다 (머리와 템플릿이 한 묶음을 나눠 쓰게 넘길 수 있다).
   * 없는 조각은 등록된 이름을 적어, 서로 부르는 고리는 그 길을 적어 예외를 던진다.
   */
  expand(source: string, included: Set<string> = new Set(), path: readonly string[] = []): string {
    return source.replace(IMPORT_LINE, (_line, list: string) => {
      const parts: string[] = [];
      for (const name of list.split(',').map((n) => n.trim()).filter(Boolean)) {
        if (path.includes(name)) throw new Error(`셰이더 조각이 서로 부릅니다: ${[...path, name].join(' → ')}`);
        if (included.has(name)) continue;
        const entry = this.chunks.get(name);
        if (!entry) throw new Error(`셰이더 조각 ${name}이 등록되지 않았습니다 (등록: ${this.names.join(', ') || '없음'})`);
        // 부르는 조각을 먼저 펼친 뒤 이 조각을 넣었다고 적는다: 고리는 `path`가, 겹침은 `included`가 막는다
        const body = this.expand(entry.chunk.source, included, [...path, name]);
        included.add(name);
        parts.push(`// --- 조각 ${name} ---\n${body.trim()}`);
      }
      return parts.join('\n\n');
    });
  }
}
