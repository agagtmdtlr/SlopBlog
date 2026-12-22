/**
 * 누르고 있는 건반과 건반이 내려간 정도 (docs/content/keyboard.md). GPU·DOM·오디오에 의존하지 않는다.
 * 누르는 손(마우스·손가락 하나하나·컴퓨터 키)마다 지금 누른 건반을 하나씩 둔다. 같은 건반을 여럿이 눌러도 새로 누른 것은 한 번이고,
 * 손이 다른 건반으로 미끄러지면 앞 건반을 떼고 새 건반을 누른 것으로 친다 (글리산도). 새로 누른 건반마다 공이 날아간다.
 * 건반이 내려가는 것은 누를 때가 아니라 공이 맞을 때다 (`strike`): 잠깐 내려갔다가 올라온다.
 */

/** 건반이 내려가고 올라오는 빠르기 (1/초). 클수록 바로 따라간다 */
export const PRESS_SPEED = 45;
/** 공에 맞은 건반이 내려가 있는 시간 (초) */
export const STRIKE_SECONDS = 0.12;

export interface NoteChange {
  readonly key: number;
  readonly down: boolean;
}

export class PianoState {
  /** 손 → 누른 건반 */
  private readonly hands = new Map<string, number>();
  /** 건반마다 누르고 있는 손 수 */
  private readonly count: Uint8Array;
  /** 건반마다 내려간 정도 (0 = 쉼, 1 = 끝까지) */
  readonly depth: Float32Array;
  /** 건반마다 공에 맞아 내려가 있을 남은 시간 (초) */
  private readonly struck: Float32Array;
  private changes: NoteChange[] = [];

  constructor(readonly keyCount: number) {
    this.count = new Uint8Array(keyCount);
    this.depth = new Float32Array(keyCount);
    this.struck = new Float32Array(keyCount);
  }

  /** 공이 `key`에 맞았다: 잠깐 내려간다 */
  strike(key: number): void {
    if (key >= 0 && key < this.keyCount) this.struck[key] = STRIKE_SECONDS;
  }

  /** `hand`가 지금 `key`를 누른다 (`null`이면 뗐다) */
  set(hand: string, key: number | null): void {
    const was = this.hands.get(hand) ?? null;
    if (was === key) return;
    if (was !== null) {
      this.hands.delete(hand);
      if (--this.count[was] === 0) this.changes.push({ key: was, down: false });
    }
    if (key !== null && key >= 0 && key < this.keyCount) {
      this.hands.set(hand, key);
      if (this.count[key]++ === 0) this.changes.push({ key, down: true });
    }
  }

  /** 지금 손이 누르지 않은 손을 모두 뗀다 (`keep`에 든 손은 그대로) */
  releaseExcept(prefix: string, keep: ReadonlySet<string>): void {
    for (const hand of [...this.hands.keys()]) if (hand.startsWith(prefix) && !keep.has(hand)) this.set(hand, null);
  }

  /** 모두 뗀다 (멈출 때) */
  releaseAll(): void {
    for (const hand of [...this.hands.keys()]) this.set(hand, null);
  }

  isDown(key: number): boolean {
    return this.count[key] > 0;
  }

  /** 누르고 있는 건반 수 */
  get downCount(): number {
    let n = 0;
    for (const c of this.count) if (c > 0) n++;
    return n;
  }

  /** 지난번 이후 새로 누르거나 뗀 건반. 읽으면 비운다 */
  takeChanges(): NoteChange[] {
    const changes = this.changes;
    this.changes = [];
    return changes;
  }

  /** 공에 맞은 건반은 내려가고, 시간이 지나면 올라온다 */
  step(dt: number): void {
    const t = 1 - Math.exp(-PRESS_SPEED * dt);
    for (let i = 0; i < this.keyCount; i++) {
      const target = this.struck[i] > 0 ? 1 : 0;
      this.struck[i] = Math.max(0, this.struck[i] - dt);
      this.depth[i] += (target - this.depth[i]) * t;
    }
  }
}
