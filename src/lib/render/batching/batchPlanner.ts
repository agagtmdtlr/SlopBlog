/**
 * 멈춘 메시를 묶어 그릴 차례를 정한다 (docs/lib/render/batching.md "묶는 판단"). GPU를 모른다: 자리·모양·묶음 열쇠는 부르는 쪽이 준다.
 *
 * - 메시마다 자리(월드 행렬)와 모양(지오메트리·재질 버전을 이은 값)을 프레임마다 받아, `settleFrames` 프레임 동안 그대로면 멈춘 것으로 본다.
 * - 같은 열쇠(같은 재질 등)인 멈춘 메시가 `minMembers`개 이상이면 한 묶음이 된다.
 * - 묶음의 구성원이 움직이거나 빠지거나 새로 멈춘 것이 생기면 그 묶음을 바로 푼다(`unbuild`). 구성이 `settleFrames` 프레임 동안
 *   그대로여야 다시 묶는다(`build`). 그래서 계속 움직이는 것은 묶음에서 빠지고, 잠깐 움직인 것은 멈춘 뒤 한 번만 다시 묶인다.
 * - 한 프레임에 새로 묶는 묶음은 `maxBuildsPerFrame`개까지다 (처음 묶을 때 한 프레임이 길어지지 않게).
 */

export interface BatchCandidate<T> {
  readonly item: T;
  /** 함께 묶일 수 있는 것끼리 같은 값 (재질, 그림자, 정점 속성 구성) */
  readonly key: string;
  /** 월드 행렬 16개 값 */
  readonly matrix: ArrayLike<number>;
  /** 모양이 바뀌면 달라지는 값 (지오메트리 `version` 같은 수도 된다) */
  readonly shape: string | number;
}

export interface BatchGroupPlan<T> {
  readonly key: string;
  readonly members: readonly T[];
}

export interface BatchChanges<T> {
  /** 풀 묶음의 열쇠 (구성원을 다시 보이고 묶음 메시를 버린다) */
  readonly unbuild: readonly string[];
  /** 새로 묶을 묶음 */
  readonly build: readonly BatchGroupPlan<T>[];
}

export interface BatchPlannerOptions {
  /** 멈춘 것으로 보기까지, 그리고 구성이 바뀐 묶음을 다시 묶기까지 기다리는 프레임 수. 기본 30 */
  readonly settleFrames?: number;
  /** 묶음 하나의 가장 적은 구성원 수. 기본 2 */
  readonly minMembers?: number;
  /** 한 프레임에 새로 묶는 묶음 수. 기본 4 */
  readonly maxBuildsPerFrame?: number;
}

interface ItemState {
  readonly id: number;
  readonly matrix: Float64Array;
  shape: string | number;
  key: string;
  stillFrames: number;
}

interface GroupState<T> {
  /** 지금 묶여 있는 구성 (id를 이은 값). 안 묶였으면 null */
  built: string | null;
  /** 지난 프레임에 묶일 만했던 구성 */
  wanted: string;
  /** `wanted`를 만든 id 차례 (같으면 글자를 다시 잇지 않는다) */
  ids: number[];
  /** `wanted`가 그대로인 프레임 수 */
  stableFrames: number;
  members: T[];
}

export class BatchPlanner<T extends object> {
  private readonly settleFrames: number;
  private readonly minMembers: number;
  private readonly maxBuildsPerFrame: number;
  private readonly items = new Map<T, ItemState>();
  private readonly groups = new Map<string, GroupState<T>>();
  private readonly seen = new Set<T>();
  private nextId = 0;

  constructor(options: BatchPlannerOptions = {}) {
    this.settleFrames = options.settleFrames ?? 30;
    this.minMembers = Math.max(2, options.minMembers ?? 2);
    this.maxBuildsPerFrame = options.maxBuildsPerFrame ?? 4;
  }

  /** 이번 프레임의 후보를 받아 풀 묶음과 새로 묶을 묶음을 돌려준다. 후보에 없는 것은 잊는다. */
  update(candidates: Iterable<BatchCandidate<T>>): BatchChanges<T> {
    const wanted = new Map<string, { ids: number[]; members: T[] }>();
    this.seen.clear();
    for (const candidate of candidates) {
      const { item, key, matrix, shape } = candidate;
      this.seen.add(item);
      let state = this.items.get(item);
      if (!state) {
        state = { id: this.nextId++, matrix: Float64Array.from(matrix), shape, key, stillFrames: 0 };
        this.items.set(item, state);
      } else {
        let moved = state.shape !== shape || state.key !== key;
        for (let i = 0; i < 16; i++) {
          if (state.matrix[i] !== matrix[i]) {
            moved = true;
            state.matrix[i] = matrix[i];
          }
        }
        state.shape = shape;
        state.key = key;
        state.stillFrames = moved ? 0 : Math.min(state.stillFrames + 1, this.settleFrames);
      }
      if (state.stillFrames < this.settleFrames) continue;
      let group = wanted.get(key);
      if (!group) wanted.set(key, (group = { ids: [], members: [] }));
      group.ids.push(state.id);
      group.members.push(item);
    }
    for (const item of [...this.items.keys()]) if (!this.seen.has(item)) this.items.delete(item);

    const unbuild: string[] = [];
    const build: BatchGroupPlan<T>[] = [];
    // 묶일 만한 것이 없어진 묶음도 살핀다
    for (const key of this.groups.keys()) if (!wanted.has(key)) wanted.set(key, { ids: [], members: [] });
    for (const [key, { ids, members }] of wanted) {
      // 구성원 차례는 후보 차례를 따르므로 id로 정렬해 같은 구성이면 같은 값이 되게 한다
      const order = ids.map((id, i) => [id, i] as const).sort((a, b) => a[0] - b[0]);
      const sorted = order.map(([id]) => id);
      let group = this.groups.get(key);
      const same = group !== undefined && group.ids.length === sorted.length && group.ids.every((id, i) => id === sorted[i]);
      const signature = same ? group!.wanted : sorted.length >= this.minMembers ? sorted.join(',') : '';
      if (!group) {
        group = { built: null, wanted: signature, ids: sorted, stableFrames: 0, members: [] };
        this.groups.set(key, group);
      } else if (group.wanted !== signature) {
        group.wanted = signature;
        group.ids = sorted;
        group.stableFrames = 0;
      } else {
        group.stableFrames = Math.min(group.stableFrames + 1, this.settleFrames);
      }
      group.members = order.map(([, i]) => members[i]);
      if (group.built !== null && group.built !== signature) {
        unbuild.push(key);
        group.built = null;
      }
      if (!signature && group.built === null) {
        this.groups.delete(key);
        continue;
      }
      if (group.built === null && signature && group.stableFrames >= this.settleFrames && build.length < this.maxBuildsPerFrame) {
        group.built = signature;
        build.push({ key, members: group.members });
      }
    }
    return { unbuild, build };
  }

  /** 모든 묶음을 잊는다 (부르는 쪽이 묶음 메시를 다 푼 뒤) */
  reset(): void {
    this.items.clear();
    this.groups.clear();
  }
}
