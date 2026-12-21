import {
  applyOf,
  assertParam,
  coerce,
  defaultValue,
  sameValue,
  type Param,
  type ShaderPage,
  type ShaderPages,
  type TuningValues,
  type Value,
} from './schema';
import { lookProblems, type LookEntry } from './look';
import { sectionProblems, type PageSection } from './sections';

/** 값 하나가 바뀐 일 */
export interface TuningChange {
  page: string;
  key: string;
  value: Value;
  param: Param;
}

export type TuningListener = (change: TuningChange) => void;

/** 페이지에 값 칸이 더해지거나 빠진 일 (`addParam`·`removeParam`) */
export interface TuningParamsChange {
  page: string;
  key: string;
  /** 더했으면 `true`, 뺐으면 `false` */
  added: boolean;
  /** 더한 칸의 지금 값 (뺐으면 뺀 때의 값) */
  value: Value;
}

/** 저장 파일(`tuning.json`)의 모양: 페이지 id → 키 → 값 */
export type TuningFile = Record<string, Record<string, Value>>;

type PageId<P> = keyof P & string;
type KeyOf<P extends ShaderPages, K extends keyof P> = keyof P[K]['params'] & string;

const copy = (value: Value): Value => (Array.isArray(value) ? ([...value] as Value) : value);

/**
 * 콘텐츠 하나의 튜닝 값. 셰이더 페이지마다 살아 있는 값 객체(`values`)를 가진다.
 * 배열 값은 늘 같은 배열 객체를 고쳐 쓰므로, uniform이 그 배열을 쥐고 있으면 따로 옮기지 않아도 된다.
 */
export class Tuning<P extends ShaderPages = ShaderPages> {
  /** 저장 파일을 읽으며 생긴 문제 (모르는 페이지·키, 빠진 키, 틀린 종류, 범위 밖). 콘텐츠 테스트는 비어 있기를 기대한다. */
  readonly problems: string[] = [];
  readonly values: TuningValues<P>;

  private readonly saved: TuningFile = {};
  private readonly listeners = new Set<{ listener: TuningListener; page?: string; key?: string }>();
  private readonly uniforms = new Map<string, { value: Value }>();
  private readonly inactive = new Set<string>();
  private readonly paramsListeners = new Set<(change: TuningParamsChange) => void>();

  constructor(
    /** 콘텐츠 id (`?content=` 값, 메인 페이지는 `home`). 편집기가 주소로 찾는다. */
    readonly content: string,
    /** 저장 파일의 저장소 기준 경로 (예: `src/content/meadow/tuning.json`) */
    readonly file: string,
    readonly pages: P,
    savedFile: unknown,
    /** 핵심 룩 목록 (docs/tools/lookPanel.md). 배포 사이트 룩 패널이 보인다 */
    readonly look: readonly LookEntry[] = [],
    /** 페이지 묶음 (편집기 페이지 목록에서 접는 단위, `sections.ts`) */
    readonly sections: readonly PageSection[] = [],
  ) {
    const values: Record<string, Record<string, Value>> = {};
    for (const [pageId, page] of Object.entries(pages)) {
      values[pageId] = {};
      this.saved[pageId] = {};
      for (const [key, param] of Object.entries(page.params)) {
        assertParam(`${content}.${pageId}.${key}`, param);
        values[pageId][key] = defaultValue(param);
      }
    }
    this.values = values as TuningValues<P>;
    const lookIssues = lookProblems(pages, look);
    if (lookIssues.length > 0) throw new Error(`튜닝 ${content} 룩 목록: ${lookIssues.join(', ')}`);
    const sectionIssues = sectionProblems(Object.keys(pages), sections);
    if (sectionIssues.length > 0) throw new Error(`튜닝 ${content} 페이지 묶음: ${sectionIssues.join(', ')}`);
    this.read(savedFile);
    for (const [pageId, page] of Object.entries(pages)) {
      for (const key of Object.keys(page.params)) this.saved[pageId][key] = copy(values[pageId][key]);
    }
  }

  private read(savedFile: unknown): void {
    const file = savedFile && typeof savedFile === 'object' && !Array.isArray(savedFile) ? (savedFile as Record<string, unknown>) : null;
    if (!file) {
      this.problems.push('저장 파일이 객체가 아니다');
      return;
    }
    for (const pageId of Object.keys(file)) {
      if (!(pageId in this.pages)) this.problems.push(`모르는 페이지 ${pageId}`);
      else if (this.pages[pageId].store) this.problems.push(`${pageId}: 값은 ${this.pages[pageId].store!.file}에 둔다`);
    }
    for (const [pageId, page] of Object.entries(this.pages)) {
      const raw = page.store ? page.store.saved : file[pageId];
      if (raw === undefined) {
        this.problems.push(`${pageId}: 저장된 값이 없어 기본값을 쓴다`);
        continue;
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        this.problems.push(`${pageId}: 객체가 아니다`);
        continue;
      }
      const entries = raw as Record<string, unknown>;
      for (const key of Object.keys(entries)) {
        if (!(key in page.params)) this.problems.push(`${pageId}.${key}: 모르는 키`);
      }
      for (const [key, param] of Object.entries(page.params)) {
        if (!(key in entries)) {
          this.problems.push(`${pageId}.${key}: 저장된 값이 없어 기본값을 쓴다`);
          continue;
        }
        const { value, problem } = coerce(param, entries[key]);
        if (problem) this.problems.push(`${pageId}.${key}: ${problem}`);
        if (value !== undefined) this.assign(pageId, key, value);
      }
    }
  }

  /** 이 값이 룩 목록에 들었는지 */
  isLook(pageId: string, key: string): boolean {
    return this.look.some((entry) => entry.ref === `${pageId}.${key}`);
  }

  /** 페이지 id 목록 (넘기는 순서) */
  pageIds(): PageId<P>[] {
    return Object.keys(this.pages) as PageId<P>[];
  }

  page(pageId: string): ShaderPage {
    const page = this.pages[pageId];
    if (!page) throw new Error(`튜닝 ${this.content}: 모르는 페이지 ${pageId}`);
    return page;
  }

  param(pageId: string, key: string): Param {
    const param = this.page(pageId).params[key];
    if (!param) throw new Error(`튜닝 ${this.content}: 모르는 키 ${pageId}.${key}`);
    return param;
  }

  get<K extends PageId<P>, Q extends KeyOf<P, K>>(pageId: K, key: Q): TuningValues<P>[K][Q] {
    this.param(pageId, key);
    return (this.values as Record<string, Record<string, Value>>)[pageId][key] as TuningValues<P>[K][Q];
  }

  /**
   * 값을 바꾸고 알린다. 범위 밖이면 잘라 넣고, 종류가 틀리면 예외. 실제로 넣은 값을 돌려준다.
   * 같은 값이면 알리지 않는다.
   */
  set(pageId: string, key: string, raw: unknown): Value {
    const param = this.param(pageId, key);
    const { value } = coerce(param, raw);
    if (value === undefined) throw new Error(`튜닝 ${this.content}: ${pageId}.${key}에 맞지 않는 값 ${JSON.stringify(raw)}`);
    const current = (this.values as Record<string, Record<string, Value>>)[pageId][key];
    if (sameValue(current, value)) return current;
    const next = this.assign(pageId, key, value);
    for (const entry of this.listeners) {
      if ((entry.page === undefined || entry.page === pageId) && (entry.key === undefined || entry.key === key)) {
        entry.listener({ page: pageId, key, value: next, param });
      }
    }
    return next;
  }

  /** 배열은 제자리에서 고쳐 쓰고, 공유 uniform도 맞춘다. */
  private assign(pageId: string, key: string, value: Value): Value {
    const page = (this.values as Record<string, Record<string, Value>>)[pageId];
    const current = page[key];
    if (Array.isArray(current) && Array.isArray(value)) {
      // 같은 배열 객체를 고쳐 쓴다 (목록 값은 길이가 바뀔 수 있다).
      (current as unknown[]).splice(0, current.length, ...value);
    } else {
      page[key] = value;
    }
    const uniform = this.uniforms.get(`${pageId}.${key}`);
    if (uniform) uniform.value = page[key];
    return page[key];
  }

  /**
   * 값이 바뀌면 부른다. `pageId`, `key`로 좁힐 수 있다. 끊는 함수를 돌려준다.
   * `rebuild` 값은 여기서 층을 다시 만들고, uniform에 한 번 넣은 값(`live`)은 여기서 uniform을 고친다.
   */
  onChange(listener: TuningListener, pageId?: string, key?: string): () => void {
    if (pageId !== undefined) {
      if (key !== undefined) this.param(pageId, key);
      else this.page(pageId);
    }
    const entry = { listener, page: pageId, key };
    this.listeners.add(entry);
    return () => this.listeners.delete(entry);
  }

  /**
   * 값과 함께 바뀌는 three.js 꼴 uniform `{ value }`. 같은 키는 같은 객체다.
   * 공용 셰이더 스타일의 공유 uniform 옵션(`lib/shading/uniforms.ts`)에 그대로 넘길 수 있다.
   */
  uniform<K extends PageId<P>, Q extends KeyOf<P, K>>(pageId: K, key: Q): { value: TuningValues<P>[K][Q] } {
    const id = `${pageId}.${key}`;
    let uniform = this.uniforms.get(id);
    if (!uniform) {
      uniform = { value: this.get(pageId, key) as Value };
      this.uniforms.set(id, uniform);
    }
    return uniform as { value: TuningValues<P>[K][Q] };
  }

  defaultOf(pageId: string, key: string): Value {
    return defaultValue(this.param(pageId, key));
  }

  savedOf(pageId: string, key: string): Value {
    this.param(pageId, key);
    return copy(this.saved[pageId][key]);
  }

  /** 저장된 값과 다른지. 키를 빼면 페이지에 칸이 더해지거나 빠진 것도 바뀐 것이다 */
  isDirty(pageId: string, key?: string): boolean {
    const keys = key === undefined ? Object.keys(this.page(pageId).params) : [key];
    if (key === undefined && Object.keys(this.saved[pageId] ?? {}).some((k) => !(k in this.page(pageId).params))) return true;
    const page = (this.values as Record<string, Record<string, Value>>)[pageId];
    return keys.some((k) => {
      this.param(pageId, k);
      return !sameValue(page[k], this.saved[pageId][k]);
    });
  }

  /**
   * 바뀌면 편집기가 저절로 저장하는 페이지인지: 값을 제 파일(`store`, 배치 파일 `layout.json`)에 두는 것.
   * tuning.json의 셰이더 값은 시험하다 되돌리는 일이 많아 저장 단추로만 저장한다 (2026-12-15 사용자 결정).
   */
  autoSaved(pageId: string): boolean {
    return this.page(pageId).store !== undefined;
  }

  /** 저장된 값과 다른 값이 있는 페이지 */
  dirtyPages(): PageId<P>[] {
    return this.pageIds().filter((pageId) => this.isDirty(pageId));
  }

  /** 저장된 값으로 되돌린다. 키를 빼면 페이지 전체, 페이지도 빼면 전부. 아직 저장된 적 없는 칸(`addParam`)은 그대로 둔다 */
  resetToSaved(pageId?: string, key?: string): void {
    for (const [p, k] of this.targets(pageId, key)) if (this.saved[p][k] !== undefined) this.set(p, k, this.saved[p][k]);
  }

  /**
   * 페이지에 값 칸 하나를 더한다 (편집기에서 만든 씬의 오브젝트처럼 개수가 바뀌는 값, docs/content/scenes.md).
   * 아직 저장된 값이 없어 바뀐 것으로 보이고, 저절로 저장되는 페이지면 다음 저장에 들어간다. 값 알림(`onChange`)은 하지 않고 `onParamsChanged`로 알린다.
   * 이미 있는 키면 예외. 넣은 값을 돌려준다.
   */
  addParam(pageId: string, key: string, param: Param, raw: unknown = defaultValue(param)): Value {
    const page = this.page(pageId);
    if (key in page.params) throw new Error(`튜닝 ${this.content}: 이미 있는 키 ${pageId}.${key}`);
    assertParam(`${this.content}.${pageId}.${key}`, param);
    const { value } = coerce(param, raw);
    if (value === undefined) throw new Error(`튜닝 ${this.content}: ${pageId}.${key}에 맞지 않는 값 ${JSON.stringify(raw)}`);
    (this.pages as ShaderPages)[pageId] = { ...page, params: { ...page.params, [key]: param } };
    (this.values as Record<string, Record<string, Value>>)[pageId][key] = copy(value);
    for (const listener of this.paramsListeners) listener({ page: pageId, key, added: true, value: copy(value) });
    return value;
  }

  /** 페이지에서 값 칸 하나를 뺀다. 저장된 값은 다음 저장(`markSaved`)까지 남아 페이지가 바뀐 것으로 보인다. 없는 키면 예외 */
  removeParam(pageId: string, key: string): void {
    const page = this.page(pageId);
    this.param(pageId, key);
    const values = (this.values as Record<string, Record<string, Value>>)[pageId];
    const value = values[key];
    const params = { ...page.params };
    delete params[key];
    (this.pages as ShaderPages)[pageId] = { ...page, params };
    delete values[key];
    this.uniforms.delete(`${pageId}.${key}`);
    for (const listener of this.paramsListeners) listener({ page: pageId, key, added: false, value });
  }

  /** 값 칸이 더해지거나 빠지면 부른다. 끊는 함수를 돌려준다 */
  onParamsChanged(listener: (change: TuningParamsChange) => void): () => void {
    this.paramsListeners.add(listener);
    return () => this.paramsListeners.delete(listener);
  }

  /** 코드 기본값으로 되돌린다. */
  resetToDefault(pageId?: string, key?: string): void {
    for (const [p, k] of this.targets(pageId, key)) this.set(p, k, this.defaultOf(p, k));
  }

  private targets(pageId?: string, key?: string): [string, string][] {
    if (pageId !== undefined && key !== undefined) {
      this.param(pageId, key);
      return [[pageId, key]];
    }
    const pages = pageId === undefined ? this.pageIds() : [pageId];
    return pages.flatMap((p) => Object.keys(this.page(p).params).map((k): [string, string] => [p, k]));
  }

  /** 저장 파일 내용. 스키마의 페이지·키 순서를 따른다. */
  toJSON(): TuningFile {
    const out: TuningFile = {};
    for (const pageId of this.pageIds()) {
      out[pageId] = {};
      for (const key of Object.keys(this.page(pageId).params)) {
        out[pageId][key] = copy((this.values as Record<string, Record<string, Value>>)[pageId][key]);
      }
    }
    return out;
  }

  /**
   * 저장할 파일과 내용. 맨 앞은 `tuning.json`(따로 두는 페이지를 뺀 값)이고, 따로 두는 파일(`store`)은 그 파일을 쓰는 페이지 중 하나라도 바뀌었을 때만
   * 더한다. 같은 파일을 여러 페이지가 쓰면 페이지 차례로 `write`를 이어 불러(앞 내용이 `base`) 모든 페이지의 지금 값을 한 내용에 넣는다.
   * 따로 두는 페이지의 `write`가 예외를 던지면 그대로 던진다. `'stored'`면 따로 두는 파일만 (`autoSaved` 페이지의 자동 저장).
   */
  saveFiles(only?: 'stored'): { file: string; values: unknown }[] {
    return this.filesOf(this.toJSON(), only);
  }

  /**
   * `saveFiles`와 같은 파일들의 저장된 값. 저장 경로가 지금 값과 견줘 바꾼 값만 파일에 얹는다
   * (편집기가 떠 있는 동안 파일이 최신 main으로 바뀌었어도 옛 값으로 덮지 않게)
   */
  savedFiles(only?: 'stored'): { file: string; values: unknown }[] {
    return this.filesOf(this.saved, only);
  }

  private filesOf(all: TuningFile, only?: 'stored'): { file: string; values: unknown }[] {
    const main: TuningFile = {};
    const byFile = new Map<string, { pages: string[]; dirty: boolean }>();
    for (const pageId of this.pageIds()) {
      const store = this.page(pageId).store;
      if (!store) {
        main[pageId] = all[pageId];
        continue;
      }
      const group = byFile.get(store.file) ?? { pages: [], dirty: false };
      group.pages.push(pageId);
      group.dirty ||= this.isDirty(pageId);
      byFile.set(store.file, group);
    }
    const stored = [...byFile].flatMap(([file, { pages, dirty }]) => {
      if (!dirty) return [];
      const values = pages.reduce<unknown>((base, pageId) => this.page(pageId).store!.write(all[pageId], base), undefined);
      return [{ file, values }];
    });
    return only === 'stored' ? stored : [{ file: this.file, values: main }, ...stored];
  }

  /**
   * 저장이 끝났을 때 부른다. 저장한 값이 저장된 값이 된다. `'stored'`면 `autoSaved` 페이지만.
   * `file`은 저장을 시작할 때의 값(`toJSON`)이다: 저장하는 동안 더 바뀐 값은 안 저장된 것으로 남는다. 없으면 지금 값
   */
  markSaved(only?: 'stored', file: TuningFile = this.toJSON()): void {
    for (const pageId of Object.keys(file)) if (!only || this.autoSaved(pageId)) this.saved[pageId] = file[pageId];
  }

  /** 지금 화면에 쓰이는 셰이더인지 (예: 비가 그친 동안의 비). 편집기는 꺼진 페이지를 흐리게 보인다. */
  setActive(pageId: string, active: boolean): void {
    this.page(pageId);
    if (active) this.inactive.delete(pageId);
    else this.inactive.add(pageId);
  }

  isActive(pageId: string): boolean {
    return !this.inactive.has(pageId);
  }

  /** 값이 바뀌었을 때 페이지를 다시 불러와야 보이는지 */
  needsReload(pageId: string, key: string): boolean {
    return applyOf(this.param(pageId, key)) === 'reload';
  }
}
