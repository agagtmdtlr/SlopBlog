/**
 * 편집기의 실행 취소·다시 하기 (docs/tools/editor.md 결정 C9). DOM과 튜닝에 의존하지 않는다.
 * 한 번의 동작(같은 차례에 함께 바뀐 값들: 되돌리기, 프리셋 불러오기, 체인 순서)이 한 묶음이다.
 * 같은 값 하나를 잇달아 바꾸면(슬라이더 끌기) `mergeMs` 안의 것은 한 묶음으로 합친다.
 * 끌기처럼 오래 걸리는 한 동작은 `push`에 같은 동작 번호(`action`)를 주면 시간과 상관없이 한 묶음이 된다.
 */

/** 값 하나의 바뀜. 값은 JSON 꼴(수, 참거짓, 글자, 배열)이다. */
export interface UndoChange<V = unknown> {
  readonly page: string;
  readonly key: string;
  readonly before: V;
  readonly after: V;
  /**
   * 값이 아닌 편집 (오브젝트 더하기·빼기, `lib/editable`의 `EditAction`). 있으면 값을 넣는 대신 이것을 부른다.
   * 키가 저마다 달라 다른 바뀜과 합치지 않는다
   */
  readonly edit?: { readonly label: string; undo(): void; redo(): void };
}

export class UndoHistory<V = unknown> {
  private readonly done: UndoChange<V>[][] = [];
  private readonly undone: UndoChange<V>[][] = [];
  private lastAt = -Infinity;
  private lastAction: number | undefined;

  constructor(
    private readonly mergeMs = 600,
    private readonly limit = 200,
  ) {}

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** 한 묶음을 남긴다. 새 동작이 생기면 다시 하기 목록은 비운다. `action`이 지난 묶음과 같으면 그 묶음에 합친다. */
  push(changes: readonly UndoChange<V>[], at: number, action?: number): void {
    if (changes.length === 0) return;
    this.undone.length = 0;
    const last = this.done[this.done.length - 1];
    if (action !== undefined && action === this.lastAction && last) {
      for (const change of changes) {
        const i = last.findIndex((c) => c.page === change.page && c.key === change.key);
        if (i >= 0) last[i] = { ...last[i], after: change.after };
        else last.push(change);
      }
      this.lastAt = at;
      return;
    }
    this.lastAction = action;
    const single = action === undefined && changes.length === 1 && last?.length === 1;
    if (single && last[0].page === changes[0].page && last[0].key === changes[0].key && at - this.lastAt <= this.mergeMs) {
      last[0] = { ...last[0], after: changes[0].after };
    } else {
      this.done.push([...changes]);
      if (this.done.length > this.limit) this.done.shift();
    }
    this.lastAt = at;
  }

  /** 되돌릴 묶음. 부른 쪽이 차례를 거꾸로 `before`를 넣는다. 없으면 `null` */
  undo(): readonly UndoChange<V>[] | null {
    const group = this.done.pop();
    if (!group) return null;
    this.undone.push(group);
    this.lastAt = -Infinity;
    this.lastAction = undefined;
    return group;
  }

  /** 다시 할 묶음. 부른 쪽이 차례대로 `after`를 넣는다. 없으면 `null` */
  redo(): readonly UndoChange<V>[] | null {
    const group = this.undone.pop();
    if (!group) return null;
    this.done.push(group);
    this.lastAt = -Infinity;
    this.lastAction = undefined;
    return group;
  }

  clear(): void {
    this.done.length = 0;
    this.undone.length = 0;
    this.lastAt = -Infinity;
    this.lastAction = undefined;
  }
}
